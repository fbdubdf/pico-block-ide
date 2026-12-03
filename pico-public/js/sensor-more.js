// sensor-more.js — 학교 프로젝트 수업에서 실제로 쓴 센서 추가분 (2026-10-27)
// 가스(MQ 계열·MiCS6814), 미세먼지 PPD42NS, 수질(탁도·EC·수위), 진동·소리·자외선·유량, 산소·체온·심박, 전류·전압·태양광, 로드셀·압력, VL53L0X.
// 원칙: 5V 출력 모듈은 반드시 분압해서 Pico(최대 3.3V)에 연결. 값은 '변화를 보는 실험'용이며, 가스·산소·심박 수치를 안전 판단이나 진료에 쓰지 않는다.
const DIV = '분압 10kΩ/20kΩ';   // 5V 출력 → ×2/3 → 3.3V 이하
const DIV_BIG = '분압 100kΩ/200kΩ';   // 센서 저항이 아주 큰 MiCS-6814: 같은 2/3 비율, 저항만 10배(2026-10-31)
const W5 = (m = 'VCC') => ({ m, p: 'VBUS', k: '5v' }), W3 = (m = 'VCC') => ({ m, p: '3V3', k: '3v3' }), G = (m = 'GND') => ({ m, p: 'GND', k: 'gnd' });
const I2C = [{ m: 'SDA', p: 'GP4', k: 'i2c' }, { m: 'SCL', p: 'GP5', k: 'i2c' }];

// ── MQ 가스 센서: 공통 틀 (히터 5V, AO 0~5V → 분압 → GP26) ──
const MQ = [
    ['mq2', 'MQ-2 (복합 가스: LPG·프로판·메탄·수소·연기)', 'gas', 'LPG·프로판·메탄·수소·연기에 반응하는 복합 가스 센서입니다. 어떤 가스인지 구별하지는 못하고 "공기가 깨끗할 때보다 얼마나 늘었는지"를 봅니다.', 'mq2 mq-2 가스 lpg 프로판 메탄 연기 smoke 복합가스'],
    ['mq3', 'MQ-3 (알코올)', 'alcohol', '알코올(에탄올) 증기에 민감합니다. 손 소독제를 가까이 대면 값이 바로 오릅니다. 음주 측정용 정확도는 아닙니다.', 'mq3 mq-3 알코올 에탄올 음주 alcohol'],
    ['mq5', 'MQ-5 (메테인·천연가스·LPG)', 'methane', '도시가스(메테인)와 LPG에 반응합니다. 가스레인지 근처 누출 감지 실험에 씁니다.', 'mq5 mq-5 메테인 메탄 천연가스 도시가스 lng methane'],
    ['mq6', 'MQ-6 (LPG·부탄)', 'lpg', 'LPG·부탄·프로판에 민감합니다. 휴대용 가스버너(부탄) 누출 실험에 씁니다.', 'mq6 mq-6 lpg 부탄 프로판 butane'],
    ['mq7', 'MQ-7 (일산화탄소 CO)', 'co', '일산화탄소(CO)에 민감합니다. 원래는 히터 전압을 5V(60초)·1.4V(90초)로 번갈아 주어야 정확한데, 일반 모듈은 5V를 계속 주므로 "늘었는지/줄었는지" 경향만 봅니다.', 'mq7 mq-7 일산화탄소 co 연탄 carbon monoxide'],
    ['mq8', 'MQ-8 (수소 H₂)', 'h2', '수소 기체에 민감합니다. 물 전기분해로 수소를 만드는 실험은 선생님 시연으로만 하고, 학생은 예열·환기에 따른 기준값 변화를 재요.', 'mq8 mq-8 수소 h2 hydrogen 전기분해'],
    ['mq135', 'MQ-135 (공기질: 암모니아·벤젠·연기·CO₂ 경향)', 'air', '암모니아·벤젠·알코올·연기 등에 반응하는 공기질 센서입니다. CO₂ ppm을 정확히 재는 센서는 아닙니다(CO₂는 MH-Z19B를 쓰세요).', 'mq135 mq-135 공기질 공기 오염 암모니아 벤젠 air quality'],
];
const mqCode = (v, name) => `from machine import ADC, Pin
import time

${v} = ADC(Pin(26))           # AO → 분압(10k/20k) → GP26

# 1) 예열: 처음 쓰는 센서는 24~48시간(데이터시트 판마다 다름), 평소에도 켜고 1~3분은 값이 흔들려요
print("예열 중... (실습에서는 1분)")
time.sleep(1)

# 2) 깨끗한 공기에서 기준값 재기(10번 평균)
base = 0
for i in range(10):
    base += ${v}.read_u16()
    time.sleep(0.1)
base = base / 10
print("기준값:", round(base))

while True:
    raw = ${v}.read_u16()
    volt = raw * 3.3 / 65535 * 1.5     # 분압을 되돌린 센서 출력 전압(V)
    rise = (raw - base) / base * 100 if base else 0
    print(f"DATA: ${v}={raw}, volt={volt:.2f}, rise={rise:.0f}")
    if rise > 50:
        print("${name} 값이 기준보다 50% 넘게 올랐어요. 환기하세요.")
    time.sleep(1)
`;
const mqEntries = MQ.map(([id, name, v, desc, aliases]) => ({
    id, name, category: 'Sensor', difficulty: 'medium', aliases,
    description: desc + ' 히터가 뜨거워지니 만지지 말고, 실제 가스 누출 경보 장치로 쓰지 마세요.',
    specs: ['히터·전원 5V (VBUS) · 전류 약 150mA', 'AO 출력 0~5V → 10kΩ/20kΩ 분압 후 GP26', 'DO(디지털)는 모듈의 가변저항으로 정한 기준을 넘으면 LOW', '정확한 ppm은 보정 곡선·온습도 보정이 필요(교실에서는 상대 변화로)'],
    pinout: [{ pin: 'VCC', desc: 'VBUS(5V)' }, { pin: 'GND', desc: 'GND' }, { pin: 'AO', desc: '분압 → GP26' }, { pin: 'DO', desc: '(선택) 분압 → 디지털 핀' }],
    experiment: { goal: '깨끗한 공기의 기준값과 비교해 얼마나 변하는지 봐요.', change: '기준값을 잰 뒤 손 소독제를 묻힌 면봉을 센서에서 몇 cm 떨어뜨려 30초 두어 보세요(라이터 가스나 불은 쓰지 않아요). 멀리서 살짝 가져가 보세요.', observe: '값이 오르는 속도와 원래대로 돌아오는 데 걸리는 시간을 기록해요.' },
    example_code: mqCode(v, name.split(' ')[0]),
}));
const mqWiring = Object.fromEntries(MQ.map(([id]) => [id, { wires: [W5(), G(), { m: 'AO', p: 'GP26', k: 'adc', via: DIV }], adc: { pin: 'GP26', ch: 0, label: '가스 센서 출력(분압 후)' },
    warn: ['AO는 5V까지 나와 Pico에 바로 연결하면 망가질 수 있어요. 10kΩ(위)·20kΩ(아래)로 분압해 GP26에 연결하세요.', '히터가 150mA 정도 써요. 여러 개를 쓰면 USB 전원이 모자랄 수 있어요.', 'Pico의 아날로그 핀은 GP26·27·28 세 개뿐이에요. MQ 센서를 4개 이상 쓰려면 ADS1115 같은 ADC 모듈이 필요해요.'],
    src: ['Hanwei MQ 시리즈 데이터시트', 'Raspberry Pi Pico ADC 3.3V 최대'] }]));

export const SENSOR_MORE = [
    ...mqEntries,
    {
        id: 'mics6814', name: 'MiCS-6814 (공기질 3채널: CO·NO₂·NH₃)', category: 'Sensor', difficulty: 'hard', aliases: 'mics6814 mics-6814 cjmcu-6814 공기질 no2 nh3 co 이산화질소 암모니아 multichannel gas',
        description: '센서 하나에 CO(RED)·NO₂(OX)·NH₃ 감지부가 들어 있어 세 값을 따로 읽습니다. 모듈마다 출력 방식이 달라요: 아날로그 3선(CJMCU-6814 등)과 I²C(Grove Multichannel v1). 이 예제는 아날로그 3선 모듈 기준이고, 값은 상대 변화로 봅니다.',
        specs: ['전원 5V(히터)', '아날로그 출력 3개 → 각각 분압 → GP26·GP27·GP28', 'Pico ADC 3개를 모두 써요', 'Grove I²C 모듈은 전용 라이브러리가 필요(이 예제와 다름)'],
        pinout: [{ pin: 'VCC', desc: 'VBUS(5V)' }, { pin: 'GND', desc: 'GND' }, { pin: 'CO(RED)', desc: '분압 → GP26' }, { pin: 'NO2(OX)', desc: '분압 → GP27' }, { pin: 'NH3', desc: '분압 → GP28' }],
        experiment: { goal: '세 가스 채널이 서로 다르게 반응하는지 봐요.', change: '창문을 열 때와 손 소독제 면봉을 5cm 앞에 둘 때를 비교해 보세요(유성 매직·접착제 같은 유기 용제는 센서를 망가뜨려요: SGX 데이터시트).', observe: '어느 채널이 가장 많이 변하나요?' },
        example_code: `from machine import ADC, Pin
import time

co = ADC(Pin(26))    # CO(RED)
no2 = ADC(Pin(27))   # NO2(OX)
nh3 = ADC(Pin(28))   # NH3

while True:
    print(f"DATA: co={co.read_u16()}, no2={no2.read_u16()}, nh3={nh3.read_u16()}")
    time.sleep(1)
`,
    },
    {
        id: 'ppd42ns', name: 'PPD42NS (미세먼지 입자 수)', category: 'Sensor', difficulty: 'medium', aliases: 'ppd42ns ppd42 shinyei 미세먼지 먼지 pm 입자 dust particle',
        description: '공기 속 1µm보다 큰 입자가 지나갈 때 출력이 LOW가 되는 시간을 30초 동안 모아, 입자 농도(0.01 ft³당 개수)를 계산합니다. 세워서 설치해야 하고(안의 히터로 공기가 위로 흐름), 켜고 3분은 예열해야 해요.',
        specs: ['전원 5V', 'P1 출력(1µm 이상) 0/4.5V → 분압 후 GP15', '30초 동안 LOW 시간 비율로 농도 계산', '단위: 개/0.01ft³ (µg/m³ 아님)'],
        pinout: [{ pin: '1 GND', desc: 'GND' }, { pin: '3 VCC', desc: 'VBUS(5V)' }, { pin: '4 P1', desc: '분압 → GP15' }],
        experiment: { goal: '교실 공기와 칠판 지우개를 턴 뒤의 입자 수를 비교해요.', change: '센서 근처에서 분필 가루를 살짝 날려 보세요(직접 넣지 말기).', observe: '30초마다 나오는 값의 변화를 그래프로 봐요.' },
        example_code: `from machine import Pin
import machine, time

p1 = Pin(15, Pin.IN)       # P1 → 분압 → GP15
SAMPLE_MS = 30000

while True:
    low_us = 0
    start = time.ticks_ms()
    while time.ticks_diff(time.ticks_ms(), start) < SAMPLE_MS:
        t = machine.time_pulse_us(p1, 0, 100000)   # LOW로 있던 시간(µs)
        if t > 0:
            low_us += t
    ratio = low_us / (SAMPLE_MS * 10.0)            # LOW 비율(%)
    conc = 1.1 * ratio ** 3 - 3.8 * ratio ** 2 + 520 * ratio + 0.62
    print(f"DATA: ratio={ratio:.2f}, dust={conc:.0f}")
`,
    },
    {
        id: 'turbidity', name: 'Grove 탁도 센서 (물의 흐림)', category: 'Sensor', difficulty: 'medium', aliases: 'turbidity 탁도 수질 흐림 grove 물 탁도센서 ntu',
        description: '빛이 물을 얼마나 잘 통과하는지로 물의 흐림을 봅니다. 맑은 물일수록 출력 전압이 높습니다. 센서 위쪽 회로는 방수가 아니니 아래 투명 부분만 물에 담그세요.',
        specs: ['전원 5V', '출력 0~4.5V → 분압 후 GP27', '맑을수록 전압이 높음', 'NTU로 바꾸려면 표준액 보정 필요'],
        pinout: [{ pin: 'VCC', desc: 'VBUS(5V)' }, { pin: 'GND', desc: 'GND' }, { pin: 'SIG', desc: '분압 → GP27' }],
        experiment: { goal: '맑은 물·흙탕물·우유 몇 방울 넣은 물을 비교해요.', change: '같은 컵에 흙을 조금씩 더 넣어 보세요.', observe: '전압이 얼마나 떨어지는지 표로 정리해요.' },
        example_code: `from machine import ADC, Pin
import time

turbidity = ADC(Pin(27))   # SIG → 분압(10k/20k) → GP27

while True:
    volt = turbidity.read_u16() * 3.3 / 65535 * 1.5   # 센서 출력(V)
    clear = min(100, max(0, volt / 4.2 * 100))  # 맑은 물 4.2V 기준의 상대값
    print(f"DATA: volt={volt:.2f}, clear={clear:.0f}")
    time.sleep(1)
`,
    },
    {
        id: 'ec_meter', name: 'EC 센서 (전기전도도)', category: 'Sensor', difficulty: 'hard', aliases: 'ec 전기전도도 전도도 conductivity 수질 양액 염분 tds gravity',
        description: '물에 녹은 이온이 많을수록 전기가 잘 통하는 성질로 전기전도도(mS/cm)를 잽니다. DFRobot Gravity EC 모듈 계산식(온도 25℃ 기준 보정)을 씁니다. 1413µS/cm 표준액으로 보정해야 정확해요.',
        specs: ['전원 3.3V', '출력 0~3.4V → GP26 (3.3V 전원에서는 분압 없이)', 'EC(mS/cm) = 1000×V/820/200 × K ÷ (1 + 0.0185×(온도−25))', '측정 뒤 프로브를 증류수로 헹구기'],
        pinout: [{ pin: '+', desc: '3V3' }, { pin: '−', desc: 'GND' }, { pin: 'A', desc: 'GP26' }],
        experiment: { goal: '수돗물·정수기 물·소금물의 전도도를 비교해요.', change: '물 100mL에 소금을 0.1g씩 넣어 보세요.', observe: '소금 양과 EC가 비례하나요?' },
        example_code: `from machine import ADC, Pin
import time

ec = ADC(Pin(26))
K = 1.0          # 표준액으로 보정한 값으로 바꾸기
TEMP = 25.0      # 물 온도(℃): DS18B20으로 재면 더 정확

while True:
    mv = ec.read_u16() * 3300 / 65535
    raw = 1000 * mv / 820 / 200
    value = raw * K / (1 + 0.0185 * (TEMP - 25))
    print(f"DATA: mv={mv:.0f}, ec={value:.2f}")
    time.sleep(1)
`,
    },
    {
        id: 'water_level', name: '수위 센서 (Water Level)', category: 'Sensor', difficulty: 'easy', aliases: 'water level 수위 물높이 물감지 빗물 water sensor 누수',
        description: '빨간 막대형 수위 센서는 물에 잠긴 길이에 따라 값이 커집니다. 전기가 계속 흐르면 금속 줄이 빨리 녹슬어서, 잴 때만 GP22로 전원을 켭니다.',
        specs: ['전원: GP22(잴 때만 켜기) 3.3V', 'S 출력 → GP28', '물에 담그는 부분은 줄무늬 아래까지만'],
        pinout: [{ pin: '+', desc: 'GP22 (전원 켜는 핀)' }, { pin: '−', desc: 'GND' }, { pin: 'S', desc: 'GP28' }],
        experiment: { goal: '물 높이와 값의 관계를 그래프로 만들어요.', change: '컵에 물을 1cm씩 더 부어 보세요.', observe: '물 높이가 두 배일 때 값도 두 배인가요?' },
        example_code: `from machine import ADC, Pin
import time

power = Pin(22, Pin.OUT)
level = ADC(Pin(28))

while True:
    power.on()
    time.sleep_ms(20)
    v = level.read_u16()
    power.off()              # 잴 때만 켜서 부식 줄이기
    print(f"DATA: level={v}")
    time.sleep(1)
`,
    },
    {
        id: 'sw420', name: 'SW-420 (진동·충격)', category: 'Sensor', difficulty: 'easy', aliases: 'sw420 sw-420 진동 충격 흔들림 vibration shock 지진',
        description: '스프링 스위치가 흔들리면 붙었다 떨어졌다 하면서 신호가 바뀝니다. 진동 횟수를 세어 흔들림의 세기를 봅니다. 모듈의 가변저항으로 민감도를 바꿀 수 있어요.',
        specs: ['전원 3.3V', 'DO → GP16 (진동이 있으면 신호가 바뀜, 모듈마다 HIGH/LOW 반대일 수 있음)', '아날로그 출력 없음'],
        pinout: [{ pin: 'VCC', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'DO', desc: 'GP16' }],
        experiment: { goal: '책상을 두드리는 세기에 따라 1초 동안 몇 번 바뀌는지 세어요.', change: '모듈의 가변저항을 조금 돌려 민감도를 바꿔 보세요.', observe: '같은 두드림에도 숫자가 달라지나요?' },
        example_code: `from machine import Pin
import time

vib = Pin(16, Pin.IN)
count = 0

def on_vib(p):
    global count
    count += 1

vib.irq(trigger=Pin.IRQ_RISING | Pin.IRQ_FALLING, handler=on_vib)

while True:
    print(f"DATA: vib={count}")
    if count > 10:
        print("강한 진동!")
    count = 0
    time.sleep(1)
`,
    },
    {
        id: 'sound_lm393', name: '소리 크기 (LM393 마이크 모듈)', category: 'Sensor', difficulty: 'easy', aliases: 'lm393 소리 소음 마이크 sound noise ky-038 박수 데시벨',
        description: '작은 마이크 모듈입니다. AO로 소리 파형을 읽어 짧은 시간 동안의 최대−최소(진폭)를 소리 크기로 봅니다. DO는 모듈 가변저항으로 정한 크기를 넘으면 바뀝니다. dB 값은 아닙니다.',
        specs: ['전원 3.3V', 'AO → GP27, DO → GP17(선택)', '50ms 동안 진폭으로 크기 계산'],
        pinout: [{ pin: 'VCC', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'AO', desc: 'GP27' }, { pin: 'DO', desc: 'GP17(선택)' }],
        experiment: { goal: '조용할 때·말할 때·박수 칠 때 값을 비교해요.', change: '마이크와 거리를 10cm, 50cm로 바꿔 보세요.', observe: '거리가 멀어지면 값이 얼마나 줄어드나요?' },
        example_code: `from machine import ADC, Pin
import time

mic = ADC(Pin(27))

while True:
    hi = 0
    lo = 65535
    start = time.ticks_ms()
    while time.ticks_diff(time.ticks_ms(), start) < 50:
        v = mic.read_u16()
        hi = max(hi, v)
        lo = min(lo, v)
    print(f"DATA: sound={hi - lo}")
    time.sleep(0.2)
`,
    },
    {
        id: 'uv_sensor', name: '자외선 센서 (GUVA-S12SD)', category: 'Sensor', difficulty: 'easy', aliases: 'uv 자외선 자외선지수 guva guva-s12sd ultraviolet 햇빛',
        description: '자외선(UV-A·B)이 셀수록 출력 전압이 커집니다. GUVA-S12SD 모듈은 대략 출력전압(V) ÷ 0.1 = 자외선 지수(UV Index)로 봅니다. 실내 형광등에서는 거의 0이에요.',
        specs: ['전원 3.3V', 'SIG → GP26', 'UV 지수 ≈ 전압 ÷ 0.1 (근사)'],
        pinout: [{ pin: 'VCC', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'SIG', desc: 'GP26' }],
        experiment: { goal: '그늘·햇빛·자외선 차단제를 바른 비닐 아래를 비교해요.', change: '센서 위에 선글라스 렌즈를 대 보세요.', observe: 'UV 지수가 얼마나 줄어드나요?' },
        example_code: `from machine import ADC, Pin
import time

uv = ADC(Pin(26))

while True:
    volt = uv.read_u16() * 3.3 / 65535
    index = volt / 0.1
    print(f"DATA: uv_volt={volt:.2f}, uv_index={index:.1f}")
    time.sleep(1)
`,
    },
    {
        id: 'flow_sensor', name: '유량 센서 (YF-S201 물 흐름)', category: 'Sensor', difficulty: 'medium', aliases: 'flow 유량 물흐름 yf-s201 yfs201 수도 물사용량 flow meter',
        description: '물이 흐르면 안의 날개가 돌며 펄스를 냅니다. 1초 동안 펄스 수 ÷ 7.5 = 분당 리터(L/min)입니다(YF-S201 기준, 제품마다 계수가 달라요).',
        specs: ['전원 5V', '신호 0/5V 펄스 → 분압 후 GP15', '유량(L/min) = 펄스 주파수(Hz) ÷ 7.5', '누적량(L) = 총 펄스 ÷ 450'],
        pinout: [{ pin: '빨강 VCC', desc: 'VBUS(5V)' }, { pin: '검정 GND', desc: 'GND' }, { pin: '노랑 신호', desc: '분압 → GP15' }],
        experiment: { goal: '수도꼭지를 여는 정도에 따라 유량이 어떻게 바뀌는지 봐요.', change: '1L 페트병이 찰 때까지 누적량과 실제를 비교해 계수를 고쳐 보세요.', observe: '계수 7.5가 내 센서에도 맞나요?' },
        example_code: `from machine import Pin
import time

flow = Pin(15, Pin.IN, Pin.PULL_UP)
pulses = 0
total = 0

def on_pulse(p):
    global pulses
    pulses += 1

flow.irq(trigger=Pin.IRQ_FALLING, handler=on_pulse)

while True:
    time.sleep(1)
    n = pulses
    pulses = 0
    total += n
    print(f"DATA: lpm={n / 7.5:.2f}, liters={total / 450:.2f}")
`,
    },
    {
        id: 'sen0322', name: 'DFRobot SEN0322 (산소 농도)', category: 'Sensor', difficulty: 'medium', aliases: 'sen0322 산소 oxygen o2 dfrobot 산소농도 광합성',
        description: '전기화학식 산소 센서로 공기 중 산소 농도(%vol)를 I²C로 읽습니다. 보통 공기는 약 20.9%입니다. 광합성·호흡 실험에 좋아요. 산소 결핍 위험 판단용으로 쓰지 마세요.',
        specs: ['전원 3.3~5V', 'I²C 주소 0x70~0x73(기본 0x73, 모듈 스위치)', '0~25%vol', '처음 쓸 때 공기 중에서 20.9%로 보정'],
        pinout: [{ pin: 'VCC', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'SDA', desc: 'GP4' }, { pin: 'SCL', desc: 'GP5' }],
        experiment: { goal: '밀폐 용기 안에서 식물(빛 있음/없음)의 산소 변화를 봐요.', change: '같은 용기에 빛을 비출 때와 가릴 때를 비교해 보세요.', observe: '10분 동안 산소 %가 어떻게 바뀌나요?' },
        example_code: `from machine import Pin, I2C
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
ADDR = 0x73          # 모듈 스위치에 따라 0x70~0x73

def oxygen():
    k = i2c.readfrom_mem(ADDR, 0x0A, 2)            # 보정값
    key = (k[1] * 256 + k[0]) / 1000 if (k[0] or k[1]) else 20.9 / 120
    d = i2c.readfrom_mem(ADDR, 0x03, 3)
    return key * (d[0] + d[1] / 10 + d[2] / 100)

print("I2C:", [hex(a) for a in i2c.scan()])
while True:
    print(f"DATA: o2={oxygen():.2f}")
    time.sleep(1)
`,
    },
    {
        id: 'mlx90614', name: 'MLX90614 (비접촉 적외선 온도)', category: 'Sensor', difficulty: 'easy', aliases: 'mlx90614 gy-906 적외선 체온 비접촉 온도 ir thermometer 열화상',
        description: '물체가 내는 적외선으로 닿지 않고 표면 온도를 잽니다. 물체 온도와 센서 주변 온도를 함께 읽어요. 거리가 멀면 넓은 면의 평균이 되므로 2~5cm에서 재세요. 체온계(의료용)를 대신하지 않아요.',
        specs: ['전원 3.3V (GY-906 모듈)', 'I²C 주소 0x5A, 100kHz', '물체 온도 레지스터 0x07, 주변 0x06', '온도 = 값 × 0.02 − 273.15'],
        pinout: [{ pin: 'VIN', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'SDA', desc: 'GP4' }, { pin: 'SCL', desc: 'GP5' }],
        experiment: { goal: '손바닥·이마·찬 음료 캔의 표면 온도를 비교해요.', change: '같은 손을 2cm, 10cm에서 재 보세요.', observe: '거리가 멀어지면 왜 온도가 낮게 나올까요?' },
        example_code: `from machine import Pin, I2C
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
ADDR = 0x5A

def read_temp(reg):
    d = i2c.readfrom_mem(ADDR, reg, 3)
    return (d[0] | (d[1] << 8)) * 0.02 - 273.15

while True:
    obj = read_temp(0x07)
    amb = read_temp(0x06)
    print(f"DATA: object={obj:.1f}, ambient={amb:.1f}")
    time.sleep(0.5)
`,
    },
    {
        id: 'max30102', name: 'MAX30102 (심박·산소포화도 센서)', category: 'Sensor', difficulty: 'hard', aliases: 'max30102 max30105 심박 맥박 산소포화도 spo2 heart rate pulse 혈중산소',
        description: '빨간빛·적외선을 손가락에 비춰 혈류에 따른 빛 변화를 읽습니다. 이 예제는 적외선 값의 오르내림으로 심박수를 대략 셉니다. 산소포화도(SpO₂) 계산은 보정이 많이 필요해 다루지 않으며, 진료·건강 판단에 쓰지 마세요.',
        specs: ['전원 3.3V', 'I²C 주소 0x57', '라이브러리 max30102 (n-elia, MIT): Pico에서 Run 하면 자동 설치', '손가락을 가볍게 올려 움직이지 않기'],
        pinout: [{ pin: 'VIN', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'SDA', desc: 'GP4' }, { pin: 'SCL', desc: 'GP5' }],
        experiment: { goal: '가만히 있을 때와 제자리 뛰기 뒤의 심박수를 비교해요.', change: '손가락을 세게 누를 때와 살짝 올릴 때를 비교해 보세요.', observe: '그래프에서 파형이 가장 잘 보이는 누르는 힘은?' },
        example_code: `from machine import Pin, SoftI2C
import time
from max30102 import MAX30102

i2c = SoftI2C(sda=Pin(4), scl=Pin(5), freq=400000)
sensor = MAX30102(i2c=i2c)
sensor.setup_sensor()

avg = 0
last_beat = 0
bpm = 0
was_up = False
while True:
    sensor.check()
    if sensor.available():
        ir = sensor.pop_ir_from_storage()
        avg = avg * 0.95 + ir * 0.05           # 천천히 따라가는 평균
        up = ir > avg
        if up and not was_up and ir > 10000:   # 평균 위로 올라가는 순간 = 한 박
            now = time.ticks_ms()
            gap = time.ticks_diff(now, last_beat)
            if 300 < gap < 2000:
                bpm = 60000 / gap
            last_beat = now
        was_up = up
        print(f"DATA: ir={ir}, bpm={bpm:.0f}")
    time.sleep_ms(20)
`,
    },
    {
        id: 'acs712', name: 'ACS712 (전류)', category: 'Sensor', difficulty: 'medium', aliases: 'acs712 전류 current 암페어 전력 홀센서',
        description: '선을 끊고 모듈의 단자 사이로 전류를 흘리면, 전류에 비례한 전압이 나옵니다. 0A일 때 2.5V이고 5A형은 1A당 0.185V 바뀝니다. 건전지·태양광 같은 저전압 직류만 재고, 220V 콘센트 전기는 절대 연결하지 마세요.',
        specs: ['전원 5V', 'OUT → 분압(10k/20k) → GP26', '0A = 2.5V, 5A형 185mV/A · 20A형 100mV/A · 30A형 66mV/A', '0A에서 기준값을 먼저 재면 더 정확'],
        pinout: [{ pin: 'VCC', desc: 'VBUS(5V)' }, { pin: 'GND', desc: 'GND' }, { pin: 'OUT', desc: '분압 → GP26' }, { pin: 'IP+/IP−', desc: '재고 싶은 회로에 직렬로' }],
        experiment: { goal: '모터·LED에 흐르는 전류를 재요.', change: '모터에 무게를 걸어 힘들게 할 때를 비교해 보세요.', observe: '힘들수록 전류가 늘어나나요?' },
        example_code: `from machine import ADC, Pin
import time

cur = ADC(Pin(26))
SENS = 0.185              # 5A형(V/A). 20A형 0.100, 30A형 0.066

def volt():
    s = 0
    for i in range(20):
        s += cur.read_u16()
    return s / 20 * 3.3 / 65535 * 1.5   # 분압 되돌리기

zero = volt()                          # 전류가 흐르지 않을 때 기준
print("0A 기준:", round(zero, 3), "V")
while True:
    amp = (volt() - zero) / SENS
    print(f"DATA: amp={amp:.2f}")
    time.sleep(0.5)
`,
    },
    {
        id: 'voltage_sensor', name: '전압 센서 모듈 (0~25V 분압)', category: 'Sensor', difficulty: 'easy', aliases: 'voltage 전압 전압센서 mh-electronic 0-25v 배터리 건전지 분압',
        description: '모듈 안의 저항(30kΩ/7.5kΩ)이 입력 전압을 1/5로 줄여 줍니다. Pico 아날로그 입력은 3.3V까지라 이 모듈로는 약 16V까지만 잴 수 있어요(모듈 표기 25V는 5V 보드 기준).',
        specs: ['입력 단자 VCC/GND: 재고 싶은 전압(직류, 16V 이하)', 'S → GP27, − → GND (+ 핀은 연결 안 함)', '전압 = ADC 전압 × 5'],
        pinout: [{ pin: 'S', desc: 'GP27' }, { pin: '−', desc: 'GND' }, { pin: '입력 VCC', desc: '재는 전압 +' }, { pin: '입력 GND', desc: '재는 전압 −' }],
        experiment: { goal: '새 건전지와 쓰던 건전지의 전압을 비교해요.', change: '건전지 2개를 직렬·병렬로 연결해 재 보세요.', observe: '직렬이면 전압이 두 배가 되나요?' },
        example_code: `from machine import ADC, Pin
import time

vs = ADC(Pin(27))

while True:
    v = vs.read_u16() * 3.3 / 65535 * 5   # 모듈이 1/5로 줄인 것을 되돌림
    print(f"DATA: volt={v:.2f}")
    if v > 16:
        print("Pico로 잴 수 있는 범위(16V)를 넘었어요!")
    time.sleep(1)
`,
    },
    {
        id: 'solar_panel', name: '태양광 패널 (6V) 전압 재기', category: 'Sensor', difficulty: 'easy', aliases: 'solar 태양광 태양전지 패널 solar panel 발전 에너지',
        description: '6V 태양광 패널의 전압을 분압해서 잽니다. 빛이 없을 때(개방 전압)는 7V 넘게 나올 수 있어 20kΩ/10kΩ으로 1/3로 줄입니다. 패널 전원으로 Pico를 직접 돌리지는 마세요(전압이 불안정).',
        specs: ['패널 + → 20kΩ → GP28 → 10kΩ → GND', '전압 = ADC 전압 × 3 (최대 약 9.9V)', '패널 −와 Pico GND를 연결'],
        pinout: [{ pin: '패널 +', desc: '20kΩ 거쳐 GP28' }, { pin: '패널 −', desc: 'GND' }],
        experiment: { goal: '빛의 각도와 발전 전압의 관계를 봐요.', change: '패널을 해 쪽으로 0°·30°·60° 기울여 보세요.', observe: '어느 각도에서 전압이 가장 높나요?' },
        example_code: `from machine import ADC, Pin
import time

panel = ADC(Pin(28))

while True:
    v = panel.read_u16() * 3.3 / 65535 * 3   # 20k/10k 분압 되돌리기
    print(f"DATA: solar={v:.2f}")
    time.sleep(1)
`,
    },
    {
        id: 'hx711', name: '로드셀 + HX711 (무게)', category: 'Sensor', difficulty: 'hard', aliases: 'hx711 로드셀 load cell 무게 저울 weight 체중 kg',
        description: '로드셀이 아주 조금 휘는 것을 HX711 증폭기가 숫자로 바꿉니다. ① 아무것도 없을 때 0점(tare) → ② 무게를 아는 물건으로 배율(scale)을 정해야 g 단위가 나와요. 로드셀은 화살표 방향대로, 한쪽만 고정해야 해요.',
        specs: ['HX711 전원 3.3V', 'DT → GP14, SCK → GP15', '라이브러리 hx711_gpio (robert-hh, MIT): Pico에서 Run 하면 자동 설치', '로드셀 선: 빨강 E+, 검정 E−, 흰 A−, 초록 A+ (제품마다 다를 수 있음)'],
        pinout: [{ pin: 'VCC', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'DT', desc: 'GP14' }, { pin: 'SCK', desc: 'GP15' }],
        experiment: { goal: '500mL 물병으로 배율을 맞추고 다른 물건을 재 봐요.', change: '배율을 정한 물건과 다른 무게(200g, 1kg)로 확인해 보세요.', observe: '무거울수록 오차가 커지나요?' },
        example_code: `from machine import Pin
import time
from hx711_gpio import HX711

hx = HX711(Pin(15), Pin(14))   # (SCK, DT)
print("빈 상태로 두세요… 0점 잡는 중")
hx.tare()
SCALE = 420                    # 무게를 아는 물건으로 고칠 값
hx.set_scale(SCALE)

while True:
    g = hx.get_units()
    print(f"DATA: weight={g:.0f}")
    time.sleep(0.5)
`,
    },
    {
        id: 'fsr402', name: 'FSR402 (누르는 힘 압력)', category: 'Sensor', difficulty: 'easy', aliases: 'fsr fsr402 압력 누름 힘 force pressure 방석 발판',
        description: '누를수록 저항이 줄어드는 얇은 압력 센서입니다. 10kΩ 저항과 짝을 지어 전압으로 바꿉니다. 무게(g)를 정확히 재는 용도보다 "눌렸는지, 얼마나 세게"를 보는 데 좋아요.',
        specs: ['FSR 한쪽 → 3V3, 다른 쪽 → GP26', 'GP26 ↔ GND 사이에 10kΩ', '세게 누를수록 값이 커짐'],
        pinout: [{ pin: 'FSR 다리 1', desc: '3V3' }, { pin: 'FSR 다리 2', desc: 'GP26 (+10kΩ → GND)' }],
        experiment: { goal: '손가락·손바닥·책으로 눌렀을 때 값을 비교해요.', change: '10kΩ 대신 4.7kΩ·100kΩ으로 바꿔 보세요(1kΩ처럼 작으면 FSR에 전류가 너무 많이 흘러요: Interlink 안내 1cm²당 1mA).', observe: '저항을 바꾸면 어느 힘에서 값이 잘 변하나요?' },
        example_code: `from machine import ADC, Pin
import time

fsr = ADC(Pin(26))

while True:
    v = fsr.read_u16()
    state = "세게" if v > 40000 else "살짝" if v > 8000 else "안 누름"
    print(f"DATA: force={v}")
    print(state)
    time.sleep(0.2)
`,
    },
    {
        id: 'vl53l0x', name: 'VL53L0X (레이저 거리, ToF)', category: 'Sensor', difficulty: 'medium', aliases: 'vl53l0x tof 레이저 거리 비행시간 time of flight 거리센서',
        description: '눈에 보이지 않는 레이저가 갔다 오는 시간으로 거리를 잽니다(최대 약 2m, mm 단위). 초음파보다 좁은 곳을 정확히 재지만, 햇빛 아래나 검은·투명한 물체에서는 오차가 커요.',
        specs: ['전원 3.3V', 'I²C 주소 0x29', '라이브러리 vl53l0x (kevinmcaleer, BSD-3): Pico에서 Run 하면 자동 설치', '라이브러리 설명상 약 50mm 차이가 날 수 있어 보정 필요'],
        pinout: [{ pin: 'VIN', desc: '3V3' }, { pin: 'GND', desc: 'GND' }, { pin: 'SDA', desc: 'GP4' }, { pin: 'SCL', desc: 'GP5' }],
        experiment: { goal: '자로 잰 거리와 센서 값을 비교해 보정식을 만들어요.', change: '흰 종이·검은 종이·거울을 같은 거리에 두어 보세요.', observe: '색과 재질에 따라 값이 어떻게 달라지나요?' },
        example_code: `from machine import Pin, I2C
import time
from vl53l0x import VL53L0X

i2c = I2C(0, sda=Pin(4), scl=Pin(5))
tof = VL53L0X(i2c)

while True:
    mm = tof.ping()
    print(f"DATA: dist_mm={mm}")
    time.sleep(0.2)
`,
    },
    {
        // 2026-11-01: Tessel Ambient 모듈. 원본 JS(ambient-attx4·attiny-common)와 펌웨어 C 소스를 읽고 lib/ambient_attx4.py로 옮김(실물 미확인)
        id: 'ambient_attx4', name: '조도·소리 트리거 모듈 (Tessel Ambient Attx4)', category: 'Sensor', difficulty: 'hard',
        aliases: 'ambient attx4 ambient-attx4 tessel 테셀 앰비언트 조도 빛 소리 트리거 박수 attiny44 tm-08 spi',
        description: 'Tessel 보드용으로 나온 Ambient 모듈이에요. 안에 든 ATtiny44 칩이 빛 센서(포토다이오드)와 마이크를 읽어 0.0~1.0 값으로 알려 주고, 정해 둔 값(트리거) 이상이 되면 IRQ 핀을 HIGH로 올려요. 피코와는 SPI로 이야기해요. 원본 드라이버(JavaScript)를 MicroPython으로 옮긴 ambient_attx4.py를 써요. 실제 모듈로는 아직 확인하지 못했어요.',
        specs: ['전원 3.3V (Tessel 문서: 최대 10mA)', '10핀 헤더: 1 GND · 2 3V3 · 5 SCK · 6 MISO · 7 MOSI · 8 G1(CS) · 9 G2(RST) · 10 G3(IRQ), 3 SCL·4 SDA는 쓰지 않음', 'SPI 모드 0 · 1kHz(원본 설정). 피코 하드웨어 SPI는 이만큼 느리게 못 해서 SoftSPI로 해요', '빛·소리 = 10비트 값 ÷ 1024 (0.0~1.0) · 트리거 이상이면 IRQ가 HIGH', '시작할 때 펌웨어 버전(3)·모듈 ID(8)를 확인해요. 펌웨어가 다르면 이 드라이버로는 고치지 못해요'],
        pinout: [{ pin: '1 GND', desc: 'GND' }, { pin: '2 3V3', desc: '3V3(OUT)' }, { pin: '5 SCK', desc: 'GP18' }, { pin: '6 MISO', desc: 'GP16' }, { pin: '7 MOSI', desc: 'GP19' }, { pin: '8 G1 (CS)', desc: 'GP17' }, { pin: '9 G2 (RST)', desc: 'GP20' }, { pin: '10 G3 (IRQ)', desc: 'GP21' }],
        library_required: 'ambient_attx4.py',
        references: [{ title: 'tessel/ambient-attx4 원본 드라이버·펌웨어 (MIT 또는 Apache-2.0)', url: 'https://github.com/tessel/ambient-attx4' }, { title: 'tessel/attiny-common (SPI 공통 코드)', url: 'https://github.com/tessel/attiny-common' }, { title: 'Tessel 하드웨어 문서: Ambient 모듈', url: 'https://github.com/tessel/hardware/blob/master/modules-overview.md#ambient' }],
        experiment: { goal: '빛·소리 값과 트리거가 어떻게 움직이는지 봐요.', change: '손으로 센서를 가렸다 떼고, 1m 앞에서 손뼉을 한 번 쳐 보세요.', observe: 'sound가 트리거 값(0.3) 이상일 때 "소리 트리거!"가 몇 번 나오나요?' },
        example_code: `from machine import Pin, SoftSPI
import time
from ambient_attx4 import AmbientAttx4

# 원본 Tessel 설정: SPI 모드 0, 1kHz. 피코 하드웨어 SPI는 이만큼 느리게 못 해서 SoftSPI를 써요.
spi = SoftSPI(baudrate=1000, polarity=0, phase=0, sck=Pin(18), mosi=Pin(19), miso=Pin(16))
cs = Pin(17, Pin.OUT, value=1)     # 8번 G1: 칩 선택(평소 HIGH)
rst = Pin(20, Pin.OUT, value=1)    # 9번 G2: 리셋(LOW가 되면 ATtiny가 다시 시작)
irq = Pin(21, Pin.IN)              # 10번 G3: 트리거 알림(트리거 이상이면 HIGH)

amb = AmbientAttx4(spi, cs, rst, irq)    # 리셋한 뒤 펌웨어 버전·모듈 ID를 확인해요
print("펌웨어 버전", amb.firmware_version(), "/ 모듈 ID", amb.module_id())
amb.set_sound_trigger(0.3)         # 소리가 0.3 이상이면 IRQ가 HIGH

while True:
    light = amb.light_level()      # 0.0~1.0
    sound = amb.sound_level()      # 0.0~1.0
    print(f"DATA: light={light:.3f}, sound={sound:.3f}")
    hit = amb.poll_trigger()       # 트리거가 걸렸으면 (빛, 소리), 아니면 None
    if hit:
        print("소리 트리거!", hit[1])
    time.sleep(0.5)
`,
    },
];

export const WIRING_MORE = {
    ...mqWiring,
    mics6814: { wires: [W5(), G(), { m: 'CO(RED)', p: 'GP26', k: 'adc', via: DIV_BIG }, { m: 'NO2(OX)', p: 'GP27', k: 'adc', via: DIV_BIG }, { m: 'NH3', p: 'GP28', k: 'adc', via: DIV_BIG }], warn: ['센서 저항이 수백 kΩ~MΩ이라 10kΩ/20kΩ으로 나누면 신호가 눌려 작아져요. 비율이 같은 100kΩ/200kΩ을 쓰고, 각 ADC 핀과 GND 사이에 0.1µF 콘덴서를 달아요(SGX MiCS-6814 데이터시트의 R0 범위 기준).', '세 출력 모두 분압하세요. 모듈에 부하 저항이 없는 제품은 데이터시트대로 붙여야 해요.', 'Grove(I²C) 모듈은 SDA·SCL로 연결하고 전용 라이브러리를 써요.'], src: ['SGX MiCS-6814 데이터시트'] },
    ppd42ns: { wires: [W5('3 VCC'), G('1 GND'), { m: '4 P1', p: 'GP15', k: 'sig', via: DIV }], warn: ['센서를 세워서(글자가 바로 보이게) 두세요. 안의 히터가 공기를 위로 흐르게 해요.', '켜고 3분 예열한 뒤 값을 봐요.', '출력이 4.5V라 분압해서 연결하세요.'], src: ['Shinyei PPD42NS 데이터시트', 'Seeed Grove Dust Sensor 위키(농도 계산식)'] },
    turbidity: { wires: [W5(), G(), { m: 'SIG', p: 'GP27', k: 'adc', via: DIV }], adc: { pin: 'GP27', ch: 1, label: '탁도 출력(분압 후, 맑을수록 큼)' }, warn: ['센서 윗부분(회로)은 물에 닿으면 안 돼요.', '출력이 4.5V까지 나와 분압이 필요해요.'], src: ['Seeed Grove Turbidity Sensor 위키'] },
    ec_meter: { wires: [W3('+'), G('−'), { m: 'A', p: 'GP26', k: 'adc' }], adc: { pin: 'GP26', ch: 0, label: 'EC 출력 전압' }, warn: ['EC와 TDS 프로브를 같은 물에 동시에 넣으면 서로 간섭해요.', '측정 뒤 증류수로 헹구고 말려 두세요.'], src: ['DFRobot Gravity Analog EC Sensor (DFR0300) 위키'] },
    water_level: { wires: [{ m: '+', p: 'GP22', k: 'sig' }, G('−'), { m: 'S', p: 'GP28', k: 'adc' }], adc: { pin: 'GP28', ch: 2, label: '수위(잠길수록 큼)' }, warn: ['전원을 계속 주면 금속 줄이 녹슬어요. GP22로 잴 때만 켜세요.'] },
    sw420: { wires: [W3(), G(), { m: 'DO', p: 'GP16', k: 'sig' }], warn: ['모듈 가변저항으로 민감도를 맞춰요. 너무 민감하면 가만히 있어도 신호가 바뀌어요.'] },
    sound_lm393: { wires: [W3(), G(), { m: 'AO', p: 'GP27', k: 'adc' }, { m: 'DO', p: 'GP17', k: 'sig' }], adc: { pin: 'GP27', ch: 1, label: '마이크 파형' }, warn: ['3.3V로 연결하면 AO가 3.3V를 넘지 않아요. 5V로 연결하지 마세요.'] },
    uv_sensor: { wires: [W3(), G(), { m: 'SIG', p: 'GP26', k: 'adc' }], adc: { pin: 'GP26', ch: 0, label: '자외선 출력' }, src: ['GUVA-S12SD 데이터시트'] },
    flow_sensor: { wires: [W5('빨강 VCC'), G('검정 GND'), { m: '노랑 신호', p: 'GP15', k: 'sig', via: DIV }], warn: ['신호가 5V 펄스라 분압해서 연결하세요.', '물이 들어가는 방향(화살표)을 맞추세요.'], src: ['YF-S201 제품 사양(F=7.5×Q)'] },
    sen0322: { wires: [W3(), G(), ...I2C], warn: ['I²C 주소는 모듈 뒤 스위치로 0x70~0x73 중 하나예요. i2c.scan()으로 확인하세요.'], src: ['DFRobot SEN0322 위키·DFRobot_OxygenSensor 라이브러리'] },
    mlx90614: { wires: [W3('VIN'), G(), ...I2C], warn: ['MLX90614는 100kHz I²C를 쓰세요(빠르면 값이 깨질 수 있어요).', 'MLX90614 이름 뒤 첫 글자가 A(예: MLX90614ESF-AAA)는 5V판, B·D(예: BAA)는 3V판이에요(Melexis 데이터시트 표시 규칙). 피코에는 3.3V로 쓸 수 있는 3V판이나 전압 조정기가 있는 GY-906 모듈을 써요.'], src: ['Melexis MLX90614 데이터시트'] },
    max30102: { wires: [W3('VIN'), G(), ...I2C], warn: ['손가락을 너무 세게 누르면 혈류가 막혀 파형이 사라져요.', '건강 판단에 쓰지 마세요.'], src: ['n-elia/MAX30102-MicroPython-driver'] },
    acs712: { wires: [W5(), G(), { m: 'OUT', p: 'GP26', k: 'adc', via: DIV }], adc: { pin: 'GP26', ch: 0, label: '전류 센서 출력(분압 후)' }, warn: ['220V 콘센트 전기는 절대 연결하지 마세요. 건전지·태양광처럼 낮은 직류만 재요.', '출력 2.5V(0A)~5V라 분압이 필요해요.'], src: ['Allegro ACS712 데이터시트'] },
    voltage_sensor: { wires: [{ m: 'S', p: 'GP27', k: 'adc' }, G('−')], adc: { pin: 'GP27', ch: 1, label: '전압 센서 출력(×5)' }, warn: ['재는 전압이 16V를 넘으면 Pico가 망가질 수 있어요.', '모듈의 + 핀은 연결하지 않아요.'] },
    solar_panel: { wires: [{ m: '패널 +', p: 'GP28', k: 'adc', via: '20kΩ (GP28→10kΩ→GND)' }, G('패널 −')], adc: { pin: 'GP28', ch: 2, label: '패널 전압(×3)' }, warn: ['분압 저항 없이 패널을 GP28에 바로 연결하지 마세요.'] },
    hx711: { wires: [W3(), G(), { m: 'DT', p: 'GP14', k: 'sig' }, { m: 'SCK', p: 'GP15', k: 'sig' }], warn: ['로드셀 한쪽은 단단히 고정하고 다른 쪽에만 무게가 걸리게 하세요.', '배율(SCALE)은 무게를 아는 물건으로 직접 맞춰야 해요.'], src: ['robert-hh/hx711', 'Avia HX711 데이터시트'] },
    fsr402: { wires: [W3('FSR 다리 1'), { m: 'FSR 다리 2', p: 'GP26', k: 'adc', via: '10kΩ → GND' }], adc: { pin: 'GP26', ch: 0, label: '누르는 힘' }, src: ['Interlink FSR 402 데이터시트'] },
    vl53l0x: { wires: [W3('VIN'), G(), ...I2C], warn: ['보호 필름이 붙어 있으면 떼고 쓰세요.'], src: ['ST VL53L0X 데이터시트', 'kevinmcaleer/vl53l0x'] },
    // Tessel 모듈 포트 10핀(tessel-hardware-overview) → Pico SPI0(GP18 SCK·GP19 TX·GP16 RX·GP17 CSn). G1·G2·G3 = CS·RST·IRQ는 attiny-common 배정(2026-11-01)
    ambient_attx4: { wires: [G('GND (1번)'), W3('3V3 (2번)'), { m: 'SCK (5번)', p: 'GP18', k: 'spi', color: '#A32E70' }, { m: 'MISO (6번)', p: 'GP16', k: 'spi', color: '#7B1F52' }, { m: 'MOSI (7번)', p: 'GP19', k: 'spi', color: '#C2185B' },
        { m: 'CS (8번 G1)', p: 'GP17', k: 'spi' }, { m: 'RST (9번 G2)', p: 'GP20', k: 'sig' }, { m: 'IRQ (10번 G3)', p: 'GP21', k: 'sig' }],
        warn: ['실물 미확인: 원본 드라이버와 펌웨어 소스를 읽고 옮긴 배선·코드예요. 실제 모듈과 피코로는 확인하지 못했어요.', '처음 해 보는 학생은 KY-018 조도 모듈과 LM393 소리 모듈(아날로그 두 개)로 같은 빛·소리 트리거를 먼저 만들어 보세요. 부품을 구하기 쉽고 배선이 단순해요.',
            '모듈 전원은 3.3V예요. 5V(VBUS)에 잇지 마세요.', '3번 SCL·4번 SDA는 원본 드라이버가 쓰지 않아 잇지 않아요. 모듈 기판에서 어디에 이어졌는지는 실물 미확인이에요.',
            'G1=CS·G2=RST·G3=IRQ는 원본 드라이버(attiny-common)의 배정을 따랐어요. 모듈 회로도는 링크가 끊겨 확인하지 못했어요.', 'IRQ(G3)는 ATtiny가 HIGH·LOW를 직접 내보내요. Pico 2 W는 내부 풀다운 오류(E9)가 있으니 풀다운 없이 Pin.IN으로 읽어요.'],
        src: ['tessel/ambient-attx4 index.js·펌웨어 C 소스(MIT 또는 Apache-2.0)', 'tessel/attiny-common lib/index.js(SPI 1kHz·CS 지연 30µs)', 'tessel/hardware: Ambient TM-08-03·모듈 포트 10핀 배치'] },
};
