# THIRD_PARTY_NOTICES

이 저장소에는 다른 사람이 만든 코드가 들어 있습니다. 각 부분은 아래 라이선스를 따릅니다. 이 저장소의 나머지 코드는 MIT(`LICENSE`)입니다.

## 한눈에 보기

| 파일 | 출처 | 라이선스 | 고지 위치 |
|---|---|---|---|
| `pico-public/vendor/blockly.min.js`, `blockly-python.js` | Google Blockly | Apache-2.0 | 이 문서(아래 링크) |
| `pico-public/vendor/codemirror*.js`, `codemirror.min.css`, `show-hint.min.css`, `cm-theme-material-darker.min.css` | CodeMirror 5.65.15 (Marijn Haverbeke and others) | MIT | 이 문서 |
| `pico-public/vendor/chart.umd.min.js` | Chart.js 4.4.1 (Chart.js Contributors) | MIT | 파일 머리말 |
| `pico-public/lib/ssd1306.py` | micropython-lib | MIT | 파일 머리말 + 이 문서 |
| `pico-public/lib/lcd_api.py` | dhylands/python_lcd | MIT | 파일 머리말 + 이 문서 |
| `pico-public/lib/pico_i2c_lcd.py` | T-622/RPI-PICO-I2C-LCD | MIT | 파일 머리말 + 이 문서 |
| `pico-public/lib/mfrc522.py` | danjperron/micropython-mfrc522 | MIT | 파일 머리말 + 이 문서 |
| `pico-public/lib/max7219.py` | mcauser/micropython-max7219 | MIT | 파일 머리말(전문) |
| `pico-public/lib/micropyGPS.py` | inmcm/micropyGPS | MIT | 파일 머리말 |
| `pico-public/lib/ds3231.py` | pangopi/micropython-DS3231-AT24C32 | MIT | 파일 머리말(전문) |
| `pico-public/lib/bme280_float.py` | robert-hh/BME280 | MIT | 파일 머리말 + `BME280-LICENSE.txt` |
| `pico-public/lib/ambient_attx4.py` | tessel/ambient-attx4, tessel/attiny-common (Technical Machine, Inc.) | MIT(MIT·Apache-2.0 중 MIT 선택) | 파일 끝(전문) |
| `pico-public/lib/BH1750.py` | 이 저장소에서 새로 씀(ROHM 데이터시트 기준) | MIT | `LICENSE` |
| `pico-public/lib/mpu6050.py` | adamjezek98/MPU6050-ESP8266-MicroPython의 API 이름(`accel`, `get_values` 키)을 따라 새로 쓴 판. 원 저장소에는 라이선스 파일이 없습니다(2026-12-03 확인) | 이 저장소 MIT | 파일 머리말 |

실행할 때 공개 CDN에서 받아 오는 것(저장소에 넣지 않음): TensorFlow.js·@tensorflow-models(Apache-2.0), qrcode-generator(MIT), Google Fonts의 Material Symbols(Apache-2.0).

Blockly 라이선스 전문: https://github.com/google/blockly/blob/master/LICENSE (Apache License 2.0)

## MIT 고지 전문

### `pico-public/lib/ssd1306.py` — micropython/micropython-lib (micropython/drivers/display/ssd1306)

```
MIT License

Copyright (c) 2013, 2014 micropython-lib contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### `pico-public/lib/lcd_api.py` — dhylands/python_lcd (T-622/RPI-PICO-I2C-LCD에 실린 판)

```
MIT License

Copyright (c) 2013 Dave Hylands

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### `pico-public/lib/pico_i2c_lcd.py` — T-622/RPI-PICO-I2C-LCD

```
MIT License

Copyright (c) 2023 Tyler Peppy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### `pico-public/lib/mfrc522.py` — danjperron/micropython-mfrc522 (원작 wendlers/micropython-mfrc522)

```
MIT License

Copyright (c) 2016 Stefan Wendler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### `pico-public/vendor/codemirror*` — CodeMirror 5

```
MIT License

Copyright (C) 2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
