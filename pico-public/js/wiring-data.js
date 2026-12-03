import { WIRING_MORE } from './sensor-more.js?v=sinabro52';
// wiring-data.js — 센서별 검증된 배선 데이터 (회로도 자동 생성의 원본)
// 규칙: p 는 'GPn' | '3V3' | 'VBUS' | 'GND' | 'AGND'
//       k(종류): 5v | 3v3 | gnd | sig | adc | i2c | spi | uart | pwm
//       via: 선 위에 그려지는 부품(저항, 분압 등)
// 근거 자료는 각 항목 src 에 기록.

export const WIRING = {
  i2c_scanner: { wires:[{m:'SDA',p:'GP4',k:'i2c'},{m:'SCL',p:'GP5',k:'i2c'},{m:'VCC',p:'3V3',k:'3v3'},{m:'GND',p:'GND',k:'gnd'}], warn:['3.3V 호환 모듈 기준입니다. SDA/SCL 풀업이 5V로 연결된 모듈은 직접 연결하지 마세요.'], src:['MicroPython RP2 I2C quick reference'] },
  bme280: { wires:[{m:'SDA',p:'GP4',k:'i2c'},{m:'SCL',p:'GP5',k:'i2c'},{m:'VCC/VIN',p:'3V3',k:'3v3'},{m:'GND',p:'GND',k:'gnd'}], warn:['I2C 브레이크아웃 기준입니다. CS/SDO 설정은 모듈 설명을 확인하세요. BMP280에는 습도 센서가 없습니다.'], src:['Bosch BME280 datasheet','robert-hh/BME280'] },
  ds18b20: { wires:[{m:'VDD',p:'3V3',k:'3v3'},{m:'DQ',p:'GP15',k:'sig'},{m:'DQ 풀업',p:'3V3',k:'3v3',via:'4.7kΩ'},{m:'GND',p:'GND',k:'gnd'}], warn:['DQ와 3.3V 사이에 4.7kΩ 풀업 저항을 연결하세요. 모듈에 이미 포함되어 있는지 확인하세요.','데이터 핀 순서와 프로브 선 색은 제품 표시로 확인하세요. 커넥터와 Pico는 물에 넣지 않아요.'], src:['MicroPython RP2 OneWire reference'] },

  led_onboard: {
    wires: [],
    note: 'Pico 2 W의 내장 LED는 RP2350이 아니라 무선칩(CYW43439)의 WL_GPIO0에 연결되어 있습니다. 코드에서 Pin("LED")로 제어하며 배선이 필요 없습니다.',
    src: ['Pico 2 W 공식 핀아웃(WL_GPIO0 = LED)'],
  },
  led_external: {
    wires: [
      { m: '+ (긴 다리)', p: 'GP15', k: 'sig', via: '220Ω' },
      { m: '− (짧은 다리)', p: 'GND', k: 'gnd' },
    ],
    warn: ['저항(220~330Ω) 없이 연결하면 LED와 GPIO가 손상될 수 있습니다.'],
    src: ['Raspberry Pi Pico 데이터시트: GPIO 출력 3.3V'],
  },
  push_button: {
    wires: [
      { m: '다리 1', p: 'GP14', k: 'sig' },
      { m: '다리 2 (대각선)', p: 'GND', k: 'gnd' },
    ],
    warn: ['Pico 2 W(RP2350)는 내부 풀다운 사용 시 약 2.2V에 걸리는 오류(Erratum E9)가 있어, 버튼은 GND에 연결하고 PULL_UP을 사용합니다. 누르면 0, 떼면 1입니다.'],
    src: ['RP2350 데이터시트 Erratum RP2350-E9', 'hackster.io / cnx-software 보도'],
  },
  traffic_light: {
    wires: [
      { m: '빨강 +', p: 'GP13', k: 'sig', via: '220Ω', color: '#E53935' },
      { m: '노랑 +', p: 'GP14', k: 'sig', via: '220Ω', color: '#F9A825' },
      { m: '초록 +', p: 'GP15', k: 'sig', via: '220Ω', color: '#43A047' },
      { m: '공통 −', p: 'GND', k: 'gnd' },
    ],
    warn: ['신호등 모듈에 저항이 내장된 경우 220Ω은 생략합니다.'],
  },
  buzzer_pwm: {
    wires: [
      { m: '+', p: 'GP15', k: 'pwm' },
      { m: '−', p: 'GND', k: 'gnd' },
    ],
    warn: ['음 높이를 바꾸려면 수동(passive) 부저를 사용합니다. 능동 부저는 한 가지 소리만 납니다.'],
  },
  potentiometer: {
    wires: [
      { m: '왼쪽 다리', p: '3V3', k: '3v3' },
      { m: '가운데(와이퍼)', p: 'GP26', k: 'adc' },
      { m: '오른쪽 다리', p: 'AGND', k: 'gnd' },
    ],
    adc: { pin: 'GP26', ch: 0, label: '가변저항 위치' },
    warn: ['양 끝을 반드시 3V3(OUT)과 GND에 연결합니다. VBUS(5V)에 연결하면 ADC 입력이 3.3V를 넘어 손상될 수 있습니다.'],
  },
  ldr_sensor: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'AO (S)', p: 'GP27', k: 'adc' },
    ],
    adc: { pin: 'GP27', ch: 1, label: '밝기' },
    warn: ['모듈이 아닌 LDR 단품은 10kΩ 저항과 분압회로(3V3─LDR─GP27─10kΩ─GND)를 만들어야 합니다.'],
  },
  ultrasonic: {
    wires: [
      { m: 'VCC', p: 'VBUS', k: '5v' },
      { m: 'Trig', p: 'GP17', k: 'sig' },
      { m: 'Echo', p: 'GP16', k: 'sig', via: '분압 1kΩ/2kΩ' },
      { m: 'GND', p: 'GND', k: 'gnd' },
    ],
    warn: [
      'Echo 핀은 5V를 출력합니다. Pico GPIO는 5V를 견디지 못하므로 반드시 분압회로를 사용하세요: Echo ─ 1kΩ ─●─ GP16, ● ─ 2kΩ ─ GND (약 3.3V).',
      '3.3V 전용 HC-SR04P 모델을 쓰면 VCC를 3V3에 연결하고 분압 없이 사용할 수 있습니다.',
    ],
    src: ['pico.implrust.com HC-SR04 회로', 'coolplaydev.com Pico HC-SR04'],
  },
  dht11: {
    wires: [
      { m: 'VCC (+)', p: '3V3', k: '3v3' },
      { m: 'DATA (OUT)', p: 'GP15', k: 'sig' },
      { m: 'GND (−)', p: 'GND', k: 'gnd' },
    ],
    warn: ['4핀 단품 센서는 DATA와 VCC 사이에 10kΩ 풀업 저항이 필요합니다(3핀 모듈은 내장).', '측정 간격은 2초 이상으로 합니다.'],
  },
  pir_sensor: {
    wires: [
      { m: 'VCC', p: 'VBUS', k: '5v' },
      { m: 'OUT', p: 'GP28', k: 'sig' },
      { m: 'GND', p: 'GND', k: 'gnd' },
    ],
    warn: ['HC-SR501은 전원 5V가 필요하지만 OUT은 3.3V라 GPIO에 바로 연결해도 안전합니다.', '전원 인가 후 약 30~60초 동안은 안정화 시간입니다.'],
  },
  ssd1306_oled: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'SCL', p: 'GP1', k: 'i2c', color: '#20618A' },
      { m: 'SDA', p: 'GP0', k: 'i2c' },
    ],
    warn: ['GP0=I2C0 SDA, GP1=I2C0 SCL 이므로 코드에서 I2C(0)을 사용합니다.'],
  },
  lcd1602: {
    wires: [
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'VCC', p: 'VBUS', k: '5v' },
      { m: 'SDA', p: 'GP4', k: 'i2c', via: '레벨변환 권장' },
      { m: 'SCL', p: 'GP5', k: 'i2c', via: '레벨변환 권장', color: '#20618A' },
    ],
    warn: [
      'I2C 백팩(PCF8574)을 5V로 쓰면 SDA/SCL이 5V로 풀업되어 Pico GPIO에 무리가 갑니다. 양방향 레벨 시프터를 쓰는 것이 안전합니다(공식 pico-examples 권장).',
      'GP4/GP5 는 I2C0 입니다 → 코드에서 I2C(0, sda=Pin(4), scl=Pin(5)).',
    ],
    src: ['raspberrypi/pico-examples lcd_1602_i2c README', 'pico.implrust.com LCD 회로'],
  },
  neopixel: {
    wires: [
      { m: '5V', p: 'VBUS', k: '5v' },
      { m: 'DIN', p: 'GP15', k: 'sig', via: '330Ω' },
      { m: 'GND', p: 'GND', k: 'gnd' },
    ],
    warn: ['LED 8개 이하는 USB 전원(VBUS)으로 충분하지만, 많이 쓰면 별도 5V 전원과 GND 공통 연결이 필요합니다.', '데이터선의 330Ω 저항은 신호 반사를 줄여 줍니다(권장).'],
    src: ['core-electronics WS2812B with Pico'],
  },
  servo: {
    wires: [
      { m: 'GND (갈색)', p: 'GND', k: 'gnd' },
      { m: 'VCC (빨강)', p: 'VBUS', k: '5v' },
      { m: 'Signal (주황)', p: 'GP19', k: 'pwm' },
    ],
    warn: ['서보 2개 이상 또는 큰 서보는 순간 전류가 커서 별도 5V 전원을 쓰고 GND를 공통으로 연결합니다.'],
  },
  joystick: {
    wires: [
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: '+5V(VCC)', p: '3V3', k: '3v3' },
      { m: 'VRx', p: 'GP26', k: 'adc' },
      { m: 'VRy', p: 'GP27', k: 'adc', color: '#2E6B1F' },
      { m: 'SW', p: 'GP22', k: 'sig' },
    ],
    adc: { pin: 'GP26', ch: 0, label: 'X축' },
    warn: ['모듈에 +5V라고 적혀 있어도 반드시 3V3에 연결합니다. 5V를 주면 VRx/VRy 출력이 3.3V를 넘습니다.'],
  },
  rfid_rc522: {
    wires: [
      { m: 'SDA(CS)', p: 'GP5', k: 'spi' },
      { m: 'SCK', p: 'GP2', k: 'spi', color: '#A32E70' },
      { m: 'MOSI', p: 'GP3', k: 'spi', color: '#C2185B' },
      { m: 'MISO', p: 'GP4', k: 'spi', color: '#7B1F52' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'RST', p: 'GP0', k: 'sig' },
      { m: '3.3V', p: '3V3', k: '3v3' },
    ],
    warn: ['RC522는 3.3V 전용입니다. 5V에 연결하면 모듈이 손상됩니다.', 'IRQ 핀은 연결하지 않습니다.'],
    src: ["Tom's Hardware RFID with Pico", '38-3d.co.uk RC522 3.3V'],
  },
  mpu6050: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'SCL', p: 'GP5', k: 'i2c', color: '#20618A' },
      { m: 'SDA', p: 'GP4', k: 'i2c' },
    ],
    warn: ['GP4/GP5는 I2C0(기본 I2C)입니다 → I2C(0, sda=Pin(4), scl=Pin(5)). 주소 0x68(AD0=GND).'],
  },
  gp2y10: {
    wires: [
      { m: '① V-LED', p: 'VBUS', k: '5v', via: '150Ω (+220µF→GND)' },
      { m: '② LED-GND', p: 'GND', k: 'gnd' },
      { m: '③ LED', p: 'GP7', k: 'sig' },
      { m: '④ S-GND', p: 'GND', k: 'gnd' },
      { m: '⑤ Vo', p: 'GP28', k: 'adc', via: '분압 10kΩ/20kΩ' },
      { m: '⑥ Vcc', p: 'VBUS', k: '5v' },
    ],
    adc: { pin: 'GP28', ch: 2, label: '먼지 센서 출력(분압 후)' },
    warn: [
      'V-LED에는 150Ω 저항을 직렬로, V-LED와 GND 사이에는 220µF 콘덴서를 연결합니다(모듈에 동봉).',
      'GP7은 ③ LED 제어핀에 연결합니다. LOW=적외선 LED 켜짐.',
      'Vo는 먼지가 많으면 3.3V를 넘을 수 있어 10kΩ/20kΩ 분압 후 GP28에 연결하고, 코드에서 전압×1.5로 환산합니다.',
    ],
    src: ['Sharp GP2Y1010AU0F 데이터시트', 'makerguides.com GP2Y1010AU0F', 'arduino.cc 포럼 배선'],
  },
  gps_neo6m: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'RX', p: 'GP4', k: 'uart', color: '#5B4394' },
      { m: 'TX', p: 'GP5', k: 'uart' },
      { m: 'GND', p: 'GND', k: 'gnd' },
    ],
    warn: ['TX↔RX는 서로 엇갈려 연결합니다: GPS TX → GP5(UART1 RX), GPS RX ← GP4(UART1 TX).', '실내에서는 위성 수신이 어렵습니다. 창가/실외에서 수 분 기다리세요.'],
  },
  soil_moisture: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'AO', p: 'GP26', k: 'adc' },
    ],
    adc: { pin: 'GP26', ch: 0, label: '토양 수분(젖을수록 값 감소)' },
    warn: ['저항식 센서는 전류가 계속 흐르면 부식됩니다. 정전용량식(Capacitive v1.2)을 권장합니다.'],
  },
  flame_sensor: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'AO', p: 'GP27', k: 'adc' },
    ],
    adc: { pin: 'GP27', ch: 1, label: '불꽃 세기(가까울수록 값 감소)' },
  },
  ph_meter: {
    wires: [
      { m: 'V+', p: 'VBUS', k: '5v' },
      { m: 'G', p: 'GND', k: 'gnd' },
      { m: 'Po', p: 'GP26', k: 'adc', via: '분압 10kΩ/20kΩ' },
    ],
    adc: { pin: 'GP26', ch: 0, label: 'pH 모듈 출력(분압 후)' },
    warn: ['5V로 동작하는 pH 모듈은 출력이 3.3V를 넘을 수 있어 10kΩ/20kΩ 분압 후 연결하고, 코드에서 전압×1.5로 환산합니다.', 'pH 4/7 표준액으로 반드시 보정하세요.'],
  },
  tds_meter: {
    wires: [
      { m: '+', p: '3V3', k: '3v3' },
      { m: '−', p: 'GND', k: 'gnd' },
      { m: 'A', p: 'GP26', k: 'adc' },
    ],
    adc: { pin: 'GP26', ch: 0, label: 'TDS 출력(0~2.3V)' },
    warn: ['Gravity TDS 모듈은 3.3V 전원에서 출력이 0~2.3V라 분압 없이 연결할 수 있습니다.'],
  },
  mhz19b: {
    wires: [
      { m: 'Vin', p: 'VBUS', k: '5v' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'RX', p: 'GP0', k: 'uart', color: '#5B4394' },
      { m: 'TX', p: 'GP1', k: 'uart' },
    ],
    warn: ['전원은 5V, 통신(UART)은 3.3V 레벨이라 레벨 변환이 필요 없습니다.', 'TX↔RX 엇갈림: 센서 TX → GP1(UART0 RX), 센서 RX ← GP0(UART0 TX).', '예열 3분 후 측정값이 안정됩니다.'],
    src: ['dotnet/iot Mhz19b README (UART 3.3V)'],
  },
  bh1750: {
    wires: [
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'SCL', p: 'GP17', k: 'i2c', color: '#20618A' },
      { m: 'SDA', p: 'GP16', k: 'i2c' },
    ],
    warn: ['GP16=I2C0 SDA, GP17=I2C0 SCL → I2C(0). ADDR 핀 미연결 시 주소 0x23.'],
  },
  ds3231: {
    wires: [
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'VCC', p: '3V3', k: '3v3' },
      { m: 'SDA', p: 'GP0', k: 'i2c' },
      { m: 'SCL', p: 'GP1', k: 'i2c', color: '#20618A' },
    ],
    warn: ['일부 ZS-042 모듈은 충전 회로가 있어 충전용(LIR2032)이 아닌 CR2032 배터리를 쓸 경우 충전 저항 제거가 권장됩니다.'],
  },
  relay: {
    wires: [
      { m: 'VCC', p: 'VBUS', k: '5v' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'IN', p: 'GP15', k: 'sig' },
    ],
    warn: ['⚠ 220V 가정용 전기는 학생 실습에 사용하지 마세요. 저전압(5~12V) 부하로만 실습합니다.', '많은 릴레이 모듈은 LOW에서 켜집니다(active-LOW). 동작이 반대면 on/off를 바꾸세요.', '3.3V 신호로 동작하는(3.3V 호환) 모듈을 사용하세요.'],
    src: ['core-electronics Relays with Pico', 'Raspberry Pi 포럼: Pico GPIO 5V 비허용'],
  },
  keypad: {
    wires: [
      { m: 'R1', p: 'GP10', k: 'sig' }, { m: 'R2', p: 'GP11', k: 'sig' },
      { m: 'R3', p: 'GP12', k: 'sig' }, { m: 'R4', p: 'GP13', k: 'sig' },
      { m: 'C1', p: 'GP14', k: 'sig', color: '#1E88E5' }, { m: 'C2', p: 'GP15', k: 'sig', color: '#1E88E5' },
      { m: 'C3', p: 'GP16', k: 'sig', color: '#1E88E5' }, { m: 'C4', p: 'GP17', k: 'sig', color: '#1E88E5' },
    ],
    warn: ['키패드는 전원이 필요 없습니다. 행(R)은 출력, 열(C)은 PULL_UP 입력으로 스캔합니다.'],
  },
  step_motor: {
    wires: [
      { m: 'IN1', p: 'GP10', k: 'sig' }, { m: 'IN2', p: 'GP11', k: 'sig' },
      { m: 'IN3', p: 'GP12', k: 'sig' }, { m: 'IN4', p: 'GP13', k: 'sig' },
      { m: '− (GND)', p: 'GND', k: 'gnd' },
      { m: '+ (5V)', p: 'VBUS', k: '5v' },
    ],
    warn: ['모터는 반드시 ULN2003 드라이버 보드를 거쳐 연결합니다. GPIO에 모터를 직접 연결하면 안 됩니다.'],
  },
  max7219: {
    wires: [
      { m: 'VCC', p: 'VBUS', k: '5v' },
      { m: 'GND', p: 'GND', k: 'gnd' },
      { m: 'DIN', p: 'GP3', k: 'spi', color: '#C2185B' },
      { m: 'CS', p: 'GP5', k: 'spi' },
      { m: 'CLK', p: 'GP2', k: 'spi', color: '#A32E70' },
    ],
    warn: ['MAX7219는 5V 동작 시 입력 HIGH 기준이 3.5V라 3.3V 신호가 불안정할 수 있습니다. 화면이 깨지면 레벨 시프터를 사용하세요.'],
  },
  ...WIRING_MORE,
};

// 배선 종류별 기본 선 색 (공식 핀아웃 색 + 일반 배선 관례)
export const WIRE_COLORS = {
  '5v': '#E73333', '3v3': '#F28320', gnd: '#222222',
  sig: '#3E9A2B', pwm: '#80BC49', adc: '#458031',
  i2c: '#449ED6', spi: '#E06AA8', uart: '#9C89C0',
};
