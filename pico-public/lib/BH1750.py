# BH1750.py — BH1750 디지털 조도센서 드라이버 (MicroPython, Pico 하드웨어 I2C)
# 시나브로 Pico IDE용 자체 작성본(MIT). BH1750 데이터시트(ROHM)의 명령표 기준.
#
# 사용법:
#   from machine import I2C, Pin
#   from BH1750 import BH1750
#   i2c = I2C(0, sda=Pin(16), scl=Pin(17))
#   s = BH1750(i2c)                       # ADDR 핀 GND/미연결 = 0x23, VCC = 0x5C
#   print(s.luminance(BH1750.CONT_HIRES_1))   # 단위: lx
import time


class BH1750():
    PWR_OFF = 0x00
    PWR_ON = 0x01
    RESET = 0x07

    # 측정 모드 (데이터시트 명령값)
    CONT_HIRES_1 = 0x10   # 연속, 1 lx 분해능, 120ms
    CONT_HIRES_2 = 0x11   # 연속, 0.5 lx 분해능, 120ms
    CONT_LOWRES = 0x13    # 연속, 4 lx 분해능, 16ms
    ONCE_HIRES_1 = 0x20
    ONCE_HIRES_2 = 0x21
    ONCE_LOWRES = 0x23

    def __init__(self, bus, addr=0x23):
        self.bus = bus
        self.addr = addr
        self.mode = None
        self.on()
        self.reset()

    def _cmd(self, c):
        self.bus.writeto(self.addr, bytes([c]))

    def off(self):
        self._cmd(self.PWR_OFF)

    def on(self):
        self._cmd(self.PWR_ON)

    def reset(self):
        self.on()               # 리셋은 전원이 켜진 상태에서만 유효
        self._cmd(self.RESET)

    def set_mode(self, mode):
        self.mode = mode
        self._cmd(mode)

    def luminance(self, mode):
        """lx 단위 조도값을 반환."""
        continuous = mode in (self.CONT_HIRES_1, self.CONT_HIRES_2, self.CONT_LOWRES)
        if not continuous or mode != self.mode:
            self.set_mode(mode)
        # 측정 대기 (저분해능 24ms, 고분해능 180ms 여유)
        time.sleep_ms(24 if mode in (self.CONT_LOWRES, self.ONCE_LOWRES) else 180)
        data = self.bus.readfrom(self.addr, 2)
        lux = ((data[0] << 8) | data[1]) / 1.2
        if mode in (self.CONT_HIRES_2, self.ONCE_HIRES_2):
            lux /= 2
        if not continuous:
            self.mode = None      # 1회 모드는 측정 후 자동으로 파워다운
        return lux
