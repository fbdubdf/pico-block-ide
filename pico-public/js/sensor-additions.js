export const SENSOR_ADDITIONS = [
    {
        id:'safe_servo', name:'안전한 서보 (각도 제한·비상 정지·작동 시간)', category:'Motion', difficulty:'medium',
        description:'움직이는 기계는 판단이 틀리거나 코드가 멈춰도 다치지 않게 만들어야 합니다. 서보 각도를 범위 안으로 자르고, 비상 정지 버튼과 최대 작동 시간을 넣은 기본 틀입니다.',
        specs:['서보 신호 GP19 · 전원 VBUS(5V) · 공통 GND','비상 정지 버튼 GP14 ↔ GND (PULL_UP, 누르면 0)','duty_u16 1638(0°)~8192(180°), 50Hz'],
        pinout:[{pin:'서보 주황(신호)',desc:'GP19'},{pin:'서보 빨강',desc:'VBUS(5V)'},{pin:'서보 갈색',desc:'GND'},{pin:'버튼',desc:'GP14 ↔ GND'}],
        references:[{title:'MicroPython RP2 · PWM',url:'https://docs.micropython.org/en/latest/rp2/quickref.html#pwm-pulse-width-modulation'}],
        experiment:{goal:'안전장치가 실제로 동작하는지 먼저 확인해요.',change:'SERVO_MAX를 120으로 줄이고 다시 실행해 보세요. 비상 정지 버튼도 눌러 보세요.',observe:'각도가 범위를 넘지 않는지, 버튼을 누르면 멈추고 다시 움직이지 않는지 봐요. 실제 기계에는 전원을 끊는 스위치도 함께 둬요.'},
        example_code:`from machine import Pin, PWM
import time

servo = PWM(Pin(19))
servo.freq(50)
stop_btn = Pin(14, Pin.IN, Pin.PULL_UP)   # 비상 정지: 누르면 0

SERVO_MIN, SERVO_MAX = 10, 170   # 기구가 부딪히지 않는 범위
MAX_RUN_MS = 60000               # 최대 작동 시간 1분
start = time.ticks_ms()


def set_angle(a):
    a = max(SERVO_MIN, min(SERVO_MAX, a))
    servo.duty_u16(int(1638 + a / 180 * 6554))


def stop_all(why):
    servo.duty_u16(0)            # 신호를 끄면 서보가 힘을 빼요
    print("정지:", why)


angle = 90
step = 20
while True:
    if stop_btn.value() == 0:
        stop_all("비상 정지 버튼")
        break
    if time.ticks_diff(time.ticks_ms(), start) > MAX_RUN_MS:
        stop_all("최대 작동 시간")
        break
    angle += step
    if angle >= SERVO_MAX or angle <= SERVO_MIN:
        step = -step
    set_angle(angle)
    print(f"DATA: angle={angle}")
    time.sleep(0.2)
`
    },
    {
        id:'i2c_scanner', name:'I²C 주소 찾기 (센서 연결 진단)', category:'Basic', difficulty:'easy',
        description:'OLED·환경 센서처럼 I²C로 연결하는 부품이 보드에서 보이는지 먼저 확인합니다. 주소가 보인다고 부품 종류까지 식별된 것은 아닙니다.',
        specs:['I2C(0): SDA GP4 · SCL GP5','GPIO 신호 3.3V · 공통 GND','연결 후 실제 Pico에서 확인'],
        pinout:[{pin:'SDA',desc:'GP4'},{pin:'SCL',desc:'GP5'},{pin:'VCC',desc:'모듈이 지원하는 3.3V'},{pin:'GND',desc:'GND'}],
        references:[{title:'MicroPython RP2 · I²C',url:'https://docs.micropython.org/en/latest/rp2/quickref.html#hardware-i2c-bus'}],
        experiment:{goal:'코드를 바꾸기 전에 연결 상태를 확인해요.',change:'전원을 끈 뒤 부품을 하나씩 연결하고 주소 목록을 비교하세요.',observe:'[]이면 전원·GND·SDA/SCL·풀업을 확인해요. 같은 주소의 부품 두 개는 따로 연결해 확인하세요.'},
        example_code:`from machine import Pin, I2C

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
try:
    addresses = i2c.scan()
    print("I2C addresses:", [hex(address) for address in addresses])
    if not addresses:
        print("No device: check power, GND, SDA and SCL.")
except OSError as error:
    print("I2C connection error:", error)
`
    },
    {
        id:'ds18b20', name:'DS18B20 (디지털 온도 센서)', category:'Sensor', difficulty:'medium',
        description:'OneWire 통신으로 온도를 읽습니다. 방수 프로브형은 물의 온도 비교 실험에 쓸 수 있지만, 커넥터와 보드는 물에 넣지 않습니다. 제품마다 선 색과 핀 순서가 달라 표시를 확인하세요.',
        specs:['3.3V · 데이터 GP15','데이터와 3.3V 사이 4.7kΩ 풀업','공식 Pico MicroPython의 onewire·ds18x20 사용','매 측정 convert_temp() 후 750ms 기다리기'],
        pinout:[{pin:'VDD',desc:'3.3V'},{pin:'DQ',desc:'GP15 (3.3V 쪽 4.7kΩ)'},{pin:'GND',desc:'GND'}],
        references:[{title:'MicroPython · OneWire / DS18B20',url:'https://docs.micropython.org/en/latest/rp2/quickref.html#onewire-driver'}],
        experiment:{goal:'주변 변화와 센서 응답 속도를 비교해요.',change:'프로브를 손으로 감싸기 전후 온도를 기록해 보세요.',observe:'온도가 즉시 변하는지, 천천히 변하는지 콘솔과 그래프로 비교하세요. 매 측정의 대기 시간을 생략하지 마세요.'},
        example_code:`from machine import Pin
import onewire, ds18x20, time

sensor = ds18x20.DS18X20(onewire.OneWire(Pin(15)))
roms = sensor.scan()
if not roms:
    raise RuntimeError("No DS18B20: check wiring and 4.7k pull-up.")
while True:
    try:
        sensor.convert_temp()
        time.sleep_ms(750)
        print("temperature={:.2f}".format(sensor.read_temp(roms[0])))
    except OSError as error:
        print("Temperature read failed:", error)
    time.sleep(1)
`
    },
    {
        id:'bme280', name:'BME280 (온도·습도·기압)', category:'Sensor', difficulty:'medium',
        description:'한 부품으로 온도·습도·기압을 관찰합니다. 비슷하게 생긴 BMP280은 습도를 측정하지 못하므로 칩 종류를 확인하세요. 일반적인 I²C 브레이크아웃 모듈을 기준으로 합니다.',
        specs:['3.3V · I²C SDA GP4 / SCL GP5','주소 0x76 또는 0x77 · BME280 칩 ID 0x60','출력: °C · hPa · %RH','실제 Pico와 센서에서 확인'],
        pinout:[{pin:'VCC/VIN',desc:'3.3V (모듈 사양 확인)'},{pin:'GND',desc:'GND'},{pin:'SDA',desc:'GP4'},{pin:'SCL',desc:'GP5'}],
        library_required:'bme280_float.py',
        references:[{title:'BME280 드라이버 원본 · MIT',url:'https://github.com/robert-hh/BME280'},{title:'Bosch BME280 데이터시트',url:'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf'}],
        experiment:{goal:'같은 장소에서 세 환경 변수가 어떻게 함께 달라지는지 살펴봐요.',change:'직사광선을 피하고 측정 위치 한 곳만 바꿔 보세요.',observe:'센서에 숨을 직접 불거나 물을 묻히지 마세요. 기압은 hPa로 출력하며 날씨 앱의 해면 기압과 바로 같다고 해석하지 않아요.'},
        example_code:`from machine import Pin, I2C
import time
import bme280_float as bme280

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
addresses = i2c.scan()
address = next((a for a in (0x76, 0x77) if a in addresses), None)
if address is None:
    raise RuntimeError("BME280 not found: run the I2C scanner first.")
if i2c.readfrom_mem(address, 0xD0, 1)[0] != 0x60:
    raise RuntimeError("This example needs BME280, not BMP280.")
sensor = bme280.BME280(i2c=i2c, address=address)
while True:
    try:
        temperature, pressure, humidity = sensor.read_compensated_data()
        print("temperature={:.2f},pressure={:.2f},humidity={:.2f}".format(temperature, pressure / 100, humidity))
    except OSError as error:
        print("BME280 read failed:", error)
    time.sleep(2)
`
    }
];
export const SENSOR_LESSONS = {
    push_button:{goal:'눌렀을 때 0이 되는 풀업 입력을 이해해요.',change:'버튼을 누르고 뗄 때 값을 각각 출력해 보세요.',observe:'누르면 0, 떼면 1이에요. 한 번 눌렀는데 여러 번 찍히는 현상은 채터링과 반복 주기를 구분해 보세요.'},
    ultrasonic:{goal:'왕복 시간으로 거리를 구하는 과정을 확인해요.',change:'평평한 물체를 10cm, 20cm, 30cm에 두고 값을 기록하세요.',observe:'신호 없음은 음수 거리로 해석하지 않아요. Echo는 분압 후 3.3V 이하로 연결하세요.'},
    dht11:{goal:'온도와 습도를 시간에 따라 기록해요.',change:'측정 위치만 바꾸고 2초 간격은 유지하세요.',observe:'손·숨의 영향을 줄이고 안정된 값과 일시적 오류를 구분하세요.'},
    potentiometer:{goal:'다이얼 위치가 숫자에 어떻게 대응하는지 확인해요.',change:'다이얼을 최소·중간·최대로 바꿔 값을 기록하세요.',observe:'read_u16()은 0~65535 범위예요. 표시 범위가 ADC의 실제 분해능과 같지는 않아요.'}
};
export function sensorLesson(sensor) {
    if(sensor.experiment || SENSOR_LESSONS[sensor.id]) return sensor.experiment || SENSOR_LESSONS[sensor.id];
    if(sensor.category==='Motion') return {goal:'제어값과 움직임의 관계를 관찰해요.',change:'각도·속도·시간 중 하나만 작게 바꿔 보세요.',observe:'모터 전원과 공통 GND를 확인하고, 가동부에서 손을 떼고 실행하세요.'};
    if(sensor.category==='Display') return {goal:'데이터를 화면에 표현해요.',change:'문자·위치·밝기 중 하나만 바꿔 보세요.',observe:'값을 바꾼 뒤 show()처럼 화면 갱신 명령이 필요한지 확인하세요.'};
    return {goal:'입력이나 설정값이 결과에 미치는 영향을 찾아봐요.',change:'예제를 먼저 실행한 다음 값 또는 조건 한 곳만 바꿔 보세요.',observe:'콘솔에 print로 전후 값을 남기고 예상과 비교하세요. 실제 기기와 가상값은 구분해요.'};
}
