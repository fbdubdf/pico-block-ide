# ambient_attx4.py - Tessel Ambient 모듈(조도·소리 트리거, ATtiny44 펌웨어)을
# Raspberry Pi Pico(MicroPython)에서 SPI로 쓰는 드라이버. 시나브로 PICO 2026-11-01
#
# 이 파일은 아래 원본의 SPI 통신 순서(명령 바이트, 응답 형식, 트리거, IRQ)를 MicroPython으로 옮긴 것이에요.
#   - tessel/ambient-attx4: index.js, firmware/src/ambient-attx4.c, firmware/include/ambient-attx4.h
#     (GitHub master 7619c23, 2017-07-04, npm 0.2.11) Copyright 2014 Technical Machine, Inc.
#     원본 라이선스는 "MIT 또는 Apache-2.0 중 고르기"라서 이 파일은 MIT 조건으로 배포해요(맨 아래 전문).
#   - tessel/attiny-common: lib/index.js (0.1.0 ba2fa56 ~ 0.1.1 cfe01d3, 두 판의 SPI 설정은 같음)
#     Technical Machine, Inc., package.json 라이선스 MIT
#     -> SPI 1kHz, CS 지연 30us, 전송 사이 1ms, G1=CS, G2=RST, G3=IRQ, 펌웨어 버전·모듈 ID 확인 순서
#   - tessel/avr-usi-spi spi_via_usi_driver.c (77ce496): 펌웨어가 spiX_initslave(0) = SPI 모드 0 슬레이브
#   - tessel/attiny-firmware-common (6133a73): 모듈 ID = EEPROM 0번지, 펌웨어 버전 = EEPROM 1번지
#   - tessel/hardware (c6c488d): modules-overview.md "Ambient"(TM-08-03, 10mA),
#     tessel-hardware-overview.md "Module ports"(10핀: 1 GND, 2 3V3, 3 SCL, 4 SDA, 5 SCK, 6 MISO, 7 MOSI, 8 G1, 9 G2, 10 G3)
#
# 옮기지 않은 것: 펌웨어를 새로 써 넣는 ISP 기능(attiny-isp.js, 펌웨어 hex 파일).
#   원본은 모듈 ID·펌웨어 버전이 다르면 ISP로 펌웨어를 다시 써요. 이 드라이버는 알려 주기만 해요.
#
# 실물 미확인: 실제 Ambient 모듈과 피코로 시험하지 못했어요. 원본 JS·펌웨어 C 소스를 읽고 옮겼고,
#   펌웨어를 흉내 낸 가짜 SPI로 바이트 순서만 확인했어요(tests/drivers_mock.py).
#   특히 아래는 실물로 확인해야 해요.
#   1) 모듈 기판에서 G1·G2·G3가 정말 CS·RST·IRQ인지(원본 드라이버의 digital[0~2] 배정을 따름. 회로도 PDF 링크가 끊겨 못 봄)
#   2) SoftSPI 1kHz로 펌웨어가 바이트를 놓치지 않는지(원본은 Tessel 하드웨어 SPI 1kHz)
#   3) 원본 공통 코드(attiny-common)의 옛 판은 CS 지연 500us였어요(커밋 b60cb18 전). 응답이 깨지면 cs_delay_us=500으로 시험해 보기
#   4) 빛·소리 값과 실제 밝기·소리 크기의 관계(빛은 로그처럼 늘어난다고 원본 README에 적혀 있음)
#
# 통신 요약(펌웨어 ambient-attx4.c를 따라 확인)
#   - SPI 모드 0(CPOL 0, CPHA 0), MSB 먼저, 1kHz. CS(G1)를 LOW로 내리면 펌웨어 INT0 인터럽트가 응답을 시작해요.
#   - 응답 첫 바이트는 언제나 0x55, 두 번째는 보낸 명령을 되돌려 줘요.
#     명령 0x00 ACK            보냄 [00 00 00]                  받음 [55 00 33]
#     명령 0x01 펌웨어 버전     보냄 [01 00 00]                  받음 [55 01 버전]       (원본 기대값 0x03)
#     명령 0x08 모듈 ID         보냄 [08 00 00]                  받음 [55 08 ID]         (Ambient = 0x08)
#     명령 0x07 CRC            보냄 [07 00 00 00]               받음 [55 07 상위 하위]   (원본 기대값 0x1EB5)
#     명령 0x02 빛 / 0x03 소리  보냄 [명령 n 00, 00 x 2n, 16]     받음 [55 명령 n, (상위 하위) x n, 16]
#                              값은 10비트(0~1023), 가장 최근 값부터. 1024로 나눠 0.0~1.0(원본과 같음)
#     명령 0x04 빛 / 0x05 소리 트리거 설정
#                              보냄 [명령 상위 하위 00]          받음 [55 명령 상위 하위]  트리거 = 올림(값 x 1024), 0이면 끔
#     명령 0x06 트리거 값 읽기  보냄 [06 00 00 00 00 00]         받음 [55 06 빛상위 빛하위 소리상위 소리하위]
#                              읽으면 펌웨어가 기억한 값을 0으로 지우고 IRQ를 LOW로 내려요.
#   - IRQ(G3): 펌웨어가 ADC로 읽은 값이 트리거 이상이면 HIGH로 올려요(트리거 값 읽기 전까지 HIGH).
#     ATtiny가 HIGH·LOW를 직접 내보내서 풀업·풀다운이 필요 없어요. Pico 2 W(RP2350)는 내부 풀다운 오류(E9)가 있으니 PULL_DOWN은 켜지 마세요.
#   - 보내는 바이트 수가 펌웨어가 기대하는 수보다 적으면 ATtiny가 다음 클록을 기다리며 멈춰요. 그럴 때는 reset()으로 다시 시작해요.
#   - 피코 하드웨어 SPI는 약 2kHz보다 느리게 못 해요(pico-sdk spi_set_baudrate: 분주 254 x 256이 끝).
#     그래서 1kHz는 machine.SoftSPI로 만들어요. make_spi()가 그렇게 만들어 줘요.
#
# 원본 JS와 이름 맞대기
#   getLightLevel -> light_level, getSoundLevel -> sound_level, getLightBuffer -> light_buffer,
#   getSoundBuffer -> sound_buffer, setLightTrigger -> set_light_trigger, setSoundTrigger -> set_sound_trigger,
#   clearLightTrigger -> clear_light_trigger, clearSoundTrigger -> clear_sound_trigger,
#   'light-trigger'·'sound-trigger' 사건 -> poll_trigger()가 돌려주는 (빛, 소리)
#   IRQ는 트리거 값을 읽기 전까지 HIGH로 남아서, 반복문에서 poll_trigger()로 봐도 놓치지 않아요.
#   Pin.irq 처리 함수 안에서 SPI를 쓰면 반복문의 전송과 겹칠 수 있어 권하지 않아요.
#
# 옮긴 이: 시나브로 PICO(2026), 원본과 같은 MIT 조건.

from micropython import const
import time

PACKET_CONF = const(0x55)        # 펌웨어 ALIVE_CODE: 응답 첫 바이트
ACK_CONF = const(0x33)           # ACK_CODE
STOP_CONF = const(0x16)          # 버퍼 읽기 끝(STOP_CMD / FIN_CONF)

ACK_CMD = const(0x00)
FIRMWARE_CMD = const(0x01)
LIGHT_CMD = const(0x02)
SOUND_CMD = const(0x03)
LIGHT_TRIGGER_CMD = const(0x04)
SOUND_TRIGGER_CMD = const(0x05)
FETCH_TRIGGER_CMD = const(0x06)
CRC_CMD = const(0x07)
MODULE_ID_CMD = const(0x08)

MODULE_ID = const(0x08)          # Ambient 모듈 ID
FIRMWARE_VERSION = const(0x03)   # 원본 드라이버가 기대하는 펌웨어 버전
FIRMWARE_CRC = const(0x1EB5)     # 원본 드라이버가 기대하는 펌웨어 CRC(ISP로 새로 쓴 뒤에만 확인함)
TINY44_SIGNATURE = const(0x9207) # ISP로 읽는 칩 서명(이 드라이버는 ISP를 하지 않아 쓰지 않음)

MAX_VALUE = 1024                 # 원본 MAX_AMBIENT_VALUE: 10비트 값을 이것으로 나눔
BUF_SIZE = 10                    # 펌웨어 버퍼 칸 수(빛·소리 각각)
SPI_BAUDRATE = 1000              # attiny-common defaultSPISettings.clockSpeed
CS_DELAY_US = 30                 # attiny-common chipSelectDelayUs
GAP_MS = 1                       # attiny-common GESTATION_PERIOD: 전송 사이 쉬는 시간
REBOOT_MS = 100                  # ambient-attx4 REBOOT_TIME: 리셋 뒤 기다리는 시간


class AmbientError(OSError):
    pass


def make_spi(sck=18, mosi=19, miso=16, baudrate=SPI_BAUDRATE):
    """원본 설정(SPI 모드 0, MSB 먼저, 1kHz)의 SoftSPI를 만들어요. 기본 핀은 Pico SPI0 자리(GP18·GP19·GP16)."""
    from machine import Pin, SoftSPI
    return SoftSPI(baudrate=baudrate, polarity=0, phase=0, sck=Pin(sck), mosi=Pin(mosi), miso=Pin(miso))


def _need(cond, text):
    if not cond:
        raise AmbientError(text)


class AmbientAttx4:
    """Tessel Ambient(Attx4) 모듈.

    spi: SoftSPI 또는 SPI(모드 0, 1kHz 권장) / cs: G1 출력 Pin / rst: G2 출력 Pin(없으면 None)
    irq: G3 입력 Pin(없으면 None) / check=True면 처음에 리셋하고 펌웨어 버전·모듈 ID를 확인해요.
    """

    def __init__(self, spi, cs, rst=None, irq=None, cs_delay_us=CS_DELAY_US, check=True):
        self.spi = spi
        self.cs = cs
        self.rst = rst
        self.irq = irq
        self.cs_delay_us = cs_delay_us
        self.light_trigger = 0       # 펌웨어에 보낸 트리거 값(0~1024 정수, 0 = 끔)
        self.sound_trigger = 0
        self.version = None
        self.cs.value(1)             # 평소에는 칩 선택 HIGH(원본 chipSelect.output(true))
        if self.rst is not None:
            self.rst.value(1)        # LOW면 ATtiny가 멈춰 있어요(원본 reset.output(true))
        if check:
            self.begin()

    # ── 기본 전송 ──
    def transfer(self, data):
        """CS를 내리고 data를 보내며 같은 길이를 받아요(SPI는 보내는 동안 받음)."""
        tx = bytes(data)
        rx = bytearray(len(tx))
        self.cs.value(0)
        time.sleep_us(self.cs_delay_us)
        try:
            self.spi.write_readinto(tx, rx)
        finally:
            self.cs.value(1)
        time.sleep_ms(GAP_MS)        # 원본: 다음 전송까지 1ms(ADC가 새 값을 읽을 시간)
        return rx

    @staticmethod
    def _valid(resp, expected):
        """원본 _validateResponse: None 칸은 건너뛰고 나머지 바이트가 같은지."""
        if len(resp) < len(expected):
            return False
        for i, e in enumerate(expected):
            if e is not None and resp[i] != e:
                return False
        return True

    def _info(self, cmd):
        r = self.transfer((cmd, 0, 0))
        _need(self._valid(r, (PACKET_CONF, cmd)),
              '모듈이 답하지 않아요(받은 값 %s). 3V3·GND·SCK·MISO·MOSI·CS 배선을 확인하세요.' % _hex(r))
        return r[2]

    # ── 모듈 정보 ──
    def reset(self):
        """RST(G2)를 잠깐 LOW로 내려 ATtiny를 다시 시작하고 100ms 기다려요. 트리거 설정도 지워져요."""
        if self.rst is None:
            return False
        self.rst.value(0)
        time.sleep_ms(1)             # 원본은 low() 바로 뒤 high(). 펄스 길이는 넉넉하게 1ms로(실물 미확인)
        self.rst.value(1)
        time.sleep_ms(REBOOT_MS)
        self.light_trigger = 0
        self.sound_trigger = 0
        return True

    def ack(self):
        """펌웨어 C 코드의 ACK 명령(원본 JS는 쓰지 않음). 통신이 되면 True."""
        r = self.transfer((ACK_CMD, 0, 0))
        return self._valid(r, (PACKET_CONF, ACK_CMD, ACK_CONF))

    def firmware_version(self):
        return self._info(FIRMWARE_CMD)

    def module_id(self):
        return self._info(MODULE_ID_CMD)

    def crc(self):
        r = self.transfer((CRC_CMD, 0, 0, 0))
        _need(self._valid(r, (PACKET_CONF, CRC_CMD)), 'CRC 응답이 이상해요(받은 값 %s).' % _hex(r))
        return (r[2] << 8) | r[3]

    def begin(self):
        """원본 initialize: 리셋 -> 펌웨어 버전 -> 모듈 ID 확인. (버전, ID)를 돌려줘요."""
        self.reset()
        version = self.firmware_version()
        mid = self.module_id()
        if (version == 0xFF and mid == 0xFF) or mid in (0x00, 0xFF):
            raise AmbientError('모듈 ID를 읽지 못했어요(버전 0x%02X, ID 0x%02X). 펌웨어가 오래됐거나 비어 있으면 '
                               '원본 Tessel 드라이버는 ISP로 새로 써 넣는데, 이 드라이버는 그 기능이 없어요.' % (version, mid))
        if mid != MODULE_ID:
            raise AmbientError('다른 모듈이에요: 모듈 ID 0x%02X (Ambient는 0x08).' % mid)
        if version != FIRMWARE_VERSION:
            print('주의: 펌웨어 버전 %d(이 드라이버는 원본 기준 버전 3). 값이 이상하면 펌웨어 버전부터 확인하세요.' % version)
        self.version = version
        return version, mid

    # ── 빛·소리 값 ──
    def _read(self, cmd, n):
        _need(1 <= n <= BUF_SIZE, '한 번에 1~10개만 읽을 수 있어요(펌웨어 버퍼 10칸).')
        packet = bytearray(3 + 2 * n + 1)
        packet[0] = cmd
        packet[1] = n                # 16비트 값 개수(원본 readLen / 2)
        packet[-1] = STOP_CONF       # 마지막 바이트 0x16
        r = self.transfer(packet)
        _need(self._valid(r, (PACKET_CONF, cmd, n)) and r[-1] == STOP_CONF,
              '빛·소리 응답이 이상해요(받은 값 %s). 계속 이러면 reset()을 해 보세요.' % _hex(r))
        # 원본 펌웨어 주석: 버퍼를 거꾸로 읽을 때 한 칸 어긋날 수 있다고 적혀 있음(값 사이 간격이 아주 짧아 실험 영향은 작다고 봄, 실물 미확인)
        return [((r[3 + 2 * i] << 8) | r[4 + 2 * i]) / MAX_VALUE for i in range(n)]

    def light_level(self):
        """빛 크기 0.0~1.0(1024로 나눈 값). 밝을수록 커요."""
        return self._read(LIGHT_CMD, 1)[0]

    def sound_level(self):
        """소리 크기 0.0~1.0(반파 정류한 마이크 신호, 1024로 나눈 값)."""
        return self._read(SOUND_CMD, 1)[0]

    def light_buffer(self, n=BUF_SIZE):
        """최근 빛 값 n개(가장 최근 것부터)."""
        return self._read(LIGHT_CMD, n)

    def sound_buffer(self, n=BUF_SIZE):
        """최근 소리 값 n개(가장 최근 것부터)."""
        return self._read(SOUND_CMD, n)

    # ── 트리거 ──
    def _set_trigger(self, cmd, level):
        v = int(level * MAX_VALUE)
        if v < level * MAX_VALUE:
            v += 1                   # 원본 Math.ceil
        v = max(0, min(MAX_VALUE, v))
        hi, lo = (v >> 8) & 0xFF, v & 0xFF
        r = self.transfer((cmd, hi, lo, 0))
        _need(self._valid(r, (PACKET_CONF, cmd, hi, lo)), '트리거 설정 응답이 이상해요(받은 값 %s).' % _hex(r))
        if cmd == LIGHT_TRIGGER_CMD:
            self.light_trigger = v
        else:
            self.sound_trigger = v
        return v / MAX_VALUE

    def set_light_trigger(self, level):
        """빛이 level(0.0~1.0) 이상이면 IRQ를 올려요. 실제로 쓴 값(1/1024 단위로 올림)을 돌려줘요."""
        return self._set_trigger(LIGHT_TRIGGER_CMD, level)

    def set_sound_trigger(self, level):
        """소리가 level(0.0~1.0) 이상이면 IRQ를 올려요."""
        return self._set_trigger(SOUND_TRIGGER_CMD, level)

    def clear_light_trigger(self):
        return self._set_trigger(LIGHT_TRIGGER_CMD, 0)

    def clear_sound_trigger(self):
        return self._set_trigger(SOUND_TRIGGER_CMD, 0)

    def fetch_trigger(self):
        """펌웨어가 기억한 트리거 순간의 (빛, 소리) 값을 읽어요. 읽으면 펌웨어가 0으로 지우고 IRQ를 LOW로 내려요."""
        r = self.transfer((FETCH_TRIGGER_CMD, 0, 0, 0, 0, 0))
        _need(self._valid(r, (PACKET_CONF, FETCH_TRIGGER_CMD)), '트리거 값 응답이 이상해요(받은 값 %s).' % _hex(r))
        return ((r[2] << 8) | r[3]) / MAX_VALUE, ((r[4] << 8) | r[5]) / MAX_VALUE

    def triggered(self):
        """IRQ(G3)가 HIGH인지(트리거가 걸려 있는지)."""
        _need(self.irq is not None, 'IRQ 핀(G3)을 연결하지 않았어요. fetch_trigger()로 직접 확인하세요.')
        return self.irq.value() == 1

    def poll_trigger(self):
        """트리거가 걸렸으면 (빛, 소리)를, 아니면 None을 돌려줘요.
        원본처럼 트리거를 켠 쪽 값만 0이 아니면 알려 줘요. IRQ 핀이 있으면 LOW일 때는 SPI를 쓰지 않아요."""
        if self.irq is not None and self.irq.value() != 1:
            return None
        light, sound = self.fetch_trigger()
        hit_l = light if (light and self.light_trigger) else 0
        hit_s = sound if (sound and self.sound_trigger) else 0
        if not hit_l and not hit_s:
            return None
        return hit_l, hit_s


def _hex(b):
    return ' '.join('%02X' % x for x in b)


# ── 원본 LICENSE-MIT 전문(tessel/ambient-attx4) ──
# Copyright (c) 2013-2014 Technical Machine, Inc
#
# Permission is hereby granted, free of charge, to any
# person obtaining a copy of this software and associated
# documentation files (the "Software"), to deal in the
# Software without restriction, including without
# limitation the rights to use, copy, modify, merge,
# publish, distribute, sublicense, and/or sell copies of
# the Software, and to permit persons to whom the Software
# is furnished to do so, subject to the following
# conditions:
#
# The above copyright notice and this permission notice
# shall be included in all copies or substantial portions
# of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
# ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
# TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
# PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
# SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
# CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
# OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
# IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
# DEALINGS IN THE SOFTWARE.
