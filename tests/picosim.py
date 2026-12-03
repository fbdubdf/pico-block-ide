# picosim.py — 블록·코드 검증용 가짜 Pico(엄격). CPython으로 MicroPython 코드를 돌리며 하드웨어 동작을 기록한다.
#  python3 picosim.py <code.py> [최대 sleep 횟수]  → JSON {log:[...], out:"...", error:null|"..."}
#  · 실제 rp2 MicroPython API 이름만 제공(없는 함수를 부르면 AttributeError → 블록 버그를 잡는다)
#  · I2C 핀이 그 버스에 맞는지 검사, DHT는 measure() 전이면 0, 1초보다 자주 재면 OSError
#  · time.sleep은 가상 시계를 앞으로 돌리고, 정해진 횟수가 넘으면 실행을 멈춘다(무한 반복 시험용)
import sys, json, types, io, contextlib, math

LOG, CLOCK = [], [0]           # CLOCK: 마이크로초
# 도전 과제 채점용 시나리오(2026-10-19): argv[3]에 JSON 파일 [{"t_ms":1000,"pin":14,"v":0}, {"t_ms":0,"adc":26,"v":65535}, ...]
# 가상 시계가 그 시각을 지나면 입력 핀·ADC 값이 바뀐다. 출력 핀 변화는 PINLOG에 (시각 ms, 핀, 값)으로 남는다.
PINLOG, OUTLOG = [], []
try:
    SCEN = sorted(json.load(open(sys.argv[3], encoding='utf-8')), key=lambda e: e.get('t_ms', 0)) if len(sys.argv) > 3 else []
except (OSError, ValueError):
    SCEN = []
ADCIN = {}
LIMIT = int(sys.argv[2]) if len(sys.argv) > 2 else 6
SLEEPS = [0]
READS = [0]
def poll():
    # sleep 없이 핀·ADC만 계속 읽는 반복(정상 코드)도 끝나게: 읽을 때마다 시계를 조금 돌리고 일정 횟수 뒤 멈춘다
    READS[0] += 1; CLOCK[0] += 50; _apply()
    if READS[0] > 20000: raise Stop('poll limit')
class Stop(Exception): pass
def log(*a): LOG.append(' '.join(str(x) for x in a))
def _apply():
    while SCEN and SCEN[0].get('t_ms', 0) * 1000 <= CLOCK[0]:
        e = SCEN.pop(0)
        if 'pin' in e:
            INPUTS[e['pin']] = 1 if e['v'] else 0
            for h in IRQS.get(e['pin'], []): h()
        elif 'adc' in e: ADCIN[e['adc']] = int(e['v'])
def adv(us):
    CLOCK[0] += int(us)
    _apply()
    if CLOCK[0] > 120_000_000: raise Stop('virtual time limit')
IRQS = {}

t = types.ModuleType('time')
def _sleep(s):
    SLEEPS[0] += 1; log('sleep', round(float(s), 4)); adv(float(s) * 1e6)
    if SLEEPS[0] >= LIMIT: raise Stop('sleep limit')
t.sleep = _sleep
t.sleep_ms = lambda ms: _sleep(ms / 1000)
t.sleep_us = lambda us: adv(us)
t.ticks_ms = lambda: CLOCK[0] // 1000
t.ticks_us = lambda: CLOCK[0]
t.ticks_diff = lambda a, b: a - b
t.ticks_add = lambda a, b: a + b
t.time = lambda: CLOCK[0] / 1e6
t.localtime = lambda *a: (2026, 10, 12, 9, 0, 0, 0, 285)
t.gmtime = t.localtime
t.mktime = lambda tup: 1791000000
t.time_ns = lambda: CLOCK[0] * 1000
t.ticks_cpu = lambda: CLOCK[0]
sys.modules['time'] = sys.modules['utime'] = t

m = types.ModuleType('machine')
PINS = {}
class Pin:
    OUT, IN, OPEN_DRAIN = 1, 0, 2
    PULL_UP, PULL_DOWN = 1, 2
    IRQ_RISING, IRQ_FALLING = 1, 2
    def __init__(s, id, mode=-1, pull=None, value=None):
        if id != 'LED' and not (isinstance(id, int) and 0 <= id <= 29): raise ValueError('invalid pin %r' % (id,))
        s.id, s.mode, s.pull = id, mode, pull
        s.v = PINS.get(id, 0) if value is None else value
        if mode == Pin.IN and pull == Pin.PULL_UP: s.v = 1
        PINS[id] = s.v
    def _set(s, v):
        v = 1 if v else 0; s.v = v; PINS[s.id] = v; log('pin', s.id, v); PINLOG.append((CLOCK[0] // 1000, s.id, v))
    def value(s, v=None):
        if v is None:
            poll()
            if s.mode == Pin.IN: return INPUTS.get(s.id, s.v)
            return s.v
        s._set(v)
    def __call__(s, v=None): return s.value(v)
    def on(s): s._set(1)
    def off(s): s._set(0)
    def high(s): s._set(1)
    def low(s): s._set(0)
    def toggle(s): s._set(1 - s.v)
    def irq(s, handler=None, trigger=None):
        log('irq', s.id)
        if handler:
            last = [INPUTS.get(s.id, s.v)]
            def fire(pin=s, h=handler, trig=trigger):
                now = INPUTS.get(pin.id, pin.v)
                if now != last[0] and (trig is None or (trig & Pin.IRQ_FALLING and now == 0) or (trig & Pin.IRQ_RISING and now == 1)): h(pin)
                last[0] = now
            IRQS.setdefault(s.id, []).append(fire)
INPUTS = {}
m.Pin = Pin
class ADC:
    CORE_TEMP = 4
    def __init__(s, src):
        pid = src.id if isinstance(src, Pin) else src
        if pid in (0, 1, 2, 3, 4): pid = {0: 26, 1: 27, 2: 28, 3: 29, 4: 'T'}[pid]
        if pid not in (26, 27, 28, 29, 'T'): raise ValueError('ADC only on GP26-29, got %r' % (pid,))
        s.pid, s.n = pid, 0
    def read_u16(s):
        poll()
        if s.pid == 'T':
            v = int((0.706 - (24.0 - 27) * 0.001721) / 3.3 * 65535); log('adc', 'T', v); return v
        s.n += 1
        if s.pid in ADCIN: v = ADCIN[s.pid]; log('adc', s.pid, v); return v
        v = int(32768 + 20000 * math.sin(s.n / 2 + (s.pid if isinstance(s.pid, int) else 0)))
        log('adc', s.pid, v); return v
m.ADC = ADC
class PWM:
    def __init__(s, pin, freq=None, duty_u16=None): s.pin = pin.id; s.f = freq or 0; s.d = duty_u16 or 0
    def freq(s, f=None):
        if f is None: return s.f
        s.f = int(f); log('pwm', s.pin, 'freq', s.f)
    def duty_u16(s, d=None):
        if d is None: return s.d
        if not 0 <= int(d) <= 65535: raise ValueError('duty out of range')
        s.d = int(d); log('pwm', s.pin, 'duty', s.d); PINLOG.append((CLOCK[0] // 1000, 'pwm%s' % s.pin, s.d))
    def deinit(s): log('pwm', s.pin, 'off')
m.PWM = PWM
I2C_OK = {0: ({0, 4, 8, 12, 16, 20}, {1, 5, 9, 13, 17, 21}), 1: ({2, 6, 10, 14, 18, 26}, {3, 7, 11, 15, 19, 27})}
class I2C:
    def __init__(s, id, scl=None, sda=None, freq=400000):
        sd, sc = (sda.id if isinstance(sda, Pin) else sda), (scl.id if isinstance(scl, Pin) else scl)
        if id not in I2C_OK or sd not in I2C_OK[id][0] or sc not in I2C_OK[id][1]: raise ValueError('bad I2C%s pins sda=%s scl=%s' % (id, sd, sc))
        s.id = id; log('i2c', id, sd, sc)
    def scan(s): return [0x3C, 0x68]
    def writeto(s, addr, buf, stop=True): return len(buf)
    def writeto_mem(s, addr, reg, buf): return None
    def readfrom_mem(s, addr, reg, n):
        CLOCK[0] += 1000
        k = CLOCK[0] // 1000
        vals = [int(4000 * math.sin(k / 7 + i)) for i in range(7)]
        vals[3] = int((24.5 - 36.53) * 340)           # 온도 24.5℃
        out = b''.join(((v & 0xFFFF) >> 8).to_bytes(1, 'big') + (v & 0xFF).to_bytes(1, 'big') for v in vals)
        return out[:n]
    def readfrom(s, addr, n): return bytes(n)
    def readfrom_into(s, addr, buf): pass
    def writeto_then_readfrom(s, *a): pass
    def readfrom_mem_into(s, addr, reg, buf):
        d = s.readfrom_mem(addr, reg, len(buf))
        for i in range(len(buf)): buf[i] = d[i]
    def writevto(s, addr, vec, stop=True): return None
m.I2C = m.SoftI2C = I2C
class SPI:
    MSB = 0
    def __init__(s, *a, **k): pass
    def init(s, *a, **k): pass
    def write(s, b): pass
    def read(s, n, w=0): return bytes(n)
    def readinto(s, b, w=0): pass
    def write_readinto(s, a, b):
        for i in range(len(b)): b[i] = 0
m.SPI = SPI
class UART:
    def __init__(s, id, baudrate=9600, tx=None, rx=None, **k): s.id = id
    def write(s, b): log('uart', s.id, b.decode() if isinstance(b, bytes) else b); return len(b)
    def any(s): return 0
    def read(s, n=None): return None
    def readline(s): return None
m.UART = UART
class Timer:
    PERIODIC, ONE_SHOT = 1, 0
    def __init__(s, id=-1, **k):
        s.cb = None
        if k: s.init(**k)
    def init(s, mode=1, period=1000, freq=None, callback=None):
        s.cb = callback; log('timer', 'period' if freq is None else 'freq', period if freq is None else freq)
        if callback:
            for _ in range(3): adv((period if freq is None else 1e3 / freq) * 1000); callback(s)
    def deinit(s): s.cb = None
m.Timer = Timer
class WDT:
    def __init__(s, id=0, timeout=5000): pass
    def feed(s): pass
m.WDT = WDT
class RTC:
    def datetime(s, t=None): return (2026, 10, 16, 4, 9, 0, 0, 0)
m.RTC = RTC
m.lightsleep = lambda ms=0: _sleep(ms / 1000)
m.deepsleep = lambda ms=0: (_ for _ in ()).throw(Stop('deepsleep'))
m.idle = lambda: None
m.disable_irq = lambda: 0
m.enable_irq = lambda s=0: None
m.bootloader = lambda: (_ for _ in ()).throw(Stop('bootloader'))
class SoftSPI(SPI): pass
m.SoftSPI = SoftSPI
def time_pulse_us(pin, level, timeout_us=1000000):
    adv(600); return 583                                 # 약 10cm
m.time_pulse_us = time_pulse_us
m.freq = lambda f=None: 150_000_000
Pin.ALT, Pin.IRQ_LOW_LEVEL, Pin.IRQ_HIGH_LEVEL = 3, 4, 8
m.Signal = lambda pin, invert=False: pin
m.reset = lambda: (_ for _ in ()).throw(Stop('reset'))
m.unique_id = lambda: b'\x01\x02\x03\x04\x05\x06\x07\x08'
sys.modules['machine'] = m

d = types.ModuleType('dht')
class _DHT:
    T, H, GAP = 24.0, 55.0, 1000
    def __init__(s, pin):
        if not isinstance(pin, Pin): raise TypeError('DHT needs Pin')
        s.pin, s.t, s.h, s.last = pin.id, 0, 0, None
    def measure(s):
        now = CLOCK[0] // 1000
        if s.last is not None and now - s.last < s.GAP: raise OSError(110, 'ETIMEDOUT (measured too often)')
        s.last = now; s.t, s.h = s.T + (now // 1000) % 3, s.H; log('dht', s.pin, 'measure')
    def temperature(s): return s.t
    def humidity(s): return s.h
class DHT11(_DHT): pass
class DHT22(_DHT): GAP = 2000
d.DHT11, d.DHT22 = DHT11, DHT22
sys.modules['dht'] = d

np = types.ModuleType('neopixel')
class NeoPixel:
    def __init__(s, pin, n, bpp=3): s.pin, s.buf = pin.id, [(0, 0, 0)] * n
    def __setitem__(s, i, v): s.buf[i] = tuple(v)
    def __getitem__(s, i): return s.buf[i]
    def __len__(s): return len(s.buf)
    def fill(s, v): s.buf = [tuple(v)] * len(s.buf)
    def write(s): log('neopixel', s.pin, s.buf[:3])
np.NeoPixel = NeoPixel
sys.modules['neopixel'] = np

fb = types.ModuleType('framebuf')
fb.MONO_VLSB = fb.MONO_HLSB = fb.MONO_HMSB = 0
class FrameBuffer:
    def __init__(s, buf, w, h, fmt, *a): s.w, s.h = w, h
    def fill(s, c): log('oled', 'fill', c)
    def text(s, txt, x, y, c=1): log('oled', 'text', txt, x, y)
    def pixel(s, *a): pass
    def hline(s, *a): pass
    def vline(s, *a): pass
    def line(s, *a): pass
    def rect(s, *a): pass
    def fill_rect(s, *a): pass
    def scroll(s, *a): pass
    def blit(s, *a): pass
fb.FrameBuffer = FrameBuffer
sys.modules['framebuf'] = fb
mp = types.ModuleType('micropython'); mp.const = lambda x: x; mp.alloc_emergency_exception_buf = lambda n: None
mp.schedule = lambda f, a: f(a); mp.mem_info = lambda *a: None; sys.modules['micropython'] = mp
rp2 = types.ModuleType('rp2'); rp2.bootsel_button = lambda: 0; sys.modules['rp2'] = rp2
import gc as _gc; _gc.mem_free = lambda: 400000; _gc.mem_alloc = lambda: 100000
import os as _os
sys.modules['uos'] = _os
_os.uname = lambda: ('rp2', 'rp2', '1.24.0', 'v1.24.0', 'Raspberry Pi Pico 2 W with RP2350')

sys.path.insert(0, _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), '..', 'pico-public', 'lib'))
code = open(sys.argv[1], encoding='utf-8').read()
# 센서 응답을 시간 제한 없이 기다리는 바쁜 대기(while 핀.value() == x: pass)를 찾는다 → 실제 Pico에서 센서가 없으면 영원히 멈춤
import ast as _ast
def _busy_wait(tree):
    for n in _ast.walk(tree):
        if isinstance(n, _ast.While) and all(isinstance(b, _ast.Pass) for b in n.body):
            src = _ast.unparse(n.test)
            if '.value()' in src and not any(k in src for k in ('ticks', 'time', 'timeout', 'count', '<', '>')):
                return src
    return None
try:
    _bw = _busy_wait(_ast.parse(code))
except SyntaxError:
    _bw = None
# Pin(14, Pin.PULL_UP)처럼 모드(Pin.IN)를 빼먹으면 MicroPython에서 PULL_UP 값(1)이 Pin.OUT으로 읽혀 핀이 '출력'이 된다
import re as _re
_mm = _re.search(r"Pin\(\s*[^,()]+,\s*(?:machine\.)?Pin\.PULL_(?:UP|DOWN)\s*\)", code)
if _mm and not _bw:
    print(json.dumps({'log': [], 'out': '', 'error': f'PinMode: "{_mm.group(0)}" 에 입력 모드가 빠졌습니다. Pin(번호, Pin.IN, Pin.PULL_UP)처럼 Pin.IN을 넣으세요(지금은 PULL_UP 값이 Pin.OUT으로 읽혀 출력 핀이 됩니다).'}, ensure_ascii=False)); sys.exit(0)
if _bw:
    print(json.dumps({'log': [], 'out': '', 'error': f'BusyWait: "while {_bw}: pass" 는 센서가 응답하지 않으면 영원히 멈춥니다. time_pulse_us(핀, 1, 30000) 또는 ticks_us 시간 제한을 쓰세요.'}, ensure_ascii=False)); sys.exit(0)
out, err = io.StringIO(), None
try:
    with contextlib.redirect_stdout(out):
        exec(compile(code, 'main.py', 'exec'), {'__name__': '__main__'})
except Stop as e:
    err = None
except Exception as e:
    err = '%s: %s' % (type(e).__name__, e)
o = out.getvalue()
if len(o) > 6000: o = o[:3000] + '\n…\n' + o[-1000:]
print(json.dumps({'log': LOG[:400], 'out': o, 'error': err, 'pins': PINLOG[:3000], 'ms': CLOCK[0] // 1000}, ensure_ascii=False))
