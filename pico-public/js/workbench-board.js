// workbench-board.js — 작업대에 꽂은 부품 전부를 830홀 브레드보드 한 장(모자라면 이어 붙임)에 배치하고,
// 같은 배치 데이터로 그림(SVG)과 '따라 꽂기' 단계를 함께 만든다(그림과 단계가 늘 같도록). 2026-10-31
//  · 피코는 가운데 홈에 걸쳐 2~21열. 핀 두 줄 간격이 7칸(17.78mm)이라 1~20번 핀 = h줄, 40~21번 핀 = c줄이고, 곁에 남는 칸은 a·b, i·j 두 칸씩뿐이다. USB는 왼쪽
//  · 위 + 줄 = 3.3V(피코 36번 3V3 OUT), 위 − 줄 = GND(38번) / 아래 + 줄 = 5V(40번 VBUS), 아래 − 줄 = GND(3번)
//  · LED·버튼·가변 저항처럼 다리가 있는 부품은 실제 다리 간격대로 보드에 꽂고, 핀 머리 모듈은 보드 밖에 두고 암-수 점퍼로 잇는다
//  · 5V까지 나오는 신호는 저항 두 개(위 저항·아래 저항)로 나누고, 가운데 칸(노드)에서 피코 핀으로 잇는다
import { findPin } from './pico-pinmap.js?v=sinabro52';
import { WIRE_COLORS } from './wiring-data.js?v=sinabro52';
import { partInfo, railOf, num } from './workbench-parts.js?v=sinabro52';
import { LIVE_A, LIVE_W, liveDefs, liveOverlay, liveSkeleton } from './workbench-live.js?v=sinabro52';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = 14, X0 = 40, Y0 = 40;
const ROW = { 'T+': Y0, 'T-': Y0 + P };
'abcde'.split('').forEach((r, i) => { ROW[r] = Y0 + 3 * P + i * P; });
'fghij'.split('').forEach((r, i) => { ROW[r] = ROW.e + 2.4 * P + i * P; });
ROW['B+'] = ROW.j + 2 * P; ROW['B-'] = ROW['B+'] + P;
const colX = c => X0 + (c - 1) * P;
const RAIL_NAME = { 'T+': '위쪽 + 줄(3.3V)', 'T-': '위쪽 − 줄(GND)', 'B+': '아래쪽 + 줄(5V)', 'B-': '아래쪽 − 줄(GND)' };
const isRail = r => r.length === 2;
export const holeName = h => isRail(h.r) ? RAIL_NAME[h.r] : h.r + h.c;
export const picoHole = n => n <= 20 ? { c: 2 + (n - 1), r: 'h' } : { c: 2 + (40 - n), r: 'c' };
export const START_COL = 24, BOARD_COLS = 63;

// 저항 색띠(4색띠 기준 앞 세 줄)
const RCODE = { '10kΩ': '갈색·검정·주황', '20kΩ': '빨강·검정·주황', '1kΩ': '갈색·검정·빨강', '2kΩ': '빨강·검정·빨강', '220Ω': '빨강·빨강·갈색', '330Ω': '주황·주황·갈색', '4.7kΩ': '노랑·보라·빨강', '150Ω': '갈색·초록·갈색' };
const rName = r => RCODE[r] ? `${r}(색띠 ${RCODE[r]})` : r;

// 선 색 이름(학생이 같은 색 점퍼를 고르기 쉽게)
export function colorName(hex) {
    const m = String(hex || '').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); if (!m) return '';
    const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (l < 0.2) return '검은'; if (d < 0.12) return l > 0.8 ? '흰' : '회색';
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
    if (h < 15 || h >= 345) return '빨간'; if (h < 45) return '주황'; if (h < 65) return '노란'; if (h < 100) return l > 0.5 ? '연두' : '초록'; if (h < 165) return '초록';
    if (h < 200) return '청록'; if (h < 250) return '파란'; if (h < 290) return '보라'; return '분홍';
}

export function parseVia(w) {
    const via = w.via; if (!via) return null;
    let m = via.match(/분압\s*([\d.]+k?Ω)\s*\/\s*([\d.]+k?Ω)/); if (m) return { type: 'div', top: m[1], bot: m[2] };
    m = via.match(/^([\d.]+k?Ω)\s*\(GP\d+→([\d.]+k?Ω)→GND\)/); if (m) return { type: 'div', top: m[1], bot: m[2] };
    m = via.match(/^([\d.]+k?Ω)\s*→\s*GND/); if (m) return { type: 'pulldown', r: m[1] };
    if (w.k === '3v3' && /풀업/.test(w.m)) { m = via.match(/([\d.]+k?Ω)/); return { type: 'pullup', r: m ? m[1] : via }; }
    m = via.match(/^([\d.]+k?Ω)/); if (m) return { type: 'series', r: m[1], extra: via.slice(m[0].length).replace(/^[\s(]+|[\s)]+$/g, '') };
    return { type: 'note', text: via };
}

// ── 배치 계산 ─────────────────────────────────────────────────
// 다리를 보드에 바로 꽂는 부품(span = 다리 사이 칸 수). 나머지는 핀 머리 모듈: 보드 밖에 두고 암-수 점퍼로 잇는다.
const THROUGH = { led_external: { kind: 'led', span: 1 }, buzzer_pwm: { kind: 'buzzer', span: 3 }, potentiometer: { kind: 'pot', span: 2 }, ds18b20: { kind: 'to92', span: 1 }, push_button: { kind: 'button', span: 2 } };
// 핀 머리 모듈은 보드에 그대로 꽂는다. 쓰지 않는 핀(IRQ 등)도 칸을 차지하므로 실제 핀 순서를 적어 둔다.
// 제조사마다 순서가 다를 수 있어 단계 글에서 모듈에 인쇄된 이름을 확인하게 한다.
const HEADERS = {
  rfid_rc522: ['SDA(CS)', 'SCK', 'MOSI', 'MISO', 'IRQ', 'GND', 'RST', '3.3V'],
  mpu6050: ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT'],
  bme280: ['VCC/VIN', 'GND', 'SCL', 'SDA'],
  ssd1306_oled: ['GND', 'VCC', 'SCL', 'SDA'],
  lcd1602: ['GND', 'VCC', 'SDA', 'SCL'],
  bh1750: ['VCC', 'GND', 'SCL', 'SDA', 'ADDR'],
  ds3231: ['32K', 'SQW', 'SCL', 'SDA', 'VCC', 'GND'],
  mlx90614: ['VIN', 'GND', 'SCL', 'SDA'],
  max30102: ['VIN', 'SDA', 'SCL', 'INT', 'IRD', 'RD', 'GND'],
  vl53l0x: ['VIN', 'GND', 'SCL', 'SDA', 'GPIO1', 'XSHUT'],
  hx711: ['GND', 'DT', 'SCK', 'VCC'],
  ultrasonic: ['VCC', 'Trig', 'Echo', 'GND'],
  gps_neo6m: ['VCC', 'RX', 'TX', 'GND'],
  max7219: ['VCC', 'GND', 'DIN', 'CS', 'CLK'],
  joystick: ['GND', '+5V(VCC)', 'VRx', 'VRy', 'SW'],
  sound_lm393: ['AO', 'GND', 'VCC', 'DO'],
  soil_moisture: ['VCC', 'GND', 'DO', 'AO'], flame_sensor: ['VCC', 'GND', 'DO', 'AO'],
  mq2: ['VCC', 'GND', 'DO', 'AO'], mq3: ['VCC', 'GND', 'DO', 'AO'], mq5: ['VCC', 'GND', 'DO', 'AO'], mq6: ['VCC', 'GND', 'DO', 'AO'], mq7: ['VCC', 'GND', 'DO', 'AO'], mq8: ['VCC', 'GND', 'DO', 'AO'], mq135: ['VCC', 'GND', 'DO', 'AO'],
};
// 선이 달려 나오거나 보드에 꽂을 수 없는 부품: 선을 보드 칸으로 잇는다
const WIRED = new Set(['servo', 'step_motor', 'neopixel', 'keypad', 'gp2y10', 'flow_sensor', 'ph_meter', 'tds_meter', 'ec_meter', 'turbidity', 'water_level', 'solar_panel', 'fsr402', 'voltage_sensor', 'relay', 'ppd42ns', 'mhz19b', 'traffic_light']);
const R_SPAN = 4;       // 1/4W 저항 다리를 구부려 꽂는 칸 수
const showModel = m => /\d/.test(m || '') ? m : '';
const legLabel = m => String(m).replace(/\s*\(.*\)\s*/, '').trim() || String(m);

// solved = workbench-parts.solve() 결과 → { cols, wires:[], resistors:[], modules:[], steps:[], picoUsed:Map }
export function layout(solved, opts = {}) {
    const parts = solved.parts || [];
    const used = new Set();                         // 쓴 구멍 'r:c'
    const key = (r, c) => r + ':' + c;
    const steps = [], wires = [], resistors = [], modules = [], notes = [];
    const picoUsed = new Map();                     // 물리 핀 번호 → 핀 이름
    const step = (text, extra = {}) => { steps.push({ i: steps.length, text, ...extra }); return steps.length - 1; };
    const color = k => WIRE_COLORS[k] || '#444';

    // 한 피코 핀을 셋 이상이 함께 쓰면(I²C·SPI) 곁의 두 칸으로는 모자라 공용 칸을 하나 만든다
    const pinUse = new Map();
    for (const p of parts) for (const w of p.wires) if (/^GP\d+$/.test(w.p || '')) { const q = findPin(w.p); if (q) pinUse.set(q.n, (pinUse.get(q.n) || 0) + 1); }
    let cTop = START_COL, cBot = START_COL;
    const busCol = new Map();
    for (const [n, count] of pinUse) if (count >= 3) { const c = []; for (let i = 0; i < Math.max(1, Math.ceil((count - 1) / 3)); i++) { c.push(cTop); cTop += 2; } busCol.set(n, { cols: c, at: 0, left: count }); }

    // 1) 자리 잡기
    const placed = parts.map(p => {
        const foot = THROUGH[p.id], half = railOf(p.id) === '5v' && !(p.id === 'relay' && p.load === 'iot') ? 'bot' : 'top', top = half === 'top';
        const legs = p.wires.filter(w => parseVia(w)?.type !== 'pullup');
        const viaOf = w => parseVia(w)?.type;
        if (foot?.kind === 'button') {            // 네 다리 버튼: 가운데 홈에 걸친다. 대각선 다리끼리 쓰면 방향이 틀려도 안전하다
            const start = Math.max(cTop, cBot), legAt = {}; legs.forEach((w, i) => { legAt[w.m] = i ? { r: 'f', c: start + 2 } : { r: 'e', c: start }; });
            cTop = cBot = start + 5;
            for (const [r, c] of [['e', start], ['e', start + 2], ['f', start], ['f', start + 2]]) used.add(key(r, c));
            return { p, half, foot, legs, legAt, nodes: {}, start };
        }
        const start = top ? cTop : cBot, legAt = {}, nodes = {}; let width;
        if (foot) {
            legs.forEach((w, i) => { legAt[w.m] = { r: top ? 'a' : 'j', c: start + i * foot.span }; used.add(key(top ? 'a' : 'j', start + i * foot.span)); });
            width = foot.span * (legs.length - 1) + 1;
            legs.forEach(w => { if (['div', 'series'].includes(viaOf(w))) { nodes[w.m] = legAt[w.m].c + R_SPAN; width = Math.max(width, R_SPAN + 2); } });
        } else if (!WIRED.has(p.id)) {            // 핀 머리 모듈: 실제 핀 순서대로 한 줄에 꽂는다. 몸체는 보드 바깥쪽으로 나간다
          const known = HEADERS[p.id] || [];
          const header = [...known, ...legs.map((w) => w.m).filter((m) => !known.includes(m))];
          const row = top ? 'a' : 'j', bodyW = Math.max(header.length, (opts.live && LIVE_W[p.id]) || 5);
          header.forEach((m, i) => { const hole = { r: row, c: start + i }; used.add(key(row, start + i)); if (legs.some((w) => w.m === m)) legAt[m] = hole; });
          let k = 0; legs.forEach((w) => { if (['div', 'series'].includes(viaOf(w))) nodes[w.m] = start + bodyW + 1 + 2 * k++; });
          width = bodyW + (k ? 1 + 2 * k : 0);
          for (let c = start; c < start + bodyW; c++) for (const rail of top ? ['T+', 'T-'] : ['B+', 'B-']) used.add(key(rail, c));   // 몸체가 덮는 전원 줄 칸
          if (top) cTop = start + width + 2; else cBot = start + width + 2;
          return { p, half, foot: { kind: 'plug', span: 1 }, legs, legAt, nodes, start, header, bodyW };
        } else {                                  // 선이 달린 부품: 저항이 필요한 선만 보드에 칸을 잡는다
          let c = start;
          legs.forEach(w => { const v = viaOf(w); if (v === 'div' || v === 'series') { legAt[w.m] = { r: top ? 'a' : 'j', c }; nodes[w.m] = c + R_SPAN; used.add(key(legAt[w.m].r, c)); c += R_SPAN + 2; } else if (v === 'pulldown') { legAt[w.m] = { r: top ? 'a' : 'j', c }; used.add(key(legAt[w.m].r, c)); c += 2; } });
          width = Math.max(c - start, legs.length + 1, 8);
        }
        if (top) cTop = start + width + 2; else cBot = start + width + 2;
        return { p, half, foot, legs, legAt, nodes, start };
    });
    const cols = Math.max(BOARD_COLS, cTop - 2, cBot - 2);
    const extended = cols > BOARD_COLS;

    // 구멍 고르기: 같은 열 a~e(또는 f~j)는 이어져 있으니 빈 줄 아무 데나
    const holeIn = (c, rows) => { const r = rows.find(r => !used.has(key(r, c))) || rows[rows.length - 1]; used.add(key(r, c)); return { r, c }; };
    const railHole = (rail, near) => {
        for (let d = 0; d < cols; d++) for (const c of [near + d, near - d]) {
            if (c < 1 || c > cols || c % 6 === 0 || used.has(key(rail, c))) continue;
            used.add(key(rail, c)); return { r: rail, c };
        }
        return { r: rail, c: near };
    };
    const picoFree = n => { const h = picoHole(n); return holeIn(h.c, h.r === 'c' ? ['b', 'a'] : ['i', 'j']); };
    const jumper = (a, b, col, st, extra = {}) => { wires.push({ a, b, color: col, step: st, ...extra }); };

    // 2) 피코
    step('피코를 브레드보드 가운데 홈에 걸쳐 꽂아요. USB 단자가 왼쪽을 보게 하고, 1번 핀이 h2, 40번 핀이 c2에 들어가요. 핀 두 줄 사이가 7칸이라 c줄과 h줄에 들어가고, 선을 꽂을 칸은 핀마다 위쪽 a·b, 아래쪽 i·j만 남아요. 핀이 모두 들어갔는지 옆에서 봐요.', { kind: 'pico' });

    // 3) 피코 → 전원 줄(필요한 것만)
    const need = { 'T+': false, 'T-': false, 'B+': false, 'B-': false };
    for (const pl of placed) for (const w of pl.p.wires) {
        const v = parseVia(w);
        if (w.k === '3v3' || v?.type === 'pullup') need['T+'] = true;
        if (w.k === '5v') need['B+'] = true;
        const gnd = pl.foot?.kind === 'button' ? 'B-' : pl.half === 'top' ? 'T-' : 'B-';
        if (w.k === 'gnd' || v?.type === 'div' || v?.type === 'pulldown' || /µF/.test(w.via || '')) need[gnd] = true;
    }
    const railPin = { 'T+': [36, '3V3(OUT)', '3v3'], 'T-': [38, 'GND', 'gnd'], 'B+': [40, 'VBUS', '5v'], 'B-': [3, 'GND', 'gnd'] };
    for (const rail of ['T+', 'T-', 'B+', 'B-']) {
        if (!need[rail]) continue;
        const [n, nm, k] = railPin[rail]; picoUsed.set(n, nm);
        const a = picoFree(n), b = railHole(rail, picoHole(n).c);
        const st = step(`${colorName(color(k))} 선: 피코 ${n}번 핀(${nm}) 옆 칸 ${holeName(a)} → ${RAIL_NAME[rail]}. 이제 이 줄 전체가 ${rail.endsWith('+') ? (rail === 'T+' ? '3.3V' : '5V') : 'GND'}예요.`
            + (rail === 'B+' ? ' 위쪽 + 줄(3.3V)과 아래쪽 + 줄(5V)은 절대 서로 잇지 않아요.' : ''), { kind: 'power' });
        jumper(a, b, color(k), st, { route: rail === 'B+' ? 'around' : '' });
    }
    if (extended) {
        const st = step(`부품이 많아 브레드보드 한 장(${BOARD_COLS}열)이 모자라요. 오른쪽에 한 장을 더 이어 붙이고, 위·아래 + 줄끼리, − 줄끼리 짧은 선으로 이어요(그림의 ${BOARD_COLS}열과 ${BOARD_COLS + 1}열 사이).`, { kind: 'power' });
        for (const rail of ['T+', 'T-', 'B+', 'B-']) if (need[rail]) used.add(key(rail, BOARD_COLS - 1)), used.add(key(rail, BOARD_COLS + 1)), jumper({ r: rail, c: BOARD_COLS - 1 }, { r: rail, c: BOARD_COLS + 1 }, color(rail.endsWith('+') ? (rail === 'T+' ? '3v3' : '5v') : 'gnd'), st, { bridge: true });
    }
    // 여러 부품이 함께 쓰는 핀: 공용 칸
    const busMade = new Map();
    const pinHole = (n, gp, col) => {
        if (!busCol.has(n)) return { ...picoFree(n), pin: n, gp };
        const bus = busCol.get(n), rows = ['e', 'd', 'c', 'b', 'a'], free = c => rows.filter(r => !used.has(key(r, c)));
        if (!busMade.has(n)) {
            busMade.set(n, true);
            const a = picoFree(n), b = holeIn(bus.cols[0], rows);
            const st = step(`${colorName(col)} 선: 피코 ${n}번 핀(${gp}) 옆 칸 ${holeName(a)} → 공용 칸 ${holeName(b)}. ${gp}을 여러 부품이 함께 쓰니 ${bus.cols[0]}열에서 나눠요.`, { kind: 'wire' });
            jumper(a, b, col, st);
        }
        if (free(bus.cols[bus.at]).length === 1 && bus.left > 1) {   // 한 열이 차면 다음 공용 열로 잇는다
            const a = holeIn(bus.cols[bus.at], rows), b = holeIn(bus.cols[++bus.at], rows);
            const st = step(`${colorName(col)} 선: 공용 칸 ${holeName(a)} → 다음 공용 칸 ${holeName(b)}. 칸이 모자라 ${gp} 줄을 이어요.`, { kind: 'wire' });
            jumper(a, b, col, st);
        }
        bus.left--;
        const c = bus.cols[bus.at];
        return { ...holeIn(c, rows), pin: n, gp, bus: c };
    };

    // 4) 부품마다: 꽂기 → 선·저항
    for (const pl of placed) {
        const { p, half, foot, legs, legAt, nodes, start, header, bodyW } = pl, info = partInfo(p.id), top = half === 'top';
        const name = info.title + (showModel(info.model) ? ` ${info.model}` : '');
        const sideRows = h => h.r === 'e' ? ['d', 'c', 'b', 'a'] : h.r === 'f' ? ['g', 'h', 'i', 'j'] : h.r === 'a' ? ['b', 'c', 'd', 'e'] : ['i', 'h', 'g', 'f'];
        const gndFor = leg => leg?.r === 'f' || leg?.r === 'j' ? 'B-' : top ? 'T-' : 'B-';
        const place = foot?.kind === 'plug'
            ? `${name} 꽂기: 핀을 ${top ? '위쪽 a' : '아래쪽 j'}줄 ${start}열부터 한 칸씩 꽂아요. ${header.map((m, i) => `${legLabel(m)} ${top ? 'a' : 'j'}${start + i}${legAt[m] ? '' : '(안 씀)'}`).join(' · ')}. 몸체는 보드 바깥쪽으로 나가요. 모듈에 인쇄된 핀 이름이 이 순서와 다르면 인쇄된 이름이 있는 칸에서 선을 시작해요.`
            : foot
            ? foot.kind === 'button'
                ? `${name} 꽂기: 네 다리를 가운데 홈에 걸쳐 ${start}열과 ${start + 2}열의 e·f 칸에 꽂아요. ${legs.map(w => legLabel(w.m) + '는 ' + holeName(legAt[w.m])).join(', ')}이에요(서로 대각선).`
                : `${name} 꽂기: ${legs.map(w => `${legLabel(w.m)} 다리는 ${holeName(legAt[w.m])}`).join(', ')}에 꽂아요.`
            : `${name} 준비: 부품을 보드 ${top ? '위쪽' : '아래쪽'}에 두고, 핀마다 암-수 점퍼선(수 쪽이 보드)으로 이어요. 핀 이름을 보며 하나씩 꽂아요.`;
        const stPlace = step(place, { kind: 'place', uid: p.uid });
        const pinPt = w => ({ mod: p.uid, m: w.m, c: start + legs.indexOf(w), top });
        modules.push({ uid: p.uid, id: p.id, name: info.title, model: showModel(info.model), half, kind: foot?.kind || 'module', start, bodyW,
            legs: foot?.kind === 'plug'
              ? header.map((m, i) => ({ m, k: legs.find((w) => w.m === m)?.k || 'nc', c: start + i, r: top ? 'a' : 'j', hole: { r: top ? 'a' : 'j', c: start + i } }))
              : legs.map(w => ({ m: w.m, k: w.k, c: foot ? legAt[w.m].c : start + legs.indexOf(w), r: foot ? legAt[w.m].r : null, hole: legAt[w.m] || null })), step: stPlace });
        const target = (w, near, gnd) => {
            if (w.k === '3v3') return railHole('T+', near);
            if (w.k === '5v') return railHole('B+', near);
            if (w.k === 'gnd') return railHole(gnd, near);
            if (!/^GP\d+$/.test(w.p || '')) return null;
            const pin = findPin(w.p); if (!pin) return null;
            picoUsed.set(pin.n, w.p); return pinHole(pin.n, w.p, w.color || color(w.k));
        };
        const dest = t => t?.bus ? `공용 칸 ${holeName(t)}(${t.gp})` : t?.pin ? `피코 ${t.pin}번 핀(${t.gp}) 옆 칸 ${holeName(t)}` : t ? holeName(t) : '';
        // 모듈 핀에서 보드 칸까지 첫 선
        const lead = w => {
            const col = w.color || color(w.k), hole = legAt[w.m];
            const st = step(`${colorName(col)} 선: ${info.title} ${legLabel(w.m)} 핀 → ${holeName(hole)}`, { kind: 'wire', uid: p.uid });
            jumper(pinPt(w), hole, col, st);
        };
        for (const w of p.wires) {
            const v = parseVia(w), col = w.color || color(w.k), cn = colorName(col);
            if (v?.type === 'pullup') {         // DS18B20 등: 신호 다리 칸 ↔ 3.3V 줄에 풀업 저항
                const sig = legs.find(x => w.m.startsWith(x.m)) || legs.find(x => x.k === 'sig');
                const a = holeIn(legAt[sig.m].c, sideRows(legAt[sig.m])), b = railHole('T+', legAt[sig.m].c);
                const st = step(`저항 ${rName(v.r)}: ${holeName(a)} ↔ ${RAIL_NAME['T+']}. ${legLabel(sig.m)} 신호를 3.3V 쪽으로 살짝 당겨 주는 풀업 저항이에요.`, { kind: 'resistor', uid: p.uid });
                resistors.push({ a, b, label: v.r, step: st }); continue;
            }
            if (w.p == null && !['3v3', '5v', 'gnd'].includes(w.k)) { notes.push(`${name} ${w.m}: 남은 핀이 없어 연결하지 못했어요(점검 칸 확인).`); continue; }
            const leg = legAt[w.m], gnd = gndFor(leg);
            if (leg && !foot) lead(w);
            const rows = leg ? sideRows(leg) : [];
            if (v?.type === 'div' || v?.type === 'series') {
                const node = nodes[w.m], lower = rows.slice(2);
                if (v.type === 'div') {
                    const r1a = holeIn(leg.c, lower), r1b = holeIn(node, lower);
                    const st1 = step(`저항 ${rName(v.top)}: ${holeName(r1a)} ↔ ${holeName(r1b)} (${legLabel(w.m)} 칸 → 나눔 칸 ${node}열)`, { kind: 'resistor', uid: p.uid });
                    resistors.push({ a: r1a, b: r1b, label: v.top, step: st1 });
                    const r2a = holeIn(node, rows), r2b = railHole(gnd, node);
                    const st2 = step(`저항 ${rName(v.bot)}: ${holeName(r2a)} ↔ ${RAIL_NAME[gnd]}`, { kind: 'resistor', uid: p.uid });
                    resistors.push({ a: r2a, b: r2b, label: v.bot, step: st2 });
                } else {
                    const ra = holeIn(leg.c, lower), rb = holeIn(node, lower);
                    const st1 = step(`저항 ${rName(v.r)}: ${holeName(ra)} ↔ ${holeName(rb)} (${legLabel(w.m)} 칸 → ${node}열)`, { kind: 'resistor', uid: p.uid });
                    resistors.push({ a: ra, b: rb, label: v.r, step: st1 });
                    const cap = /([\d.]+µF)/.exec(v.extra || '');
                    if (cap) {
                        const ca = holeIn(node, rows), cb = railHole(gnd, node);
                        const st2 = step(`콘덴서 ${cap[1]}: ${holeName(ca)} ↔ ${RAIL_NAME[gnd]}. 긴 다리(+)가 ${node}열, 짧은 다리(−)가 − 줄이에요.`, { kind: 'resistor', uid: p.uid });
                        resistors.push({ a: ca, b: cb, label: cap[1], step: st2, cap: true });
                    }
                }
                const ja = holeIn(node, rows), t = target(w, node, gnd);
                const st3 = step(`${cn} 선: ${v.type === 'div' ? '나눔 칸 ' : ''}${holeName(ja)} → ${dest(t)}${v.type === 'div' ? '. 5V 신호가 3.3V 아래로 줄어 피코가 안전해요.' : ''}`, { kind: 'wire', uid: p.uid });
                if (t) jumper(ja, t, col, st3);
                continue;
            }
            if (v?.type === 'pulldown') {
                const ra = holeIn(leg.c, rows), rb = railHole(gnd, leg.c);
                const st1 = step(`저항 ${rName(v.r)}: ${holeName(ra)} ↔ ${RAIL_NAME[gnd]}. ${legLabel(w.m)}의 값을 0V 쪽으로 정해 주는 저항이에요(센서와 함께 전압을 나눠요).`, { kind: 'resistor', uid: p.uid });
                resistors.push({ a: ra, b: rb, label: v.r, step: st1 });
            }
            const from = leg ? holeIn(leg.c, rows) : pinPt(w), near = leg ? leg.c : start + legs.indexOf(w), t = target(w, near, gnd);
            if (!t) continue;
            const what = w.k === '3v3' ? '3.3V 전원' : w.k === '5v' ? '5V 전원' : w.k === 'gnd' ? 'GND' : '신호';
            const st = step(`${cn} 선(${what}): ${info.title} ${legLabel(w.m)} ${leg ? holeName(from) : '핀'} → ${dest(t)}${v?.type === 'note' ? `. 참고: ${v.text}` : ''}`, { kind: 'wire', uid: p.uid });
            jumper(from, t, col, st);
        }
    }
    if (parts.length) step('마지막 확인: 0) 모듈마다 인쇄된 핀 이름과 그림의 핀 이름이 같은지 봐요(제조사마다 순서가 달라요). ① 위쪽 + 줄(3.3V)과 아래쪽 + 줄(5V)이 서로 이어지지 않았나요? ② 모든 부품의 GND가 − 줄에 이어졌나요? ③ 5V 신호는 저항을 거쳐 피코에 이어졌나요? ④ 긴 브레드보드는 + − 줄이 가운데에서 끊긴 것도 있어요(빨간·파란 선이 끊겨 있으면 짧은 선으로 이어요). ⑤ 그림과 한 칸씩 맞춰 본 뒤 USB를 꽂아요.', { kind: 'check' });
    return { cols, extended, wires, resistors, modules, steps, notes, picoUsed };
}

// ── 그림 ─────────────────────────────────────────────────────
const MOD_H = 30, MOD_TOP = ROW['T+'] - 88, MOD_BOT = ROW['B-'] + 50;
const pt = h => h.mod ? { x: colX(h.c), y: h.top ? MOD_TOP + MOD_H : MOD_BOT } : { x: colX(h.c), y: ROW[h.r] };
const MID = (ROW.e + ROW.f) / 2, PICO_END = colX(21);
function wirePath(a, b, w, i) {
    const A = pt(a), B = pt(b);
    if (w.route === 'around') {      // 피코 40번(VBUS) → 아래 + 줄: 보드 왼쪽 바깥으로 돌아간다
        const xl = X0 - 30;
        return `M${A.x} ${A.y} L${A.x} ${ROW['T+'] - 16} L${xl} ${ROW['T+'] - 16} L${xl} ${B.y} L${B.x} ${B.y}`;
    }
    if (w.bridge) return `M${A.x} ${A.y} C ${A.x} ${A.y - 10}, ${B.x} ${B.y - 10}, ${B.x} ${B.y}`;
    const upA = A.y < MID, upB = B.y < MID;
    if (upA !== upB) {               // 위아래를 건너는 선: 피코 위를 지나지 않게 보드 칸 바깥 → 피코 오른쪽 끝 → 가운데 홈을 따라간다
        const off = (i % 5) * 2.4 - 4.8, laneY = MID + off, vx = PICO_END + P * 1.2 + off;
        const side = p => p.x <= PICO_END ? [p, { x: p.x, y: (p.y < MID ? ROW.a - 8 - Math.abs(off) : ROW.j + 8 + Math.abs(off)) }, { x: vx, y: (p.y < MID ? ROW.a - 8 - Math.abs(off) : ROW.j + 8 + Math.abs(off)) }, { x: vx, y: laneY }] : [p, { x: p.x, y: laneY }];
        const ptsA = side(A), ptsB = side(B).reverse();
        return rounded([...ptsA, ...ptsB]);
    }
    if (a.mod || b.mod) {            // 보드 밖 부품 핀에서 내려오는 선
        const d = (B.y - A.y) * .55;
        return `M${A.x} ${A.y} C ${A.x} ${A.y + d}, ${B.x} ${B.y - d}, ${B.x} ${B.y}`;
    }
    if (A.x === B.x) return `M${A.x} ${A.y} L${B.x} ${B.y}`;
    const lift = Math.min(24, 8 + Math.abs(B.x - A.x) * 0.05);
    const my = upA ? Math.min(A.y, B.y) - lift : Math.max(A.y, B.y) + lift;
    return `M${A.x} ${A.y} C ${A.x} ${my}, ${B.x} ${my}, ${B.x} ${B.y}`;
}
function rounded(pts, r = 6) {       // 꺾이는 점을 둥글게 잇는다
    const p = pts.filter((q, i) => !i || q.x !== pts[i - 1].x || q.y !== pts[i - 1].y);
    let d = `M${p[0].x} ${p[0].y}`;
    for (let i = 1; i < p.length - 1; i++) {
        const a = p[i - 1], b = p[i], c = p[i + 1], la = Math.hypot(b.x - a.x, b.y - a.y), lc = Math.hypot(c.x - b.x, c.y - b.y), q = Math.min(r, la / 2, lc / 2);
        d += ` L${b.x - (b.x - a.x) / la * q} ${b.y - (b.y - a.y) / la * q} Q${b.x} ${b.y} ${b.x + (c.x - b.x) / lc * q} ${b.y + (c.y - b.y) / lc * q}`;
    }
    const e = p[p.length - 1];
    return d + ` L${e.x} ${e.y}`;
}
const exOf = (m, live) => (live && LIVE_A[m.id] ? (m.kind === 'module' ? LIVE_A[m.id] + 2 : m.kind === 'plug' ? LIVE_A[m.id] + (m.half === 'top' ? 2 : 4) : 0) : 0);   // 움직임 표시 칸 때문에 보드 반대쪽으로 길어지는 높이
function plugBody(m, live) {               // 핀 머리 모듈: 핀은 a(또는 j)줄, 몸체는 전원 줄 위로 나간다
    const top = m.half === 'top', x = colX(m.start) - 8, w = (m.bodyW - 1) * P + 16;
    let y = top ? ROW['T+'] - 34 : ROW.j + 6, h = top ? ROW.a - 6 - y : ROW['B-'] + 34 - y;
    const ex = exOf(m, live), dispY = ex ? (top ? y - ex + 18 : y + h - 14) : 0;
    if (ex) { if (top) y -= ex; h += ex; }
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" class="wb-plug"/>`;
    const cut = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t, room = Math.floor(w / 9);
    s += `<text x="${x + w / 2}" y="${top ? y + 13 : y + h - 8}" class="wb-plug-t">${esc(cut(m.model || m.name, room))}</text>`;
    for (const l of m.legs) {
        const lx = colX(l.c), ly = ROW[l.r], nc = l.k === 'nc';
        s += `<circle cx="${lx}" cy="${ly}" r="3" class="${nc ? 'wb-leg-nc' : 'wb-leg-pin'}"/>`;
        const ty = top ? ly - 10 : ly + 12;
        s += `<text transform="rotate(-90 ${lx} ${ty})" x="${lx}" y="${ty + 2.5}" class="wb-plug-p${nc ? ' nc' : ''}" ${top ? '' : 'text-anchor="end"'}>${esc(legLabel(l.m).slice(0, 7))}</text>`;
    }
    if (ex) s += liveSkeleton(m.id, esc(m.uid), x + 4, dispY, w - 8, LIVE_A[m.id]);
    return s;
}
function partOnBoard(m, live) {            // 다리를 꽂는 부품 그림
    if (m.kind === 'plug') return plugBody(m, live);
    const L = m.legs.map(l => ({ ...l, x: colX(l.c), y: ROW[l.r] })), top = m.half === 'top', dir = top ? -1 : 1;
    const x0 = L[0].x, x1 = L[L.length - 1].x, cx = (x0 + x1) / 2;
    let s = '';
    if (m.kind === 'button') {
        const ye = ROW.e, yf = ROW.f;
        for (const [x, y] of [[x0, ye], [x1, ye], [x0, yf], [x1, yf]]) s += `<circle cx="${x}" cy="${y}" r="2.6" class="wb-leg-pin"/>`;
        s += `<rect x="${x0 - 6}" y="${ye + 2}" width="${x1 - x0 + 12}" height="${yf - ye - 4}" rx="3" class="wb-part-b"/><circle cx="${(x0 + x1) / 2}" cy="${(ye + yf) / 2}" r="7.5" class="wb-part-k"/>`;
        return s + `<text x="${cx}" y="${ye - 7}" class="wb-part-t">버튼</text>`;
    }
    const by = L[0].y + dir * 9;
    for (const l of L) s += `<line x1="${l.x}" y1="${l.y}" x2="${l.x}" y2="${by}" class="wb-leg"/><circle cx="${l.x}" cy="${l.y}" r="2.6" class="wb-leg-pin"/>`;
    if (m.kind === 'led') s += `<path d="M${x0 - 7} ${by} a${(x1 - x0) / 2 + 7} ${(x1 - x0) / 2 + 7} 0 0 ${top ? 1 : 0} ${x1 - x0 + 14} 0 z" class="wb-led"/><text x="${x0 - 2}" y="${L[0].y + 11}" class="wb-part-p">+</text><text x="${x1 + 2}" y="${L[0].y + 11}" class="wb-part-p">−</text>`;
    else if (m.kind === 'buzzer') s += `<circle cx="${cx}" cy="${by + dir * 12}" r="${Math.max(13, (x1 - x0) / 2 + 3)}" class="wb-part-k"/><circle cx="${cx}" cy="${by + dir * 12}" r="3" class="wb-part-h"/><text x="${x0 - 4}" y="${L[0].y + 11}" class="wb-part-p">+</text>`;
    else if (m.kind === 'pot') s += `<rect x="${x0 - 8}" y="${top ? by - 22 : by}" width="${x1 - x0 + 16}" height="22" rx="4" class="wb-part-b"/><circle cx="${cx}" cy="${by + dir * 11}" r="7" class="wb-part-k"/>`;
    else if (m.kind === 'to92') s += `<path d="M${x0 - 6} ${by} a${(x1 - x0) / 2 + 6} ${(x1 - x0) / 2 + 6} 0 0 ${top ? 1 : 0} ${x1 - x0 + 12} 0 z" class="wb-part-k"/>`;
    if (live && m.kind === 'led') { const rr = (x1 - x0) / 2 + 7; s += liveOverlay('led_external', esc(m.uid), cx, by + dir * rr * 0.45, rr, `M${x0 - 7} ${by} a${rr} ${rr} 0 0 ${top ? 1 : 0} ${x1 - x0 + 14} 0 z`); }
    if (live && m.kind === 'buzzer') s += liveOverlay('buzzer_pwm', esc(m.uid), cx, by + dir * 12, Math.max(13, (x1 - x0) / 2 + 3));
    s += `<text x="${cx}" y="${top ? ROW['T+'] - 12 : ROW['B-'] + 22}" class="wb-part-t">${esc(m.name)}</text>`;
    return s;
}

const liveH = (m, live) => MOD_H + (m.kind === 'module' ? exOf(m, live) : 0);
export function renderBoard(lay, opts = {}) {
    const live = !!opts.live;
    const exTop = Math.max(0, ...lay.modules.filter(m => m.half === 'top').map(m => exOf(m, live))), exBot = Math.max(0, ...lay.modules.filter(m => m.half !== 'top').map(m => exOf(m, live)));
    const cols = lay.cols, W = colX(cols) + 46, yMin = MOD_TOP - 34 - exTop, yMax = MOD_BOT + MOD_H + 34 + exBot;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${yMin} ${W} ${yMax - yMin}" class="wb-svg" role="img" aria-label="브레드보드 배선 그림: 부품 ${lay.modules.length}개">${live ? liveDefs() : ''}`;
    // 보드 바탕
    const boardW = colX(cols) - X0 + 2 * P + 10;
    s += `<rect x="${X0 - 22}" y="${ROW['T+'] - 12}" width="${boardW}" height="${ROW['B-'] - ROW['T+'] + 26}" rx="8" class="wb-bb"/>`;
    if (lay.extended) s += `<line x1="${colX(BOARD_COLS) + P / 2}" x2="${colX(BOARD_COLS) + P / 2}" y1="${ROW['T+'] - 12}" y2="${ROW['B-'] + 14}" class="wb-joint"/>`;
    const rail = (y, cls) => `<line x1="${X0 - 6}" x2="${colX(cols) + 6}" y1="${y}" y2="${y}" class="${cls}"/>`;
    s += rail(ROW['T+'] - 7, 'wb-rail-p') + rail(ROW['T-'] + 7, 'wb-rail-n') + rail(ROW['B+'] - 7, 'wb-rail-p') + rail(ROW['B-'] + 7, 'wb-rail-n');
    for (const [r, t, cls] of [['T+', '+', 'wb-rail-p'], ['T-', '−', 'wb-rail-n'], ['B+', '+', 'wb-rail-p'], ['B-', '−', 'wb-rail-n']]) s += `<text x="${X0 - 18}" y="${ROW[r] + 4}" class="wb-rail-t ${cls}">${t}</text>`;
    s += `<text x="${colX(cols) + 4}" y="${ROW['T+'] - 16}" class="wb-note" text-anchor="end">위 + 줄 = 3.3V · − 줄 = GND</text><text x="${colX(cols) + 4}" y="${ROW['B-'] + 24}" class="wb-note" text-anchor="end">아래 + 줄 = 5V · − 줄 = GND</text>`;
    s += `<rect x="${X0 - 6}" y="${ROW.e + 0.7 * P}" width="${colX(cols) - X0 + 12}" height="${P}" class="wb-trench"/>`;
    let holes = '';
    for (let c = 1; c <= cols; c++) {
        for (const r of 'abcdefghij') holes += `<rect x="${colX(c) - 2.5}" y="${ROW[r] - 2.5}" width="5" height="5" rx="1"/>`;
        if (c % 6 !== 0) for (const r of ['T+', 'T-', 'B+', 'B-']) holes += `<rect x="${colX(c) - 2.5}" y="${ROW[r] - 2.5}" width="5" height="5" rx="1"/>`;
    }
    s += `<g class="wb-holes">${holes}</g>`;
    for (let c = 1; c <= cols; c += (c === 1 ? 4 : 5)) s += `<text x="${colX(c)}" y="${ROW.a - 8}" class="wb-coln">${c}</text><text x="${colX(c)}" y="${ROW.j + 14}" class="wb-coln">${c}</text>`;
    for (const r of 'abcdefghij') s += `<text x="${X0 - 13}" y="${ROW[r] + 3}" class="wb-rown">${r}</text>`;
    // 피코: 핀 두 줄이 c·h 칸에 들어가고 몸체가 d~g를 덮는다
    const px = colX(2) - 9, py = ROW.c - 9, pw = colX(21) - colX(2) + 18, ph = ROW.h - ROW.c + 18;
    s += `<g data-step="0" class="wb-el"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="5" class="wb-pico"/><rect x="${px - 12}" y="${(ROW.e + ROW.f) / 2 - 8}" width="14" height="16" rx="2" class="wb-usb"/>`;
    s += `<text x="${px + pw / 2}" y="${(ROW.e + ROW.f) / 2 + 4}" class="wb-pico-t">Raspberry Pi Pico (USB ←)</text>`;
    for (let n = 1; n <= 40; n++) {
        const h = picoHole(n), x = colX(h.c), y = ROW[h.r], on = lay.picoUsed.has(n);
        s += `<circle cx="${x}" cy="${y}" r="${on ? 4.2 : 2.8}" class="${on ? 'wb-pin-on' : 'wb-pin'}"><title>${n}번 핀${on ? ' ' + esc(lay.picoUsed.get(n)) : ''}</title></circle>`;
        if (on) { const ly = h.r === 'c' ? y + 15 : y - 9; s += `<text transform="rotate(-90 ${x} ${ly})" x="${x}" y="${ly + 2.5}" class="wb-pin-t" text-anchor="${h.r === 'c' ? 'end' : 'start'}">${esc(String(lay.picoUsed.get(n)).replace('(OUT)', ''))}</text>`; }
    }
    s += `</g>`;
    // 부품: 다리가 있는 부품은 보드 위에, 핀 머리 모듈은 보드 밖에
    for (const m of lay.modules) {
        if (m.kind !== 'module') { s += `<g data-step="${m.step}" class="wb-el wb-mod" data-uid="${esc(m.uid)}">${partOnBoard(m, live)}<title>${esc(m.name + (m.model ? ' ' + m.model : ''))}</title></g>`; continue; }
        const top = m.half === 'top', c0 = Math.min(...m.legs.map(l => l.c)), c1 = Math.max(...m.legs.map(l => l.c));
        const x = colX(c0) - 8, w = Math.max(colX(c1) - colX(c0) + 16, 7 * P + 4), y = top ? MOD_TOP + MOD_H - liveH(m, live) : MOD_BOT, hh = liveH(m, live);
        s += `<g data-step="${m.step}" class="wb-el wb-mod" data-uid="${esc(m.uid)}"><rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="6" class="wb-mod-b"/>`;
        const cut = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t, room = Math.max(6, Math.floor(w / 8.5));
        const main = m.name, sub = m.model;
        s += `<text x="${x + w / 2}" y="${sub ? y + 13 : y + 19}" class="wb-mod-t">${esc(cut(main, room))}</text>`;
        if (sub) s += `<text x="${x + w / 2}" y="${y + 24}" class="wb-mod-s">${esc(cut(sub, Math.floor(room * 1.4)))}</text>`;
        s += `<title>${esc(m.name + (m.model ? ' ' + m.model : ''))}</title>`;
        for (const l of m.legs) {
            const lx = colX(l.c), py = top ? y + hh : y;
            s += `<rect x="${lx - 2.5}" y="${py - 2.5}" width="5" height="5" class="wb-leg-pin"/>`;
            const ty = top ? y - 3 : y + hh + 3;
            s += `<text transform="rotate(-60 ${lx} ${ty})" x="${lx}" y="${ty}" class="wb-leg-t" ${top ? '' : 'text-anchor="end"'}>${esc(legLabel(l.m).slice(0, 8))}</text>`;
        }
        if (live && LIVE_A[m.id]) s += liveSkeleton(m.id, esc(m.uid), x + 4, y + 28, w - 8, LIVE_A[m.id]);
        s += `</g>`;
    }
    // 저항
    for (const r of lay.resistors) {
        const A = pt(r.a), B = pt(r.b), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, ang = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI;
        s += `<g data-step="${r.step}" class="wb-el wb-res"><line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" class="wb-res-l"/>` +
            `<g transform="translate(${mx} ${my}) rotate(${Math.abs(ang) > 90 ? ang + 180 : ang})">${r.cap ? '<rect x="-7" y="-6" width="14" height="12" rx="2" class="wb-cap-b"/>' : '<rect x="-12" y="-4.5" width="24" height="9" rx="3.5" class="wb-res-b"/>'}</g>` +
            `<text x="${mx}" y="${my - 8}" class="wb-res-t">${esc(r.label)}</text><circle cx="${A.x}" cy="${A.y}" r="2.4" class="wb-res-e"/><circle cx="${B.x}" cy="${B.y}" r="2.4" class="wb-res-e"/></g>`;
    }
    // 점퍼선
    lay.wires.forEach((w, i) => {
        const d = wirePath(w.a, w.b, w, i), A = pt(w.a), B = pt(w.b);
        s += `<g data-step="${w.step}" class="wb-el wb-wire"><path d="${d}" class="wb-wire-u"/><path d="${d}" stroke="${w.color}" class="wb-wire-c"/><circle cx="${A.x}" cy="${A.y}" r="2.8" fill="${w.color}"/><circle cx="${B.x}" cy="${B.y}" r="2.8" fill="${w.color}"/></g>`;
    });
    return s + '</svg>';
}
