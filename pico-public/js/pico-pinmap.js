// pico-pinmap.js — Raspberry Pi Pico 2 W 40핀 핀맵 (단일 기준 데이터)
// 출처(교차검증):
//  - Raspberry Pi 공식 핀아웃 PDF: https://datasheets.raspberrypi.com/picow/pico-2-w-pinout.pdf
//  - pico2.pinout.xyz (핀별 SPI/I2C/UART/PWM 기능표)
//  - Pico 2 W 데이터시트 RP-008304-DS (3V3 OUT 300mA 권장, GPIO 3.3V 전용 등)
// 색상: 공식 핀아웃 PDF 범례에서 직접 샘플링한 값.

export const PIN_COLORS = {
    power:   { bg: '#E73333', fg: '#FFFFFF', name: '전원(Power)' },
    gnd:     { bg: '#363A44', fg: '#FFFFFF', name: '접지(Ground)' },
    gpio:    { bg: '#80BC49', fg: '#14300A', name: 'GPIO / PIO / PWM' },
    adc:     { bg: '#458031', fg: '#FFFFFF', name: 'ADC(아날로그 입력)' },
    agnd:    { bg: '#9ABA8F', fg: '#14300A', name: 'ADC 접지' },
    uart:    { bg: '#9C89C0', fg: '#FFFFFF', name: 'UART' },
    uartDef: { bg: '#5B4394', fg: '#FFFFFF', name: 'UART (기본)' },
    spi:     { bg: '#E58DBC', fg: '#4A0F2C', name: 'SPI' },
    spiDef:  { bg: '#A32E70', fg: '#FFFFFF', name: 'SPI (기본)' },
    i2c:     { bg: '#449ED6', fg: '#FFFFFF', name: 'I2C' },
    i2cDef:  { bg: '#20618A', fg: '#FFFFFF', name: 'I2C (기본)' },
    system:  { bg: '#F5ADAE', fg: '#5A1A1B', name: '시스템 제어' },
    debug:   { bg: '#EB8326', fg: '#FFFFFF', name: '디버깅' },
    wl:      { bg: '#E3E25A', fg: '#3A3A08', name: '무선칩(CYW43439) GPIO' },
};

// MicroPython/pico-sdk 기본 버스: UART0=GP0/1, I2C0=GP4/5, SPI0=GP16~19
const DEF = { uart: [0, 1], i2c: [4, 5], spi: [16, 17, 18, 19] };

// GP별 대체 기능 (pico2.pinout.xyz 표 그대로)
const GP_FUNCS = {
    0:  ['SPI0 RX', 'I2C0 SDA', 'UART0 TX', 'PWM0 A'],
    1:  ['SPI0 CSn', 'I2C0 SCL', 'UART0 RX', 'PWM0 B'],
    2:  ['SPI0 SCK', 'I2C1 SDA', 'UART0 CTS', 'PWM1 A'],
    3:  ['SPI0 TX', 'I2C1 SCL', 'UART0 RTS', 'PWM1 B'],
    4:  ['SPI0 RX', 'I2C0 SDA', 'UART1 TX', 'PWM2 A'],
    5:  ['SPI0 CSn', 'I2C0 SCL', 'UART1 RX', 'PWM2 B'],
    6:  ['SPI0 SCK', 'I2C1 SDA', 'UART1 CTS', 'PWM3 A'],
    7:  ['SPI0 TX', 'I2C1 SCL', 'UART1 RTS', 'PWM3 B'],
    8:  ['SPI1 RX', 'I2C0 SDA', 'UART1 TX', 'PWM4 A'],
    9:  ['SPI1 CSn', 'I2C0 SCL', 'UART1 RX', 'PWM4 B'],
    10: ['SPI1 SCK', 'I2C1 SDA', 'UART1 CTS', 'PWM5 A'],
    11: ['SPI1 TX', 'I2C1 SCL', 'UART1 RTS', 'PWM5 B'],
    12: ['SPI1 RX', 'I2C0 SDA', 'UART0 TX', 'PWM6 A'],
    13: ['SPI1 CSn', 'I2C0 SCL', 'UART0 RX', 'PWM6 B'],
    14: ['SPI1 SCK', 'I2C1 SDA', 'UART0 CTS', 'PWM7 A'],
    15: ['SPI1 TX', 'I2C1 SCL', 'UART0 RTS', 'PWM7 B'],
    16: ['SPI0 RX', 'I2C0 SDA', 'UART0 TX', 'PWM0 A'],
    17: ['SPI0 CSn', 'I2C0 SCL', 'UART0 RX', 'PWM0 B'],
    18: ['SPI0 SCK', 'I2C1 SDA', 'UART0 CTS', 'PWM1 A'],
    19: ['SPI0 TX', 'I2C1 SCL', 'UART0 RTS', 'PWM1 B'],
    20: ['SPI0 RX', 'I2C0 SDA', 'UART1 TX', 'PWM2 A'],
    21: ['SPI0 CSn', 'I2C0 SCL', 'UART1 RX', 'PWM2 B'],
    22: ['SPI0 SCK', 'I2C1 SDA', 'UART1 CTS', 'PWM3 A'],
    26: ['ADC0', 'SPI1 SCK', 'I2C1 SDA', 'UART1 CTS', 'PWM5 A'],
    27: ['ADC1', 'SPI1 TX', 'I2C1 SCL', 'UART1 RTS', 'PWM5 B'],
    28: ['ADC2', 'SPI1 RX', 'I2C0 SDA', 'UART0 TX', 'PWM6 A'],
};

// 물리 핀 1~40 (보드 USB가 위, 왼쪽 열 1~20 위→아래, 오른쪽 열 40~21 위→아래)
const P = (n, name, type, desc, gp = null) => ({ n, name, type, desc, gp });
export const PICO_PINS = [
    P(1, 'GP0', 'gpio', '범용 입출력. 기본 UART0 TX(시리얼 송신)', 0),
    P(2, 'GP1', 'gpio', '범용 입출력. 기본 UART0 RX(시리얼 수신)', 1),
    P(3, 'GND', 'gnd', '접지(0V)'),
    P(4, 'GP2', 'gpio', '범용 입출력. SPI0 SCK / I2C1 SDA', 2),
    P(5, 'GP3', 'gpio', '범용 입출력. SPI0 TX / I2C1 SCL', 3),
    P(6, 'GP4', 'gpio', '범용 입출력. 기본 I2C0 SDA', 4),
    P(7, 'GP5', 'gpio', '범용 입출력. 기본 I2C0 SCL', 5),
    P(8, 'GND', 'gnd', '접지(0V)'),
    P(9, 'GP6', 'gpio', '범용 입출력. SPI0 SCK / I2C1 SDA', 6),
    P(10, 'GP7', 'gpio', '범용 입출력. SPI0 TX / I2C1 SCL', 7),
    P(11, 'GP8', 'gpio', '범용 입출력. SPI1 RX / I2C0 SDA', 8),
    P(12, 'GP9', 'gpio', '범용 입출력. SPI1 CSn / I2C0 SCL', 9),
    P(13, 'GND', 'gnd', '접지(0V)'),
    P(14, 'GP10', 'gpio', '범용 입출력. SPI1 SCK / I2C1 SDA', 10),
    P(15, 'GP11', 'gpio', '범용 입출력. SPI1 TX / I2C1 SCL', 11),
    P(16, 'GP12', 'gpio', '범용 입출력. SPI1 RX / I2C0 SDA / UART0 TX', 12),
    P(17, 'GP13', 'gpio', '범용 입출력. SPI1 CSn / I2C0 SCL / UART0 RX', 13),
    P(18, 'GND', 'gnd', '접지(0V)'),
    P(19, 'GP14', 'gpio', '범용 입출력. SPI1 SCK / I2C1 SDA', 14),
    P(20, 'GP15', 'gpio', '범용 입출력. SPI1 TX / I2C1 SCL', 15),
    P(21, 'GP16', 'gpio', '범용 입출력. 기본 SPI0 RX(MISO)', 16),
    P(22, 'GP17', 'gpio', '범용 입출력. 기본 SPI0 CSn', 17),
    P(23, 'GND', 'gnd', '접지(0V)'),
    P(24, 'GP18', 'gpio', '범용 입출력. 기본 SPI0 SCK', 18),
    P(25, 'GP19', 'gpio', '범용 입출력. 기본 SPI0 TX(MOSI)', 19),
    P(26, 'GP20', 'gpio', '범용 입출력. I2C0 SDA / UART1 TX', 20),
    P(27, 'GP21', 'gpio', '범용 입출력. I2C0 SCL / UART1 RX', 21),
    P(28, 'GND', 'gnd', '접지(0V)'),
    P(29, 'GP22', 'gpio', '범용 입출력. SPI0 SCK / I2C1 SDA', 22),
    P(30, 'RUN', 'system', '리셋: GND에 잠깐 연결하면 보드가 재시작'),
    P(31, 'GP26', 'gpio', 'ADC0 아날로그 입력(0~3.3V) 겸 GPIO', 26),
    P(32, 'GP27', 'gpio', 'ADC1 아날로그 입력(0~3.3V) 겸 GPIO', 27),
    P(33, 'AGND', 'agnd', 'ADC 전용 접지(아날로그 센서 GND는 여기가 가장 깨끗)'),
    P(34, 'GP28', 'gpio', 'ADC2 아날로그 입력(0~3.3V) 겸 GPIO', 28),
    P(35, 'ADC_VREF', 'adc', 'ADC 기준전압(기본 3.3V). 일반적으로 연결하지 않음'),
    P(36, '3V3(OUT)', 'power', '3.3V 출력 — 센서 전원용(권장 300mA 이하)'),
    P(37, '3V3_EN', 'system', '3.3V 레귤레이터 켜기/끄기(GND에 연결하면 3.3V 꺼짐)'),
    P(38, 'GND', 'gnd', '접지(0V)'),
    P(39, 'VSYS', 'power', '시스템 전원 입출력(1.8~5.5V). USB 사용 시 약 5V'),
    P(40, 'VBUS', 'power', 'USB 5V — 5V가 필요한 모듈의 전원'),
];

// 기능 문자열 → 색상 키
export function funcColorKey(func, gp) {
    if (/^ADC/.test(func)) return 'adc';
    if (/^PWM/.test(func)) return 'gpio';
    if (/^UART0/.test(func) && DEF.uart.includes(gp)) return 'uartDef';
    if (/^UART/.test(func)) return 'uart';
    if (/^I2C0/.test(func) && DEF.i2c.includes(gp)) return 'i2cDef';
    if (/^I2C/.test(func)) return 'i2c';
    if (/^SPI0/.test(func) && DEF.spi.includes(gp)) return 'spiDef';
    if (/^SPI/.test(func)) return 'spi';
    return 'gpio';
}

export function gpFuncs(gp) { return GP_FUNCS[gp] || []; }

// 'GP16', 'GND', '3V3', 'VBUS', 물리핀번호 등 → 핀 객체
export function findPin(ref) {
    if (typeof ref === 'number') return PICO_PINS.find(p => p.n === ref);
    const r = String(ref).toUpperCase().replace(/\s/g, '');
    const gp = r.match(/^GP(\d+)$/);
    if (gp) return PICO_PINS.find(p => p.gp === +gp[1]);
    if (r === '3V3' || r === '3.3V' || r === '3V3(OUT)') return PICO_PINS.find(p => p.n === 36);
    if (r === 'VBUS' || r === '5V') return PICO_PINS.find(p => p.n === 40);
    if (r === 'VSYS') return PICO_PINS.find(p => p.n === 39);
    if (r === 'AGND') return PICO_PINS.find(p => p.n === 33);
    if (r === 'GND') return PICO_PINS.find(p => p.n === 38); // 회로도에서는 가장 가까운 GND로 자동 배정
    const pn = r.match(/^PIN(\d+)$/);
    if (pn) return PICO_PINS.find(p => p.n === +pn[1]);
    return null;
}

// 특정 GP가 특정 기능(예: 'I2C0 SDA')을 지원하는지
export function supports(gp, func) { return gpFuncs(gp).includes(func); }
