// workbench-parts.js — 브레드보드 작업대의 계산 부분(화면 없음, node로 시험) 2026-10-31
//  · 부품 목록은 센서 가이드(SENSOR_DB)와 배선표(WIRING)를 그대로 읽는다(복사하지 않으니 가이드를 고치면 작업대도 바뀐다)
//  · 핀 규칙은 RP2040/RP2350 핀 기능표: ADC는 GP26~28, I²C·UART·SPI는 정해진 핀 묶음만 쓸 수 있다
//  · 자동 배정은 먼저 꽂은 부품의 핀을 절대 옮기지 않는다(학생이 이미 꽂은 선이 바뀌면 안 되니까)
import { WIRING } from './wiring-data.js?v=sinabro52';
import { SENSOR_DB } from './sensor-data.js?v=sinabro52';

export const GP = n => 'GP' + n;
export const num = p => (p == null || p === '' ? null : +String(p).replace(/^GP/, ''));
const isGP = p => /^GP\d+$/.test(String(p || ''));

// GP0~22, GP26~28만 쓴다(GP23~25·29는 Pico W/2 W에서 무선칩·전원 측정용)
export const USABLE = [...Array(23).keys(), 26, 27, 28];
export const ADC_PINS = [26, 27, 28];
// I²C SDA/SCL 쌍(앞이 기본), UART TX/RX 쌍, SPI (SCK, MOSI, MISO) 묶음
export const I2C_PAIRS = { 0: [[4, 5], [8, 9], [12, 13], [16, 17], [20, 21], [0, 1]], 1: [[6, 7], [2, 3], [10, 11], [14, 15], [18, 19], [26, 27]] };
export const UART_PAIRS = { 0: [[0, 1], [12, 13], [16, 17]], 1: [[4, 5], [8, 9], [20, 21]] };
export const SPI_SETS = { 0: [[2, 3, 4], [18, 19, 16], [6, 7, 20]], 1: [[10, 11, 12], [14, 15, 8], [26, 27, 28]] };
// 일반 디지털 핀을 고르는 순서: 아날로그 핀(26~28)과 기본 버스 핀(0·1·4·5)은 되도록 남겨 둔다
const GENERAL = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 3, 2, 16, 17, 18, 19, 20, 21, 22, 0, 1, 4, 5, 26, 27, 28];

// 작업대에 꽂을 수 없는 항목(보드 안 LED·예제 묶음·진단 코드)
const SKIP = new Set(['led_onboard', 'safe_servo', 'i2c_scanner']);
const GROUP_OF = {
    input: ['push_button', 'potentiometer', 'joystick', 'keypad', 'rfid_rc522'],
    output: ['led_external', 'traffic_light', 'buzzer_pwm', 'relay', 'servo', 'step_motor', 'neopixel'],
    display: ['ssd1306_oled', 'lcd1602', 'max7219'],
    comm: ['gps_neo6m', 'ds3231'],
};
export const GROUP_NAMES = { all: '전체', sensor: '센서', input: '입력', output: '출력', display: '화면', comm: '위치·시간' };

// 부품별 대략 전류(mA). 정확한 값은 제품마다 다르다 → 화면에도 '대략'으로 적는다
export const MA = { led_external: 10, traffic_light: 30, buzzer_pwm: 30, potentiometer: 1, ldr_sensor: 1, ultrasonic: 15, dht11: 2, pir_sensor: 1,
    ssd1306_oled: 20, lcd1602: 30, neopixel: 480, servo: 250, joystick: 1, rfid_rc522: 30, mpu6050: 4, gp2y10: 20, gps_neo6m: 45, soil_moisture: 5,
    flame_sensor: 5, ph_meter: 10, tds_meter: 6, mhz19b: 60, bh1750: 1, ds3231: 1, relay: 75, keypad: 0, step_motor: 240, max7219: 100, ds18b20: 1,
    bme280: 1, mq2: 150, mq3: 150, mq5: 150, mq6: 150, mq7: 150, mq8: 150, mq135: 150, mics6814: 40, ppd42ns: 90, turbidity: 40, ec_meter: 10,
    water_level: 20, sw420: 5, sound_lm393: 5, uv_sensor: 1, flow_sensor: 15, sen0322: 5, mlx90614: 2, max30102: 10, acs712: 13, voltage_sensor: 0,
    solar_panel: 0, hx711: 2, fsr402: 1, vl53l0x: 20, ambient_attx4: 10 };   // ambient_attx4: Tessel 하드웨어 문서의 정격 최대 10mA
const MA_NOTE = { neopixel: 'LED 8개를 흰색 최대 밝기로 켰을 때(1개당 최대 약 60mA)', servo: '움직일 때 평균, 버틸 때는 훨씬 더 써요', step_motor: '28BYJ-48 5V 기준',
    relay: '코일이 켜져 있을 때', mhz19b: '평균, 재는 순간에는 더 써요', max7219: '도트를 많이 켤수록 늘어요' };
// I²C 주소: addr(기본), alt(바꿀 수 있는 주소와 방법), also(모듈에 함께 붙은 칩이 쓰는 주소)
export const I2C_INFO = {
    ssd1306_oled: { addr: 0x3c, alt: [0x3d], how: '뒷면 주소 납땜 점퍼를 옮기면 0x3D' },
    lcd1602: { addr: 0x27, alt: [0x3f], how: '뒷면 A0~A2 점퍼로 바꿀 수 있어요(칩 종류에 따라 0x3F)' },
    bh1750: { addr: 0x23, alt: [0x5c], how: 'ADDR 핀을 3V3에 이으면 0x5C' },
    ds3231: { addr: 0x68, alt: [], also: [0x57], how: '' , note: '많이 파는 DS3231 모듈에는 기억 칩(AT24C32)이 함께 붙어 0x57도 써요' },
    mpu6050: { addr: 0x68, alt: [0x69], how: 'AD0 핀을 3V3에 이으면 0x69(코드도 0x69로)' },
    bme280: { addr: 0x76, alt: [0x77], how: 'SDO 핀을 3V3에 이으면 0x77' },
    mlx90614: { addr: 0x5a, alt: [], how: '' },
    sen0322: { addr: 0x73, alt: [0x72, 0x71, 0x70], how: '모듈의 주소 스위치로 0x70~0x73' },
    max30102: { addr: 0x57, alt: [], how: '' },
    vl53l0x: { addr: 0x29, alt: [], how: '코드로만 바꿀 수 있어요(XSHUT 핀 필요)' },
};
export const hex = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0');

// 릴레이 부하: 학생 실습은 낮은 전압의 직류만. 220V는 배선 자체를 하지 않는다.
export const RELAY_LOADS = {
    dc5: { name: '5V 직류 모터·팬', short: '팬', ok: true, note: '부하 전원은 보조 배터리·5V 어댑터로 따로. 모터면 역전압 다이오드를 달아요.' },
    dc12: { name: '12V 직류 LED 스트립·펌프', short: 'LED 스트립', ok: true, note: '12V 어댑터를 따로 써요. 극성(+, −)을 확인하고, 릴레이 접점(COM·NO)에만 이어요.' },
    ac220: { name: '220V 전등·가전(콘센트)', short: '220V 가전', ok: false, note: '학생은 220V를 직접 배선하지 않아요.' },
    iot: { name: '인증 IoT 릴레이 콘센트(선생님과 함께)', short: 'IoT 콘센트', ok: true, note: '220V는 밀폐된 인증 제품 안에서만 흐르고, 피코는 낮은 전압 제어선(+·−)만 이어요.' },
};

// 부품 이름: "HC-SR04 (초음파 거리 센서)" → 제목 '초음파 거리 센서', 모델 'HC-SR04'
export function partTitle(name) {
    const m = String(name || '').match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    if (m && /[가-힣]/.test(m[2]) && !/[가-힣]/.test(m[1])) return { title: m[2], model: m[1].trim() };
    if (m && /[가-힣]/.test(m[1])) return { title: m[1].trim(), model: m[2].trim() };
    return { title: String(name || ''), model: '' };
}

export const PARTS = SENSOR_DB.filter(s => !SKIP.has(s.id) && WIRING[s.id]).map(s => {
    const { title, model } = partTitle(s.name);
    const group = Object.keys(GROUP_OF).find(g => GROUP_OF[g].includes(s.id)) || 'sensor';
    return { id: s.id, name: s.name, title, model, group, aliases: s.aliases || '', rail: railOf(s.id) };
});
export const partInfo = id => PARTS.find(p => p.id === id) || { id, name: id, title: id, model: '', group: 'sensor', aliases: '', rail: railOf(id) };

export function railOf(id) {
    const ws = WIRING[id]?.wires || [];
    return ws.some(w => w.k === '5v') ? '5v' : ws.some(w => w.k === '3v3') ? '3v3' : 'none';
}

export function searchParts(q, group = 'all') {
    const t = String(q || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    return PARTS.filter(p => (group === 'all' || p.group === group) &&
        (!t || (p.id + p.name + p.aliases).toLowerCase().replace(/[\s_-]+/g, '').includes(t)));
}

// 배선 신호의 역할: adc / sda·scl / utx·urx(피코 쪽 TX·RX) / sck·mosi·miso·cs / gpio / 전원
export function roleOf(w) {
    if (w.k === 'adc') return 'adc';
    if (w.k === 'i2c') return /SCL/i.test(w.m) ? 'scl' : 'sda';
    if (w.k === 'uart') return /^\s*RX/i.test(w.m) ? 'utx' : 'urx';     // 모듈 RX ← 피코 TX, 모듈 TX → 피코 RX
    if (w.k === 'spi') return /MISO/i.test(w.m) ? 'miso' : /MOSI|DIN/i.test(w.m) ? 'mosi' : /SCK|CLK/i.test(w.m) ? 'sck' : 'cs';
    if (w.k === 'sig' || w.k === 'pwm') return 'gpio';
    return w.k;   // 3v3 · 5v · gnd
}
export const ROLE_NAMES = { adc: '아날로그 입력', sda: 'I²C 데이터(SDA)', scl: 'I²C 시계(SCL)', utx: 'UART 보내기(피코 TX)', urx: 'UART 받기(피코 RX)',
    sck: 'SPI 시계(SCK)', mosi: 'SPI 보내기(MOSI)', miso: 'SPI 받기(MISO)', cs: 'SPI 선택(CS)', gpio: '디지털 핀' };

// 부품의 배선(부하에 따라 바뀌는 릴레이 포함)
export function wiresOf(part) {
    if (part.id === 'relay' && part.load === 'iot')
        return [{ m: '+ (제어)', p: part.pins?.['+ (제어)'] || WIRING.relay.wires.find(w => w.m === 'IN')?.p || 'GP15', k: 'sig' }, { m: '− (제어)', p: 'GND', k: 'gnd' }];
    return (WIRING[part.id]?.wires || []).map(w => ({ ...w }));
}

let uidSeq = 0;
export const newPart = (id, extra = {}) => ({ uid: 'p' + Date.now().toString(36) + (uidSeq++).toString(36), id, pins: {}, ...(id === 'relay' ? { load: 'dc5' } : {}), ...extra });

// ── 핀 자동 배정 + 점검 ─────────────────────────────────────────
// parts: [{ uid, id, pins: { 모듈핀이름: 'GP26' }, bus?: 0|1, load? }]
// 돌려줌: { parts: [{ ...part, wires: [{m,p,k,via,role}], bus }], problems: [{level:'error'|'warn'|'info'|'ok', text, fix?, uid?, action?}], usage }
export function solve(parts) {
    const owner = new Map();               // 핀 번호 → { uid, share }
    const free = (n, uid, share) => { const o = owner.get(n); return !o || o.uid === uid || (share && o.share === share); };
    const take = (n, uid, share) => { if (!owner.has(n) || !share) owner.set(n, { uid, share }); };
    const i2cBus = { 0: null, 1: null }, uartBy = { 0: null, 1: null };
    let spi = null;                         // { inst, set:[sck,mosi,miso] }
    const problems = [], out = [];
    const nameOf = p => partInfo(p.id).title;

    for (const part of parts) {
        const ws = wiresOf(part).map(w => ({ ...w, role: roleOf(w) }));
        const want = m => num(part.pins?.[m]);
        const res = { ...part, wires: ws };
        const fail = (w, text, fix) => { w.p = null; problems.push({ level: 'error', uid: part.uid, text, fix }); };

        // 1) I²C: 같은 버스는 여러 부품이 같은 SDA·SCL을 함께 쓴다
        const sda = ws.find(w => w.role === 'sda'), scl = ws.find(w => w.role === 'scl');
        if (sda && scl) {
            let bus = part.bus === 1 ? 1 : 0;
            const asked = want(sda.m) != null ? [want(sda.m), want(scl.m)] : null;
            if (asked) { const b = [0, 1].find(k => I2C_PAIRS[k].some(q => q[0] === asked[0] && q[1] === asked[1])); if (b != null) bus = b; }
            let pair = i2cBus[bus];
            if (pair && asked && (asked[0] !== pair[0] || asked[1] !== pair[1]))
                problems.push({ level: 'warn', uid: part.uid, text: `${nameOf(part)}: I²C${bus}는 이미 GP${pair[0]}·GP${pair[1]}을 쓰고 있어서 같은 핀에 함께 이었어요.`, fix: '한 버스(I2C0 또는 I2C1)는 SDA·SCL 한 쌍만 쓸 수 있어요.' });
            if (!pair) {
                const def = [num(sda.p), num(scl.p)];
                const valid = c => c && I2C_PAIRS[bus].some(q => q[0] === c[0] && q[1] === c[1]);
                pair = [asked, def, ...I2C_PAIRS[bus]].filter(valid).find(c => free(c[0], part.uid, 'i2c' + bus) && free(c[1], part.uid, 'i2c' + bus)) || null;
                if (pair) i2cBus[bus] = pair;
            }
            if (!pair) { fail(sda, `${nameOf(part)}: I²C${bus}에 쓸 빈 핀 묶음이 없어요.`, '다른 부품의 핀을 옮기거나 부품 수를 줄여요.'); scl.p = null; }
            else { sda.p = GP(pair[0]); scl.p = GP(pair[1]); take(pair[0], part.uid, 'i2c' + bus); take(pair[1], part.uid, 'i2c' + bus); }
            res.bus = bus;
        }
        // 2) UART: 한 UART(0 또는 1)에는 장치 하나
        const utx = ws.find(w => w.role === 'utx'), urx = ws.find(w => w.role === 'urx');
        if (utx || urx) {
            const all = [0, 1].flatMap(inst => UART_PAIRS[inst].map(pr => ({ inst, pr })));
            const find = pr => pr && all.find(o => o.pr[0] === pr[0] && o.pr[1] === pr[1]);
            const asked = utx && want(utx.m) != null ? find([want(utx.m), want(urx?.m)]) : null;
            const def = find([num(utx?.p), num(urx?.p)]);
            const pick = [asked, def, ...all].filter(Boolean).find(o => (!uartBy[o.inst] || uartBy[o.inst] === part.uid) && free(o.pr[0], part.uid) && free(o.pr[1], part.uid));
            if (!pick) { const w = utx || urx; fail(w, `${nameOf(part)}: UART가 모자라요(피코는 UART0·UART1 두 개).`, 'UART 장치는 두 개까지 쓸 수 있어요.'); if (utx) utx.p = null; if (urx) urx.p = null; }
            else { uartBy[pick.inst] = part.uid; if (utx) { utx.p = GP(pick.pr[0]); take(pick.pr[0], part.uid); } if (urx) { urx.p = GP(pick.pr[1]); take(pick.pr[1], part.uid); } res.uart = pick.inst; }
        }
        // 3) SPI: SCK·MOSI·MISO는 함께 쓰고, CS는 장치마다
        const sw = ['sck', 'mosi', 'miso'].map(r => ws.find(w => w.role === r));
        if (sw[0] || sw[1]) {
            if (!spi) {
                const def = sw.map(w => num(w?.p));
                const sets = [0, 1].flatMap(inst => SPI_SETS[inst].map(set => ({ inst, set })));
                const ok = o => o.set.every((n, i) => !sw[i] || free(n, part.uid, 'spi'));
                spi = sets.find(o => o.set.every((n, i) => !sw[i] || n === def[i]) && ok(o)) || sets.find(ok) || null;
            }
            if (!spi) { fail(sw[0] || sw[1], `${nameOf(part)}: SPI 핀이 모자라요.`, '다른 부품의 핀을 옮겨 보세요.'); sw.forEach(w => { if (w) w.p = null; }); }
            else sw.forEach((w, i) => { if (!w) return; w.p = GP(spi.set[i]); take(spi.set[i], part.uid, 'spi'); });
            res.spi = spi?.inst;
        }
        // 4) 아날로그·디지털·CS: 겹치지 않는 핀 하나씩
        for (const w of ws.filter(w => ['adc', 'gpio', 'cs'].includes(w.role))) {
            const pool = w.role === 'adc' ? ADC_PINS : GENERAL;
            const okPin = n => n != null && (w.role === 'adc' ? ADC_PINS.includes(n) : USABLE.includes(n));
            const n = [want(w.m), isGP(w.p) ? num(w.p) : null, ...pool].filter(okPin).find(n => free(n, part.uid));
            if (n == null) {
                if (w.role === 'adc') fail(w, `${nameOf(part)}: 아날로그 핀(GP26·27·28) 세 개가 모두 찼어요.`, 'ADS1115 같은 ADC 확장 모듈(I²C)을 쓰거나 아날로그 센서를 줄여요.');
                else fail(w, `${nameOf(part)} ${w.m}: 남은 디지털 핀이 없어요.`, '부품 수를 줄여요.');
                continue;
            }
            if (want(w.m) != null && want(w.m) !== n) problems.push({ level: 'warn', uid: part.uid, text: `${nameOf(part)} ${w.m}: GP${want(w.m)}은 다른 부품이 쓰고 있어서 GP${n}에 이었어요.`, fix: '한 GP 핀에는 신호 부품 하나만 이어요.' });
            w.p = GP(n); take(n, part.uid);
        }
        out.push(res);
    }

    // ── 점검 ──
    const errs = problems.filter(p => p.level === 'error').length;
    // I²C 주소 충돌(같은 버스)
    for (const bus of [0, 1]) {
        const onBus = out.filter(p => p.bus === bus && I2C_INFO[p.id]);
        const seen = new Map();
        for (const p of onBus) {
            const info = I2C_INFO[p.id], addrs = [info.addr, ...(info.also || [])];
            for (const a of addrs) {
                const prev = seen.get(a);
                if (prev && prev.uid !== p.uid) {
                    const movable = [p, prev].find(x => I2C_INFO[x.id].alt?.length);
                    problems.push({ level: 'warn', uid: p.uid, text: `I²C 주소가 겹쳐요: ${partInfo(prev.id).title}와 ${partInfo(p.id).title}가 둘 다 ${hex(a)}을 써요.`,
                        fix: (movable ? `${partInfo(movable.id).title}: ${I2C_INFO[movable.id].how}. ` : '') + '또는 한 부품을 다른 I²C 버스로 옮겨요.' + (I2C_INFO[p.id].note || I2C_INFO[prev.id].note ? ' (' + (I2C_INFO[p.id].note || I2C_INFO[prev.id].note) + ')' : ''),
                        action: { type: 'bus', uid: p.uid, bus: bus ? 0 : 1 } });
                } else if (!prev) seen.set(a, p);
            }
        }
    }
    // 전류 합계(대략)
    const usage = { '3v3': 0, '5v': 0, adc: out.flatMap(p => p.wires).filter(w => w.role === 'adc' && w.p).length };
    for (const p of out) { const r = railOf(p.id); if (r !== 'none' && !(p.id === 'relay' && p.load === 'iot')) usage[r] += MA[p.id] ?? 10; }
    if (usage['3v3'] > 300) problems.push({ level: 'warn', text: `3.3V 줄 전류가 대략 ${usage['3v3']}mA예요(피코 3V3 출력은 300mA 이하 권장).`, fix: '전류를 많이 쓰는 부품은 따로 전원을 쓰고 GND만 함께 이어요.' });
    if (usage['5v'] > 450) problems.push({ level: 'warn', text: `5V(USB) 전류가 대략 ${usage['5v']}mA예요. USB 포트 하나는 보통 500mA까지예요.`, fix: 'MQ 센서·서보·네오픽셀이 많으면 5V 어댑터를 따로 쓰고 GND를 함께 이어요.' });
    for (const p of out) if (MA_NOTE[p.id] && (p.id === 'servo' || p.id === 'neopixel' || p.id === 'step_motor')) problems.push({ level: 'info', uid: p.uid, text: `${partInfo(p.id).title}: ${MA_NOTE[p.id]}.`, fix: '움직이는 부품은 따로 5V 전원을 쓰면 피코가 재부팅되지 않아요.' });
    // 5V 신호 → 저항으로 나누기(그림과 단계에 이미 들어 있음)
    for (const p of out) for (const w of p.wires) if (/분압/.test(w.via || '')) problems.push({ level: 'info', uid: p.uid, text: `${partInfo(p.id).title} ${w.m}: 5V까지 나오는 신호라 저항 두 개(${w.via.replace('분압 ', '')})로 나눠서 피코에 이어요.`, fix: '피코 핀은 3.3V까지만 견뎌요. 그림과 따라 꽂기에 저항 자리가 있어요.' });
    // 릴레이
    for (const p of out.filter(p => p.id === 'relay')) {
        const load = RELAY_LOADS[p.load] || RELAY_LOADS.dc5;
        if (!load.ok) problems.push({ level: 'error', uid: p.uid, text: '⛔ 릴레이 부하가 220V예요. 학생은 220V를 직접 배선하지 않아요.', fix: '감전·화재 위험이 있어요. 릴레이 기판 아래 납땜과 나사 단자에 220V가 그대로 드러나요. 직류 12V 이하로 연습하거나, 선생님과 함께 인증받은 IoT 릴레이 콘센트를 써요.', action: { type: 'load', uid: p.uid, load: 'iot' } });
        else if (p.load !== 'iot') problems.push({ level: 'info', uid: p.uid, text: `릴레이 부하: ${load.name}. ${load.note}`, fix: '5V 릴레이 모듈 중 Low 트리거 모듈은 피코 3.3V 신호로 꺼지지 않을 수 있어요 → 3.3V 트리거형이나 High 트리거 모듈을 써요.' });
        else problems.push({ level: 'ok', uid: p.uid, text: `릴레이 대신 IoT 릴레이 콘센트: ${load.note}` });
    }
    if (!out.length) problems.push({ level: 'info', text: '왼쪽 부품 상자에서 [꽂기]를 눌러 부품을 꽂아 보세요.' });
    else {
        if (!errs) problems.push({ level: 'ok', text: '핀이 겹치지 않아요.' });
        problems.push({ level: 'ok', text: `아날로그 핀 ${usage.adc}/3개 · 전류 대략 3.3V ${usage['3v3']}mA · 5V ${usage['5v']}mA` });
    }
    const rank = { error: 0, warn: 1, info: 2, ok: 3 };
    problems.sort((a, b) => rank[a.level] - rank[b.level]);
    return { parts: out, problems, usage };
}

// 한 신호를 바꿀 때 고를 수 있는 핀(이유와 함께)
export function pinChoices(solved, uid, m) {
    const part = solved.parts.find(p => p.uid === uid); if (!part) return [];
    const w = part.wires.find(x => x.m === m); if (!w) return [];
    const takenBy = new Map();
    for (const p of solved.parts) for (const x of p.wires) if (isGP(x.p) && p.uid !== uid) takenBy.set(num(x.p), partInfo(p.id).title);
    const label = n => `GP${n}` + (takenBy.has(n) ? ` (${takenBy.get(n)} 사용 중)` : '');
    if (w.role === 'sda' || w.role === 'scl')
        return [0, 1].flatMap(bus => I2C_PAIRS[bus].map(([a, b]) => ({ value: `${a},${b}`, text: `I2C${bus}: SDA GP${a} · SCL GP${b}`, disabled: [a, b].some(n => takenBy.has(n) && !solved.parts.some(p => p.bus === bus && p.wires.some(x => num(x.p) === n && (x.role === 'sda' || x.role === 'scl')))) })));
    if (w.role === 'utx' || w.role === 'urx')
        return [0, 1].flatMap(inst => UART_PAIRS[inst].map(([a, b]) => ({ value: `${a},${b}`, text: `UART${inst}: 피코 TX GP${a} · RX GP${b}`, disabled: [a, b].some(n => takenBy.has(n)) })));
    if (w.role === 'adc') return ADC_PINS.map(n => ({ value: String(n), text: label(n), disabled: takenBy.has(n) }));
    if (['sck', 'mosi', 'miso'].includes(w.role)) return [];   // SPI 버스는 함께 쓰므로 하나만 바꾸지 않는다
    return USABLE.map(n => ({ value: String(n), text: label(n) + (ADC_PINS.includes(n) ? ' · 아날로그 가능' : ''), disabled: takenBy.has(n) }));
}

// 고른 값을 부품에 넣는다(I²C·UART는 두 핀을 함께)
export function applyChoice(part, solvedPart, m, value) {
    const w = solvedPart.wires.find(x => x.m === m); if (!w) return part;
    const pins = { ...(part.pins || {}) };
    if (w.role === 'sda' || w.role === 'scl') {
        const [a, b] = value.split(',').map(Number);
        const sda = solvedPart.wires.find(x => x.role === 'sda'), scl = solvedPart.wires.find(x => x.role === 'scl');
        pins[sda.m] = GP(a); pins[scl.m] = GP(b);
        return { ...part, pins, bus: I2C_PAIRS[1].some(q => q[0] === a && q[1] === b) ? 1 : 0 };
    }
    if (w.role === 'utx' || w.role === 'urx') {
        const [a, b] = value.split(',').map(Number);
        const tx = solvedPart.wires.find(x => x.role === 'utx'), rx = solvedPart.wires.find(x => x.role === 'urx');
        if (tx) pins[tx.m] = GP(a); if (rx) pins[rx.m] = GP(b);
        return { ...part, pins };
    }
    pins[m] = GP(+value);
    return { ...part, pins };
}

// 풀고 난 핀을 부품에 적어 둔다(다음에 부품을 더 꽂아도 이미 꽂은 핀이 그대로 있게)
export function pinsFromSolved(solvedPart) {
    const pins = {};
    for (const w of solvedPart.wires) if (isGP(w.p) && !['3v3', '5v', 'gnd'].includes(w.role)) pins[w.m] = w.p;
    return pins;
}
