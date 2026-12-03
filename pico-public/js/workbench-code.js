// workbench-code.js — 작업대 ↔ 코드 (화면 없음, node로 시험) 2026-10-31
//  · 코드 만들기: 센서 가이드의 검증된 예제를 작업대에서 정한 핀으로 바꿔 쓴다(새로 지어내지 않음).
//    부품이 여러 개면 예제의 준비 부분은 차례로, 반복(while True) 안쪽은 하나의 반복으로 합친다.
//  · 맞춰 보기: 편집기 코드를 analyzeCode로 읽어 작업대와 핀을 하나씩 비교한다.
import { SENSOR_DB } from './sensor-data.js?v=sinabro52';
import { WIRING } from './wiring-data.js?v=sinabro52';
import { analyzeCode } from './circuit.js?v=sinabro52';
import { partInfo, num, GP, I2C_PAIRS, UART_PAIRS } from './workbench-parts.js?v=sinabro52';

const SIGNAL = new Set(['adc', 'sig', 'pwm', 'i2c', 'spi', 'uart']);
const isGP = p => /^GP\d+$/.test(String(p || ''));
const exampleOf = id => SENSOR_DB.find(s => s.id === id)?.example_code || '';
// 코드에서 찾은 부품 종류와 작업대 부품이 같은 것인지(DHT22도 dht11 항목, 이름 없는 I²C 장치는 BME280일 수 있음)
const sameKind = (codeKind, id) => codeKind === id || (id === 'bme280' && codeKind === 'i2c_device');

// 예제 코드가 실제로 쓰는 핀(모듈 핀 이름 → GP). 못 찾으면 배선표 기본값.
export function examplePins(id) {
    const code = exampleOf(id), out = {};
    let comp = null; try { comp = analyzeCode(code).find(c => sameKind(c.kind, id)); } catch { /* 무시 */ }
    for (const w of comp?.wires || WIRING[id]?.wires || []) if (SIGNAL.has(w.k) && isGP(w.p)) out[w.m] = w.p;
    if (!comp) for (const w of WIRING[id]?.wires || []) if (SIGNAL.has(w.k) && isGP(w.p)) out[w.m] = w.p;
    return out;
}

// 코드 속 핀 숫자를 한꺼번에 바꾼다(26→27, 27→28이 이어서 바뀌지 않게 한 번에). bus: { I2C:[from,to], UART:[..], SPI:[..] }
export function remapCode(code, map, bus = {}) {
    const m = new Map([...map].filter(([a, b]) => a !== b));
    const to = n => (m.has(+n) ? m.get(+n) : +n);
    let s = String(code);
    s = s.replace(/\bPin\(\s*(\d+)/g, (all, n) => all.replace(n, String(to(n))));
    s = s.replace(/\bADC\(\s*(\d+)\s*\)/g, (all, n) => { const k = +n; if (k <= 3) { const p = to(26 + k); return `ADC(${p >= 26 ? p - 26 : k})`; } return `ADC(${to(k)})`; });
    s = s.replace(/\b(sck|mosi|miso|cs|rst|sda|scl|tx|rx|trig|echo)(\s*=\s*)(\d+)\b/gi, (all, k, eq, n) => k + eq + to(n));
    s = s.replace(/\bget_dist\(\s*(\d+)\s*,\s*(\d+)\s*\)/g, (all, a, b) => `get_dist(${to(a)}, ${to(b)})`);
    s = s.replace(/\bfor\s+(\w+)\s+in\s+([([])([\d,\s]+)([)\]])/g, (all, v, o, list, c) => `for ${v} in ${o}${list.split(',').map(x => x.trim() ? ' '.repeat(x.length - x.trimStart().length) + to(x.trim()) : x).join(',')}${c}`);
    for (const [kind, pair] of Object.entries(bus)) if (pair && pair[0] !== pair[1]) s = s.replace(new RegExp(String.raw`\b(${kind})\(\s*${pair[0]}\b`, 'g'), `$1(${pair[1]}`);
    return s;
}

const benchPinsOf = solvedPart => {
    const out = {};
    for (const w of solvedPart.wires) if (SIGNAL.has(w.k) && isGP(w.p)) out[w.m] = w.p;
    if (solvedPart.id === 'relay' && solvedPart.load === 'iot' && out['+ (제어)']) out.IN = out['+ (제어)'];
    return out;
};
const busOfPair = (pairs, a, b) => [0, 1].find(k => pairs[k].some(q => q[0] === a && q[1] === b));

// 부품 하나의 예제를 작업대 핀으로
export function partSnippet(solvedPart) {
    const ex = exampleOf(solvedPart.id);
    if (!ex) return { code: '', ok: false, why: '이 부품은 센서 가이드 예제가 없어요.' };
    const from = examplePins(solvedPart.id), toPins = benchPinsOf(solvedPart), map = new Map();
    for (const [m, p] of Object.entries(from)) if (toPins[m]) map.set(num(p), num(toPins[m]));
    // 버스 번호: 예제가 I2C(0, ...)인데 작업대가 I2C1 핀이면 I2C(1, ...)로
    const bus = {};
    const exSda = Object.entries(from).find(([m]) => /SDA/i.test(m) && !/CS/i.test(m)), exScl = Object.entries(from).find(([m]) => /SCL/i.test(m));
    if (exSda && exScl && toPins[exSda[0]]) {
        const a = busOfPair(I2C_PAIRS, num(exSda[1]), num(exScl[1])), b = busOfPair(I2C_PAIRS, num(toPins[exSda[0]]), num(toPins[exScl[0]]));
        if (a != null && b != null) bus.I2C = [a, b];
    }
    const exRx = Object.entries(from).find(([m]) => /^\s*RX/i.test(m)), exTx = Object.entries(from).find(([m]) => /^\s*TX/i.test(m));
    if (exRx && exTx && toPins[exRx[0]]) {
        const a = busOfPair(UART_PAIRS, num(exRx[1]), num(exTx[1])), b = busOfPair(UART_PAIRS, num(toPins[exRx[0]]), num(toPins[exTx[0]]));
        if (a != null && b != null) bus.UART = [a, b];
    }
    const code = remapCode(ex, map, bus);
    const v = verifyPart(code, solvedPart);
    return { code, ok: v.ok, why: v.why };
}

function verifyPart(code, solvedPart) {
    let comps = []; try { comps = analyzeCode(code); } catch { return { ok: false, why: '코드를 읽지 못했어요.' }; }
    const c = comps.find(x => sameKind(x.kind, solvedPart.id) || (solvedPart.id === 'relay' && x.kind === 'relay'));
    if (!c) return { ok: false, why: '만든 코드에서 이 부품을 찾지 못했어요.' };
    const want = Object.values(benchPinsOf(solvedPart)).filter(isGP).sort().join(','), got = [...new Set(c.wires.filter(w => SIGNAL.has(w.k) && isGP(w.p)).map(w => w.p))].sort().join(',');
    return want && got && want.split(',').every(p => got.split(',').includes(p)) ? { ok: true } : { ok: false, why: `핀이 달라요(코드 ${got || '없음'} · 작업대 ${want || '없음'}).` };
}

// ── 여러 부품 합치기 ──
function splitProgram(code) {
    const lines = String(code).replace(/\r/g, '').split('\n');
    const wi = lines.findIndex(l => /^while\s+(True|1)\s*:\s*(#.*)?$/.test(l));
    if (wi < 0) return { pre: lines, body: [] };
    let end = wi + 1; while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end]))) end++;
    const body = lines.slice(wi + 1, end), ind = Math.min(...body.filter(l => l.trim()).map(l => l.match(/^\s*/)[0].length), 99);
    return { pre: lines.slice(0, wi), body: body.map(l => l.slice(Math.min(ind, l.match(/^\s*/)[0].length))) };
}
const IMPORT = /^(import\s+\S|from\s+\S+\s+import\s)/;
const definedNames = lines => {
    const out = new Set();
    for (const l of lines) {
        let m = l.match(/^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=(?!=)/); if (m) m[1].split(',').forEach(n => out.add(n.trim()));
        m = l.match(/^(?:def|class)\s+([A-Za-z_]\w*)/); if (m) out.add(m[1]);
    }
    return out;
};
const rename = (lines, a, b) => lines.map(l => l.replace(new RegExp(String.raw`\b${a}\b`, 'g'), b));

export function mergeSnippets(snips) {
    const from = new Map(), plain = [], seen = new Set(), defs = new Map();   // from machine import → 이름들
    const pres = [], bodies = [];
    snips.forEach((s, idx) => {
        let { pre, body } = splitProgram(s.code);
        const imports = pre.filter(l => IMPORT.test(l)); pre = pre.filter(l => !IMPORT.test(l));
        for (const l of imports) {
            const m = l.match(/^from\s+(\S+)\s+import\s+(.+?)\s*(#.*)?$/);
            if (m && !/\bas\b|\(/.test(m[2])) { const set = from.get(m[1]) || new Set(); m[2].split(',').forEach(n => set.add(n.trim())); from.set(m[1], set); }
            else { const t = l.replace(/\s*#.*$/, ''); if (!plain.includes(t)) plain.push(t); }
        }
        // 같은 이름을 다른 뜻으로 또 만들면 뒤의 것 이름을 바꾼다(gas → gas_2)
        for (const n of definedNames(pre)) {
            const line = pre.find(l => new RegExp(String.raw`^(?:${n}\b.*=|(?:def|class)\s+${n}\b)`).test(l));
            if (defs.has(n) && defs.get(n) !== line) { const nn = `${n}_${idx + 1}`; pre = rename(pre, n, nn); body = rename(body, n, nn); }
            else defs.set(n, line);
        }
        pre = pre.filter(l => { const t = l.trim(); if (!t) return true; if (/^[A-Za-z_]\w*\s*=/.test(l) && seen.has(t)) return false; seen.add(t); return true; });
        // 반복 끝의 긴 쉬기(time.sleep 0.2초 이상)는 빼고 합친 반복 끝에서 한 번만 쉰다
        body = body.filter(l => { const m = l.match(/^(?:u?time\.)?sleep(_ms)?\(\s*([\d.]+)\s*\)\s*(#.*)?$/); return !(m && (m[1] ? +m[2] >= 200 : +m[2] >= 0.2)); });
        if (body.some(l => /^\s*(break|continue)\b/.test(l))) body = ['for _once in range(1):   # 이 부품의 break·continue가 다른 부품을 막지 않게', ...body.map(l => (l.trim() ? '    ' + l : l))];
        pres.push({ name: s.name, lines: pre.join('\n').replace(/^\n+|\n+$/g, '').split('\n') }); bodies.push({ name: s.name, lines: body });
    });
    const head = [...[...from].map(([mod, names]) => `from ${mod} import ${[...names].join(', ')}`), ...plain];
    if (!head.some(l => /^import\s+(.*\b)?time\b/.test(l))) head.push('import time');
    const out = [...head, ''];
    for (const p of pres) if (p.lines.some(l => l.trim())) out.push(`# ── ${p.name} 준비 ──`, ...p.lines, '');
    if (bodies.some(b => b.lines.some(l => l.trim()))) {
        out.push('while True:');
        for (const b of bodies) { if (!b.lines.some(l => l.trim())) continue; out.push(`    # ── ${b.name} ──`, ...b.lines.filter((l, i, a) => l.trim() || (i > 0 && a[i - 1].trim())).map(l => (l.trim() ? '    ' + l : ''))); }
        out.push('    time.sleep(1)');
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

// 작업대 전체 → 코드
export function buildCode(solved) {
    const parts = solved.parts.filter(p => p.wires.some(w => isGP(w.p)));
    if (!parts.length) return { code: '', results: [] };
    const snips = parts.map(p => ({ part: p, name: partInfo(p.id).title, ...partSnippet(p) }));
    const wiring = parts.map(p => `${partInfo(p.id).title} ` + p.wires.filter(w => isGP(w.p) && SIGNAL.has(w.k)).map(w => `${w.m.replace(/\s*\(.*\)/, '')}→${w.p}${/분압/.test(w.via || '') ? '(저항으로 나눔)' : ''}`).join(' '));
    const head = `# 시나브로 PICO 작업대가 만든 코드 (부품 ${parts.length}개, 센서 가이드 예제를 작업대 핀으로 바꿈)\n# 배선: ${wiring.join(' / ')}\n`;
    const usable = snips.filter(s => s.code);
    const code = head + (usable.length === 1 ? usable[0].code : mergeSnippets(usable));
    const cmp = compareCode(code, solved);
    return { code, results: snips.map(s => ({ uid: s.part.uid, name: s.name, ok: s.ok, why: s.why })), compare: cmp };
}

// ── 코드 ↔ 작업대 비교 ──
// 돌려줌: { items: [{ status:'ok'|'diff'|'unused'|'codeOnly', uid?, name, diffs:[{m, code, bench}], pins }], ok }
export function compareCode(code, solved) {
    let comps = []; try { comps = analyzeCode(code); } catch { comps = []; }
    const usedComp = new Set(), items = [];
    for (const p of solved.parts) {
        const bench = benchPinsOf(p), name = partInfo(p.id).title;
        const cands = comps.filter(c => !usedComp.has(c.id) && (sameKind(c.kind, p.id) || (p.id === 'relay' && c.kind === 'relay')));
        if (!cands.length) { items.push({ status: 'unused', uid: p.uid, name, diffs: [] }); continue; }
        const score = c => { const cp = Object.fromEntries(c.wires.filter(w => SIGNAL.has(w.k) && isGP(w.p)).map(w => [w.m, w.p])); return Object.keys(bench).filter(m => cp[m] === bench[m]).length; };
        const best = cands.sort((a, b) => score(b) - score(a))[0]; usedComp.add(best.id);
        const cp = Object.fromEntries(best.wires.filter(w => SIGNAL.has(w.k) && isGP(w.p)).map(w => [w.m, w.p]));
        const diffs = Object.entries(bench).filter(([m]) => !(p.id === 'relay' && m === '+ (제어)')).filter(([m, v]) => cp[m] && cp[m] !== v).map(([m, v]) => ({ m, code: cp[m], bench: v }));
        items.push({ status: diffs.length ? 'diff' : 'ok', uid: p.uid, name, diffs });
    }
    const benchPins = new Set(solved.parts.flatMap(p => Object.values(benchPinsOf(p))));
    for (const c of comps) if (!usedComp.has(c.id)) {
        const pins = c.wires.filter(w => SIGNAL.has(w.k) && isGP(w.p)).map(w => w.p);
        items.push({ status: 'codeOnly', name: partInfo(c.kind).title || c.kind, kind: c.kind, pins, empty: pins.filter(p => !benchPins.has(p)) });
    }
    return { items, ok: items.every(i => i.status === 'ok') && items.length > 0 };
}

// 코드를 작업대에 맞춘다: 다른 핀 숫자만 바꾸고, 바꾼 뒤 다시 비교해 정말 맞았는지 확인
export function alignCodeToBench(code, solved) {
    const before = compareCode(code, solved), map = new Map();
    for (const it of before.items) if (it.status === 'diff') for (const d of it.diffs) map.set(num(d.code), num(d.bench));
    if (!map.size) return { code, changed: 0, after: before };
    // 같은 숫자가 서로 다른 곳으로 가야 하면(충돌) 바꾸지 않는다
    const next = remapCode(code, map);
    const after = compareCode(next, solved);
    const fixed = before.items.filter(i => i.status === 'diff').length - after.items.filter(i => i.status === 'diff').length;
    return fixed > 0 ? { code: next, changed: fixed, after } : { code, changed: 0, after: before };
}

// 작업대를 코드에 맞춘다: 다른 핀을 코드 쪽 핀으로(부품.pins 바꿔서 돌려줌)
export function alignBenchToCode(parts, solved, code) {
    const cmp = compareCode(code, solved);
    return parts.map(p => {
        const it = cmp.items.find(i => i.uid === p.uid && i.status === 'diff'); if (!it) return p;
        const pins = { ...(p.pins || {}) };
        for (const d of it.diffs) pins[d.m] = d.code;
        return { ...p, pins };
    });
}
