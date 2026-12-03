# mpu6050.py — MPU6050 가속도/자이로 드라이버 (Raspberry Pi Pico / Pico 2 W 하드웨어 I2C용)
# 참고: adamjezek98/MPU6050-ESP8266-MicroPython(그 저장소에는 라이선스 파일이 없음, 2026-12-03 확인)의 API 이름을 따라 새로 쓴 판. 원본은 ESP8266 소프트웨어 I2C의
# i2c.start()/stop()을 사용해 Pico의 하드웨어 I2C에서 AttributeError가 나므로, 표준
# writeto_mem / readfrom_mem 만 쓰도록 수정했다. API(accel, get_values 키)는 동일하다.
#
# 사용법:
#   from machine import I2C, Pin
#   import mpu6050
#   i2c = I2C(0, sda=Pin(4), scl=Pin(5))
#   mpu = mpu6050.accel(i2c)
#   print(mpu.get_values())   # {'AcX':..,'AcY':..,'AcZ':..,'Tmp':..,'GyX':..,'GyY':..,'GyZ':..}

_PWR_MGMT_1 = 0x6B
_ACCEL_XOUT_H = 0x3B


class accel():
    def __init__(self, i2c, addr=0x68):
        self.iic = i2c
        self.addr = addr
        # 슬립 해제(PWR_MGMT_1 = 0)
        self.iic.writeto_mem(self.addr, _PWR_MGMT_1, bytes([0]))

    def get_raw_values(self):
        return self.iic.readfrom_mem(self.addr, _ACCEL_XOUT_H, 14)

    def get_ints(self):
        return list(self.get_raw_values())

    def bytes_toint(self, firstbyte, secondbyte):
        v = (firstbyte << 8) | secondbyte
        return v - 65536 if v & 0x8000 else v

    def get_values(self):
        r = self.get_raw_values()
        return {
            "AcX": self.bytes_toint(r[0], r[1]),
            "AcY": self.bytes_toint(r[2], r[3]),
            "AcZ": self.bytes_toint(r[4], r[5]),
            "Tmp": self.bytes_toint(r[6], r[7]) / 340.00 + 36.53,   # 섭씨
            "GyX": self.bytes_toint(r[8], r[9]),
            "GyY": self.bytes_toint(r[10], r[11]),
            "GyZ": self.bytes_toint(r[12], r[13]),
        }  # 가속도/자이로는 raw Int16 (-32768 ~ 32767)
