// 작업대 배선 전기·물리 검사: node tests/workbench-wiring.test.mjs (2026-11-04)
// 그림 데이터로 실제 전기 연결을 계산해, 모든 부품과 부품 묶음이 실물에서 맞는지 확인한다.
import { solve, newPart, PARTS, pinsFromSolved } from '../pico-public/js/workbench-parts.js';
import { layout, renderBoard, picoHole, parseVia } from '../pico-public/js/workbench-board.js';
import { findPin } from '../pico-public/js/pico-pinmap.js';
const fails = []; let checks = 0;
const bad = (ids, t) => { fails.push(ids.join('+') + ': ' + t); };
function bench(ids) { let parts = [], sol; for (const id of ids) { parts.push(newPart(id)); sol = solve(parts); parts = parts.map((p, i) => ({ ...p, pins: pinsFromSolved(sol.parts[i]) })); } return sol; }
const hole = h => h.mod ? `mod:${h.mod}:${h.m}` : h.r.length === 2 ? 'rail:' + h.r : ('abcde'.includes(h.r) ? 'top:' : 'bot:') + h.c;
function nets(edges) { const p = new Map(), f = x => { if (!p.has(x)) p.set(x, x); while (p.get(x) !== x) x = p.get(x); return x; }; for (const [a, b] of edges) p.set(f(a), f(b)); return f; }
function check(ids) {
  const sol = bench(ids), lay = layout(sol), wrong = t => bad(ids, t); checks++;
  // 물리: 피코 핀 줄은 c·h, 다른 선은 피코가 덮은 칸이나 핀 칸에 꽂을 수 없다
  if (picoHole(1).r !== 'h' || picoHole(1).c !== 2 || picoHole(40).r !== 'c' || picoHole(40).c !== 2 || picoHole(20).c !== 21 || picoHole(21).c !== 21) wrong('피코 핀 위치');
  const taken = new Map();
  const claim = (h, what) => {
    if (h.mod) return; const railTop = h.r.length === 2;
    if (!railTop && h.c >= 2 && h.c <= 21 && 'cdefgh'.includes(h.r)) wrong(`${what}: 피코 아래 칸 ${h.r}${h.c}`);
    if (!railTop && (h.c < 1 || h.c > lay.cols)) wrong(`${what}: 보드 밖 ${h.r}${h.c}`);
    if (railTop && h.c % 6 === 0) wrong(`${what}: 전원 줄 빈 칸 ${h.r}${h.c}`);
    const k = h.r + h.c; if (taken.has(k)) wrong(`${what}: 칸 ${k} 겹침(${taken.get(k)})`); taken.set(k, what);
  };
  for (const m of lay.modules) if (m.kind !== 'module') for (const l of m.legs) claim(l.hole, m.name + ' 다리');
  for (const w of lay.wires) { claim(w.a, '선'); claim(w.b, '선'); }
  for (const r of lay.resistors) { claim(r.a, r.label); claim(r.b, r.label); }
  for (const m of lay.modules) if (m.kind === 'button') { const [a, b] = m.legs; if (!(a.r === 'e' && b.r === 'f' && b.c === a.c + 2)) wrong('버튼이 홈에 걸치지 않음'); }
  for (const m of lay.modules) if (m.kind === 'plug') { const cs = m.legs.map(l => l.c); if (cs.some((c, i) => i && c !== cs[i - 1] + 1)) wrong(`${m.name}: 핀이 한 칸씩 이어지지 않음`); if (m.id === 'rfid_rc522' && m.legs.map(l => l.m).join() !== 'SDA(CS),SCK,MOSI,MISO,IRQ,GND,RST,3.3V') wrong('RC522 핀 순서'); }
  if (lay.modules.some(m => m.kind === 'pot' && m.legs[1].c - m.legs[0].c !== 2)) wrong('가변 저항 다리 간격');
  // 전기
  const base = lay.wires.map(w => [hole(w.a), hole(w.b)]);
  const noR = nets(base), withR = nets([...base, ...lay.resistors.filter(r => !r.cap).map(r => [hole(r.a), hole(r.b)])]);
  const pinNode = n => { const h = picoHole(n); return (h.r === 'c' ? 'top:' : 'bot:') + h.c; };
  // 전원: 줄 네 개와 피코 전원 핀
  const rails = [['rail:T+', 36], ['rail:T-', 38], ['rail:B+', 40], ['rail:B-', 3]];
  for (const [r, n] of rails) if (lay.wires.some(w => w.a.r === r.slice(5) || w.b.r === r.slice(5))) if (noR(r) !== noR(pinNode(n))) wrong(`${r}이 피코 ${n}번과 끊김`);
  if (noR('rail:T+') === noR('rail:B+')) wrong('3.3V 줄과 5V 줄 합선');
  for (const [a, b] of [['rail:T+', 'rail:T-'], ['rail:B+', 'rail:B-'], ['rail:T+', 'rail:B-'], ['rail:B+', 'rail:T-']]) if (noR(a) === noR(b)) wrong(`${a}·${b} 합선`);
  // 부품 다리
  const groups = new Map();
  for (const p of sol.parts) {
    const m = lay.modules.find(x => x.uid === p.uid), legs = p.wires.filter(w => parseVia(w)?.type !== 'pullup');
    for (const w of legs) {
      const v = parseVia(w), ml = m.legs.find(l => l.m === w.m);
      const node = ml.hole ? hole(ml.hole) : `mod:${p.uid}:${w.m}`;
      const dest = w.k === '3v3' ? 'rail:T+' : w.k === '5v' ? 'rail:B+' : w.k === 'gnd' ? (ml.r === 'f' || ml.r === 'j' || (m.half === 'bot') ? 'rail:B-' : 'rail:T-') : (/^GP/.test(w.p || '') ? pinNode(findPin(w.p).n) : null);
      if (!dest) { if (!sol.problems.some(x => x.level === 'error')) wrong(`${w.m} 목적지 없음`); continue; }
      if (withR(node) !== withR(dest)) wrong(`${m.name} ${w.m}가 ${w.p}에 이어지지 않음`);
      const inSeries = v?.type === 'div' || v?.type === 'series';
      if (inSeries && noR(node) === noR(dest)) wrong(`${m.name} ${w.m}: 저항을 거치지 않음`);
      if (!inSeries && noR(node) !== noR(dest)) wrong(`${m.name} ${w.m}: 선이 끊김`);
      if (v?.type === 'div' && !lay.resistors.some(r => r.label === v.bot && (hole(r.a).startsWith('rail') || hole(r.b).startsWith('rail')))) wrong(`${m.name} ${w.m}: 아래 저항이 GND에 안 이어짐`);
      // 서로 다른 신호가 한 칸으로 합쳐지면 안 된다
      const g = noR(node); const tag = w.k === 'gnd' ? 'G' : w.k === '3v3' ? '3' : w.k === '5v' ? '5' : String(w.p);
      if (!inSeries) { if (groups.has(g) && groups.get(g) !== tag) wrong(`${m.name} ${w.m}: ${groups.get(g)}와 합선`); groups.set(g, tag); }
    }
    const pull = p.wires.filter(w => parseVia(w)?.type === 'pullup');
    for (const w of pull) if (!lay.resistors.some(r => r.label === parseVia(w).r && (r.a.r === 'T+' || r.b.r === 'T+'))) wrong(`${m.name}: 풀업 저항이 3.3V에 없음`);
  }
  // 그림과 단계
  const svg = renderBoard(lay); if (/NaN|undefined/.test(svg)) wrong('그림에 잘못된 좌표');
  for (const s of lay.steps) if (/undefined|null|NaN/.test(s.text)) wrong('단계 글: ' + s.text.slice(0, 60));
}
const ids = PARTS.map(p => p.id);
for (const id of ids) check([id]);
let seed = 42; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
for (let i = 0; i < 400; i++) { const k = 2 + rnd(4), pick = []; for (let j = 0; j < k; j++) pick.push(ids[rnd(ids.length)]); check(pick); }
for (const c of [['bme280', 'mpu6050', 'ssd1306_oled', 'bh1750', 'mlx90614'], ['led_external', 'push_button', 'potentiometer', 'ultrasonic'], ['rfid_rc522', 'max7219', 'ambient_attx4'], ['gp2y10', 'mics6814', 'neopixel'], ['push_button', 'push_button', 'led_external', 'led_external', 'buzzer_pwm']]) check(c);
const uniq = [...new Set(fails)];
console.log(`배치 ${checks}개 · 실패 ${uniq.length}건`);
uniq.slice(0, 40).forEach(f => console.log('FAIL', f));
process.exit(uniq.length ? 1 : 0);
