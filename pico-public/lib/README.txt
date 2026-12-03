Pico IDE 센서 가이드용 MicroPython 라이브러리 (Thonny로 피코에 업로드해 사용)

파일              출처(원본)                                              라이선스
ssd1306.py        micropython/micropython-lib (drivers/display/ssd1306)   MIT
lcd_api.py        T-622/RPI-PICO-I2C-LCD (원작 dhylands)                  MIT
pico_i2c_lcd.py   T-622/RPI-PICO-I2C-LCD                                  MIT
mfrc522.py        danjperron/micropython-mfrc522 (rp2 지원)               MIT
max7219.py        mcauser/micropython-max7219                             MIT
micropyGPS.py     inmcm/micropyGPS                                        MIT
BH1750.py         자체 작성(ROHM 데이터시트 기준). 원 후보 저장소에 라이선스가 없어 재배포 대신 새로 작성  MIT
ds3231.py         pangopi/micropython-DS3231-AT24C32                      MIT
mpu6050.py        adamjezek98/MPU6050-ESP8266-MicroPython의 API 이름을 따라 새로 쓴 판(원 저장소에 라이선스 파일 없음, 2026-12-03 확인)
                  - 원본의 i2c.start()/stop()은 Pico 하드웨어 I2C에 없어 오류 → 표준 I2C 호출로 수정

수집일: 2026-10-11

2026-10-21 추가
bme280_float.py   https://github.com/robert-hh/BME280/tree/a9a708015b149c23cf332f591b8371d217e416c1
                  MIT; 원본 저작권 고지 및 BME280-LICENSE.txt 포함
                  Pico 호환 수정: from micropython import const 명시
2026-11-01 추가
ambient_attx4.py  tessel/ambient-attx4 (index.js·펌웨어, 7619c23) + tessel/attiny-common (lib/index.js, cfe01d3)
                  Copyright 2014 Technical Machine, Inc. MIT 또는 Apache-2.0 중 MIT를 골라 전문을 파일 끝에 넣음
                  JavaScript(Tessel)의 SPI 통신 순서를 MicroPython으로 옮김(펌웨어 새로 쓰기 ISP는 옮기지 않음)
                  실물 모듈로는 확인하지 못함(파일 머리말의 "실물 미확인" 참고)
공식 펌웨어 기본 모듈 onewire/ds18x20은 별도 복사하지 않습니다.
가이드 참고: https://docs.micropython.org/en/latest/rp2/quickref.html
