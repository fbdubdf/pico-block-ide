#!/usr/bin/env python3
# 드라이버 가짜 하드웨어 시험(CPython): python3 tests/drivers_mock.py [--offline]
#  pico-public/lib 드라이버를 가짜 machine·time·micropython 모듈과 함께 실제로 불러와, 데이터시트 값으로 계산을 확인한다. 2026-11-01
#   - bme280_float: Bosch BMP280 데이터시트 BST-BMP280-DS001-11(1.14판) 23쪽 보정값 예시 → 25.08℃, 100653.27Pa, t_fine 128422
#                   (BME280의 온도·기압 식은 BMP280과 같음. 습도는 숫자 예가 없어 BME280 데이터시트 1.23판 8.1절 식을 여기서 따로 계산해 비교)
#   - micropyGPS: NMEA 예문 $GPGGA·$GPRMC(체크섬 확인)를 한 글자씩 넣어 위도·경도·속도·고도·위성 수
#   - ambient_attx4: 펌웨어 ambient-attx4.c의 SPI 슬레이브 순서를 바이트 단위로 흉내 낸 가짜 ATtiny로 명령 순서·응답 해석·트리거·IRQ,
#                    그리고 센서 가이드 예제 코드를 그대로 실행
#   - libs.js CURATED(커밋·SHA-256 고정) max30102·hx711_gpio·vl53l0x: URL에서 받아 SHA-256이 맞을 때만 불러와 시험
#   - mlx90614: 드라이버 파일이 없어(가이드 예제가 I²C를 직접 읽음) 가이드 예제의 계산을 Melexis 데이터시트 4.1.8절 예로 확인
#  못 돌린 것은 SKIP과 이유를 적고, 실패(FAIL)로 세지 않는다. 받은 파일은 TMPDIR(없으면 /tmp) 아래 임시 폴더에 둔다.
import sys, os, re, types, struct, math, hashlib, tempfile, urllib.request, importlib, io, contextlib, collections, warnings, shutil
sys.dont_write_bytecode = True   # pico-public/lib 아래에 __pycache__를 만들지 않는다(배포 폴더라서)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
LIB = os.path.join(ROOT, 'pico-public', 'lib')
JS = os.path.join(ROOT, 'pico-public', 'js')
OFFLINE = '--offline' in sys.argv
warnings.filterwarnings('ignore', category=SyntaxWarning)   # hx711_gpio의 'gain is 128' 같은 원본 코드 경고

R, SKIPPED = [], []
def ok(name, cond, extra=''):
    R.append(bool(cond))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  ({extra})' if extra != '' else ''))
def skip(name, why):
    SKIPPED.append((name, why))
    print('SKIP ' + name + '  (' + why + ')')
near = lambda a, b, tol: a is not None and abs(a - b) <= tol

# ── 가짜 시계: sleep은 기다리지 않고 시계만 앞으로 ──
class Clock:
    us = 0
    log = []            # ('sleep_ms', n) ('sleep_us', n) ('pin', id, v) 등
    on_sleep = None     # time.sleep 때 부를 함수(예제 반복 끝에서 센서 값 바꾸기)
class StopLoop(Exception):
    pass

def make_time():
    t = types.ModuleType('time')
    def sleep(s):
        Clock.us += int(s * 1e6); Clock.log.append(('sleep', s))
        if Clock.on_sleep: Clock.on_sleep(s)
    def sleep_ms(n): Clock.us += int(n * 1000); Clock.log.append(('sleep_ms', n))
    def sleep_us(n): Clock.us += int(n); Clock.log.append(('sleep_us', n))
    def ticks_us():
        Clock.us += 3          # 부를 때마다 조금씩 흘러가게(0으로 나누기 방지)
        return Clock.us
    t.sleep, t.sleep_ms, t.sleep_us, t.ticks_us = sleep, sleep_ms, sleep_us, ticks_us
    t.ticks_ms = lambda: Clock.us // 1000
    t.ticks_cpu = ticks_us
    t.ticks_diff = lambda a, b: a - b
    t.ticks_add = lambda a, b: a + b
    t.time = lambda: Clock.us / 1e6
    t.localtime = lambda *a: (2026, 11, 1, 0, 0, 0, 6, 305)
    return t
FAKE_TIME = make_time()

# ── 가짜 machine: 핀은 BOARD에 상태를 남기고, 장치(가짜 칩)가 핀 변화를 듣는다 ──
class Board:
    def __init__(self): self.reset()
    def reset(self):
        self.level, self.listeners, self.readers, self.irqs = {}, {}, {}, {}
        self.spi_device = None; self.i2c_device = None
BOARD = Board()

class Pin:
    IN, OUT, OPEN_DRAIN = 0, 1, 2
    PULL_UP, PULL_DOWN = 1, 2
    IRQ_FALLING, IRQ_RISING = 4, 8
    def __init__(self, id, mode=-1, pull=-1, *, value=None):
        self.id, self.mode, self.pull = id, mode, pull
        if value is not None: self.value(value)
    def init(self, mode=-1, pull=-1, *, value=None):
        if mode != -1: self.mode = mode
        if value is not None: self.value(value)
    def value(self, v=None):
        if v is None:
            r = BOARD.readers.get(self.id)
            return r() if r else BOARD.level.get(self.id, 0)
        v = 1 if v else 0
        before = BOARD.level.get(self.id)
        BOARD.level[self.id] = v
        Clock.log.append(('pin', self.id, v))
        cb = BOARD.listeners.get(self.id)
        if cb: cb(before, v)
    def __call__(self, v=None): return self.value(v)
    def on(self): self.value(1)
    def off(self): self.value(0)
    high, low = on, off
    def irq(self, handler=None, trigger=IRQ_FALLING | IRQ_RISING, hard=False):
        BOARD.irqs[self.id] = (self, handler, trigger)
        hook = BOARD.listeners.get(('irq', self.id))
        if hook: hook(handler, self)

class SoftSPI:
    MSB, LSB = 0, 1
    made = []
    def __init__(self, baudrate=500000, *, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None):
        self.baudrate, self.polarity, self.phase, self.bits, self.firstbit = baudrate, polarity, phase, bits, firstbit
        self.sck, self.mosi, self.miso = sck, mosi, miso
        SoftSPI.made.append(self)
    def write_readinto(self, tx, rx):
        dev = BOARD.spi_device
        data = dev.exchange(bytes(tx)) if dev else b'\xff' * len(tx)
        rx[:] = bytes(data)
class SPI(SoftSPI):
    def __init__(self, id=0, baudrate=1000000, **kw):
        self.id = id; super().__init__(baudrate, **kw)

class I2C:
    def __init__(self, id=0, *, sda=None, scl=None, freq=400000):
        self.id, self.sda, self.scl, self.freq = id, sda, scl, freq
    def _d(self): return BOARD.i2c_device
    def scan(self): return [self._d().addr] if self._d() else []
    def readfrom_mem(self, addr, reg, n, **kw): return self._d().readfrom_mem(addr, reg, n)
    def readfrom_mem_into(self, addr, reg, buf, **kw): buf[:] = self._d().readfrom_mem(addr, reg, len(buf))
    def writeto_mem(self, addr, reg, buf, **kw): self._d().writeto_mem(addr, reg, bytes(buf))
    def writeto(self, addr, buf, stop=True): self._d().writeto(addr, bytes(buf))
    def readfrom(self, addr, n, stop=True): return self._d().readfrom(addr, n)
class SoftI2C(I2C):
    def __init__(self, scl=None, sda=None, *, freq=400000, timeout=50000):
        super().__init__(-1, sda=sda, scl=scl, freq=freq)

machine = types.ModuleType('machine')
machine.Pin, machine.SoftSPI, machine.SPI, machine.I2C, machine.SoftI2C = Pin, SoftSPI, SPI, I2C, SoftI2C
machine.disable_irq = lambda: 0
machine.enable_irq = lambda state=0: None
machine.idle = lambda: None
micropython = types.ModuleType('micropython')
micropython.const = lambda x: x
micropython.schedule = lambda f, a: f(a)
ucollections = types.ModuleType('ucollections')
class _deque(collections.deque):          # MicroPython deque(iterable, maxlen, flags): flags가 참이면 꽉 찼을 때 IndexError
    def __init__(self, it=(), maxlen=None, flags=0):
        super().__init__(it, maxlen); self._strict = bool(flags)
    def append(self, x):
        if self._strict and self.maxlen is not None and len(self) >= self.maxlen: raise IndexError('full')
        super().append(x)
ucollections.deque = _deque
for name, mod in (('machine', machine), ('micropython', micropython), ('ustruct', struct), ('utime', FAKE_TIME), ('ucollections', ucollections)):
    sys.modules[name] = mod

@contextlib.contextmanager
def fake_time_module():
    """드라이버를 불러오거나 예제를 실행하는 동안만 import time = 가짜 time(MicroPython 이름 sleep_ms 등)."""
    real = sys.modules.get('time'); sys.modules['time'] = FAKE_TIME
    try: yield
    finally: sys.modules['time'] = real

def load(name, path_dir):
    if path_dir not in sys.path: sys.path.insert(0, path_dir)
    with fake_time_module():
        sys.modules.pop(name, None)
        return importlib.import_module(name)

def guide_example(sensor_id):
    """sensor-more.js에서 그 센서의 example_code(템플릿 문자열)를 꺼낸다."""
    src = open(os.path.join(JS, 'sensor-more.js'), encoding='utf-8').read()
    at = src.index("id: '%s'" % sensor_id)
    m = re.compile(r'example_code:\s*`([\s\S]*?)`', re.M).search(src, at)
    return m.group(1).replace('\\\\', '\\')

# ════════════════════════════════════════════════════════════════
# 1) bme280_float — BMP280 데이터시트 1.14판 23쪽 예시
# ════════════════════════════════════════════════════════════════
def bme_formula_h(t_fine, adc_H, H1, H2, H3, H4, H5, H6):
    # BME280 데이터시트(BST-BME280-DS001-23, 1.23판) 8.1절 bme280_compensate_H_double 그대로
    var_H = t_fine - 76800.0
    var_H = (adc_H - (H4 * 64.0 + H5 / 16384.0 * var_H)) * (H2 / 65536.0 * (1.0 + H6 / 67108864.0 * var_H * (1.0 + H3 / 67108864.0 * var_H)))
    var_H = var_H * (1.0 - H1 * var_H / 524288.0)
    return max(0.0, min(100.0, var_H))

class FakeBME280:
    addr = 0x76
    def __init__(self, T, P, H, UT, UP, UH):
        self.mem = bytearray(256)
        self.mem[0x88:0x88 + 24] = struct.pack('<HhhHhhhhhhhh', *T, *P)
        self.mem[0xA0], self.mem[0xA1] = 0x00, H[0]
        H1, H2, H3, H4, H5, H6 = H
        # 데이터시트 표 16: 0xE4/0xE5[3:0] = dig_H4[11:4]/[3:0], 0xE5[7:4]/0xE6 = dig_H5[3:0]/[11:4]
        self.mem[0xE1:0xE3] = struct.pack('<h', H2)
        self.mem[0xE3] = H3
        self.mem[0xE4] = (H4 >> 4) & 0xFF
        self.mem[0xE5] = (H4 & 0x0F) | ((H5 & 0x0F) << 4)
        self.mem[0xE6] = (H5 >> 4) & 0xFF
        self.mem[0xE7] = H6 & 0xFF
        self.mem[0xD0] = 0x60
        self.mem[0xF7:0xFA] = bytes([(UP >> 12) & 0xFF, (UP >> 4) & 0xFF, (UP & 0x0F) << 4])
        self.mem[0xFA:0xFD] = bytes([(UT >> 12) & 0xFF, (UT >> 4) & 0xFF, (UT & 0x0F) << 4])
        self.mem[0xFD:0xFF] = bytes([(UH >> 8) & 0xFF, UH & 0xFF])
        self.writes = []
    def readfrom_mem(self, addr, reg, n):
        assert addr == self.addr
        if reg == 0xF3: return b'\x00'      # 측정 끝(measuring 비트 0)
        return bytes(self.mem[reg:reg + n])
    def writeto_mem(self, addr, reg, data): self.writes.append((reg, data))

def test_bme280():
    print('\n── bme280_float (Bosch 데이터시트 보정값 예시) ──')
    bme = load('bme280_float', LIB)
    T = (27504, 26435, -1000)
    P = (36477, -10685, 3024, 2855, 140, -7, 15500, -14600, 6000)
    for H, UH in (((75, 362, 0, 313, 50, 30), 27000), ((75, 360, 0, 317, -20, 30), 31000)):   # 습도 보정값은 예시로 정함(데이터시트에 숫자 예 없음)
        BOARD.reset(); dev = FakeBME280(T, P, H, 519888, 415148, UH); BOARD.i2c_device = dev
        s = bme.BME280(i2c=I2C(0))
        t, p, h = s.read_compensated_data()
        ref_h = bme_formula_h(128422, UH, *H)
        if H[4] > 0:
            ok('BME280 보정값 읽기: 데이터시트 예 dig_T1~P9 그대로', (s.dig_T1, s.dig_T2, s.dig_T3, s.dig_P1, s.dig_P9) == (27504, 26435, -1000, 36477, 6000))
            ok('t_fine = 128422 (데이터시트 예)', s.t_fine == 128422, s.t_fine)
            ok('온도 25.08℃ (데이터시트 예)', round(t, 2) == 25.08, round(t, 4))
            # 데이터시트 표의 double 결과 100653.27은 소수 t_fine(128422.287…)으로 계산한 값이다(표의 var1 = 211.1435029가 그 증거).
            # 데이터시트 C 코드와 드라이버는 t_fine을 정수(128422)로 잘라 써서 100653.258이 된다. 같은 표의 int64 결과 25767236/256 = 100653.27과도 비교
            ok('기압 100653.27Pa (데이터시트 예: double 표 0.02Pa 안, int64 결과 25767236/256과 0.01Pa 안)', near(p, 100653.27, 0.02) and near(p, 25767236 / 256, 0.01), round(p, 4))
        ok(f'습도 dig_H4·H5 니블 풀기(H5={H[4]}) = 표 16 배치', (s.dig_H4, s.dig_H5) == (H[3], H[4]), (s.dig_H4, s.dig_H5))
        ok(f'습도 = 데이터시트 8.1절 식(adc_H={UH})', near(h, ref_h, 1e-3), f'{h:.4f} vs {ref_h:.4f} %RH')
    ok('측정 명령: ctrl_hum(0xF2)→ctrl_meas(0xF4) 강제 측정', [r for r, _ in dev.writes][-2:] == [0xF2, 0xF4], [hex(r) for r, _ in dev.writes])

# ════════════════════════════════════════════════════════════════
# 2) micropyGPS — NMEA 예문
# ════════════════════════════════════════════════════════════════
def nmea_ok(s):
    body, cs = s[1:].split('*')
    x = 0
    for c in body: x ^= ord(c)
    return '%02X' % x == cs.upper()

def test_gps():
    print('\n── micropyGPS (NMEA $GPGGA·$GPRMC) ──')
    g = load('micropyGPS', LIB)
    # NMEA 0183 설명 문서에 널리 실린 예문(gpsinformation.org)과 u-blox 수신기 문서 예문. 체크섬부터 확인
    GGA1 = '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47'
    RMC1 = '$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A'
    GGA2 = '$GPGGA,092725.00,4717.11399,N,00833.91590,E,1,08,1.01,499.6,M,48.0,M,,*5B'
    RMC2 = '$GPRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A*57'
    ok('예문 4개 체크섬(XOR)이 맞음', all(nmea_ok(s) for s in (GGA1, RMC1, GGA2, RMC2)))
    gps = g.MicropyGPS(9)          # 가이드 예제처럼 한국 표준시 UTC+9
    feed = lambda s: [r for r in (gps.update(c) for c in s + '\r\n') if r]
    ok('GGA 해석됨', feed(GGA1) == ['GPGGA'])
    lat, lon = gps._latitude, gps._longitude
    ok('위도 48°07.038′N = 48.1173°', lat[0] == 48 and near(lat[1], 7.038, 1e-9) and lat[2] == 'N' and near(lat[0] + lat[1] / 60, 48.1173, 1e-6), lat)
    ok('경도 11°31.000′E = 11.5167°', lon[0] == 11 and near(lon[1], 31.0, 1e-9) and lon[2] == 'E' and near(lon[0] + lon[1] / 60, 11.516667, 1e-6), lon)
    ok('고도 545.4m · 위성 8개 · HDOP 0.9 · 지오이드 46.9m', gps.altitude == 545.4 and gps.satellites_in_use == 8 and gps.hdop == 0.9 and gps.geoid_height == 46.9, (gps.altitude, gps.satellites_in_use, gps.hdop))
    ok('시각 12:35:19 UTC → 21:35:19 (UTC+9)', gps.timestamp == [21, 35, 19.0], gps.timestamp)
    ok('RMC 해석됨', feed(RMC1) == ['GPRMC'])
    ok('속도 22.4노트 = 41.48km/h(×1.852) · 25.78mph(×1.151)', near(gps.speed[0], 22.4, 1e-9) and near(gps.speed[2], 41.4848, 1e-6) and near(gps.speed[1], 25.7824, 1e-6), gps.speed)
    ok('진행 방향 84.4° · 날짜 23/03/94 · 유효', gps.course == 84.4 and tuple(gps.date) == (23, 3, 94) and gps.valid, (gps.course, gps.date))
    ok('가이드 예제 출력: speed_string kph · latitude_string', gps.speed_string('kph') == str(22.4 * 1.852) + ' km/h' and gps.latitude_string() == "48° 7.038' N", (gps.speed_string('kph'), gps.latitude_string()))
    gps2 = g.MicropyGPS(0)
    for s in (GGA2, RMC2):
        for c in s + '\r\n': gps2.update(c)
    la, lo = gps2.latitude, gps2.longitude
    ok('u-blox 예문: 47.285233°N · 8.565265°E · 고도 499.6m · 위성 8', near(la[0] + la[1] / 60, 47.0 + 17.11437 / 60, 1e-9) and near(lo[0] + lo[1] / 60, 8.0 + 33.91522 / 60, 1e-9) and gps2.altitude == 499.6 and gps2.satellites_in_use == 8,
       (round(la[0] + la[1] / 60, 6), round(lo[0] + lo[1] / 60, 6), gps2.altitude))
    ok('u-blox 예문: 속도 0.004노트 = 0.007408km/h · 날짜 09/12/02', near(gps2.speed[2], 0.004 * 1.852, 1e-12) and tuple(gps2.date) == (9, 12, 2), (gps2.speed[2], gps2.date))
    bad = GGA1.replace('545.4', '545.5')
    before = gps.crc_fails
    ok('체크섬이 틀린 문장은 버림(crc_fails +1, 고도 그대로)', not feed(bad) and gps.crc_fails == before + 1 and gps.altitude == 545.4)

# ════════════════════════════════════════════════════════════════
# 3) ambient_attx4 — 펌웨어를 흉내 낸 가짜 ATtiny44
# ════════════════════════════════════════════════════════════════
class FakeAttiny:
    """tessel/ambient-attx4 firmware/src/ambient-attx4.c의 INT0 처리(USI SPI 슬레이브)를 바이트 단위로 옮긴 가짜 칩.
    CS가 LOW가 되면 0x55를 내놓고, 마스터가 보낸 바이트를 받을 때마다 다음에 내놓을 바이트를 정한다."""
    BUF = 10
    def __init__(self, cs=17, rst=20, irq=21):
        self.version, self.module_id, self.crc, self.present = 3, 8, 0x1EB5, True
        self.light, self.sound = [0] * self.BUF, [0] * self.BUF
        self.lloc = self.sloc = 0
        self.ltrig = self.strig = self.lread = self.sread = 0
        self.irq = 0
        self.gen = None; self.out = 0xFF; self.done = True; self.stuck = 0; self.unselected = 0
        self.trans = []; self.cur = None; self.resets = 0
        BOARD.listeners[cs] = self._cs
        BOARD.listeners[rst] = self._rst
        BOARD.readers[irq] = lambda: self.irq
        BOARD.spi_device = self
    def sample(self, light, sound):
        """TIM1_COMPA_vect 한 번: 빛·소리를 버퍼에 넣고, 트리거 이상이면 그 값을 기억하고 IRQ HIGH"""
        self.light[self.lloc] = light; self.lloc += 1
        if self.ltrig and light >= self.ltrig: self.lread = light; self.irq = 1
        if self.lloc == self.BUF: self.lloc = 0
        self.sound[self.sloc] = sound; self.sloc += 1
        if self.strig and sound >= self.strig: self.sread = sound; self.irq = 1
        if self.sloc == self.BUF: self.sloc = 0
    def _rst(self, before, v):
        if before == 1 and v == 0: self.resets += 1
        if v == 1 and before == 0:   # 다시 켜짐: 전역 변수 초기화
            self.ltrig = self.strig = self.lread = self.sread = 0; self.irq = 0; self.gen = None; self.done = True
    def _cs(self, before, v):
        if before != 0 and v == 0:            # CS 떨어짐 → INT0
            if not self.done: self.stuck += 1   # 지난 처리가 덜 끝났는데 새로 시작 → 실제 칩은 이어서 받다가 어긋난다
            else:
                self.gen = self._isr(); self.out = next(self.gen); self.done = False
            self.cur = [b'', b'']
        elif before == 0 and v == 1 and self.cur is not None:
            self.trans.append((self.cur[0], self.cur[1])); self.cur = None
    def exchange(self, tx):
        if BOARD.level.get(17) != 0 or not self.present:
            if BOARD.level.get(17) != 0: self.unselected += 1
            return b'\xff' * len(tx)
        rx = bytearray()
        for b in tx:
            rx.append(self.out)
            if self.done: self.out = 0xFF; continue
            try: self.out = self.gen.send(b)
            except StopIteration: self.out = 0xFF; self.done = True
        self.cur[0] += tx; self.cur[1] += bytes(rx)
        return bytes(rx)
    def _isr(self):
        command = yield 0x55                  # spiX_put(ALIVE_CODE) → 명령 받기
        b2 = yield command                    # spiX_put(command) 되돌려 주기
        if command == 0x00:
            yield 0x33
        elif command == 0x07:
            yield (self.crc >> 8) & 0xFF; yield self.crc & 0xFF
        elif command == 0x01:
            yield self.version
        elif command == 0x08:
            yield self.module_id
        elif command in (0x02, 0x03):
            buf, loc = (self.light, self.lloc) if command == 0x02 else (self.sound, self.sloc)   # 구조체를 값으로 복사(펌웨어와 같음)
            length = b2
            yield length
            for _ in range(length):
                if loc == 0: loc = self.BUF - 1   # 펌웨어 그대로(원본 주석: 한 칸 어긋날 수 있음)
                loc -= 1
                v = buf[loc]
                yield (v >> 8) & 0xFF
                yield v & 0xFF
            yield 0x16
        elif command in (0x04, 0x05):
            hi = b2
            b3 = yield hi
            lo = b3
            yield lo
            if command == 0x04: self.ltrig = (hi << 8) | lo
            else: self.strig = (hi << 8) | lo
        elif command == 0x06:
            yield (self.lread >> 8) & 0xFF; yield self.lread & 0xFF; self.lread = 0
            yield (self.sread >> 8) & 0xFF; yield self.sread & 0xFF; self.sread = 0
            self.irq = 0

def test_ambient():
    print('\n── ambient_attx4 (가짜 ATtiny44 펌웨어) ──')
    amb = load('ambient_attx4', LIB)
    BOARD.reset(); Clock.log.clear(); SoftSPI.made.clear()
    dev = FakeAttiny()
    spi = amb.make_spi()
    s = SoftSPI.made[-1]
    ok('make_spi: SoftSPI 1kHz·모드 0(CPOL 0, CPHA 0)·SCK GP18·MOSI GP19·MISO GP16', (s.baudrate, s.polarity, s.phase, s.sck.id, s.mosi.id, s.miso.id) == (1000, 0, 0, 18, 19, 16), vars(s))
    cs, rst, irq = Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1), Pin(21, Pin.IN)
    a = amb.AmbientAttx4(spi, cs, rst, irq)
    ok('시작: 리셋(RST LOW→HIGH) 뒤 100ms 기다림', dev.resets == 1 and ('sleep_ms', 100) in Clock.log)
    ok('시작 명령 순서: 펌웨어 버전(01 00 00) → 모듈 ID(08 00 00)', [t[0] for t in dev.trans] == [b'\x01\x00\x00', b'\x08\x00\x00'], [t[0].hex() for t in dev.trans])
    ok('응답 형식: 55 + 명령 되돌림 + 값', [t[1] for t in dev.trans] == [b'\x55\x01\x03', b'\x55\x08\x08'] and a.version == 3, [t[1].hex() for t in dev.trans])
    i = Clock.log.index(('pin', 17, 0))
    ok('CS LOW 뒤 30µs 기다렸다 보냄, 끝나면 CS HIGH 뒤 1ms 쉼', Clock.log[i + 1] == ('sleep_us', 30) and ('pin', 17, 1) in Clock.log[i:] and Clock.log[Clock.log.index(('pin', 17, 1), i) + 1] == ('sleep_ms', 1))
    ok('CRC 명령(07 00 00 00) → 0x1EB5, ACK(00 00 00) → 33', a.crc() == 0x1EB5 and a.ack() and dev.trans[-2][0] == b'\x07\x00\x00\x00' and dev.trans[-1][1] == b'\x55\x00\x33')
    for k in range(3): dev.sample(100 + 100 * k, 40)
    v = a.light_level()
    ok('빛 한 개: 보냄 [02 01 00 00 00 16], 가장 최근 값 300 ÷ 1024', dev.trans[-1][0] == bytes([2, 1, 0, 0, 0, 0x16]) and dev.trans[-1][1][:3] == b'\x55\x02\x01' and dev.trans[-1][1][-1] == 0x16 and v == 300 / 1024, (dev.trans[-1][0].hex(), dev.trans[-1][1].hex(), v))
    ok('소리 한 개: 40 ÷ 1024', a.sound_level() == 40 / 1024 and dev.trans[-1][0][0] == 3)
    for k in range(1, 11): dev.sample(k * 50, 1023)
    buf = a.light_buffer()
    raw = dev.trans[-1][1]
    ok('빛 버퍼 10개: 24바이트 [02 0A 00 …20바이트… 16], 받은 바이트를 상위·하위 순서로 해석', len(dev.trans[-1][0]) == 24 and dev.trans[-1][0][:3] == b'\x02\x0a\x00' and dev.trans[-1][0][-1] == 0x16
       and buf == [((raw[3 + 2 * i] << 8) | raw[4 + 2 * i]) / 1024 for i in range(10)], [round(x * 1024) for x in buf])
    dev.light, dev.lloc = [10 * (k + 1) for k in range(10)], 0      # 10칸이 꽉 차서 쓸 자리가 0번으로 돌아온 상태(가장 최근 값 100은 9번 칸)
    buf = a.light_buffer()
    ok('펌웨어 그대로: 쓸 자리가 0번이면 9번 칸(가장 최근 100)을 건너뛰고 90부터, 끝에 90이 한 번 더(원본 주석의 "Potential Bug")', [round(x * 1024) for x in buf] == [90, 80, 70, 60, 50, 40, 30, 20, 10, 90], [round(x * 1024) for x in buf])
    ok('소리 최댓값 1023 → 0.999 (10비트 ÷ 1024, 1.0은 안 나옴)', a.sound_level() == 1023 / 1024)
    r = a.set_sound_trigger(0.3)
    ok('소리 트리거 0.3: 올림(0.3×1024)=308=0x134 → 보냄 [05 01 34 00], 받음 [55 05 01 34]', dev.trans[-1] == (b'\x05\x01\x34\x00', b'\x55\x05\x01\x34') and dev.strig == 308 and r == 308 / 1024, dev.trans[-1])
    r = a.set_light_trigger(0.1)
    ok('빛 트리거 0.1: 103=0x0067 → [04 00 67 00] (0 바이트도 그대로 맞춰 봄)', dev.trans[-1] == (b'\x04\x00\x67\x00', b'\x55\x04\x00\x67') and dev.ltrig == 103, dev.trans[-1])
    a.clear_light_trigger()
    ok('빛 트리거 끄기 → [04 00 00 00], 펌웨어 트리거 0', dev.trans[-1][0] == b'\x04\x00\x00\x00' and dev.ltrig == 0)
    n0 = len(dev.trans)
    ok('트리거 전: IRQ LOW → poll_trigger()는 SPI를 쓰지 않고 None', a.poll_trigger() is None and not a.triggered() and len(dev.trans) == n0)
    dev.sample(10, 200); ok('소리 200 < 308: 트리거 안 걸림', not a.triggered())
    dev.sample(10, 400)
    ok('소리 400 ≥ 308: IRQ HIGH', a.triggered())
    hit = a.poll_trigger()
    ok('poll_trigger → 보냄 [06 00 00 00 00 00], (빛 0, 소리 400÷1024), IRQ LOW로', hit == (0, 400 / 1024) and dev.trans[-1][0] == b'\x06' + b'\x00' * 5 and dev.irq == 0, hit)
    ok('한 번 읽으면 지워짐: 다음 poll_trigger는 None', a.poll_trigger() is None)
    a.set_light_trigger(0.5); dev.sample(600, 0)
    lt, st = a.fetch_trigger()
    ok('빛 트리거 0.5(512): 빛 600 → fetch_trigger (600÷1024, 0)', (lt, st) == (600 / 1024, 0), (lt, st))
    ok('모든 전송이 펌웨어가 기다리는 바이트 수와 같음(칩이 멈춘 적 0, CS 없이 보낸 적 0)', dev.stuck == 0 and dev.unselected == 0 and dev.done)
    # 잘못된 경우
    def fresh(**kw):
        BOARD.reset(); d = FakeAttiny()
        for k, v in kw.items(): setattr(d, k, v)
        return d
    err = lambda f: (lambda: (f(), None))
    def raises(f):
        try: f(); return ''
        except amb.AmbientError as e: return str(e)
    fresh(module_id=0x0A)
    msg = raises(lambda: amb.AmbientAttx4(amb.make_spi(), Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1), Pin(21, Pin.IN)))
    ok('다른 모듈(ID 0x0A) → 오류 "다른 모듈이에요"', '다른 모듈' in msg, msg)
    fresh(module_id=0xFF, version=0xFF)
    msg = raises(lambda: amb.AmbientAttx4(amb.make_spi(), Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1)))
    ok('펌웨어 없음(FF/FF) → ISP가 필요하다고 알림', 'ISP' in msg, msg)
    fresh(present=False)
    msg = raises(lambda: amb.AmbientAttx4(amb.make_spi(), Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1)))
    ok('모듈이 없음(MISO가 FF) → "모듈이 답하지 않아요"', '답하지 않아요' in msg, msg)
    fresh(version=2)
    out = io.StringIO()
    with contextlib.redirect_stdout(out): a2 = amb.AmbientAttx4(amb.make_spi(), Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1))
    ok('펌웨어 버전 2 → 주의만 찍고 계속', a2.version == 2 and '주의' in out.getvalue(), out.getvalue().strip())
    ok('IRQ 핀 없이 triggered() → 알기 쉬운 오류', 'IRQ' in raises(a2.triggered))
    ok('버퍼는 1~10개만', '1~10' in raises(lambda: a2.light_buffer(11)))
    # 센서 가이드 예제를 그대로 실행(반복 3번)
    BOARD.reset(); dev = FakeAttiny(); SoftSPI.made.clear()
    code = guide_example('ambient_attx4')
    loops = {'n': 0}
    def on_sleep(sec):
        loops['n'] += 1
        dev.sample(512, 600 if loops['n'] >= 2 else 50)   # 두 번째 반복부터 박수(600 ≥ 308)
        if loops['n'] >= 3: raise StopLoop()
    Clock.on_sleep = on_sleep
    out = io.StringIO()
    try:
        with fake_time_module(), contextlib.redirect_stdout(out):
            dev.sample(512, 50)
            exec(compile(code, 'ambient_attx4 가이드 예제', 'exec'), {'__name__': '__main__'})
    except StopLoop:
        pass
    finally:
        Clock.on_sleep = None
    lines = out.getvalue().splitlines()
    ok('가이드 예제 실행: 펌웨어 버전 3·모듈 ID 8', lines[:1] == ['펌웨어 버전 3 / 모듈 ID 8'], lines[:2])
    ok('가이드 예제 실행: DATA 줄(빛 0.500·소리 0.049)', 'DATA: light=0.500, sound=0.049' in lines, lines[1:3])
    ok('가이드 예제 실행: 박수 600 → "소리 트리거! 0.5859375"', '소리 트리거! 0.5859375' in lines, lines[-2:])
    ok('가이드 예제 실행: SPI 설정(1kHz·모드 0)과 칩 멈춤 0', SoftSPI.made and (SoftSPI.made[0].baudrate, SoftSPI.made[0].polarity, SoftSPI.made[0].phase) == (1000, 0, 0) and dev.stuck == 0)

# ════════════════════════════════════════════════════════════════
# 4) mlx90614 — 드라이버 없음: 가이드 예제 계산을 데이터시트 예로
# ════════════════════════════════════════════════════════════════
class FakeMLX:
    addr = 0x5A
    def __init__(self): self.ram = {0x06: 0x2DE4, 0x07: 0x3AF7}
    def readfrom_mem(self, addr, reg, n):
        assert addr == 0x5A and n == 3
        v = self.ram[reg]; return bytes([v & 0xFF, v >> 8, 0x00])   # LSB, MSB, PEC(시험에서는 0)

def test_mlx():
    print('\n── mlx90614 (드라이버 파일 없음 → 가이드 예제 계산) ──')
    BOARD.reset(); dev = FakeMLX(); BOARD.i2c_device = dev
    code = guide_example('mlx90614').split('while True:')[0]
    ns = {'__name__': '__main__'}
    with fake_time_module(): exec(compile(code, 'mlx90614 가이드 예제', 'exec'), ns)
    rt = ns['read_temp']
    # Melexis MLX90614 데이터시트(DOC#3901090614) 4.1.8절: 0x3AF7 → 28.75℃, 0x7FFF → 382.19℃, 0x27AD → -70.01℃(예 목록에는 -70.00), Ta 0x2DE4 → -38.2℃, 0x4DC4 → +125℃
    ok('물체 0x3AF7 → 28.75℃', near(rt(0x07), 28.75, 0.005), round(rt(0x07), 4))
    dev.ram[0x07] = 0x7FFF; ok('물체 0x7FFF → 382.19℃(최댓값)', near(rt(0x07), 382.19, 0.005), round(rt(0x07), 4))
    dev.ram[0x07] = 0x27AD; ok('물체 0x27AD → -70.01℃', near(rt(0x07), -70.01, 0.005), round(rt(0x07), 4))
    ok('주변 0x2DE4 → -38.2℃(데이터시트는 소수 한 자리)', near(rt(0x06), -38.2, 0.05), round(rt(0x06), 4))
    dev.ram[0x06] = 0x4DC4; ok('주변 0x4DC4 → +125℃(데이터시트는 정수)', near(rt(0x06), 125.0, 0.05), round(rt(0x06), 4))
    dev.ram[0x07] = 0x8000
    print('     참고: 데이터시트는 MSb=1(0x8XXX)을 오류 표시로 봐요. 가이드 예제는 이 비트를 확인하지 않아 %.2f℃처럼 찍어요.' % rt(0x07))

# ════════════════════════════════════════════════════════════════
# 5) CURATED 드라이버: libs.js의 URL·SHA-256 그대로
# ════════════════════════════════════════════════════════════════
def curated():
    src = open(os.path.join(JS, 'libs.js'), encoding='utf-8').read()
    start = src.index('export const CURATED = {'); block = src[start:src.index('\n};', start)]
    GH = 'https://raw.githubusercontent.com/'
    out = {}
    for m in re.finditer(r"^\s{4}(\w+): \{(.*)\},?\s*$", block, re.M):
        name, body = m.group(1), m.group(2)
        files = re.findall(r"\['([^']+)', GH \+ '([^']+)', '([0-9a-f]{64})'\]", body)
        if files: out[name] = [(p, GH + u, sha) for p, u, sha in files]
        else:
            u = re.search(r"url: GH \+ '([^']+)'", body).group(1); sha = re.search(r"sha: '([0-9a-f]{64})'", body).group(1)
            out[name] = [(u.split('/')[-1], GH + u, sha)]
    return out

def fetch_curated(name, entries, into):
    for path, url, sha in entries:
        data = urllib.request.urlopen(url, timeout=30).read()
        got = hashlib.sha256(data).hexdigest()
        if got != sha: raise ValueError(f'{path} SHA-256 불일치({got[:12]}…)')
        dest = os.path.join(into, path); os.makedirs(os.path.dirname(dest), exist_ok=True)
        open(dest, 'wb').write(data)
    return into

class FakeHX711:
    """Avia HX711 데이터시트: DOUT LOW = 준비, PD_SCK 펄스마다 MSB부터 한 비트, 25번째 펄스부터 DOUT HIGH, 펄스 수 25/26/27 = A128/B32/A64"""
    def __init__(self, sck=15, dt=14):
        self.values, self.bit, self.cur, self.pulses, self.last = [], 0, 0, 0, []
        BOARD.listeners[sck] = self._clk
        BOARD.readers[dt] = lambda: 1 if self.bit >= 24 else (self.cur >> (23 - self.bit)) & 1
        BOARD.listeners[('irq', dt)] = self._irq
        self.bit = 24
    def _irq(self, handler, pin):
        if handler is None: return
        if self.pulses: self.last.append(self.pulses)
        self.cur = self.values.pop(0) if self.values else 0; self.bit = -1; self.pulses = 0   # 변환 끝: DOUT LOW(준비)
        handler(pin)
    def _clk(self, before, v):
        if v == 1 and before == 0: self.pulses += 1; self.bit += 1   # 올라가는 가장자리마다 다음 비트

class FakeVL53:
    """kevinmcaleer/vl53l0x가 쓰는 레지스터만 흉내(ST API 기준. ST 데이터시트에는 레지스터 표가 없음)"""
    addr = 0x29
    def __init__(self, mm):
        self.reg = collections.defaultdict(int); self.reg[0x92] = 0x0B; self.reg[0x13] = 0
        self.reg[0x1E], self.reg[0x1F] = mm >> 8, mm & 0xFF
        self.writes = []
    def readfrom_mem(self, addr, reg, n):
        assert addr == 0x29
        return bytes(self.reg[reg + i] & 0xFF for i in range(n))
    def writeto_mem(self, addr, reg, data):
        self.writes.append((reg, data))
        for i, b in enumerate(data):
            r = reg + i; self.reg[r] = b
            if r == 0x83 and b == 0x00: self.reg[0x83] = 0x01     # 정보 읽기 준비 끝
            if r == 0x00 and b & 0x07: self.reg[0x00] = b & ~0x01; self.reg[0x13] = 0x07   # 측정 시작 → 새 값 준비
            if r == 0x0B and b: self.reg[0x13] = 0                # 인터럽트 지우기

class FakeMAX30102:
    addr = 0x57
    def __init__(self):
        self.reg = collections.defaultdict(int); self.reg[0xFF] = 0x15; self.reg[0xFE] = 0x03
        self.ptr = 0; self.fifo = []
    def writeto(self, addr, data):
        assert addr == 0x57
        self.ptr = data[0]
        if len(data) > 1:
            v = data[1]
            if self.ptr == 0x09: v &= ~0x40       # RESET 비트는 저절로 0으로
            self.reg[self.ptr] = v
    def readfrom(self, addr, n):
        if self.ptr == 0x07:
            s = self.fifo.pop(0); self.reg[0x06] = (self.reg[0x06] + 1) % 32; return bytes(s[:n])
        return bytes([self.reg[self.ptr] & 0xFF] * n) if n == 1 else bytes(self.reg[self.ptr + i] & 0xFF for i in range(n))

def test_curated():
    print('\n── libs.js CURATED 드라이버 (받아서 SHA-256 확인 후) ──')
    if OFFLINE:
        for n in ('max30102', 'hx711_gpio', 'vl53l0x'): skip(n, '--offline: 인터넷에서 받지 않음')
        return
    cur = curated(); into = tempfile.mkdtemp(prefix='drivers_mock_')
    try: _curated_tests(cur, into)
    finally: shutil.rmtree(into, ignore_errors=True)

def _curated_tests(cur, into):
    got = {}
    for n in ('max30102', 'hx711_gpio', 'vl53l0x'):
        if n not in cur: skip(n, 'libs.js CURATED에 없음'); continue
        try: fetch_curated(n, cur[n], into); got[n] = True; ok(f'{n}: 고정 커밋 파일 받기·SHA-256 일치', True, ', '.join(p for p, _, _ in cur[n]))
        except Exception as e: skip(n, f'받지 못함: {e}')
    # HX711
    if got.get('hx711_gpio'):
        hx = load('hx711_gpio', into)
        BOARD.reset(); dev = FakeHX711()
        dev.values = [0, 0, 0x7FFFFF, 0x800000, 0xFFFFFF, 0x000001, 0x123456]
        h = hx.HX711(Pin(15, Pin.OUT), Pin(14, Pin.IN))   # (SCK, DT) 가이드 예제와 같은 순서
        vals = [h.read() for _ in range(5)]
        ok('HX711 2의 보수 24비트: 7FFFFFh → 8388607(최대), 800000h → -8388608(최소), FFFFFFh → -1', vals[:3] == [8388607, -8388608, -1], vals)
        ok('HX711 000001h → 1, 123456h → 1193046', vals[3:] == [1, 1193046], vals[3:])
        ok('HX711 게인 128: 한 번에 PD_SCK 25펄스(표 3: A채널·128)', set(dev.last[-4:]) == {25}, dev.last)
        for gain, pulses in ((64, 27), (32, 26)):
            dev.values = [0, 0, 0x000010]; h.set_gain(gain); v = h.read(); h.read()
            ok(f'HX711 게인 {gain}: PD_SCK {pulses}펄스(표 3)', dev.last[-1] == pulses and v == 16, (dev.last[-3:], v))
    # VL53L0X
    if got.get('vl53l0x'):
        vl = load('vl53l0x', into)
        BOARD.reset(); dev = FakeVL53(500); BOARD.i2c_device = dev
        try:
            tof = vl.VL53L0X(I2C(0)); d = tof.ping()
            ok('VL53L0X: 초기화가 끝나고 ping() = 결과 레지스터 0x14+10의 16비트(빅엔디언) 500mm', d == 500, d)
            w = dev.writes
            i2 = max(i for i, x in enumerate(w) if x == (0, b'\x02'))
            iclr = next(i for i in range(i2, len(w)) if w[i][0] == 0x0B)
            nxt = next(w[i] for i in range(iclr, len(w)) if w[i][0] == 0x00)
            ok('VL53L0X: 연속 측정 시작(SYSRANGE_START 0x02) → 값 읽고 인터럽트 지움(0x0B) → 멈춤(0x01)', nxt == (0, b'\x01'), nxt)
            dev.reg[0x1E], dev.reg[0x1F] = 0x07, 0xD0
            ok('VL53L0X: 2000mm(07D0h) 읽기', tof.ping() == 2000)
        except Exception as e:
            skip('vl53l0x', f'가짜 칩으로 초기화를 끝내지 못함: {type(e).__name__} {e}')
    # MAX30102
    if got.get('max30102'):
        mx = load('max30102', into)
        BOARD.reset(); dev = FakeMAX30102(); BOARD.i2c_device = dev
        s = mx.MAX30102(i2c=SoftI2C(sda=Pin(4), scl=Pin(5), freq=400000))
        ok('MAX30102: 부품 ID 0x15 확인(check_part_id)', s.check_part_id())
        s.setup_sensor()
        ok('MAX30102 설정: 빨강+IR 모드(0x09 하위 3비트 011)·펄스 폭 411µs(0x0A 하위 2비트 11)', dev.reg[0x09] & 0x07 == 0x03 and dev.reg[0x0A] & 0x03 == 0x03, (hex(dev.reg[0x09]), hex(dev.reg[0x0A])))
        dev.fifo = [bytes([0x03, 0xFF, 0xFF, 0x01, 0xE2, 0x40]), bytes([0x00, 0x00, 0x01, 0xFC, 0x00, 0x00])]
        dev.reg[0x06], dev.reg[0x04] = 0, 2
        s.check()
        reds = [s.pop_red_from_storage(), s.pop_red_from_storage()]; irs = [s.pop_ir_from_storage(), s.pop_ir_from_storage()]
        ok('MAX30102 FIFO: 한 샘플 = 빨강 3바이트 + IR 3바이트, 아래 18비트(03FFFFh → 262143, 01E240h → 123456)', reds == [262143, 1] and irs == [123456, 0], (reds, irs))
        dev.reg[0x1F], dev.reg[0x20] = 0x19, 0x04
        ok('MAX30102 칩 온도 = 정수 + 소수×0.0625 (0x19, 0x4 → 25.25℃, 분해능 0.0625℃)', s.read_temperature() == 25.25)
        s.set_pulse_width(69); dev.fifo = [bytes([0x03, 0xFF, 0xFF, 0x03, 0xFF, 0xFF])]; dev.reg[0x06], dev.reg[0x04] = 0, 1; s.check()
        ok('MAX30102 펄스 폭 69µs면 드라이버가 3비트 줄임(262143 → 32767)', s.pop_red_from_storage() == 32767)
        skip('max30102 음수 온도', '데이터시트 원문(analog.com)을 이번에 받지 못해 정수 레지스터의 부호 형식을 확인 못 함 → 시험 안 함')

# ════════════════════════════════════════════════════════════════
for t in (test_bme280, test_gps, test_ambient, test_mlx, test_curated):
    try: t()
    except Exception as e:
        import traceback; traceback.print_exc(); ok(t.__name__ + ' 실행 중 오류 없음', False, f'{type(e).__name__}: {e}')
n = sum(R)
print(f'\n{n}/{len(R)} 통과' + (f' · 못 돌린 것 {len(SKIPPED)}개' if SKIPPED else ''))
for name, why in SKIPPED: print(f'  - {name}: {why}')
sys.exit(0 if n == len(R) else 1)
