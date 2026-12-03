// 작업대 계산 시험: node tests/workbench.test.mjs
//  핀 배정·전기 점검·브레드보드 단계·코드 만들기(가상 실행)·코드↔작업대 비교
import { solve, newPart, PARTS, pinsFromSolved, applyChoice, pinChoices } from '../pico-public/js/workbench-parts.js';
import { layout, renderBoard } from '../pico-public/js/workbench-board.js';
import { buildCode, compareCode, alignCodeToBench, alignBenchToCode, remapCode } from '../pico-public/js/workbench-code.js';
import { createInterpreter } from '../pico-public/js/sim-interp.js';

const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).replace(/\n/g, ' ⏎ ').slice(0, 300) + ')' : '')); };
const S = ms => new Promise(r => setTimeout(r, ms));
const mk = (...ids) => ids.map(id => newPart(id));
const pinOf = (sol, id, m) => sol.parts.find(p => p.id === id)?.wires.find(w => w.m === m)?.p;
// 꽂은 순서대로 풀고 핀을 적어 두는 흐름(화면과 같게)
function bench(ids) { let parts = []; let sol; for (const id of ids) { parts.push(newPart(id)); sol = solve(parts); parts = parts.map((p, i) => ({ ...p, pins: pinsFromSolved(sol.parts[i]) })); } return { parts, sol: solve(parts) }; }
function rig() {
    const st = { out: [], notes: [], pins: {}, modes: {}, input: {}, writes: [], act: 0 };
    const hw = { write: (p, v) => { st.pins[p] = v; st.writes.push([p, v]); }, read: p => st.modes[p] === 'IN' ? (st.input[p] ?? 1) : (st.pins[p] ?? 0), pinMode: (p, m) => { st.modes[p] = m; },
        pwm: () => { st.act++; }, pixels: () => { st.act++; }, screen: () => { st.act++; }, print: t => st.out.push(t), note: t => st.notes.push(t), done: () => {},
        sensor: n => ({ temp: 24, hum: 55, dist: 20, lux: 300, mpu: { AcX: 100, AcY: -200, AcZ: 16384, Tmp: 24.5, GyX: 1, GyY: 2, GyZ: 3 }, i2c_scan: [0x3c, 0x76, 0x27, 0x5a, 0x73, 0x57, 0x29, 0x68, 0x23], co2: 650, objTemp: 36.5, o2: 20.9, bpm: 75, weight: 0, tof: 200, pressure: 1013.25 })[n] ?? (n === 'adc' ? 32768 : undefined) };
    return { st, hw };
}
async function runCode(code, ms = 500) { const { st, hw } = rig(); const it = createInterpreter(code, hw, { timeScale: 0.01 }).start(); await S(ms); it.stop(); return st; }

// 1) 핀 배정
{ const { sol } = bench(['mq2', 'mq135', 'mq7', 'mq3']);
  const errs = sol.problems.filter(p => p.level === 'error');
  ok('아날로그 센서 4개 → 4번째는 막고 ADS1115 안내', errs.length === 1 && /ADS1115/.test(errs[0].fix), errs.map(e => e.text).join(' / '));
  ok('아날로그 3개는 GP26·27·28', ['mq2', 'mq135', 'mq7'].map(id => pinOf(sol, id, 'AO')).sort().join() === 'GP26,GP27,GP28', ['mq2', 'mq135', 'mq7'].map(id => pinOf(sol, id, 'AO')).join()); }
{ const { sol } = bench(['mpu6050', 'ds3231']);
  ok('MPU6050+DS3231 → 주소 0x68 충돌 경고 + 버스 옮기기', sol.problems.some(p => p.level === 'warn' && /0x68/.test(p.text) && p.action?.type === 'bus'), sol.problems.map(p => p.text).join(' / '));
  ok('I²C 두 부품이 같은 SDA·SCL을 함께 씀', pinOf(sol, 'mpu6050', 'SDA') === pinOf(sol, 'ds3231', 'SDA') && pinOf(sol, 'mpu6050', 'SCL') === pinOf(sol, 'ds3231', 'SCL'), pinOf(sol, 'mpu6050', 'SDA')); }
{ const { sol } = bench(['bme280', 'gps_neo6m', 'mhz19b']);
  const g = [pinOf(sol, 'gps_neo6m', 'RX'), pinOf(sol, 'gps_neo6m', 'TX')], m = [pinOf(sol, 'mhz19b', 'RX'), pinOf(sol, 'mhz19b', 'TX')];
  ok('BME280(I2C0 GP4·5)이 먼저면 GPS는 다른 UART 핀으로', pinOf(sol, 'bme280', 'SDA') === 'GP4' && !g.includes('GP4') && !g.includes('GP5'), g.join());
  ok('GPS·MH-Z19B는 UART0·UART1을 하나씩', sol.parts.find(p => p.id === 'gps_neo6m').uart !== sol.parts.find(p => p.id === 'mhz19b').uart && !sol.problems.some(p => p.level === 'error'), g.join() + ' / ' + m.join()); }
{ const { sol } = bench(['gps_neo6m', 'mhz19b', 'bluetooth_dummy'].filter(id => PARTS.some(p => p.id === id)).concat(['gps_neo6m']));
  ok('UART 장치 3개 → 막음', sol.problems.some(p => p.level === 'error' && /UART/.test(p.text)), sol.problems.map(p => p.text).join(' / ')); }
{ const { sol } = bench(['dht11', 'dht11', 'relay']);
  ok('같은 부품 두 개는 서로 다른 핀', pinOf(sol, 'dht11', 'DATA (OUT)') && sol.parts[0].wires.find(w => w.m === 'DATA (OUT)').p !== sol.parts[1].wires.find(w => w.m === 'DATA (OUT)').p); }
{ const parts = mk('mq2', 'mq3', 'mq5', 'servo'); const sol = solve(parts);
  ok('5V 전류 합계 경고(MQ 3개+서보)', sol.problems.some(p => /5V\(USB\) 전류/.test(p.text)), sol.usage['5v']);
  ok('5V 신호 분압 안내', sol.problems.some(p => /저항 두 개/.test(p.text))); }
{ const parts = [newPart('relay', { load: 'ac220' })]; const sol = solve(parts);
  ok('릴레이 220V → 오류 + 안전한 방법(IoT) 단추', sol.problems.some(p => p.level === 'error' && /220V/.test(p.text) && p.action?.load === 'iot'));
  const iot = solve([newPart('relay', { load: 'iot' })]);
  ok('IoT 릴레이: VCC 없이 제어선 +·−만', iot.parts[0].wires.length === 2 && !iot.parts[0].wires.some(w => w.k === '5v') && !iot.problems.some(p => p.level === 'error')); }
{ // 먼저 꽂은 부품 핀은 그대로
  const a = bench(['dht11']); const pin1 = pinOf(a.sol, 'dht11', 'DATA (OUT)');
  const b = bench(['dht11', 'led_external', 'push_button', 'relay']);
  ok('부품을 더 꽂아도 먼저 꽂은 핀은 안 바뀜', pinOf(b.sol, 'dht11', 'DATA (OUT)') === pin1, pin1); }
{ const { parts, sol } = bench(['dht11', 'mq2']);
  const ch = pinChoices(sol, parts[1].uid, 'AO');
  ok('아날로그 핀 선택지는 GP26~28만', ch.length === 3 && ch.every(c => /GP2[678]/.test(c.text)), ch.map(c => c.text).join());
  const moved = solve(parts.map((p, i) => i === 1 ? applyChoice(p, sol.parts[1], 'AO', '28') : p));
  ok('핀 바꾸기 적용', pinOf(moved, 'mq2', 'AO') === 'GP28'); }

// 1-1) Tessel Ambient(Attx4): 센서 가이드에 넣으면 부품 상자에 저절로 나오고, SPI0 묶음(GP18·19·16)+CS·RST·IRQ로 배정(2026-11-01)
{ const { sol } = bench(['ambient_attx4']); const want = { 'SCK (5번)': 'GP18', 'MOSI (7번)': 'GP19', 'MISO (6번)': 'GP16', 'CS (8번 G1)': 'GP17', 'RST (9번 G2)': 'GP20', 'IRQ (10번 G3)': 'GP21' };
  ok('Tessel Ambient(Attx4): 부품 상자(조도·소리 트리거 모듈)·SPI0+CS GP17·RST GP20·IRQ GP21·3.3V', PARTS.some(x => x.id === 'ambient_attx4' && x.title === '조도·소리 트리거 모듈' && x.rail === '3v3') && Object.entries(want).every(([m, v]) => pinOf(sol, 'ambient_attx4', m) === v) && !sol.problems.some(p => p.level === 'error'),
      sol.parts[0].wires.map(w => w.m + '→' + w.p).join(' ')); }

// 2) 브레드보드 단계 = 그림
{ const { sol } = bench(['mq2', 'dht11', 'relay', 'led_external', 'bme280']);
  const lay = layout(sol), svg = renderBoard(lay);
  const drawnSteps = new Set([...svg.matchAll(/data-step="(\d+)"/g)].map(m => +m[1]));
  const actionSteps = lay.steps.filter(s => s.kind !== 'check' && s.kind !== 'place');
  ok('단계마다 그림 요소가 있음', actionSteps.every(s => drawnSteps.has(s.i)), actionSteps.filter(s => !drawnSteps.has(s.i)).map(s => s.text.slice(0, 40)).join(' / '));
  ok('분압 저항 2개(MQ-2) + LED 저항 1개', lay.resistors.length === 3, lay.resistors.map(r => r.label).join());
  ok('위·아래 + 줄 모두 피코에서', lay.steps.some(s => /36번 핀/.test(s.text)) && lay.steps.some(s => /40번 핀/.test(s.text)));
  const holes = lay.wires.flatMap(w => [w.a, w.b]).concat(lay.resistors.flatMap(r => [r.a, r.b])).filter(h => h.r && h.r.length === 1).map(h => h.r + h.c);
  ok('같은 구멍에 두 선을 꽂지 않음', new Set(holes).size === holes.length, holes.length);
  ok('SVG가 그려짐', svg.startsWith('<svg') && svg.length > 5000, svg.length); }
{ const { sol } = bench(['mq2', 'mq3', 'mq135', 'acs712', 'ppd42ns', 'relay', 'servo', 'hx711', 'dht11', 'bme280', 'mlx90614']);
  const lay = layout(sol);
  ok('부품이 많으면 브레드보드를 이어 붙이라고 안내', lay.extended === (lay.cols > 63) && (!lay.extended || lay.steps.some(s => /한 장을 더/.test(s.text))), lay.cols); }

// 3) 코드 만들기 → 가상 실행
const ALL = PARTS.map(p => p.id);
let bad = [];
for (const id of ALL) {
    const { sol } = bench([id]); const out = buildCode(sol);
    if (!out.code) { bad.push(id + ': 코드 없음'); continue; }
    const st = await runCode(out.code, 350);
    const err = st.notes.filter(n => /오류/.test(n));
    if (err.length || (!st.out.length && !st.writes.length && !st.act)) bad.push(id + ': ' + (err[0] || '출력 없음'));
    if (!out.results[0].ok) bad.push(id + ': 핀 맞춤 실패 ' + out.results[0].why);
}
ok(`부품 ${ALL.length}개 하나씩: 코드 만들기 → 가상 실행 오류 없음·핀 맞음`, !bad.length, bad.join(' / '));
const COMBOS = [['mq2', 'dht11', 'relay'], ['bme280', 'mpu6050', 'ssd1306_oled'], ['ultrasonic', 'servo', 'buzzer_pwm'], ['gps_neo6m', 'mhz19b', 'dht11'], ['soil_moisture', 'water_level', 'relay'],
    ['mq2', 'mq2'], ['pir_sensor', 'led_external', 'push_button'], ['hx711', 'lcd1602'], ['mlx90614', 'max30102'], ['flow_sensor', 'turbidity', 'ec_meter'], ['acs712', 'voltage_sensor', 'solar_panel'], ['sw420', 'sound_lm393', 'neopixel'],
    ['ambient_attx4', 'bme280', 'dht11']];
for (const ids of COMBOS) {
    const { sol } = bench(ids); const out = buildCode(sol); const st = await runCode(out.code, 500);
    const err = st.notes.filter(n => /오류/.test(n));
    ok(`합친 코드 ${ids.join('+')}: 가상 실행 오류 없음·모든 부품 핀이 맞음`, !err.length && (st.out.length > 0 || st.act > 0) && out.compare.items.filter(i => i.uid).every(i => i.status === 'ok'),
        (err[0] || '') + ' | ' + out.compare.items.map(i => i.name + ':' + i.status + (i.diffs?.length ? JSON.stringify(i.diffs) : '')).join(' ') + ' | ' + st.out.slice(0, 3).join(' / '));
}

// 4) 코드 ↔ 작업대
{ const { parts, sol } = bench(['mq2', 'dht11']);
  const code = buildCode(sol).code;
  ok('만든 코드는 작업대와 모두 맞음', compareCode(code, sol).ok);
  const pinMq = pinOf(sol, 'mq2', 'AO'), other = pinMq === 'GP26' ? 27 : 26;
  const edited = code.replace(new RegExp(`Pin\\(${pinMq.slice(2)}\\)`), `Pin(${other})`);
  const cmp = compareCode(edited, sol);
  ok('편집기에서 핀을 바꾸면 "다름"', cmp.items.some(i => i.status === 'diff' && i.diffs.some(d => d.code === 'GP' + other && d.bench === pinMq)), JSON.stringify(cmp.items));
  const fixed = alignCodeToBench(edited, sol);
  ok('코드를 작업대에 맞추기', fixed.changed === 1 && compareCode(fixed.code, sol).ok);
  const nb = solve(alignBenchToCode(parts, sol, edited));
  ok('작업대를 코드에 맞추기', pinOf(nb, 'mq2', 'AO') === 'GP' + other && compareCode(edited, nb).ok);
  const extra = code + '\nlight = ADC(Pin(28))\nprint(light.read_u16())\n';
  const c2 = compareCode(extra, sol);
  ok('코드에만 있는 핀(빈 핀) 찾기', c2.items.some(i => i.status === 'codeOnly' && i.empty?.length), JSON.stringify(c2.items.filter(i => i.status === 'codeOnly')));
  const c3 = compareCode('from machine import Pin\nimport dht\nd = dht.DHT11(Pin(15))\n', solve([newPart('mq2')]));
  ok('작업대에만 있는 부품 찾기', c3.items.some(i => i.status === 'unused')); }
ok('핀 숫자 한꺼번에 바꾸기(26→27, 27→28이 이어지지 않음)', remapCode('a=ADC(Pin(26))\nb=ADC(Pin(27))', new Map([[26, 27], [27, 28]])) === 'a=ADC(Pin(27))\nb=ADC(Pin(28))');

const pass = R.filter(Boolean).length; console.log(`\n${pass}/${R.length} 통과`); process.exit(pass === R.length ? 0 : 1);
