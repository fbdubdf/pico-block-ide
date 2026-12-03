// circuit.js — 코드에서 센서·부품을 찾아, 핀 모양 모듈 그림과 배선을 Pico 보드 옆에 그린다.
//  · 배선 정보는 검증된 wiring-data.js(센서 가이드와 같은 원본)를 쓰고, 신호 핀만 코드에서 찾은 번호로 바꾼다.
//  · 모듈은 보드 왼쪽/오른쪽 열에 쌓아 두고, 전체를 패널 크기에 맞게 줄여서 화면 밖으로 나가지 않게 한다.
import { WIRING, WIRE_COLORS } from './wiring-data.js?v=sinabro52';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 부품 종류 → 이름·아이콘·모듈 색
const KIND = {
    led_external: { name: 'LED', icon: 'lightbulb', pcb: '#f5f5f5', value: 'state' },
    push_button: { name: '버튼', icon: 'radio_button_checked', pcb: '#2b2b2b', value: 'input' },
    buzzer_pwm: { name: '부저', icon: 'volume_up', pcb: '#1d1d1d', value: 'pwm' },
    potentiometer: { name: '가변저항', icon: 'tune', pcb: '#1e5aa8', value: 'adc' },
    ldr_sensor: { name: '조도 센서', icon: 'light_mode', pcb: '#1e5aa8', value: 'adc' },
    soil_moisture: { name: '토양 수분 센서', icon: 'water_drop', pcb: '#1e5aa8', value: 'adc' },
    joystick: { name: '조이스틱', icon: 'joystick', pcb: '#2a2a2a', value: 'adc' },
    ultrasonic: { name: '초음파 센서', icon: 'sensors', pcb: '#1e5aa8', value: 'dist' },
    dht11: { name: '온습도 센서', icon: 'device_thermostat', pcb: '#2f7fd8', value: 'dht' },
    pir_sensor: { name: 'PIR 움직임 센서', icon: 'motion_sensor_active', pcb: '#2e7d32', value: 'input' },
    ssd1306_oled: { name: 'OLED 디스플레이', icon: 'screenshot_monitor', pcb: '#1f3b73', value: 'oled' },
    mpu6050: { name: 'MPU6050 가속도', icon: 'explore', pcb: '#1e5aa8', value: 'imu' },
    neopixel: { name: '네오픽셀', icon: 'palette', pcb: '#1d1d1d', value: 'pwm' },
    servo: { name: '서보 모터', icon: 'settings_motion_mode', pcb: '#1f4fa8', value: 'pwm' },
    rfid_rc522: { name: 'RFID RC522', icon: 'contactless', pcb: '#1e5aa8', value: 'none' },
    relay: { name: '릴레이', icon: 'electrical_services', pcb: '#1e5aa8', value: 'state' },
    traffic_light: { name: '신호등', icon: 'traffic', pcb: '#2b2b2b', value: 'none' },
    lcd1602: { name: 'LCD 1602', icon: 'tv', pcb: '#1f4fa8', value: 'none' },
    bh1750: { name: 'BH1750 조도', icon: 'wb_sunny', pcb: '#1e5aa8', value: 'none' },
    ds3231: { name: 'RTC DS3231', icon: 'schedule', pcb: '#1e5aa8', value: 'none' },
    gps_neo6m: { name: 'GPS NEO-6M', icon: 'satellite_alt', pcb: '#1e5aa8', value: 'none' },
    mhz19b: { name: 'CO2 센서', icon: 'co2', pcb: '#1d4d2b', value: 'none' },
    gp2y10: { name: '미세먼지 센서', icon: 'blur_on', pcb: '#3a3a3a', value: 'adc' },
    flame_sensor: { name: '불꽃 센서', icon: 'local_fire_department', pcb: '#1e5aa8', value: 'adc' },
    ph_meter: { name: 'pH 센서', icon: 'science', pcb: '#1e5aa8', value: 'adc' },
    tds_meter: { name: 'TDS 수질 센서', icon: 'water', pcb: '#1e5aa8', value: 'adc' },
    keypad: { name: '4x4 키패드', icon: 'dialpad', pcb: '#2b2b2b', value: 'none' },
    step_motor: { name: '스텝 모터', icon: 'settings', pcb: '#1e5aa8', value: 'none' },
    max7219: { name: 'MAX7219 도트', icon: 'grid_on', pcb: '#1e5aa8', value: 'none' },
    bluetooth: { name: '블루투스', icon: 'bluetooth', pcb: '#1e5aa8', value: 'none' },
    mq2: { name: 'MQ-2 가스', icon: 'air', pcb: '#1f4fa8', value: 'adc' }, mq3: { name: 'MQ-3 알코올', icon: 'liquor', pcb: '#1f4fa8', value: 'adc' },
    mq5: { name: 'MQ-5 메테인', icon: 'air', pcb: '#1f4fa8', value: 'adc' }, mq6: { name: 'MQ-6 LPG', icon: 'air', pcb: '#1f4fa8', value: 'adc' },
    mq7: { name: 'MQ-7 일산화탄소', icon: 'co2', pcb: '#1f4fa8', value: 'adc' }, mq8: { name: 'MQ-8 수소', icon: 'air', pcb: '#1f4fa8', value: 'adc' },
    mq135: { name: 'MQ-135 공기질', icon: 'air', pcb: '#1f4fa8', value: 'adc' }, mics6814: { name: 'MiCS-6814 공기질', icon: 'air', pcb: '#1e5aa8', value: 'none' },
    turbidity: { name: '탁도 센서', icon: 'opacity', pcb: '#2b6a3a', value: 'adc' }, ec_meter: { name: 'EC 센서', icon: 'bolt', pcb: '#1e5aa8', value: 'adc' },
    water_level: { name: '수위 센서', icon: 'water', pcb: '#b3261e', value: 'adc' }, uv_sensor: { name: '자외선 센서', icon: 'wb_sunny', pcb: '#5b3aa8', value: 'adc' },
    sound_lm393: { name: '소리 센서', icon: 'mic', pcb: '#1e5aa8', value: 'adc' }, acs712: { name: 'ACS712 전류', icon: 'electric_meter', pcb: '#b3261e', value: 'adc' },
    voltage_sensor: { name: '전압 센서', icon: 'battery_charging_full', pcb: '#b3261e', value: 'adc' }, solar_panel: { name: '태양광 패널', icon: 'solar_power', pcb: '#1d2f5e', value: 'adc' },
    fsr402: { name: 'FSR 압력', icon: 'touch_app', pcb: '#2b2b2b', value: 'adc' }, sw420: { name: 'SW-420 진동', icon: 'vibration', pcb: '#1e5aa8', value: 'input' },
    flow_sensor: { name: '유량 센서', icon: 'water_pump', pcb: '#2b2b2b', value: 'num' }, ppd42ns: { name: 'PPD42NS 미세먼지', icon: 'blur_on', pcb: '#2b2b2b', value: 'num' },
    mlx90614: { name: 'MLX90614 적외선 온도', icon: 'thermometer', pcb: '#1e5aa8', value: 'num' }, sen0322: { name: '산소 센서', icon: 'bubble_chart', pcb: '#1e5aa8', value: 'num' },
    max30102: { name: 'MAX30102 심박', icon: 'ecg_heart', pcb: '#5b3aa8', value: 'num' }, hx711: { name: '로드셀 HX711', icon: 'scale', pcb: '#2b6a3a', value: 'num' },
    vl53l0x: { name: 'VL53L0X 레이저 거리', icon: 'straighten', pcb: '#5b3aa8', value: 'num' },
    ambient_attx4: { name: '조도·소리 트리거 Attx4', icon: 'graphic_eq', pcb: '#1e5aa8', value: 'none' },
    bme280: { name: 'BME280 온도·습도·기압', icon: 'compress', pcb: '#5b3aa8', value: 'none' },
    ds18b20: { name: 'DS18B20 온도', icon: 'thermostat', pcb: '#1e5aa8', value: 'none' },
    i2c_device: { name: 'I2C 장치', icon: 'memory', pcb: '#555', value: 'none' },
    uart_device: { name: 'UART 장치', icon: 'memory', pcb: '#555', value: 'none' },
    spi_device: { name: 'SPI 장치', icon: 'memory', pcb: '#555', value: 'none' },
};

// ── 1) 코드 분석 ────────────────────────────────────────────────
// 2026-10-12 다시 작성: 센서 가이드 예제 30종 중 절반가량을 못 찾아, 코드를 바꾸면 이전 모듈이 보였다가 사라지던 문제.
// 핀 변수·튜플·리스트·변수로 넘긴 핀·버스(I2C/UART/SPI)를 따라가고, 주석·문자열의 단어(예: "PIR", "토양")를 힌트로 쓴다.
const gp = n => 'GP' + n;
const PINRE = String.raw`(?:machine\.)?Pin\(\s*(\d+)[^()]*(?:\([^()]*\)[^()]*)*\)`;
function balanced(src, start) {           // src[start] === '(' → 짝 괄호 안쪽 문자열
    let d = 0;
    for (let i = start; i < src.length; i++) { if (src[i] === '(') d++; else if (src[i] === ')' && --d === 0) return src.slice(start + 1, i); }
    return src.slice(start + 1);
}
function calls(src, name) {              // name( ... ) 호출들의 [인자, 앞쪽 할당 변수]
    const out = [], re = new RegExp(String.raw`(?:(\w+)\s*=\s*)?(?:[\w.]*\.)?\b${name}\s*\(`, 'g');
    let m; while ((m = re.exec(src))) out.push({ args: balanced(src, m.index + m[0].length - 1), var: m[1] || null, at: m.index });
    return out;
}
function splitTop(s) { const out = []; let d = 0, cur = '', q = null; for (const c of s) { if (q) { cur += c; if (c === q) q = null; continue; } if (c === '"' || c === "'") { q = c; cur += c; continue; } if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; if (c === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out; }

export function analyzeCode(code) {
    const raw = String(code || '');
    const kw = raw.toLowerCase();
    const src = raw.split('\n').map(l => { let q = null; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#') return l.slice(0, i); } return l; }).join('\n');
    const has = re => re.test(kw);
    const found = [], used = new Set();
    const add = (kind, pins, label) => {
        const list = Object.values(pins).filter(Boolean);
        if (!list.length) return;
        list.forEach(p => used.add(p));
        found.push({ id: kind + ':' + list.join(','), kind, pins, label });
    };

    // 핀 변수: a = Pin(..) / a, b = Pin(..), Pin(..) / a = [Pin(..), ...]
    const pins = {};                       // 변수 → {pin, mode, pull, line}
    const lists = {};                      // 변수 → [{pin, mode}]
    const pinInfo = text => { const m = text.match(new RegExp('^\\s*' + PINRE.replace('(\\d+)', '(\\d+)') + '\\s*$')); if (!m) return null; return { pin: +m[1], mode: /Pin\.OUT/.test(text) ? 'OUT' : /Pin\.IN/.test(text) ? 'IN' : '', pull: /PULL_UP/.test(text) ? 'up' : /PULL_DOWN/.test(text) ? 'down' : '' }; };
    for (const stmt of src.split(/\n|;/)) {
        const m = stmt.match(/^\s*([\w\s,]+?)\s*=\s*(.+)$/); if (!m || /[=!<>]=/.test(m[1])) continue;
        const names = m[1].split(',').map(s => s.trim()).filter(Boolean), rhs = m[2].trim();
        // [Pin(n, Pin.IN) for n in (10, 11, 12, 13)] 같은 목록 만들기도 핀 목록으로(2026-10-31: 키패드 예제를 못 찾았다)
        const comp = names.length === 1 && rhs.match(/^\[\s*(?:machine\.)?Pin\(\s*(\w+)\s*(,[^)]*)?\)\s+for\s+(\w+)\s+in\s+[([]\s*([\d,\s]+)[)\]]\s*\]$/);
        if (comp && comp[1] === comp[3]) { const args = comp[2] || ''; lists[names[0]] = comp[4].split(',').map(s => s.trim()).filter(Boolean).map(n => ({ pin: +n, mode: /Pin\.OUT/.test(args) ? 'OUT' : /Pin\.IN/.test(args) ? 'IN' : '', pull: /PULL_UP/.test(args) ? 'up' : '' })); continue; }
        if (/^\[.*\]$/.test(rhs) && names.length === 1) { const items = splitTop(rhs.slice(1, -1)).map(pinInfo).filter(Boolean); if (items.length) lists[names[0]] = items; continue; }
        const vals = names.length > 1 ? splitTop(rhs) : [rhs];
        names.forEach((n, i) => { const info = vals[i] && pinInfo(vals[i]); if (info && /^\w+$/.test(n)) pins[n] = { ...info, name: n }; });
    }
    const resolve = expr => { if (!expr) return null; const e = expr.trim(); const m = e.match(new RegExp('^' + PINRE)); if (m) return +m[1]; if (/^\d+$/.test(e)) return +e; if (pins[e]) return pins[e].pin; return null; };
    const kwArg = (args, k) => { const m = args.match(new RegExp(String.raw`\b${k}\s*=\s*(` + PINRE.replace('(\\d+)', '\\d+') + String.raw`|\w+)`)); return m ? resolve(m[1]) : null; };

    // I2C 버스와 장치
    const buses = {};
    for (const c of [...calls(src, 'I2C'), ...calls(src, 'SoftI2C')]) {
        const id = +(splitTop(c.args)[0] || 0) || 0;
        const sda = kwArg(c.args, 'sda') ?? (id === 1 ? 6 : 8), scl = kwArg(c.args, 'scl') ?? (id === 1 ? 7 : 9);   // rp2 기본값
        buses[c.var || '_'] = { SDA: gp(sda), SCL: gp(scl) };
    }
    const busOf = args => { const first = splitTop(args).find(a => buses[a]); return buses[first] || Object.values(buses)[0]; };
    const i2cDev = [['SSD1306_I2C', 'ssd1306_oled'], ['I2cLcd', 'lcd1602'], ['BH1750', 'bh1750'], ['DS3231', 'ds3231'], ['accel', 'mpu6050'], ['MPU6050', 'mpu6050'], ['MAX30102', 'max30102'], ['VL53L0X', 'vl53l0x']];
    const seenBus = new Set();
    for (const [cls, kind] of i2cDev) for (const c of calls(src, cls)) { if (cls === 'accel' && !/mpu6050\s*\.\s*accel/.test(src.slice(Math.max(0, c.at - 12), c.at + 20))) continue; const b = busOf(c.args); if (b && !found.some(f => f.kind === kind)) { add(kind, { ...b }); seenBus.add(b); } }
    for (const b of Object.values(buses)) if (!seenBus.has(b)) {
        const kind = has(/bme280|bmp280/) ? 'bme280' : has(/mlx90614|0x5a\b|비접촉|적외선 온도|체온/) ? 'mlx90614' : has(/sen0322|oxygen|산소/) ? 'sen0322' : has(/max3010/) ? 'max30102' : has(/vl53l0x|tof\b/) ? 'vl53l0x' : has(/lcd|1602/) ? 'lcd1602' : has(/ds3231|rtc/) ? 'ds3231' : has(/bh1750|lux/) ? 'bh1750' : has(/oled|ssd1306/) ? 'ssd1306_oled' : has(/mpu/) ? 'mpu6050' : 'i2c_device';
        add(kind, { ...b });
    }
    // UART
    for (const c of calls(src, 'UART')) {
        const id = +(splitTop(c.args)[0] || 0) || 0;
        const tx = kwArg(c.args, 'tx') ?? (id ? 4 : 0), rx = kwArg(c.args, 'rx') ?? (id ? 5 : 1);
        // UART가 여러 개면 변수 이름(gps_uart·co2_uart)으로 먼저 가른다(2026-10-31: 합친 코드에서 둘 다 GPS로 보였다)
        const v = (c.var || '').toLowerCase();
        const byVar = /gps|nmea/.test(v) ? 'gps_neo6m' : /co2|mhz|z19/.test(v) ? 'mhz19b' : /^bt|blue|hc0[56]/.test(v) ? 'bluetooth' : null;
        const kind = byVar || (has(/gps|nmea|micropygps|neo-6m/) ? 'gps_neo6m' : has(/co2|mh-?z19/) ? 'mhz19b' : has(/bluetooth|hc-0[56]|블루투스/) ? 'bluetooth' : 'uart_device');
        add(kind, kind === 'bluetooth' || kind === 'uart_device' ? { RXD: gp(tx), TXD: gp(rx) } : { RX: gp(tx), TX: gp(rx) });   // 모듈 RX ← Pico TX
    }
    // Tessel Ambient(Attx4): SoftSPI(또는 SPI) + AmbientAttx4(spi, cs, rst, irq) → SPI 세 줄 + G1·G2·G3 (2026-11-01)
    const spiCalls = [...calls(src, 'SoftSPI'), ...calls(src, 'SPI')], ambSpi = new Set();
    for (const c of calls(src, 'AmbientAttx4')) {
        const a = splitTop(c.args), pos = a.filter(x => !/^\w+\s*=(?!=)/.test(x));
        const arg = (k, i) => { const named = a.find(x => new RegExp('^' + k + '\\s*=(?!=)').test(x)); return resolve(named ? named.slice(named.indexOf('=') + 1) : pos[i]); };
        const sp = spiCalls.find(s => s.var && s.var === (pos[0] || '').trim()) || spiCalls.find(s => !ambSpi.has(s.at));
        if (sp) ambSpi.add(sp.at);
        const g = v => (v != null ? gp(v) : null), bus = k => (sp ? g(kwArg(sp.args, k)) : null);
        add('ambient_attx4', { 'SCK (5번)': bus('sck'), 'MISO (6번)': bus('miso'), 'MOSI (7번)': bus('mosi'), 'CS (8번 G1)': g(arg('cs', 1)), 'RST (9번 G2)': g(arg('rst', 2)), 'IRQ (10번 G3)': g(arg('irq', 3)) });
    }
    // SPI: MAX7219 / RC522 / 그 밖
    for (const c of calls(src, 'SPI')) {
        if (ambSpi.has(c.at)) continue;
        const sck = kwArg(c.args, 'sck'), mosi = kwArg(c.args, 'mosi'), miso = kwArg(c.args, 'miso');
        const cs = pins.cs?.pin ?? Object.values(pins).find(p => /cs|ss/i.test(p.name))?.pin;
        if (has(/max7219|matrix/)) add('max7219', { DIN: mosi != null ? gp(mosi) : 'GP3', CLK: sck != null ? gp(sck) : 'GP2', CS: cs != null ? gp(cs) : 'GP5' });
        else if (!/MFRC522/.test(src)) add('spi_device', { SCK: sck != null && gp(sck), MOSI: mosi != null && gp(mosi), MISO: miso != null && gp(miso), CS: cs != null && gp(cs) });
    }
    for (const c of calls(src, 'MFRC522')) { const g = k => (c.args.match(new RegExp(k + '\\s*=\\s*(\\d+)')) || [])[1]; add('rfid_rc522', { 'SDA(CS)': gp(g('cs') ?? 5), SCK: gp(g('sck') ?? 2), MOSI: gp(g('mosi') ?? 3), MISO: gp(g('miso') ?? 4), RST: gp(g('rst') ?? 0) }); }
    // DHT / 네오픽셀 (핀을 변수로 넘겨도 찾는다)
    for (const cls of ['DHT11', 'DHT22']) for (const c of calls(src, cls)) { const n = resolve(splitTop(c.args)[0]); if (n != null) add('dht11', { 'DATA (OUT)': gp(n) }, cls); }
    for (const c of calls(src, 'NeoPixel')) { const n = resolve(splitTop(c.args)[0]); if (n != null) add('neopixel', { DIN: gp(n) }); }
    // DS18B20: ds18x20.DS18X20(onewire.OneWire(Pin(n)))
    for (const c of calls(src, 'OneWire')) { const n = resolve(splitTop(c.args)[0]); if (n != null) add('ds18b20', { DQ: gp(n) }); }
    // 초음파
    for (const x of src.matchAll(/get_dist\(\s*(\d+)\s*,\s*(\d+)\s*\)/g)) add('ultrasonic', { Trig: gp(x[1]), Echo: gp(x[2]) });
    if (/time_pulse_us|sleep_us/.test(src) && !found.some(f => f.kind === 'ultrasonic')) {
        const echoVar = (src.match(/time_pulse_us\(\s*(\w+)/) || src.match(/while\s+(\w+)\.value\(\)/) || [])[1];
        const echo = (pins[echoVar] || Object.values(pins).find(p => p.mode === 'IN' && /echo|^e$/i.test(p.name)))?.pin;
        const trig = (Object.values(pins).find(p => p.mode === 'OUT' && /trig|^t$|tp/i.test(p.name)) || Object.values(pins).find(p => p.mode === 'OUT' && new RegExp('\\b' + p.name + '\\.(high|on|value\\(1)').test(src)))?.pin;
        if (echo != null && trig != null) add('ultrasonic', { Trig: gp(trig), Echo: gp(echo) });
    }
    // 키패드 / 스텝 모터 (핀 리스트)
    const outs = Object.entries(lists).filter(([, l]) => l.every(p => p.mode === 'OUT')), ins = Object.entries(lists).filter(([, l]) => l.every(p => p.mode === 'IN'));
    // 행을 돌아가며 출력으로 바꾸는 키패드(rows는 처음에 IN): 이름이 row·col인 목록 두 개면 키패드
    const rowL = Object.entries(lists).find(([n]) => /row/i.test(n)), colL = Object.entries(lists).find(([n]) => /col/i.test(n));
    if (rowL && colL && !outs.some(([n]) => /row/i.test(n)) && rowL[1].length >= 3 && colL[1].length >= 3)
        add('keypad', Object.fromEntries([...rowL[1].slice(0, 4).map((p, i) => ['R' + (i + 1), gp(p.pin)]), ...colL[1].slice(0, 4).map((p, i) => ['C' + (i + 1), gp(p.pin)])]));
    else if ((has(/keypad|키패드/) || (outs.some(([n]) => /row/i.test(n)) && ins.some(([n]) => /col/i.test(n)))) && outs.length && ins.length) {
        const r = outs.find(([n]) => /row/i.test(n))?.[1] || outs[0][1], c = ins.find(([n]) => /col/i.test(n))?.[1] || ins[0][1];
        add('keypad', Object.fromEntries([...r.slice(0, 4).map((p, i) => ['R' + (i + 1), gp(p.pin)]), ...c.slice(0, 4).map((p, i) => ['C' + (i + 1), gp(p.pin)])]));
    }
    for (const [n, l] of outs) if (l.length >= 4 && (has(/step|28byj|uln2003|스텝/) || /step|coil|motor/i.test(n)) && !l.some(p => used.has(gp(p.pin)))) add('step_motor', Object.fromEntries(l.slice(0, 4).map((p, i) => ['IN' + (i + 1), gp(p.pin)])));
    // 미세먼지(GP2Y10): ADC + LED 제어 핀
    // PWM: 서보 / 부저
    for (const c of calls(src, 'PWM')) {
        const n = resolve(splitTop(c.args)[0]); if (n == null || used.has(gp(n))) continue;
        const servo = (c.var && new RegExp(c.var + '\\.freq\\(\\s*50\\s*\\)').test(src)) || /freq\s*=\s*50\b/.test(c.args) || /servo|sv\d/i.test(c.var || '') || (has(/servo|서보/) && !has(/buzz|부저|tone/));
        // PWM으로 LED 밝기를 바꾸는 코드(변수 이름 led·밝기·fade)는 부저가 아니라 LED로 그린다
        const led = !servo && (/led/i.test(c.var || '') || (has(/밝기|brightness|fade|dimm/) && !has(/buzz|부저|tone|음계|note|melody/)));
        add(servo ? 'servo' : led ? 'led_external' : 'buzzer_pwm', servo ? { 'Signal (주황)': gp(n) } : led ? { '+ (긴 다리)': gp(n) } : { '+': gp(n) });
    }
    // HX711 로드셀: HX711(SCK, DT)
    for (const c of calls(src, 'HX711')) { const a = splitTop(c.args), sck = resolve(a[0]), dt = resolve(a[1]); if (sck != null && dt != null) add('hx711', { SCK: gp(sck), DT: gp(dt) }); }
    // ADC
    const adcs = [];
    for (const c of calls(src, 'ADC')) { let n = resolve(splitTop(c.args)[0]); if (n == null) continue; if (n <= 3) n += 26; if (n < 26 || n > 28) continue; if (!used.has(gp(n))) adcs.push({ pin: n, name: c.var || '' }); }
    if (adcs.length && (has(/dust|먼지|gp2y/))) {
        const led = Object.values(pins).find(p => p.mode === 'OUT' && !used.has(gp(p.pin)));
        add('gp2y10', { '③ LED': led ? gp(led.pin) : null, '⑤ Vo': gp(adcs[0].pin) }); adcs.shift();
    }
    if (adcs.length >= 2 && has(/mics-?6814|no2|nh3/)) { const [a, b, c] = adcs; add('mics6814', { 'CO(RED)': gp(a.pin), 'NO2(OX)': gp(b.pin), 'NH3': c && gp(c.pin) }); adcs.splice(0, 3); }
    const joyAdc = adcs.filter(a => /joy|vr[xy]|x_?axis|y_?axis|^x$|^y$/i.test(a.name) || has(/joystick|조이스틱/));
    if (joyAdc.length >= 2) {
        const sw = Object.values(pins).find(p => p.mode === 'IN' && /sw|btn|button/i.test(p.name));
        add('joystick', { VRx: gp(joyAdc[0].pin), VRy: gp(joyAdc[1].pin), SW: sw && gp(sw.pin) });
    }
    for (const a of adcs) {
        if (used.has(gp(a.pin))) continue;
        const t = (a.name + ' ' + kw).toLowerCase(), nm = a.name.toLowerCase();
        const pick = re => re.test(nm) || (re.test(kw) && adcs.length === 1);
        const mq = (nm.match(/mq-?(\d{1,3})/) || (adcs.length === 1 && kw.match(/mq-?(\d{1,3})/)) || [])[1];
        const gasByName = /alcohol|알코올/.test(nm) ? 'mq3' : /methane|메테인|메탄/.test(nm) ? 'mq5' : /lpg|butane|부탄/.test(nm) ? 'mq6' : /^co$|carbon|일산화/.test(nm) ? 'mq7' : /^h2$|hydrogen|수소/.test(nm) ? 'mq8' : /^air|aq\b|공기질/.test(nm) ? 'mq135' : /gas|가스|smoke|연기/.test(nm) ? 'mq2' : null;
        const basic = pick(/ldr|light|lux|bright|조도|밝기|soil|moist|수분|토양|flame|fire|불꽃|\bph|산도|tds|수질/);
        const special = basic ? null : mq && KIND['mq' + mq] ? 'mq' + mq : gasByName || (pick(/turb|탁도/) ? 'turbidity' : pick(/\bec\b|conduct|전도도/) ? 'ec_meter' : pick(/water|level|수위/) ? 'water_level' : pick(/\buv|자외선/) ? 'uv_sensor'
            : pick(/mic|sound|소리|noise/) ? 'sound_lm393' : pick(/cur|amp|acs712|전류/) ? 'acs712' : pick(/solar|panel|태양/) ? 'solar_panel' : /^v(s|olt)|volt|전압/.test(nm) ? 'voltage_sensor' : pick(/fsr|force|press|압력/) ? 'fsr402' : null);
        if (special) { const k2 = (WIRING[special]?.wires || []).find(w => w.k === 'adc')?.m || 'AO'; add(special, { [k2]: gp(a.pin) }); continue; }
        const kind = pick(/ldr|light|lux|bright|조도|밝기/) ? 'ldr_sensor' : pick(/soil|moist|수분|토양/) ? 'soil_moisture' : pick(/flame|fire|불꽃/) ? 'flame_sensor'
            : pick(/\bph|산도/) ? 'ph_meter' : pick(/tds|수질/) ? 'tds_meter' : 'potentiometer';
        const key = { ldr_sensor: 'AO (S)', soil_moisture: 'AO', flame_sensor: 'AO', ph_meter: 'Po', tds_meter: 'A', potentiometer: '가운데(와이퍼)' }[kind];
        add(kind, { [key]: gp(a.pin) });
    }
    // 남은 디지털 핀
    const left = Object.values(pins).filter(p => !used.has(gp(p.pin)));
    const outsLeft = left.filter(p => p.mode === 'OUT');
    const color = n => /^(r|red|빨)/i.test(n) ? '빨강 +' : /^(y|yellow|노)/i.test(n) ? '노랑 +' : /^(g|green|초)/i.test(n) ? '초록 +' : null;
    if (outsLeft.length >= 3 && (has(/traffic|신호등/) || outsLeft.filter(p => color(p.name)).length >= 3)) {
        const tl = {}; outsLeft.forEach(p => { const c = color(p.name); if (c && !tl[c]) tl[c] = gp(p.pin); });
        if (Object.keys(tl).length < 3) outsLeft.slice(0, 3).forEach((p, i) => { tl[['빨강 +', '노랑 +', '초록 +'][i]] = gp(p.pin); });
        add('traffic_light', tl);
    }
    // 이미 찾은 센서가 배선표에서 정해 둔 핀(예: 수위 센서 전원 GP22)은 따로 LED로 보지 않는다(2026-10-29: 가이드 예제가 '부품 두 개' 위험으로 막혔다)
    const fixedPins = new Set(found.flatMap(c => wiresFor({ ...c, pins: Object.fromEntries(Object.entries(c.pins).filter(([, v]) => v)) })).filter(w => w.k === 'sig' && /^GP\d+$/.test(w.p || '')).map(w => w.p));
    for (const p of left) {
        if (used.has(gp(p.pin))) continue;
        if (p.mode === 'OUT' && fixedPins.has(gp(p.pin))) continue;
        const n = p.name.toLowerCase();
        if (p.mode === 'OUT') {
            const relay = /relay|릴레이/.test(n) || (has(/relay|릴레이/) && outsLeft.length === 1), buz = /buz|beep|부저/.test(n);
            add(relay ? 'relay' : buz ? 'buzzer_pwm' : 'led_external', relay ? { IN: gp(p.pin) } : buz ? { '+': gp(p.pin) } : { '+ (긴 다리)': gp(p.pin) });
        } else if (p.mode === 'IN') {
            const special = /vib|shock|sw420|진동/.test(n) ? ['sw420', 'DO'] : /flow|유량/.test(n) ? ['flow_sensor', '노랑 신호'] : /ppd|dust|p1\b|먼지/.test(n) || has(/ppd42/) ? ['ppd42ns', '4 P1'] : null;
            if (special) { add(special[0], { [special[1]]: gp(p.pin) }); continue; }
            const pir = /pir|motion|움직/.test(n) || (has(/\bpir\b|motion|움직임|인체/) && p.pull !== 'up');
            add(pir ? 'pir_sensor' : 'push_button', pir ? { OUT: gp(p.pin) } : { '다리 1': gp(p.pin) });
        }
    }
    return found.slice(0, 8).map(c => ({ ...c, pins: Object.fromEntries(Object.entries(c.pins).filter(([, v]) => v)), wires: wiresFor({ ...c, pins: Object.fromEntries(Object.entries(c.pins).filter(([, v]) => v)) }) }));
}

// wiring-data의 배선에 코드에서 찾은 핀을 넣는다
function wiresFor(c) {
    const base = WIRING[c.kind]?.wires || [];
    const sigKinds = new Set(['sig', 'adc', 'pwm', 'i2c', 'spi', 'uart']);
    const keys = Object.keys(c.pins);
    let k = 0;
    const out = base.map(w => {
        if (!sigKinds.has(w.k)) return { ...w };
        const named = keys.find(key => key === w.m) ?? keys.find(key => w.m.startsWith(key)) ;
        const pin = named ? c.pins[named] : (keys[k] && !base.some(b => b.m === keys[k]) ? c.pins[keys[k]] : null);
        k++;
        return { ...w, p: pin || w.p };
    });
    // wiring-data에 없는 신호 핀(예: 조이스틱 SW 추가)
    for (const key of keys) if (!out.some(w => w.m === key || w.m.startsWith(key))) out.push({ m: key, p: c.pins[key], k: 'sig' });
    return out;
}

// ── 2) 그리기 ──────────────────────────────────────────────────
// Pico 보드 핀 id(simulator PIN_MAP)로 바꾸기
function boardPinId(p, side) {
    if (/^GP\d+$/.test(p)) return p.slice(2);
    if (p === '3V3') return '3V3OUT';
    if (p === 'VBUS') return 'VBUS';
    if (p === 'AGND') return 'GND6';
    if (p === 'GND') return side === 'right' ? 'GND5' : 'GND1';
    return p;
}
const LEFT = new Set(Array.from({ length: 16 }, (_, i) => String(i)));
function sideOf(c) {
    const sig = c.wires.filter(w => /^GP\d+$/.test(w.p)).map(w => w.p.slice(2));
    const l = sig.filter(n => LEFT.has(n)).length;
    return l >= sig.length - l ? 'left' : 'right';
}

export function renderCircuit(stage, comps, { values = {} } = {}) {
    const left = stage.querySelector('#circuit-left'), right = stage.querySelector('#circuit-right');
    if (!left || !right) return;
    left.innerHTML = ''; right.innerHTML = '';
    comps.forEach(c => {
        c.side = sideOf(c);
        const info = KIND[c.kind] || { name: c.kind, icon: 'memory', pcb: '#1e5aa8' };
        const el = document.createElement('div');
        el.className = `mod mod-${c.side}${c.ghost ? ' mod-ghost' : ''}${c.bench ? ' mod-bench' : ''}`;
        el.id = 'mod-' + c.id.replace(/[^\w-]/g, '_');
        el.dataset.kind = c.kind;
        el.style.setProperty('--pcb', info.pcb);
        el.innerHTML = `<div class="mod-body" title="${esc(info.name)}${c.label ? ' ' + esc(c.label) : ''}">
              <span class="material-symbols-rounded mod-ic" aria-hidden="true">${info.icon}</span>
              <span class="mod-nm">${esc(info.name)}${c.label ? ` <small>${esc(c.label)}</small>` : ''}</span>
              <span class="mod-val" data-val="${esc(c.id)}">${esc(values[c.id] ?? '')}</span>${VIZ.has(c.kind) ? `<span class="mod-viz mod-viz-${c.kind}" data-viz="${esc(c.id)}" aria-hidden="true"></span>` : ''}
              <span class="mod-ctl" data-ctl="${esc(c.id)}"></span>
            </div>
            <div class="mod-pins">${c.wires.map((w, i) => `<span class="mod-pin" data-w="${i}" style="--wc:${w.color || WIRE_COLORS[w.k] || '#888'}" title="${esc(w.m)} → ${esc(w.p)}${w.via ? ' (' + esc(w.via) + ')' : ''}"><i></i><b>${esc(shortName(w.m))}</b></span>`).join('')}</div>`;
        (c.side === 'left' ? left : right).appendChild(el);
    });
    stage.dataset.count = comps.length;
}
// 가상 실행 때 움직임을 그리는 부품(서보 팔·네오픽셀 점·화면 글자)
const VIZ = new Set(['servo', 'neopixel', 'ssd1306_oled', 'lcd1602', 'max7219', 'traffic_light', 'buzzer_pwm', 'relay', 'step_motor']);   // sim-viz.js가 그린다
const shortName = m => String(m).replace(/\s*\(.*\)/, '').replace('가운데', 'S').replace('다리 1', 'S').replace('다리 2', 'GND').replace(/[+−-]\s*$/, s => s.trim()).slice(0, 5);

// 배선: 모듈 핀 → 보드 핀, 같은 좌표계(스테이지 안, 확대·이동 전 크기)에서 계산
export function drawCircuitWires(stage, comps, scale = 1) {
    const svg = stage.querySelector('#circuit-wires');
    if (!svg) return;
    const sr = stage.getBoundingClientRect();
    svg.setAttribute('width', stage.offsetWidth); svg.setAttribute('height', stage.offsetHeight);
    svg.setAttribute('viewBox', `0 0 ${stage.offsetWidth} ${stage.offsetHeight}`);
    const pt = (el, edge) => { const r = el.getBoundingClientRect(); return { x: ((edge === 'l' ? r.left : edge === 'r' ? r.right : r.left + r.width / 2) - sr.left) / scale, y: (r.top + r.height / 2 - sr.top) / scale }; };
    let html = '';
    comps.forEach(c => {
        const mod = stage.querySelector('#mod-' + c.id.replace(/[^\w-]/g, '_')); if (!mod) return;
        c.wires.forEach((w, i) => {
            const pinEl = mod.querySelector(`.mod-pin[data-w="${i}"] i`);
            const target = stage.querySelector(`.pin[data-id="${boardPinId(w.p, c.side)}"]`);
            if (!pinEl || !target) return;
            const a = pt(pinEl, 'c'), b = pt(target, c.side === 'left' ? 'l' : 'r');
            const dx = Math.max(24, Math.abs(b.x - a.x) * 0.5) * (c.side === 'left' ? 1 : -1);
            const col = w.color || WIRE_COLORS[w.k] || '#888';
            html += `<path d="M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}" stroke="${col}" class="wire${w.k === 'gnd' ? ' gnd' : ''}${c.ghost ? ' ghost' : ''}"><title>${esc(w.m)} → ${esc(w.p)}</title></path>`;
            if (w.via) { const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; html += `<g class="via"><rect x="${mx - 22}" y="${my - 8}" width="44" height="16" rx="4"/><text x="${mx}" y="${my + 4}">${esc(w.via.replace('분압 ', ''))}</text></g>`; }
            target.classList.add('connected');
        });
    });
    svg.innerHTML = html;
}

export function setModuleValue(id, text) {
    document.querySelectorAll(`.mod-val[data-val="${CSS.escape(id)}"]`).forEach(e => { e.textContent = text; });
}
export { KIND as CIRCUIT_KINDS };
