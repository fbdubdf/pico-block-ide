import { SENSOR_ADDITIONS } from './sensor-additions.js?v=sinabro52';
import { SENSOR_MORE } from './sensor-more.js?v=sinabro52';
import { SENSOR_TOPICS } from './sensor-topics.js?v=sinabro52';
export const SENSOR_DB = [
    {
        id: "led_onboard",
        name: "On-board LED (내장 LED)",
        category: "Basic",
        difficulty: "easy",
        description: "Pico 보드 상단에 위치한 가장 기본적인 출력 장치입니다. 프로그램 실행 여부를 확인하는 'Hello World' 역할을 합니다.",
        specs: ["Pico 2 W: Pin(\"LED\") · 외부 배선 없음", "유형: 디지털 출력"],
        pinout: [{ pin: "내장", desc: "배선 불필요" }],
        circuit_diagram: "보드에 이미 내장되어 있어 별도의 배선이 필요 없습니다.",
        example_code: `import machine\nimport time\n\n# 이 수업의 Pico 2 W에서는 Pin("LED")를 사용하세요.\nled = machine.Pin("LED", machine.Pin.OUT)\n\nwhile True:\n    led.toggle() # 상태 반전 (on -> off / off -> on)\n    print("LED 상태가 변경되었습니다.")\n    time.sleep(1)`
    },
    {
        id: "led_external",
        name: "External LED (외부 LED)",
        category: "Basic",
        difficulty: "easy",
        description: "회로 구성을 통해 외부의 LED를 제어합니다. LED 보호를 위해 저항 연결이 필수입니다.",
        specs: ["핀: 임의 GPIO", "권장 저항: 330옴"],
        pinout: [{ pin: "Anode (+)", desc: "GP15" }, { pin: "Cathode (-)", desc: "GND" }],
        circuit_diagram: "LED의 긴 다리를 GP15에, 짧은 다리를 저항을 거쳐 GND에 연결하세요.",
        example_code: `import machine\nimport time\n\nled = machine.Pin(15, machine.Pin.OUT)\n\nwhile True:\n    led.on()\n    print("LED ON")\n    time.sleep(0.5)\n    led.off()\n    print("LED OFF")\n    time.sleep(0.5)`
    },
    {
        id: "push_button",
        name: "Push Button (푸시 버튼)",
        category: "Basic",
        difficulty: "easy",
        description: "사용자가 버튼을 눌렀는지 감지합니다. 기기에 명령을 내리는 가장 기본적인 방식입니다.",
        specs: ["유형: 디지털 입력", "방식: PULL_UP · 누르면 0, 떼면 1"],
        pinout: [{ pin: "핀 1", desc: "GP14" }, { pin: "핀 2(대각선)", desc: "GND" }],
        circuit_diagram: "버튼의 한쪽 다리를 GP14에, 대각선 반대쪽 다리를 GND에 연결하고 PULL_UP으로 읽습니다(Pico 2 W의 RP2350 Erratum E9 대응).",
        example_code: `import machine\nimport time\n\nbtn = machine.Pin(14, machine.Pin.IN, machine.Pin.PULL_UP)  # 버튼은 GND에 연결\n\nwhile True:\n    if btn.value() == 0:  # 누르면 0\n        print("버튼을 눌렀습니다!")\n    else:\n        print("버튼 대기 중...")\n    time.sleep(0.1)`
    },
    {
        id: "traffic_light",
        name: "Traffic Light (3색 신호등)",
        category: "Basic",
        difficulty: "easy",
        description: "빨강, 노랑, 초록 색상의 LED로 실제 신호등 시스템을 모사합니다.",
        specs: ["LED 3개 제어"],
        pinout: [{ pin: "Red", desc: "GP13" }, { pin: "Yellow", desc: "GP14" }, { pin: "Green", desc: "GP15" }],
        circuit_diagram: "각 색상 LED를 13, 14, 15번 핀에 연결하고 공통 접지(GND)를 사용하세요.",
        example_code: `from machine import Pin\nimport time\n\nr, y, g = Pin(13, Pin.OUT), Pin(14, Pin.OUT), Pin(15, Pin.OUT)\n\nwhile True:\n    r.on(); y.off(); g.off()\n    print("정지 (빨간불)"); time.sleep(2)\n    r.off(); y.on(); g.off()\n    print("준비 (노란불)"); time.sleep(1)\n    r.off(); y.off(); g.on()\n    print("진행 (초록불)"); time.sleep(2)`
    },
    {
        id: "buzzer_pwm",
        name: "Buzzer Music (부저 연주)",
        category: "Basic",
        difficulty: "easy",
        description: "부저에 PWM 신호를 주어 다양한 음계를 연주합니다.",
        specs: ["주파수 조절 필수"],
        pinout: [{ pin: "+", desc: "GP15 (PWM)" }, { pin: "-", desc: "GND" }],
        example_code: `from machine import Pin, PWM\nimport time\nbuzzer = PWM(Pin(15))\ntones = { "do": 262, "re": 294, "mi": 330, "fa": 349, "so": 392 }\nfor note in ["do", "re", "mi", "fa", "so"]:\n    print(f"Play: {note}")\n    buzzer.freq(tones[note])\n    buzzer.duty_u16(1000)\n    time.sleep(0.3)\nbuzzer.duty_u16(0)`
    },
    {
        id: "potentiometer",
        name: "Potentiometer (가변 저항)",
        category: "Basic",
        difficulty: "easy",
        description: "다이얼을 돌려 아날로그 값을 변경합니다. ADC(아날로그-디지털 변환기) 사용법을 익힙니다.",
        specs: ["ADC 입력"],
        pinout: [{ pin: "가운데", desc: "GP26 (ADC0)" }],
        example_code: `from machine import ADC\nimport time\npot = ADC(26)\nwhile True:\n    val = pot.read_u16()\n    print(f"Dial Value: {val}")\n    time.sleep(0.5)`
    },
    {
        id: "ldr_sensor",
        name: "LDR (조도 센서)",
        category: "Sensor",
        difficulty: "easy",
        description: "빛의 양을 감지하여 낮과 밤을 구분하거나 조명을 제어할 때 사용합니다.",
        specs: ["ADC 입력"],
        pinout: [{ pin: "S", desc: "GP27 (ADC1)" }],
        example_code: `from machine import ADC\nimport time\nlight = ADC(27)\nwhile True:\n    val = light.read_u16()\n    if val < 20000: print("Bright")\n    else: print("Dark")\n    time.sleep(0.5)`
    },
    {
        id: "ultrasonic",
        name: "HC-SR04 (초음파 거리 센서)",
        category: "Sensor",
        difficulty: "easy",
        description: "초음파를 발사하고 돌아오는 시간을 측정하여 장애물과의 거리를 계산합니다.",
        specs: ["VCC: 5V (Pico VBUS)"],
        pinout: [{ pin: "VCC", desc: "VBUS 5V" }, { pin: "Trig", desc: "GP17" }, { pin: "Echo", desc: "GP16 (1kΩ/2kΩ 분압 필수)" }, { pin: "GND", desc: "GND" }],
        example_code: `from machine import Pin, time_pulse_us\nimport time\nt = Pin(17, Pin.OUT); e = Pin(16, Pin.IN)\nwhile True:\n    t.low(); time.sleep_us(2); t.high(); time.sleep_us(10); t.low()\n    p = time_pulse_us(e, 1, 30000)  # 30ms 제한\n    if p < 0:\n        print("No echo: check target and wiring")\n    else:\n        d = (p * 0.0343) / 2\n        print(f"Distance: {d:.1f} cm")\n    time.sleep(1)`
    },
    {
        id: "dht11",
        name: "DHT11/22 (온습도 센서)",
        category: "Sensor",
        difficulty: "easy",
        description: "주변의 온도와 습도를 디지털 수치로 읽어옵니다.",
        specs: ["전압: 3.3V~5V (Pico 3.3V 가능)", "통신: 1-Wire 디지털", "DHT11 범위: 0~50°C / 20~90%RH"],
        pinout: [{ pin: "VCC", desc: "3.3V" }, { pin: "Data", desc: "GP15" }, { pin: "GND", desc: "GND" }],
        example_code: `import dht\nfrom machine import Pin\nimport time\ns = dht.DHT11(Pin(15))\nwhile True:\n    s.measure(); print(f"T:{s.temperature()}C, H:{s.humidity()}%")\n    time.sleep(2)`
    },
    {
        id: "pir_sensor",
        name: "PIR Sensor (움직임 감지)",
        category: "Sensor",
        difficulty: "easy",
        description: "인체의 열(적외선)을 감지하여 침입자 경보기 등을 만들 수 있습니다. HC-SR501 모듈은 전원이 5V여야 안정적으로 동작합니다.",
        specs: ["전압: VCC 5V (Pico VBUS, PIN 40)", "출력: OUT 3.3V 디지털(HIGH/LOW)", "감지거리: 약 3~7m (조절 가능)"],
        pinout: [{ pin: "VCC", desc: "VBUS 5V (PIN 40)" }, { pin: "OUT", desc: "GP28" }, { pin: "GND", desc: "GND" }],
        circuit_diagram: "PIR의 VCC를 Pico VBUS(PIN 40, 5V)에, GND를 GND에, OUT을 GP28에 연결하세요. OUT 신호는 3.3V라 Pico에 바로 입력해도 안전합니다. (3.3V로 전원을 주면 감지가 불안정할 수 있습니다.)",
        example_code: `from machine import Pin\nimport time\np = Pin(28, Pin.IN, Pin.PULL_DOWN)\nwhile True:\n    if p.value(): print("Motion Detected!"); time.sleep(1)\n    else: print("Monitoring...")\n    time.sleep(1)`
    },
    {
        id: "ssd1306_oled",
        name: "SSD1306 OLED (I2C 디스플레이)",
        category: "Display",
        difficulty: "hard",
        description: "0.96인치 OLED 디스플레이로, 텍스트와 그래픽을 선명하게 표현할 수 있습니다. 자체 발광형 소자로 백라이트가 필요 없어 명암비가 높습니다.",
        specs: ["해상도: 128x64 px", "통신: I2C (주소 0x3C)", "주요 특징: 저전력 소비, 높은 가독성"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "SCL", desc: "GP1 (I2C0 SCL)" },
            { pin: "SDA", desc: "GP0 (I2C0 SDA)" }
        ],
        circuit_diagram: "OLED의 VCC를 Pico 3.3V(PIN 36)에, GND를 GND(PIN 38)에 연결합니다. SDA는 GP0(PIN 1)에, SCL은 GP1(PIN 2)에 각각 연결하세요.",
        library_required: "ssd1306.py",
        example_code: `from machine import Pin, I2C\nfrom ssd1306 import SSD1306_I2C\nimport time\n\n# I2C 초기화 (SDA=GP0, SCL=GP1)\ni2c = I2C(0, sda=Pin(0), scl=Pin(1), freq=400000)\n\n# OLED 객체 생성 (128x64)\noled = SSD1306_I2C(128, 64, i2c)\n\n# 화면 초기화 및 텍스트 출력\noled.fill(0)\noled.text("Hello Pico!", 0, 0)\noled.text("Antigravity", 0, 16)\noled.text("Web IDE PRO", 0, 32)\noled.show()`
    },
    {
        id: "lcd1602",
        name: "LCD 1602 (I2C 캐릭터 화면)",
        category: "Display",
        difficulty: "hard",
        description: "16자 2줄로 총 32개의 문자를 표시할 수 있는 캐릭터 LCD입니다. I2C 인터페이스를 통해 단 2개의 데이터 핀으로 제어 가능합니다.",
        specs: ["규격: 16x2 문자", "전압: 5V (Pico VBUS 권장)", "특징: 가변저항으로 대비 조절 가능"],
        pinout: [
            { pin: "VCC", desc: "VBUS (5V)" },
            { pin: "GND", desc: "GND" },
            { pin: "SDA", desc: "GP4 (I2C0 SDA)" },
            { pin: "SCL", desc: "GP5 (I2C0 SCL)" }
        ],
        circuit_diagram: "LCD의 VCC를 Pico VBUS(PIN 40)에 연결하여 5V를 공급하세요. SDA는 GP4(PIN 6), SCL은 GP5(PIN 7)에 연결합니다.",
        library_required: "lcd_api.py, pico_i2c_lcd.py",
        example_code: `from machine import I2C, Pin\nfrom pico_i2c_lcd import I2cLcd\nimport time\n\ni2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)\n# I2C 장치 주소 자동 검색\naddr = i2c.scan()[0]\nlcd = I2cLcd(i2c, addr, 2, 16)\n\nlcd.putstr("Pico Web IDE\\nReady to Code!")\ntime.sleep(2)\nlcd.clear()`
    },
    {
        id: "neopixel",
        name: "WS2812B NeoPixel (색상 조정)",
        category: "Display",
        difficulty: "easy",
        description: "개별적으로 색상을 제어할 수 있는 디지털 RGB LED입니다. 한 선으로 수백 개의 LED를 동시에 제어할 수 있습니다.",
        specs: ["표현 가능 색상: 1,677만 색", "통신: 단일 데이터 선", "특징: 높은 밝기, 간편한 제어"],
        pinout: [
            { pin: "VCC", desc: "5V (VBUS)" },
            { pin: "GND", desc: "GND" },
            { pin: "DIN", desc: "GP15" }
        ],
        circuit_diagram: "NeoPixel의 DIN(입력)을 GP15(PIN 20)에 연결합니다. VCC는 VBUS(5V)에, GND는 공통 접지에 연결하세요.",
        example_code: `import machine, neopixel\nimport time\n\n# 8개의 LED가 있는 네오픽셀 스트립 기준\npin = machine.Pin(15, machine.Pin.OUT)\nnp = neopixel.NeoPixel(pin, 8)\n\n# 무지개 효과 예시\nwhile True:\n    for i in range(8):\n        np[i] = (255, 0, 0) # 빨강\n        np.write(); time.sleep(0.1)\n    for i in range(8):\n        np[i] = (0, 0, 255) # 파랑\n        np.write(); time.sleep(0.1)`
    },
    {
        id: "servo",
        name: "Servo Motor (서보 모터)",
        category: "Motion",
        difficulty: "easy",
        description: "0도에서 180도 사이의 특정 각도로 정확하게 움직이는 모터입니다. 관절이나 셔터 등 정밀 제어가 필요한 곳에 사용됩니다.",
        specs: ["제어 방식: PWM (50Hz)", "동작 각도: 0-180도", "특징: 높은 토크와 정확한 제어"],
        pinout: [
            { pin: "Signal (주황)", desc: "GP19" },
            { pin: "VCC (빨강)", desc: "5V (VBUS)" },
            { pin: "GND (갈색)", desc: "GND" }
        ],
        circuit_diagram: "서보의 주황색 선을 GP19(PIN 25)에 연결합니다. 빨간색은 VBUS(5V), 갈색은 GND에 연결하세요.",
        example_code: `from machine import Pin, PWM\nimport time\n\nservo = PWM(Pin(19))\nservo.freq(50)\n\ndef set_angle(angle):\n    # 각도를 duty 값으로 변환 (0~180 -> 1638~8192)\n    duty = int(1638 + (angle/180) * (8192 - 1638))\n    servo.duty_u16(duty)\n\nwhile True:\n    set_angle(0); time.sleep(1)\n    set_angle(90); time.sleep(1)\n    set_angle(180); time.sleep(1)`
    },
    {
        id: "joystick",
        name: "Dual-Axis Joystick (조이스틱)",
        category: "Motion",
        difficulty: "easy",
        description: "상하좌우 움직임을 아날로그 값으로 측정하고, 수직으로 눌렀을 때의 스위치 신호를 감지합니다.",
        specs: ["좌우(X): 아날로그", "상하(Y): 아날로그", "클릭(SW): 디지털"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "VRx", desc: "GP26 (ADC0)" },
            { pin: "VRy", desc: "GP27 (ADC1)" },
            { pin: "SW", desc: "GP22" },
            { pin: "GND", desc: "GND" }
        ],
        circuit_diagram: "VRx를 GP26에, VRy를 GP27에 연결하여 아날로그 값을 읽습니다. 버튼인 SW는 GP22에 연결하세요.",
        example_code: `from machine import ADC, Pin\nimport time\n\nx_axis = ADC(26)\ny_axis = ADC(27)\nsw = Pin(22, Pin.IN, Pin.PULL_UP)\n\nwhile True:\n    x = x_axis.read_u16()\n    y = y_axis.read_u16()\n    btn = sw.value()\n    print(f"X: {x}, Y: {y}, Click: {not btn}")\n    time.sleep(0.2)`
    },
    {
        id: "rfid_rc522",
        name: "RFID-RC522 (카드 인식기)",
        category: "Basic",
        difficulty: "hard",
        description: "무선 주파수 식별 기술을 이용해 RFID 카드나 태그의 고유 ID를 읽어들이는 모듈입니다.",
        specs: ["주파수: 13.56MHz", "거리: 최대 10cm", "인터페이스: SPI"],
        pinout: [
            { pin: "SDA (CS)", desc: "GP5" },
            { pin: "SCK", desc: "GP2" },
            { pin: "MOSI", desc: "GP3" },
            { pin: "MISO", desc: "GP4" },
            { pin: "RST", desc: "GP0" }
        ],
        circuit_diagram: "SPI0 번호에 맞춰 연결하세요. SDA->PIN7, SCK->PIN4, MOSI->PIN5, MISO->PIN6, RST->PIN1, 3.3V->PIN36입니다.",
        library_required: "mfrc522.py",
        example_code: `from mfrc522 import MFRC522\nimport time\n\n# 라이브러리가 핀 번호를 받아 SPI를 직접 설정합니다 (SPI0)\nrfid = MFRC522(sck=2, mosi=3, miso=4, rst=0, cs=5)\n\nprint("카드를 인식시켜주세요...")\nwhile True:\n    rfid.init()\n    (stat, tag_type) = rfid.request(rfid.REQIDL)\n    if stat == rfid.OK:\n        (stat, uid) = rfid.SelectTagSN()\n        if stat == rfid.OK:\n            print("Card ID:", "".join("%02X" % b for b in uid))\n    time.sleep(0.2)`
    },
    {
        id: "mpu6050",
        name: "MPU6050 (자이로/가속도)",
        category: "Motion",
        difficulty: "hard",
        description: "중력 가속도와 회전 속도를 측정하여 보드의 기울기나 충격, 움직임 상태를 정확하게 파악합니다.",
        specs: ["측정축: 6축 DOF (3축 가속도 + 3축 자이로)", "통신: I2C (디지털 출력, 주소 0x68)", "특징: MEMS 기반 관성 측정 센서"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "SCL", desc: "GP5 (I2C0 SCL)" },
            { pin: "SDA", desc: "GP4 (I2C0 SDA)" }
        ],
        circuit_diagram: "MPU6050의 VCC를 3.3V에, SDA를 GP4(PIN 6), SCL을 GP5(PIN 7)에 연결하여 I2C 통신 환경을 만듭니다.",
        library_required: "mpu6050.py",
        example_code: `from machine import I2C, Pin\nimport mpu6050\nimport time\n\ni2c = I2C(0, sda=Pin(4), scl=Pin(5))\nmpu = mpu6050.accel(i2c)\n\nwhile True:\n    v = mpu.get_values()\n    # AcX/AcY/AcZ: 가속도, GyX/GyY/GyZ: 각속도 (raw, -32768~32767)\n    print(f"Acc X:{v['AcX']} Y:{v['AcY']} Z:{v['AcZ']} | Gyro X:{v['GyX']} Y:{v['GyY']} Z:{v['GyZ']}")\n    time.sleep(0.5)`
    },
    {
        id: "gp2y10",
        name: "Fine Dust GP2Y10 (미세먼지)",
        category: "Sensor",
        difficulty: "hard",
        description: "광학식 센서를 이용해 공기 중의 부유 먼지 입자 농도를 측정합니다. 공기청정기 등에 사용됩니다.",
        specs: ["출력 타입: 아날로그 전압", "인식 성분: 미세먼지(PM2.5)", "특징: LED 펄싱 제어 방식"],
        pinout: [
            { pin: "③ LED(제어)", desc: "GP7" },
            { pin: "S-GND", desc: "GND" },
            { pin: "V0 (Out)", desc: "GP28 (ADC2)" }
        ],
        circuit_diagram: "센서 내부의 LED를 켜기 위해 GP7을 제어하며, V0 핀의 아날로그 전압을 ADC2(GP28) 핀에서 읽어 공식을 통해 농도로 변환합니다.",
        example_code: `import machine, time\n\nled = machine.Pin(7, machine.Pin.OUT)\nadc = machine.ADC(28)\n\nwhile True:\n    led.off() # LED ON (active low)\n    time.sleep_us(280)\n    raw = adc.read_u16()\n    time.sleep_us(40)\n    led.on()  # LED OFF\n    \n    voltage = raw * (3.3 / 65535) * 1.5  # 10k/20k 분압 보정\n    dust = (0.17 * voltage - 0.1) * 1000 # ug/m3 변환\n    print(f"Dust Concentration: {dust:.1f} ug/m3")\n    time.sleep(1)`
    },
    {
        id: "gps_neo6m",
        name: "GPS NEO-6M (경위도 위치)",
        category: "Sensor",
        difficulty: "hard",
        description: "지구 궤도상의 GPS 위성 신호를 받아 현재의 정확한 위도, 경도, 고도 및 시간 데이터를 획득합니다.",
        specs: ["통신: UART (9600 bps)", "안테나: 외장 세라믹 안테나", "특징: NMEA 메시지 프로토콜"],
        pinout: [
            { pin: "TX", desc: "GP5 (Pico RX)" },
            { pin: "RX", desc: "GP4 (Pico TX)" },
            { pin: "VCC", desc: "3.3V~5V" }
        ],
        circuit_diagram: "GPS 모듈의 TX를 Pico의 RX(GP5, PIN 7)에, GPS RX를 Pico의 TX(GP4, PIN 6)에 각각 교차하여 연결하세요.",
        library_required: "micropyGPS.py",
        example_code: `from machine import UART, Pin\nimport time\n\n# UART1 사용 (TX=GP4, RX=GP5)\n# 주의: 실내에서는 GPS 수신이 어려울 수 있습니다.\nfrom micropyGPS import MicropyGPS\n\ngps_uart = UART(1, baudrate=9600, tx=Pin(4), rx=Pin(5))\ngps = MicropyGPS(9)  # 한국 표준시 UTC+9\n\nwhile True:\n    while gps_uart.any():\n        for ch in gps_uart.read().decode('ascii', 'ignore'):\n            gps.update(ch)\n    if gps.satellites_in_use > 0:\n        print('위도', gps.latitude_string(), '경도', gps.longitude_string(), '속도', gps.speed_string('kph'), '고도', gps.altitude, 'm', '위성', gps.satellites_in_use)\n        print(f"DATA: speed={gps.speed[2]}, alt={gps.altitude}, sats={gps.satellites_in_use}")\n    else:\n        print('위성 찾는 중... (실외/창가에서 수 분 대기)')\n    time.sleep(1)`
    },
    {
        id: "soil_moisture",
        name: "Soil Moisture (토양 습도)",
        category: "Sensor",
        difficulty: "easy",
        description: "화분이나 땅에 꽂아 흙의 수분 함량을 측정합니다. 수분이 많을수록 전기 전도성이 높아지는 원리를 이용합니다.",
        specs: ["출력: 아날로그", "범위: 0% - 100% 보정 필요", "특징: 내식성 마감 처리가 중요"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "Data (S)", desc: "GP26 (ADC0)" }
        ],
        circuit_diagram: "센서 보드의 S 또는 Signal 핀을 Pico의 GP26(PIN 31) 아날로그 입력 핀에 연결합니다.",
        example_code: `from machine import ADC\nimport time\n\nsoil = ADC(26)\n\nwhile True:\n    val = soil.read_u16()\n    # 습도가 높을수록 ADC 값이 낮아지는 경우가 많음 (보정 필수)\n    percentage = 100 - (val / 65535 * 100)\n    print(f"Soil Moisture: {percentage:.1f}%")\n    time.sleep(1)`
    },
    {
        id: "flame_sensor",
        name: "Flame Sensor (불꽃 감지)",
        category: "Sensor",
        difficulty: "easy",
        description: "불길에서 방출되는 특정 자외선/적외선 파장을 감지하여 화재 상황을 즉시 인식하는 센서입니다.",
        specs: ["파장 범위: 760nm - 1100nm", "감지 각도: 약 60도", "특징: 가변저항으로 민감도 조절"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "AO (Analog Out)", desc: "GP27 (ADC1)" }
        ],
        circuit_diagram: "아날로그 출력(AO)핀을 사용하려면 Pico의 GP27(PIN 32)에 연결하세요. 디지털 출력(DO)만 사용할 경우 임의의 GPIO에 연결합니다.",
        example_code: `from machine import ADC\nimport time\n\nflame = ADC(27)\n\nwhile True:\n    val = flame.read_u16()\n    if val < 20000:\n        print("🔥 DANGER: Fire detected!")\n    else:\n        print("Safe status")\n    time.sleep(0.5)`
    },
    {
        id: "ph_meter",
        name: "pH Meter (액체 산도)",
        category: "Sensor",
        difficulty: "hard",
        description: "용액의 수소 이온 농도(pH)를 측정하여 액체가 산성인지 알칼리성인지 판별합니다. 수경 재배 등의 수질 관리에 필수적입니다.",
        specs: ["측정 범위: pH 0 - 14", "측정 온도: 0 - 60 ℃", "특징: 온도 보상 및 보정 필수"],
        pinout: [
            { pin: "VCC", desc: "5V (VBUS)" },
            { pin: "GND", desc: "GND" },
            { pin: "Analog Out", desc: "GP26 (ADC0)" }
        ],
        circuit_diagram: "pH 모듈 보드의 아날로그 출력 핀을 Pico의 GP26(PIN 31) 아날로그 채널에 연결합니다.",
        example_code: `from machine import ADC\nimport time\n\n# 전압 보정 상수 (실제 환경에 맞게 조정 필요)\npH_adc = ADC(26)\n\nwhile True:\n    v = pH_adc.read_u16() * (3.3 / 65535) * 1.5  # 10k/20k 분압 보정\n    # 간이 변환 공식\n    pH_val = 3.5 * v\n    print(f"Target pH: {pH_val:.2f}")\n    time.sleep(1)`
    },
    {
        id: "tds_meter",
        name: "TDS Meter (수질 측정)",
        category: "Sensor",
        difficulty: "hard",
        description: "물에 녹아 있는 유기물, 무기염류 등의 총 용존 고형물(TDS) 양을 측정하여 물의 순도를 검사합니다.",
        specs: ["측정 범위: 0 - 1000ppm", "오차: ±10% F.S.", "특징: 정수기, 수족관 수질용"],
        pinout: [
            { pin: "VCC", desc: "3.3V~5V" },
            { pin: "GND", desc: "GND" },
            { pin: "S (Signal)", desc: "GP26" }
        ],
        circuit_diagram: "TDS 센서 보드의 Signal 출력 핀을 Pico의 GP26(PIN 31) 핀에 연결하여 아날로그 전기 데이터를 읽습니다.",
        example_code: `from machine import ADC\nimport time\n\ntds_sensor = ADC(26)\n\nwhile True:\n    raw = tds_sensor.read_u16()\n    voltage = raw * (3.3 / 65535)\n    # TDS 변환 실험식 (온도 25도 기준)\n    tds_val = (133.42 * voltage**3 - 255.86 * voltage**2 + 857.39 * voltage) * 0.5\n    print(f"TDS Value: {tds_val:.1f} ppm")\n    time.sleep(1)`
    },
    {
        id: "mhz19b",
        name: "CO2 Sensor (이산화탄소)",
        category: "Sensor",
        difficulty: "hard",
        description: "비분산 적외선(NDIR) 방식을 사용하여 실내 공기 중의 이산화탄소 농도를 정밀하게 측정합니다.",
        specs: ["측정 범위: 0~2000/5000/10000ppm 중 설정(데이터시트 1.4판)", "정확도: ±(50ppm + 읽은 값의 5%)", "전원 4.5~5.5V(VBUS) · 순간 최대 150mA · UART 신호는 3.3V라 피코에 바로 연결", "예열 3분 · 응답 T90 120초 미만 · UART 9600bps", "자동 영점 보정(ABC): 24시간 동안 가장 낮은 값을 400ppm으로 맞춤(밀폐 실험에서는 끄기)"],
        pinout: [
            { pin: "Vin", desc: "5V (VBUS)" },
            { pin: "RXD", desc: "GP0 (UART TX)" },
            { pin: "TXD", desc: "GP1 (UART RX)" },
            { pin: "GND", desc: "GND" }
        ],
        circuit_diagram: "센서의 TXD를 Pico RX(GP1), 센서의 RXD를 Pico TX(GP0)에 연결합니다. 전원은 반드시 5V를 사용하세요. HD 핀은 0V에 7초 넘게 닿으면 그 공기를 400ppm으로 보정해 버리니 비워 두세요.",
        example_code: `from machine import UART, Pin
import time

# MH-Z19B: 전원 5V(VBUS), UART 신호는 3.3V라 바로 연결. 센서 TX → GP1(RX), 센서 RX → GP0(TX)
co2_uart = UART(0, baudrate=9600, tx=Pin(0), rx=Pin(1))
query = bytearray([0xFF, 0x01, 0x86, 0x00, 0x00, 0x00, 0x00, 0x00, 0x79])

def checksum(p):
    # 데이터시트: 0xFF - (1~7번 바이트 합) + 1 (아래 8비트)
    return (0xFF - (sum(p[1:8]) & 0xFF) + 1) & 0xFF

print("켜고 3분(예열) 동안은 값이 정확하지 않아요")
while True:
    co2_uart.write(query)
    time.sleep(0.1)
    res = co2_uart.read(9)
    if res and len(res) == 9 and res[0] == 0xFF and res[1] == 0x86 and checksum(res) == res[8]:
        ppm = res[2] * 256 + res[3]
        print(f"DATA: co2={ppm}")
    else:
        print("응답이 없거나 깨졌어요: TX↔RX 엇갈림과 5V 전원을 확인하세요")
    time.sleep(5)`
    },
    {
        id: "bh1750",
        name: "BH1750 Light Meter (정밀 조도)",
        category: "Sensor",
        difficulty: "hard",
        description: "빛의 세기를 룩스(Lux) 단위로 직접 변환하여 출력하는 디지털 센서입니다. 스마트폰 화면 밝기 조절 등에 쓰입니다.",
        specs: ["측정 범위: 1 - 65535 lx", "통신: I2C", "특징: 별도 연산 없이 디지털 값 출력"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "SDA", desc: "GP16" },
            { pin: "SCL", desc: "GP17" }
        ],
        circuit_diagram: "I2C 0번 버스 사용을 위해 SDA는 GP16(PIN 21), SCL은 GP17(PIN 22)에 연결합니다.",
        library_required: "BH1750.py",
        example_code: `from machine import I2C, Pin\nfrom BH1750 import BH1750\nimport time\n\ni2c = I2C(0, sda=Pin(16), scl=Pin(17))\nlight_sensor = BH1750(i2c)\n\nwhile True:\n    lx = light_sensor.luminance(BH1750.CONT_HIRES_1)\n    print(f"Brightness: {lx:.2f} lx")\n    time.sleep(1)`
    },
    {
        id: "ds3231",
        name: "RTC DS3231 (정밀 시계)",
        category: "Basic",
        difficulty: "hard",
        description: "전원이 차단되어도 자체 배터리를 통해 현재 시각(년, 월, 일, 시, 분, 초)을 계속 유지하는 시계 모듈입니다.",
        specs: ["정밀도: 연간 ±2분 미만 오차", "특징: 디지털 온도계 장착", "인터페이스: I2C"],
        pinout: [
            { pin: "VCC", desc: "3.3V" },
            { pin: "GND", desc: "GND" },
            { pin: "SDA", desc: "GP0" },
            { pin: "SCL", desc: "GP1" }
        ],
        circuit_diagram: "SDA를 GP0에, SCL을 GP1에 연결하여 RTC 데이터를 읽어옵니다. 배터리를 끼우면 전원 없이도 시간이 저장됩니다.",
        library_required: "ds3231.py",
        example_code: `from machine import I2C, Pin\nfrom ds3231 import DS3231\nimport time\n\ni2c = I2C(0, sda=Pin(0), scl=Pin(1))\nrtc = DS3231(i2c)\n\n# 처음 한 번 시각 설정: (년, 월, 일, 시, 분, 초, 요일1~7)\n# rtc.datetime((2026, 10, 11, 10, 30, 0, 7))\n\nwhile True:\n    y, mo, d, h, mi, sec = rtc.datetime()[:6]\n    print(f"Time: {y}-{mo:02d}-{d:02d} {h:02d}:{mi:02d}:{sec:02d}")\n    time.sleep(1)`
    },
    {
        id: "relay",
        name: "Relay (릴레이 전원 제어)",
        category: "Basic",
        difficulty: "easy",
        description: "외부 회로를 켜고 끄는 스위치입니다. 수업에서는 교사가 확인한 저전압 DC 부하만 사용하고, 가정용 콘센트·220V 회로는 연결하지 않습니다. 3.3V 신호 호환 모듈인지 확인하세요.",
        specs: ["접점 용량: AC 250V 10A / DC 30V 10A", "작동 전압: 5V 권장", "특징: 광전 절연으로 메인보드 보호"],
        pinout: [
            { pin: "VCC", desc: "5V (VBUS)" },
            { pin: "GND", desc: "GND" },
            { pin: "IN", desc: "GP15" }
        ],
        circuit_diagram: "Pico의 GP15(PIN 20)를 릴레이의 IN 핀에 연결하여 스위치 신호를 보냅니다. VCC는 VBUS에 연결하여 스위치를 구동할 자성을 만듭니다.",
        example_code: `from machine import Pin\nimport time\n\nrelay = Pin(15, Pin.OUT)\n\nwhile True:\n    print("Device ON")\n    relay.on()  # 릴레이 활성화\n    time.sleep(3)\n    \n    print("Device OFF")\n    relay.off() # 릴레이 비활성화\n    time.sleep(3)`
    },
    {
        id: "keypad",
        name: "4x4 Matrix Keypad (키패드)",
        category: "Basic",
        difficulty: "hard",
        description: "숫자와 기호가 있는 16개의 버튼을 이용해 비밀번호를 입력하거나 기기를 제어할 수 있는 입력 패드입니다.",
        specs: ["구조: 4행 x 4열", "재질: 실리콘 또는 멤브레인", "특징: 적은 핀으로 많은 키 제어"],
        pinout: [
            { pin: "Rows (R1-4)", desc: "GP10, 11, 12, 13" },
            { pin: "Cols (C1-4)", desc: "GP14, 15, 16, 17" }
        ],
        circuit_diagram: "키패드의 1~4번 핀(행)을 GP10~13에, 5~8번 핀(열)을 GP14~17에 순서대로 연결하여 스캔 루프를 만듭니다.",
        example_code: `from machine import Pin\nimport time\n\n# 선택한 행만 낮은 출력으로, 나머지 행은 입력 상태로 둡니다\nrows = [Pin(n, Pin.IN) for n in (10, 11, 12, 13)]\ncols = [Pin(14, Pin.IN, Pin.PULL_UP), Pin(15, Pin.IN, Pin.PULL_UP), Pin(16, Pin.IN, Pin.PULL_UP), Pin(17, Pin.IN, Pin.PULL_UP)]\n\nkeys = [\n    ['1','2','3','A'],\n    ['4','5','6','B'],\n    ['7','8','9','C'],\n    ['*','0','#','D']\n]\n\nwhile True:\n    for r_idx, row in enumerate(rows):\n        row.init(Pin.OUT, value=0)\n        for c_idx, col in enumerate(cols):\n            if col.value() == 0:\n                print(f"Key Pressed: {keys[r_idx][c_idx]}")\n                time.sleep(0.3)\n        row.init(Pin.IN)`
    },
    {
        id: "step_motor",
        name: "Stepper Motor 28BYJ (스테핑)",
        category: "Motion",
        difficulty: "hard",
        description: "회전 각도를 한 걸음씩 쪼개어 제어하는 정밀 모터입니다. 3D 프린터나 카메라 헤드처럼 정확한 위치 고정이 필요할 때 쓰입니다.",
        specs: ["전압: DC 5V", "스텝 각도: 5.625 / 64", "특징: ULN2003 드라이버 모듈 필수"],
        pinout: [
            { pin: "IN1", desc: "GP10" },
            { pin: "IN2", desc: "GP11" },
            { pin: "IN3", desc: "GP12" },
            { pin: "IN4", desc: "GP13" }
        ],
        circuit_diagram: "드라이버 보드의 IN1-4를 Pico의 GP10-13에 나란히 연결합니다. 모터 전원은 정격에 맞는 별도 5V 전원을 사용하고 Pico와 GND를 공통으로 연결하세요. Pico GPIO에서 모터 전원을 공급하지 않습니다.",
        example_code: `from machine import Pin\nimport time\n\n# 4개 제어 핀 설정\nstepper_pins = [Pin(10, Pin.OUT), Pin(11, Pin.OUT), Pin(12, Pin.OUT), Pin(13, Pin.OUT)]\n\n# 4상 여자 시퀀스\nstep_seq = [[1,0,0,0], [0,1,0,0], [0,0,1,0], [0,0,0,1]]\n\nwhile True:\n    for step in step_seq:\n        for i in range(4):\n            stepper_pins[i].value(step[i])\n        time.sleep_ms(2)`
    },
    {
        id: "max7219",
        name: "MAX7219 Dot Matrix (매트릭스)",
        category: "Display",
        difficulty: "hard",
        description: "8x8 형태의 LED 64개를 효율적으로 제어하여 문자와 특수 기호, 간단한 애니메이션을 표시하는 모듈입니다.",
        specs: ["디스플레이: 8x8 Red LED", "통신: SPI (고속)", "특징: 멀티 모듈 연장(Daisy-chain) 가능"],
        pinout: [
            { pin: "VCC", desc: "5V (VBUS)" },
            { pin: "GND", desc: "GND" },
            { pin: "DIN", desc: "GP3 (SPI0 TX)" },
            { pin: "CS", desc: "GP5 (SPI0 CS)" },
            { pin: "CLK", desc: "GP2 (SPI0 SCK)" }
        ],
        circuit_diagram: "SPI 통신을 위해 DIN->GP3, CS->GP5, CLK->GP2에 연결합니다. 64개의 LED 구동을 위해 5V 전원이 필요합니다.",
        library_required: "max7219.py",
        example_code: `from machine import Pin, SPI\nimport max7219\nimport time\n\nspi = SPI(0, sck=Pin(2), mosi=Pin(3))\ncs = Pin(5, Pin.OUT)\ndisplay = max7219.Matrix8x8(spi, cs, 1)\n\nwhile True:\n    display.fill(0)\n    display.text("Hi!", 0, 0, 1)\n    display.show()\n    time.sleep(1)\n    display.fill(0)\n    display.show()\n    time.sleep(0.5)`
    },
    ...SENSOR_ADDITIONS,
    ...SENSOR_MORE
];
// 학습 글의 '이 센서로 잴 수 있는 탐구'(질문·바꾸는 것·재는 것·방법)와 글 주소를 항목에 붙인다: topics·learn·topicsNote 필드(2026-11-01)
for (const s of SENSOR_DB) { const t = SENSOR_TOPICS[s.id]; if (t) { s.topics = t.topics; s.learn = t.learn; if (t.note) s.topicsNote = t.note; } }
