// sim-interp.js — 가상 실행용 작은 MicroPython 흉내 실행기 (2026-10-27)
// 실제 파이썬이 아니라 수업 예제에서 자주 쓰는 모양만 흉내 낸다:
//   if/elif/else, for(range·목록·사전·enumerate), while, break/continue, def(인자·기본값·return 값·지역 변수),
//   버튼 irq, Timer 콜백, sleep/sleep_ms/sleep_us, 목록·튜플·사전·인덱스, 핀·PWM(서보·밝기·부저)·ADC·DHT·네오픽셀·OLED·LCD·MPU6050.
// 브라우저 화면과는 hw(하드웨어 연결점)로만 이야기한다. 코드 실행(eval)은 하지 않는다: 계산은 safe-expression.js.
import { evaluateExpression, pyTruthy } from './safe-expression.js?v=sinabro52';
import { normalizeCode, simulationLines, branchFlow, collectDefs } from './simulation-flow.js?v=sinabro52';
import { Fb, hasNonAscii } from './sim-display.js?v=sinabro52';

export function splitArgs(s) {
    const out = []; let cur = '', depth = 0, q = null;
    for (const c of String(s)) {
        if (q) { cur += c; if (c === q) q = null; continue; }
        if (c === '"' || c === "'") { q = c; cur += c; continue; }
        if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
        if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out.map(a => a.trim());
}
const isDict = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === null;
export const fmtVal = (v, inner = false) => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4)))
    : typeof v === 'boolean' ? (v ? 'True' : 'False')
    : Array.isArray(v) ? '[' + v.map(x => fmtVal(x, true)).join(', ') + ']'
    : isDict(v) ? '{' + Object.entries(v).map(([k, x]) => `'${k}': ${fmtVal(x, true)}`).join(', ') + '}'
    : v === null || v === undefined ? 'None' : inner ? `'${v}'` : String(v);
// f"{t:.1f}"·"{:d}".format(x)·"%d" % x 의 흔한 형식만
const splitSpec = e => { let d = 0; for (let i = 0; i < e.length; i++) { const c = e[i]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (c === ':' && d === 0) return [e.slice(0, i), e.slice(i + 1)]; } return [e, '']; };
const fmtSpec = (v, spec) => {
    const m = /^([<>^]?)(\d*)(?:\.(\d+))?([dfsxX%]?)$/.exec(spec || ''); if (!m || !spec) return fmtVal(v);
    let s = typeof v === 'number' ? (m[4] === 'x' ? Math.trunc(v).toString(16) : m[4] === 'X' ? Math.trunc(v).toString(16).toUpperCase() : m[3] !== undefined ? v.toFixed(+m[3]) : m[4] === 'd' ? String(Math.trunc(v)) : fmtVal(v)) : fmtVal(v);
    const w = +m[2] || 0; if (s.length < w) s = m[1] === '<' ? s.padEnd(w) : /^0\d/.test(m[2]) ? s.padStart(w, '0') : s.padStart(w);
    return s;
};
const indentOf = raw => raw.match(/^\s*/)[0].length;
const bodyEnd = (lines, i, indent) => { let j = i; while (j < lines.length && (!lines[j].trim() || indentOf(lines[j]) > indent)) j++; return j; };
const CTOR = /^(?:[A-Za-z_]\w*\.)*(Pin|PWM|ADC|DHT11|DHT22|NeoPixel|SSD1306_I2C|SH1106_I2C|I2cLcd|accel|MPU6050|I2C|SoftI2C|SPI|UART|Timer|BH1750|DS18X20|BME280|DS3231|RTC|Matrix8x8|HX711|MAX30102|VL53L0X|SoftSPI|AmbientAttx4)\((.*)\)$/;
const HANDLE = '\u2063#';
const MODULE_FN = /\b(machine|utime|time|urandom|random|math)\.([A-Za-z_]\w*)/g;
const WAIT = Symbol('wait');

// hw: { write(pin,v), read(pin), pinMode(pin,mode,pull,name), pwm(pin,{freq,duty}), pixels(pin,list), screen(kind,rows),
//       print(text), sensor(name,arg), note(text), done() }
// 흉내 못 내는 문법을 줄 번호와 함께 찾는다. 문자열·주석 안의 글자는 보지 않는다.
export function scanUnsupported(code) {
    const out = [], seen = new Set();
    String(code || '').split('\n').forEach((raw, i) => {
        const line = raw.replace(/#.*$/, '').replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
        const add = (key, why) => { if (seen.has(key)) return; seen.add(key); out.push(`${i + 1}번째 줄: ${why} 가상 실행이 이 부분을 건너뛰어서 결과가 실제와 다를 수 있어요. 실제 Pico에서는 돌아가요.`); };
        if (/^\s*class\s+\w+/.test(line)) add('class', 'class(클래스)는');
        else if (/\blambda\b/.test(line)) add('lambda', 'lambda(이름 없는 함수)는');
        else if (/^\s*(async\s+def|await\b)|\bawait\s/.test(line) || /^\s*import\s+(uasyncio|asyncio)\b|^\s*import\s+_thread\b|^\s*from\s+(uasyncio|asyncio|_thread)\b/.test(line)) add('async', '동시에 여러 일을 하는 코드(asyncio·_thread)는');
        else if (/^\s*yield\b/.test(line)) add('yield', 'yield(제너레이터)는');
        else if (/^\s*@\w+/.test(line)) add('deco', '@로 시작하는 꾸미개(데코레이터)는');
        else if (/\bframebuf\.FrameBuffer\s*\(/.test(line)) add('framebuf', 'framebuf로 직접 그린 그림은');
    });
    return out;
}

export function createInterpreter(code, hw, { timeScale = 1, maxSteps = 400 } = {}) {
    const src = normalizeCode(code);
    const lines = simulationLines(src), defs = collectDefs(src);
    // AI 스튜디오·AI 블록이 넣는 USB 수신 함수(sys.stdin + select.poll)는 실제 Pico용이다.
    // 가상 실행에서는 브라우저 모델 결과를 바로 주는 내장 ai_update()/ai_confidence()를 쓴다(2026-10-29: 예제가 빈 값만 찍던 문제).
    for (const name of ['ai_update', 'ai_confidence']) if (defs[name] && /stdin|_ai_poll|ai_score|ai_update\(\)/.test(defs[name].body.join('\n'))) delete defs[name];
    const globals = Object.create(null);
    const frames = [{ kind: 'main', lines, i: 0, flow: branchFlow(), scope: null }];
    const timers = [], irqs = {}, noted = new Set(), start = Date.now();
    const pwms = {};
    const ambients = [];   // Tessel Ambient(Attx4) 흉내 객체: 50ms마다 값을 보고 트리거·IRQ를 펌웨어처럼 기억한다(2026-11-01)
    let ambTimer = null;
    let timer = null, wakeAt = 0, running = true, idle = false, pending = null, syncDepth = 0, evDepth = 0;
    const RES = [];   // 식 계산 중 미리 구한 값(__r(번호)). 바깥 계산이 시작될 때만 비운다

    const scope = () => frames.at(-1).scope;
    const getVar = n => { const sc = scope(); if (sc && !sc.globals.has(n) && n in sc.vars) return sc.vars[n]; return globals[n]; };
    const setVar = (n, v) => { const sc = scope(); if (sc && !sc.globals.has(n)) sc.vars[n] = v; else globals[n] = v; };
    const val = v => ({ type: 'val', v });
    // 부품 객체를 목록·함수 인자로 넘길 수 있게 '손잡이' 문자열로 바꿔 둔다(계산기는 객체를 모름)
    const objTable = [];
    const handle = o => o._h ||= HANDLE + (objTable.push(o) - 1);
    const resolve = x => typeof x === 'string' && x.startsWith(HANDLE) ? objTable[+x.slice(HANDLE.length)] : null;
    const objOf = v => !v ? null : v.type === 'val' ? resolve(v.v) : v;
    const getObj = n => objOf(getVar(n));
    void getObj;
    const scanned = scanUnsupported(code), lamNoted = scanned.some(m => /lambda/.test(m));
    const note = text => { if (lamNoted && /lambda/.test(text) && !/번째 줄/.test(text)) return; if (noted.size < 4 && !noted.has(text)) { noted.add(text); hw.note?.(text); } };
    // 가상 실행이 못 돌리는 문법은 몇 번째 줄인지와 이유를 먼저 알려 준다(조용히 건너뛰지 않는다)
    for (const msg of scanned.slice(0, 3)) note(msg);

    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const functions = {
        round: (x, n = 0) => +Number(x).toFixed(Math.max(0, Math.min(20, Math.trunc(n)))),
        int: x => typeof x === 'string' ? parseInt(x, 10) : Math.trunc(Number(x)), float: Number, abs: Math.abs, str: v => fmtVal(v), bool: v => pyTruthy(v),
        min: (...a) => Math.min(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a)), max: (...a) => Math.max(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a)),
        sum: a => a.reduce((x, y) => x + y, 0), len: a => isDict(a) ? Object.keys(a).length : a.length,
        list: a => isDict(a) ? Object.keys(a) : typeof a === 'string' ? [...a] : [...a], sorted: a => [...a].sort((x, y) => x < y ? -1 : x > y ? 1 : 0),
        range: (a, b, c = 1) => { if (b === undefined) { b = a; a = 0; } const out = []; if (!c) return out; for (let i = a; c > 0 ? i < b : i > b; i += c) { out.push(i); if (out.length > 100000) break; } return out; },
        enumerate: (a, s = 0) => (isDict(a) ? Object.keys(a) : [...a]).map((x, i) => [i + s, x]),
        zip: (...a) => a.length ? a[0].slice(0, Math.min(...a.map(x => x.length))).map((_, i) => a.map(x => x[i])) : [],
        next: (a, d = null) => Array.isArray(a) && a.length ? a[0] : d, any: a => a.some(pyTruthy), all: a => a.every(pyTruthy), bytearray: (a = []) => typeof a === 'number' ? new Array(a).fill(0) : [...a], bytes: (a = []) => [...a],
        chr: n => String.fromCharCode(n), ord: s => s.charCodeAt(0), hex: n => '0x' + Math.trunc(n).toString(16),
        ai_update: () => hw.sensor?.('ai_label') ?? '', ai_confidence: () => hw.sensor?.('ai_conf') ?? 0,
        __r: () => undefined,
        __time_ticks_ms: () => Math.round((Date.now() - start) / timeScale), __time_ticks_us: () => Math.round((Date.now() - start) * 1000 / timeScale),
        __time_ticks_diff: (a, b) => a - b, __time_ticks_add: (a, b) => a + b, __time_time: () => Math.floor(Date.now() / 1000),
        __machine_time_pulse_us: (pin, level) => { const pinNo = resolve(pin)?.pin ?? pin; const v = hw.sensor?.('pulse', pinNo, level); return Math.round(v ?? (hw.sensor?.('dist') ?? 20) * 58.3); },
        __random_randint: rnd, __random_random: () => Math.random(), __random_uniform: (a, b) => a + Math.random() * (b - a),
        __random_choice: a => a[Math.floor(Math.random() * a.length)], __random_getrandbits: n => Math.floor(Math.random() * 2 ** Math.min(n, 30)),
        __math_sqrt: Math.sqrt, __math_sin: Math.sin, __math_cos: Math.cos, __math_atan2: Math.atan2, __math_floor: Math.floor, __math_ceil: Math.ceil, __math_fabs: Math.abs, __math_log: Math.log, __math_exp: Math.exp, __math_pow: Math.pow,
    };
    // from time import ticks_ms 처럼 이름만 가져온 경우
    for (const [k, f] of Object.entries(functions)) { const m = /^__(?:time|machine|random|math)_(.+)$/.exec(k); if (m && !functions[m[1]] && m[1] !== 'time') functions[m[1]] = f; }

    function view() {
        const o = Object.create(null);
        const put = (k, x) => { o[k] = x?.type === 'val' ? x.v : x?.type ? handle(x) : undefined; if (o[k] === undefined) delete o[k]; };
        for (const k in globals) put(k, globals[k]);
        const sc = scope(); if (sc) for (const k in sc.vars) put(k, sc.vars[k]);
        o.__math_pi = Math.PI; o.__math_e = Math.E; o.None = null; o.__name__ = '__main__';
        return o;
    }
    function ev(expr) {
        let e = String(expr).trim();
        if (!e) return undefined;
        if (evDepth++ === 0) RES.length = 0;
        try {
        const tmp = RES, comps = [];
        e = e.replace(/ai_update\(\)\.split\(['"],['"]\)\[0\]/g, 'ai_update()')
             .replace(/dht_read\(\s*\w+\s*,\s*['"](temp|hum)['"]\s*\)/g, (_, k) => String(hw.sensor?.(k)))
             .replace(/get_dist\([^)]*\)/g, () => String(hw.sensor?.('dist')));
        e = extractComprehensions(e, comps);
        // 식 안에서 부르는 내 함수: print(add(1, 2)) / y = 3 + f(x) → 그 자리에서 끝까지 실행해 return 값으로
        for (let guard = 0; guard < 8; guard++) {
            let changed = false;
            e = e.replace(/(^|[^\w.])([A-Za-z_]\w*)\(((?:[^()]|__r\(\d+\))*)\)/g, (m, pre, name, args) => {
                if (!defs[name]) return m;
                const r = callSync(name, args ? splitArgs(args) : []);
                changed = true; tmp.push(r === undefined ? null : r); return `${pre}__r(${tmp.length - 1})`;
            });
            if (!changed) break;
        }
        // 하드웨어 객체의 메서드 호출(adc.read_u16(), btn.value(), mpu.get_values() …)은 먼저 값으로 바꾼다
        for (let guard = 0; guard < 8; guard++) {
            let changed = false;
            e = e.replace(/\b([A-Za-z_]\w*(?:\[[^\[\]]+\])?)\.([A-Za-z_]\w*)\(((?:[^()]|__r\(\d+\))*)\)/g, (m, obj, meth, args) => {
                const o = /\[/.test(obj) ? resolve(ev(obj)) : getObj(obj); if (!o) return m;
                const r = objCall(o, meth, args ? splitArgs(args).map(a => ev(a)) : []);
                if (r === undefined) return m;
                changed = true; tmp.push(r); return `__r(${tmp.length - 1})`;
            });
            if (!changed) break;
        }
        // 목록 값 메서드: p.index(x) / a.count(x)
        e = e.replace(/\b([A-Za-z_]\w*)\.(index|count)\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, (m, name, meth, arg) => {
            const o = getVar(name); if (o?.type !== 'val' || !(Array.isArray(o.v) || typeof o.v === 'string')) return m;
            const x = ev(arg); if (x === undefined) return m;
            const r = meth === 'index' ? (Array.isArray(o.v) ? o.v.indexOf(x) : o.v.indexOf(String(x))) : (Array.isArray(o.v) ? o.v.filter(y => y === x).length : o.v.split(String(x)).length - 1);
            tmp.push(r); return `__r(${tmp.length - 1})`;
        });
        e = e.replace(MODULE_FN, (m, mod, name) => `__${mod.replace(/^u/, '')}_${name}`);
        functions.__r = k => RES[k];
        functions.__comp = k => runComp(comps[k]);
        return evaluateExpression(e, view(), functions);
        } finally { evDepth--; }
    }
    const truth = x => pyTruthy(ev(x));
    // [식 for 이름 in 목록 if 조건] / (식 for …) → __comp(k). 실제 계산은 그 자리에서(runComp)
    function topSplit(t, word) { let q = null, d = 0; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") { q = c; continue; } if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (d === 0 && t.startsWith(word, i)) return i; } return -1; }
    function extractComprehensions(e, comps) {
        if (!/\sfor\s/.test(e)) return e;
        let out = '', q = null;
        for (let i = 0; i < e.length; i++) {
            const c = e[i];
            if (q) { out += c; if (c === q) q = null; continue; }
            if (c === '"' || c === "'") { q = c; out += c; continue; }
            if (c === '[' || c === '(') {
                let d = 0, j = i, qq = null;
                for (; j < e.length; j++) { const x = e[j]; if (qq) { if (x === qq) qq = null; continue; } if (x === '"' || x === "'") { qq = x; continue; } if ('([{'.includes(x)) d++; else if (')]}'.includes(x) && --d === 0) break; }
                const inner = e.slice(i + 1, j), f = topSplit(inner, ' for ');
                if (j < e.length && f > 0) {
                    const rest = inner.slice(f + 5), n = topSplit(rest, ' in ');
                    if (n > 0) {
                        const iterPart = rest.slice(n + 4), k = topSplit(iterPart, ' if ');
                        comps.push({ elem: inner.slice(0, f), target: rest.slice(0, n).trim(), iter: k >= 0 ? iterPart.slice(0, k) : iterPart, cond: k >= 0 ? iterPart.slice(k + 4) : null });
                        const call = c === '(' && /[\w\]]\s*$/.test(out);
                        out += call ? `(__comp(${comps.length - 1}))` : `__comp(${comps.length - 1})`;
                        i = j; continue;
                    }
                }
            }
            out += c;
        }
        return out;
    }
    function elementValue(text) { const c = CTOR.exec(String(text).trim()); return c ? handle(construct(c[1], c[2])) : ev(text); }
    function runComp(spec) {
        let it = ev(spec.iter); if (isDict(it)) it = Object.keys(it); else if (typeof it === 'string') it = [...it]; if (!Array.isArray(it)) return undefined;
        const out = [];
        for (const x of it.slice(0, 10000)) { assignTarget(spec.target, x); if (spec.cond && !truth(spec.cond)) continue; const v = elementValue(spec.elem); if (v === undefined) return undefined; out.push(v); }
        return out;
    }

    // ── 하드웨어 객체 ──
    function pinArg(a) {
        a = String(a ?? '').trim();
        const m = /(?:[A-Za-z_]\w*\.)*Pin\(\s*(?:["'](\w+)["']|([^,()]+))/.exec(a);
        if (m) return m[1] !== undefined ? (m[1] === 'LED' ? 'LED' : m[1]) : ev(m[2]);
        const o = getObj(a) || resolve(ev(a)); if (o?.pin !== undefined) return o.pin;
        const v = ev(a); return typeof v === 'number' ? v : undefined;
    }
    const kw = (args, name) => { const a = args.find(x => new RegExp('^' + name + '\\s*=').test(x)); return a === undefined ? undefined : a.slice(a.indexOf('=') + 1).trim(); };
    function construct(name, argText) {
        const args = splitArgs(argText), pos = args.filter(a => !/^[A-Za-z_]\w*\s*=(?!=)/.test(a));
        switch (name) {
            case 'Pin': {
                const pin = pinArg(`Pin(${argText})`);
                const mode = /\bIN\b/.test(pos[1] || kw(args, 'mode') || '') ? 'IN' : 'OUT', pull = /PULL_UP/.test(argText) ? 'up' : /PULL_DOWN/.test(argText) ? 'down' : undefined;
                const o = { type: 'Pin', pin, mode };
                hw.pinMode?.(pin, mode, pull);
                const init = kw(args, 'value'); if (init !== undefined && mode === 'OUT') hw.write?.(pin, pyTruthy(ev(init)) ? 1 : 0);
                return o;
            }
            case 'PWM': {
                const pin = pinArg(pos[0]); const o = { type: 'pwm', pin };
                pwms[pin] = { freq: +(ev(kw(args, 'freq')) ?? 1000) || 1000, duty: +(ev(kw(args, 'duty_u16')) ?? 0) || 0 };
                hw.pinMode?.(pin, 'OUT'); hw.pwm?.(pin, { ...pwms[pin] }); return o;
            }
            case 'ADC': {
                let pin = /Pin\(/.test(pos[0] || '') ? pinArg(pos[0]) : getVar((pos[0] || '').trim())?.pin ?? ev(pos[0]);
                if (typeof pin === 'number' && pin <= 3) pin += 26;
                return { type: 'adc', pin };
            }
            case 'DHT11': case 'DHT22': return { type: 'dht' };
            case 'NeoPixel': { const pin = pinArg(pos[0]), n = Math.max(1, Math.min(256, +ev(pos[1]) || 8)); return { type: 'np', pin, n, px: Array.from({ length: n }, () => [0, 0, 0]) }; }
            case 'SSD1306_I2C': case 'SH1106_I2C': { const w = Math.max(8, Math.min(256, +ev(pos[0]) || 128)), h = Math.max(8, Math.min(128, +ev(pos[1]) || 64)); return { type: 'oled', w, h, buf: [], fb: new Fb(w, h), inv: false, on: true, contrast: 255 }; }
            case 'I2cLcd': { const rows = Math.max(1, Math.min(4, +ev(pos[2]) || 2)), cols = Math.max(8, Math.min(40, +ev(pos[3]) || 16)); return { type: 'lcd', rows, cols, buf: [], x: 0, y: 0, cells: Array.from({ length: rows }, () => Array(cols).fill(' ')), light: true, on: true, cursor: false }; }
            case 'accel': case 'MPU6050': return { type: 'mpu' };
            case 'BH1750': return { type: 'bh1750' };
            case 'Timer': { const o = { type: 'timer', ids: [] }; timerInit(o, args); return o; }
            case 'DS18X20': return { type: 'ds18' };
            case 'BME280': return { type: 'bme' };
            case 'DS3231': case 'RTC': return { type: 'rtc', machine: name === 'RTC' };
            case 'Matrix8x8': { const n = Math.max(1, Math.min(8, +ev(pos[2]) || 1)); return { type: 'matrix', w: 8 * n, h: 8, buf: [], fb: new Fb(8 * n, 8), bright: 8 }; }
            case 'HX711': return { type: 'hx711', offset: 0, scale: 1 };
            case 'MAX30102': return { type: 'max3010x', t0: Date.now(), n: 0, i2c_address: 0x57 };
            case 'VL53L0X': return { type: 'tof' };
            case 'AmbientAttx4': {   // AmbientAttx4(spi, cs, rst, irq)
                const o = { type: 'ambient', lt: 0, st: 0, latchL: 0, latchS: 0, irqPrev: 0, irqPin: pinArg(kw(args, 'irq') ?? pos[3]) };
                ambients.push(o); if (!ambTimer) ambTimer = setInterval(ambTick, 50);
                return o;
            }
            default: return { type: 'bus', kind: name };
        }
    }
    function timerInit(o, args) {
        const cb = kw(args, 'callback'); if (!cb) return;
        timerStop(o);
        const fn = cb.trim(), freq = ev(kw(args, 'freq')), per = freq ? 1000 / freq : (ev(kw(args, 'period')) ?? 1000);
        if (!defs[fn] || !(per >= 10)) { if (!defs[fn]) note(`Timer 콜백 '${fn}' 함수를 찾지 못했어요.`); return; }
        const once = /ONE_SHOT/.test(kw(args, 'mode') || '');
        const id = (once ? setTimeout : setInterval)(() => interrupt(fn, [o]), per * timeScale);
        o.ids.push(id); timers.push(id);
    }
    function timerStop(o) { o.ids?.forEach(id => { clearInterval(id); clearTimeout(id); const k = timers.indexOf(id); if (k >= 0) timers.splice(k, 1); }); if (o.ids) o.ids.length = 0; }
    function showScreen(o) {
        if (o.type === 'lcd') { o.buf = o.cells.map(r => r.join('').replace(/\s+$/, '')); hw.screen?.('lcd', o.buf.slice(), { light: o.light, on: o.on, cursor: o.cursor, cursorAt: [o.x, o.y], cells: o.cells.map(r => r.slice()) }); return; }
        hw.screen?.(o.type, o.buf.map(r => (r || '').replace(/\s+$/, '')));
        if (o.fb) o.shownOnce = true;
        if (o.fb) hw.bitmap?.(o.type, { w: o.w, h: o.h, px: o.fb.snapshot(), inv: !!o.inv, on: o.on !== false, bright: o.type === 'matrix' ? o.bright : o.contrast });
    }
    const showNow = o => { if (o.shownOnce) showScreen(o); };
    // 한글 같은 글자는 실제 기기의 기본 글꼴에도 없어서 네모로 나온다 → 처음 한 번만 알려 준다
    let koNoted = false;
    const nonAsciiNote = (s, who) => { if (!koNoted && hasNonAscii(s)) { koNoted = true; note(who + '는 기본 글꼴에 한글이 없어요. 실제 기기에서도 한글은 네모(▯)로 나와요. 영어와 숫자로 써 보세요.'); } };
    function putText(o, s, x, y) {
        const row = Math.max(0, Math.floor(y / (o.type === 'oled' ? 8 : 1))), col = Math.max(0, Math.floor(x / (o.type === 'oled' ? 8 : 1)));
        const maxCols = o.type === 'oled' ? Math.floor(o.w / 8) : o.cols, maxRows = o.type === 'oled' ? Math.floor(o.h / 8) : o.rows;
        if (row >= maxRows) return;
        const line = (o.buf[row] || '').padEnd(col);
        o.buf[row] = (line.slice(0, col) + s + line.slice(col + s.length)).slice(0, maxCols);
        for (let r = 0; r < row; r++) o.buf[r] ??= '';
    }
    // Tessel Ambient: 지금 빛·소리(0.0~1.0)를 10비트로 읽고, 트리거 이상이면 펌웨어처럼 그 값을 기억한다
    function ambRead(o) {
        const q = v => Math.max(0, Math.min(1023, Math.floor((+v || 0) * 1024)));
        const l = q(hw.sensor?.('amb_light') ?? 0.5), s = q(hw.sensor?.('amb_sound') ?? 0.1);
        if (o.lt && l >= o.lt) o.latchL = l;
        if (o.st && s >= o.st) o.latchS = s;
        return [l / 1024, s / 1024];
    }
    const ambIrq = o => { ambRead(o); return o.latchL || o.latchS ? 1 : 0; };
    // 펌웨어는 쉬지 않고 값을 읽으니, 코드가 sleep 중이어도 짧은 소리(박수)를 놓치지 않게 50ms마다 본다. IRQ 핀에 irq 처리 함수가 있으면 HIGH가 되는 순간 부른다
    function ambTick() {
        if (!running) { clearInterval(ambTimer); ambTimer = null; return; }
        for (const o of ambients) {
            const now = ambIrq(o), q = irqs[o.irqPin];
            if (now && !o.irqPrev && q?.rise) interrupt(q.fn, [q.obj]);
            o.irqPrev = now;
        }
    }
    // 반환: 값(계산에 쓰임) / null(값 없는 명령) / undefined(모르는 메서드)
    function objCall(o, m, a) {
        switch (o.type) {
            case 'Pin':
                if (m === 'value') { if (!a.length) { const am = ambients.find(x => x.irqPin === o.pin); return am ? ambIrq(am) : hw.read?.(o.pin) ?? 0; } hw.write?.(o.pin, pyTruthy(a[0]) ? 1 : 0); return null; }
                if (m === 'on' || m === 'high') { hw.write?.(o.pin, 1); return null; }
                if (m === 'off' || m === 'low') { hw.write?.(o.pin, 0); return null; }
                if (m === 'toggle') { hw.write?.(o.pin, hw.read?.(o.pin) ? 0 : 1); return null; }
                if (m === 'init') return null;
                return undefined;
            case 'pwm': {
                const st = pwms[o.pin] ||= { freq: 1000, duty: 0 };
                if (m === 'freq') { if (!a.length) return st.freq; st.freq = +a[0] || st.freq; }
                else if (m === 'duty_u16') { if (!a.length) return st.duty; st.duty = Math.max(0, Math.min(65535, Math.round(+a[0] || 0))); }
                else if (m === 'duty_ns') { if (!a.length) return Math.round(st.duty / 65535 * 1e9 / st.freq); st.duty = Math.max(0, Math.min(65535, Math.round((+a[0] || 0) * st.freq / 1e9 * 65535))); }
                else if (m === 'deinit') st.duty = 0;
                else return undefined;
                hw.pwm?.(o.pin, { ...st }); return null;
            }
            case 'adc': if (m === 'read_u16') return hw.sensor?.('adc', o.pin) ?? 32768; return undefined;
            case 'dht': if (m === 'measure') return null; if (m === 'temperature') return hw.sensor?.('temp'); if (m === 'humidity') return hw.sensor?.('hum'); return undefined;
            case 'mpu': if (m === 'get_values') { const v = Object.assign(Object.create(null), hw.sensor?.('mpu') || {}); return v; } return undefined;
            case 'bh1750': if (m === 'luminance' || m === 'read') return hw.sensor?.('lux') ?? 300; return undefined;
            case 'np':
                if (m === 'write') { hw.pixels?.(o.pin, o.px.map(p => [...p])); return null; }
                if (m === 'fill') { const c = a[0]; if (Array.isArray(c)) o.px = o.px.map(() => c.slice(0, 3).map(Number)); return null; }
                return undefined;
            case 'oled': {
                const fb = o.fb, c = a[a.length - 1];
                const col = (k, d = 1) => (a.length > k && a[k] !== undefined ? (pyTruthy(a[k]) ? 1 : 0) : d);
                if (m === 'fill') { fb.fill(pyTruthy(a[0])); if (!pyTruthy(a[0])) o.buf = []; return null; }
                if (m === 'text') { nonAsciiNote(a[0], 'OLED'); putText(o, fmtVal(a[0] ?? ''), +a[1] || 0, +a[2] || 0); fb.text(fmtVal(a[0] ?? ''), +a[1] || 0, +a[2] || 0, col(3)); return null; }
                if (m === 'pixel') { if (a.length <= 2) return fb.get(+a[0], +a[1]); fb.set(+a[0], +a[1], pyTruthy(a[2])); return null; }
                if (m === 'hline') { fb.hline(+a[0], +a[1], +a[2], col(3)); return null; }
                if (m === 'vline') { fb.vline(+a[0], +a[1], +a[2], col(3)); return null; }
                if (m === 'line') { fb.line(+a[0], +a[1], +a[2], +a[3], col(4)); return null; }
                if (m === 'rect') { fb.rect(+a[0], +a[1], +a[2], +a[3], col(4), a.length > 5 && pyTruthy(a[5])); return null; }
                if (m === 'fill_rect') { fb.fillRect(+a[0], +a[1], +a[2], +a[3], col(4)); return null; }
                if (m === 'ellipse') { fb.ellipse(+a[0], +a[1], +a[2], +a[3], col(4), a.length > 5 && pyTruthy(a[5])); return null; }
                if (m === 'scroll') { fb.scroll(+a[0] || 0, +a[1] || 0); return null; }
                if (m === 'invert') { o.inv = pyTruthy(a[0]); showNow(o); return null; }
                if (m === 'contrast') { o.contrast = Math.max(0, Math.min(255, +a[0] || 0)); showNow(o); return null; }
                if (m === 'poweroff') { o.on = false; showNow(o); return null; }
                if (m === 'poweron') { o.on = true; showNow(o); return null; }
                if (m === 'show') { showScreen(o); return null; }
                if (m === 'blit') { note('OLED blit(그림 붙이기)은 가상 실행이 아직 못 그려요. 실제 기기에서 확인해 주세요.'); return null; }
                void c; return undefined;
            }
            case 'lcd': {
                const put = ch => {
                    if (ch === '\n') { o.x = 0; o.y++; } else { if (o.y < o.rows) o.cells[o.y][o.x] = /[ -~]/.test(ch) ? ch : '▯'; o.x++; if (o.x >= o.cols) { o.x = 0; o.y++; } }
                    if (o.y >= o.rows) o.y = 0;
                };
                if (m === 'clear') { o.cells = o.cells.map(r => r.map(() => ' ')); o.x = 0; o.y = 0; showScreen(o); return null; }
                if (m === 'home') { o.x = 0; o.y = 0; return null; }
                if (m === 'move_to') { o.x = Math.max(0, Math.min(o.cols - 1, +a[0] || 0)); o.y = Math.max(0, Math.min(o.rows - 1, +a[1] || 0)); return null; }
                if (m === 'putstr') { const t = fmtVal(a[0] ?? ''); nonAsciiNote(t, 'LCD'); for (const ch of t) put(ch); showScreen(o); return null; }
                if (m === 'putchar') { const t = fmtVal(a[0] ?? ''); nonAsciiNote(t, 'LCD'); put(t[0] ?? ' '); showScreen(o); return null; }
                if (m === 'backlight_on') { o.light = true; showScreen(o); return null; }
                if (m === 'backlight_off') { o.light = false; showScreen(o); return null; }
                if (m === 'display_on') { o.on = true; showScreen(o); return null; }
                if (m === 'display_off') { o.on = false; showScreen(o); return null; }
                if (m === 'show_cursor' || m === 'blink_cursor_on') { o.cursor = true; showScreen(o); return null; }
                if (m === 'hide_cursor' || m === 'blink_cursor_off') { o.cursor = false; showScreen(o); return null; }
                if (m === 'custom_char') { note('LCD 직접 만든 글자(custom_char)는 가상 실행이 아직 못 그려요.'); return null; }
                if (/^(display_|blink)/.test(m)) return null;
                return undefined;
            }
            case 'ds18': if (m === 'scan') return ['28-0001']; if (m === 'convert_temp') return null; if (m === 'read_temp') return hw.sensor?.('temp'); return undefined;
            case 'bme': if (m === 'read_compensated_data') return [hw.sensor?.('temp'), (hw.sensor?.('pressure') ?? 1013.25) * 100, hw.sensor?.('hum')]; return undefined;
            case 'rtc': if (m === 'datetime') { if (a.length) return null; const d = new Date(), wd = (d.getDay() + 6) % 7; const t = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]; return o.machine ? [t[0], t[1], t[2], wd, t[3], t[4], t[5], 0] : [...t, wd + 1, 0]; } return undefined;
            case 'matrix': {
                const fb = o.fb, col = (k, d = 1) => (a.length > k && a[k] !== undefined ? (pyTruthy(a[k]) ? 1 : 0) : d);
                if (m === 'fill') { fb.fill(pyTruthy(a[0])); if (!pyTruthy(a[0])) o.buf = []; return null; }
                if (m === 'text') { nonAsciiNote(a[0], '도트 매트릭스'); o.buf = [fmtVal(a[0] ?? '')]; fb.text(fmtVal(a[0] ?? ''), +a[1] || 0, +a[2] || 0, col(3)); return null; }
                if (m === 'pixel') { if (a.length <= 2) return fb.get(+a[0], +a[1]); fb.set(+a[0], +a[1], pyTruthy(a[2])); return null; }
                if (m === 'hline') { fb.hline(+a[0], +a[1], +a[2], col(3)); return null; }
                if (m === 'vline') { fb.vline(+a[0], +a[1], +a[2], col(3)); return null; }
                if (m === 'line') { fb.line(+a[0], +a[1], +a[2], +a[3], col(4)); return null; }
                if (m === 'rect') { fb.rect(+a[0], +a[1], +a[2], +a[3], col(4), a.length > 5 && pyTruthy(a[5])); return null; }
                if (m === 'fill_rect') { fb.fillRect(+a[0], +a[1], +a[2], +a[3], col(4)); return null; }
                if (m === 'scroll') { fb.scroll(+a[0] || 0, +a[1] || 0); return null; }
                if (m === 'brightness') { o.bright = Math.max(0, Math.min(15, +a[0] || 0)); showNow(o); return null; }
                if (m === 'show') { showScreen(o); return null; }
                return undefined;
            }
            case 'hx711': {
                const raw = () => Math.round(80000 + (hw.sensor?.('weight') ?? 0) * 420 + (Math.random() - 0.5) * 300);
                if (m === 'read' || m === 'read_average' || m === 'read_lowpass') return raw();
                if (m === 'tare') { o.offset = raw(); return null; }
                if (m === 'set_scale') { o.scale = +a[0] || 1; return null; }
                if (m === 'set_offset') { o.offset = +a[0] || 0; return null; }
                if (m === 'get_value') return raw() - o.offset;
                if (m === 'get_units') return (raw() - o.offset) / o.scale;
                if (['power_down', 'power_up', 'set_gain'].includes(m)) return null;
                return undefined;
            }
            case 'max3010x': {
                // 손가락 위 혈류 흉내: 심박수(bpm)에 맞춰 오르내리는 적외선 값
                const bpm = hw.sensor?.('bpm') ?? 75, t = (Date.now() - o.t0) / 1000 / timeScale;
                const wave = (base, amp) => Math.round(base + amp * Math.sin(2 * Math.PI * t * bpm / 60) + (Math.random() - 0.5) * amp * 0.1);
                if (m === 'available') return true;
                if (m === 'pop_ir_from_storage' || m === 'get_ir') return bpm > 0 ? wave(52000, 900) : 3000;
                if (m === 'pop_red_from_storage' || m === 'get_red') return bpm > 0 ? wave(40000, 600) : 2500;
                if (m === 'read_temperature') return 30.5;
                if (m === 'check_part_id') return true;
                if (m === 'read_part_id') return 0x15;
                if (m === 'check' || m === 'safe_check' || /^set_|^setup_sensor$|^shutdown$|^wakeup$|^soft_reset$/.test(m)) return null;
                return undefined;
            }
            case 'ambient': {
                // Tessel Ambient(Attx4): 원본처럼 10비트 값 ÷ 1024, 트리거 = 올림(값 × 1024), 트리거 이상이면 값을 기억하고 IRQ HIGH(트리거 값 읽기까지)
                const n = () => Math.max(1, Math.min(10, Math.trunc(+a[0] || 10))), trig = v => Math.max(0, Math.min(1024, Math.ceil((+v || 0) * 1024)));
                switch (m) {
                    case 'light_level': return ambRead(o)[0];
                    case 'sound_level': return ambRead(o)[1];
                    case 'light_buffer': return Array.from({ length: n() }, () => ambRead(o)[0]);
                    case 'sound_buffer': return Array.from({ length: n() }, () => ambRead(o)[1]);
                    case 'set_light_trigger': o.lt = trig(a[0]); return o.lt / 1024;
                    case 'set_sound_trigger': o.st = trig(a[0]); return o.st / 1024;
                    case 'clear_light_trigger': o.lt = 0; return 0;
                    case 'clear_sound_trigger': o.st = 0; return 0;
                    case 'triggered': return ambIrq(o) === 1;
                    case 'fetch_trigger': { ambRead(o); const r = [o.latchL / 1024, o.latchS / 1024]; o.latchL = o.latchS = 0; return r; }
                    case 'poll_trigger': { if (!ambIrq(o)) return null; const r = [o.lt ? o.latchL / 1024 : 0, o.st ? o.latchS / 1024 : 0]; o.latchL = o.latchS = 0; return r[0] || r[1] ? r : null; }
                    case 'firmware_version': return 3;
                    case 'module_id': return 8;
                    case 'crc': return 0x1EB5;
                    case 'ack': return true;
                    case 'begin': return [3, 8];
                    case 'reset': o.lt = o.st = o.latchL = o.latchS = 0; return true;
                }
                return undefined;
            }
            case 'tof': if (m === 'ping' || m === 'read') return Math.round(hw.sensor?.('tof') ?? (hw.sensor?.('dist') ?? 20) * 10); if (['start', 'stop', 'init', 'set_signal_rate_limit', 'set_measurement_timing_budget', 'set_Vcsel_pulse_period'].includes(m)) return null; return undefined;
            case 'timer': if (m === 'deinit') { timerStop(o); return null; } return undefined;
            case 'bus':
                if (m === 'scan') return (hw.sensor?.('i2c_scan') || []).slice();
                if (m === 'readfrom_mem') {
                    const [addr, reg, n = 1] = a, bytes = v => [v & 255, (v >> 8) & 255, 0].slice(0, n);
                    if (addr === 0x5A) { const t = reg === 0x07 ? (hw.sensor?.('objTemp') ?? 36.5) : (hw.sensor?.('temp') ?? 24); return bytes(Math.round((t + 273.15) / 0.02)); }   // MLX90614
                    if (addr >= 0x70 && addr <= 0x73) { if (reg === 0x0A) return new Array(n).fill(0); const o2 = hw.sensor?.('o2') ?? 20.9, x = o2 / (20.9 / 120); return [Math.floor(x), Math.floor(x * 10) % 10, Math.round(x * 100) % 10].slice(0, n); }   // SEN0322
                    if (/bme280/i.test(code) && reg === 0xD0) return [0x60];
                    return new Array(Math.max(1, n)).fill(0);
                }
                if (m === 'read' && o.kind === 'UART') { if (+a[0] !== 9) return null; const ppm = Math.round(hw.sensor?.('co2') ?? 600); const hi = (ppm >> 8) & 255, lo = ppm & 255; return [0xFF, 0x86, hi, lo, 0, 0, 0, 0, (0xFF - ((0x86 + hi + lo) & 0xFF) + 1) & 0xFF]; }   // 마지막 바이트 = 데이터시트 체크섬(2026-10-31)
                if (['write', 'writeto', 'writeto_mem', 'init', 'deinit', 'flush'].includes(m)) return null;
                if (m === 'any') return 0;
                return undefined;
        }
        return undefined;
    }

    // ── 실행 틀 ──
    function callFn(name, argTexts, opts = {}) {
        const d = defs[name]; if (!d) return false;
        if (frames.length > 40) { note('함수 호출이 너무 깊어 멈췄어요(재귀?).'); return false; }
        const sc = { vars: Object.create(null), globals: new Set() };
        const bind = (p, text, raw) => { if (raw !== undefined) { sc.vars[p] = raw; return; } const o = getVar(String(text).trim()); if (o && o.type !== 'val') sc.vars[p] = o; else { const v = ev(text); if (v !== undefined) sc.vars[p] = val(v); } };
        const given = new Set();
        (opts.raw || []).forEach((r, k) => { if (k < d.params.length) { bind(d.params[k], '', r); given.add(d.params[k]); } });
        if (!opts.raw) {
            let k = 0;
            for (const a of argTexts) { const m = /^([A-Za-z_]\w*)\s*=(?!=)(.*)$/.exec(a); if (m && d.params.includes(m[1])) { bind(m[1], m[2]); given.add(m[1]); } else if (k < d.params.length) { bind(d.params[k], a); given.add(d.params[k]); k++; } }
        }
        frames.push({ kind: 'fn', lines: d.body, i: 0, flow: branchFlow(), scope: sc, retTo: opts.retTo, irq: opts.irq, resume: opts.resume || 0 });
        for (const p of d.params) if (!given.has(p) && d.defaults[p] !== undefined) { const v = ev(d.defaults[p]); if (v !== undefined) sc.vars[p] = val(v); }
        return true;
    }
    function assignTarget(target, v) {
        const names = target.replace(/^\(|\)$/g, '').split(',').map(s => s.trim()).filter(Boolean);
        if (names.length === 1) { setVar(names[0], val(v)); return; }
        if (Array.isArray(v)) names.forEach((n, k) => setVar(n, val(v[k])));
    }
    function endFrame(f) {
        if (f.kind === 'loop') {
            if (f.items) { if (++f.idx < f.items.length) { assignTarget(f.target, f.items[f.idx]); f.i = 0; f.flow = branchFlow(); return; } }
            else if (truth(f.cond)) { f.i = 0; f.flow = branchFlow(); return; }
            frames.pop(); return;
        }
        if (f.kind === 'fn') {
            frames.pop();
            if (f.retTo) { if (f.ret !== undefined) assignTarget(f.retTo, f.ret); else note(`'${f.retTo} = …' 에서 함수가 값을 돌려주지 않았어요(return 확인).`); }
            if (f.resume > 0) return sleep(f.resume);
            return;
        }
        // 본 코드가 끝났다
        if (timers.length || Object.keys(irqs).length) { idle = true; wakeAt = 0; return WAIT; }
        running = false; hw.done?.(); return WAIT;
    }
    function callSync(name, argTexts) {
        const base = frames.length;
        if (!callFn(name, argTexts)) return undefined;
        const fr = frames.at(-1); syncDepth++;
        try { let n = 0; while (running && frames.length > base) { if (++n > 50000) { note(`함수 '${name}'이(가) 너무 오래 돌아 멈췄어요.`); while (frames.length > base) frames.pop(); return undefined; } exec(); } }
        finally { syncDepth--; }
        return fr.ret;
    }
    function sleep(ms) {
        if (syncDepth > 0) { note('식 안에서 부른 함수의 sleep은 가상 실행에서 건너뛰어요.'); return; } clearTimeout(timer); wakeAt = Date.now() + ms * timeScale; timer = setTimeout(step, Math.min(ms, 60000) * timeScale); return WAIT; }
    function schedule(ms) { clearTimeout(timer); wakeAt = 0; timer = setTimeout(step, ms); }
    function unwindTo(pred) { while (frames.length > 1 && !pred(frames.at(-1))) frames.pop(); return frames.at(-1); }

    function printText(argText) {
        const args = splitArgs(argText); let sep = ' ';
        const parts = [];
        for (const a of args) {
            if (/^sep\s*=/.test(a)) { const v = ev(a.slice(a.indexOf('=') + 1)); if (typeof v === 'string') sep = v; continue; }
            if (/^(end|file|flush)\s*=/.test(a)) continue;
            const fs = /^[fF](["'])(.*)\1$/.exec(a);
            if (fs) { parts.push(fs[2].replace(/\{([^{}]+)\}/g, (_, x) => { const [ex, spec] = splitSpec(x); const v = ev(ex.replace(/=$/, '')); return v === undefined ? '{' + x + '}' : (ex.endsWith('=') ? ex : '') + fmtSpec(v, spec); })); continue; }
            const fc = /^(["'])(.*)\1\.format\((.*)\)$/.exec(a);
            if (fc) { const vals = splitArgs(fc[3]).map(x => ev(x)); let k = 0; parts.push(fc[2].replace(/\{(\d*)(?::([^}]*))?\}/g, (m, n, spec) => { const v = vals[n === '' ? k++ : +n]; return v === undefined ? m : fmtSpec(v, spec); })); continue; }
            const pc = /^(["'])(.*)\1\s*%\s*(.+)$/.exec(a);
            if (pc) { let vals = ev(pc[3]); if (!Array.isArray(vals)) vals = [vals]; let k = 0; parts.push(pc[2].replace(/%([-0]?\d*(?:\.\d+)?)([dfsxX%])/g, (m, w, t) => t === '%' ? '%' : fmtSpec(vals[k++], (w.startsWith('-') ? '<' + w.slice(1) : w) + (t === 's' ? '' : t)))); continue; }
            const v = ev(a);
            parts.push(v === undefined ? '{' + a + '}' : fmtVal(v));
        }
        return parts.join(sep);
    }

    function statement(f, raw, line) {
        const indent = indentOf(raw);
        if (/^(import|from)\s/.test(line) || /^(pass|del\b|nonlocal\b|try\s*:|finally\s*:|with\b.*:$|else\s*:)/.test(line)) return;
        let m;
        if ((m = /^global\s+(.+)$/.exec(line))) { const sc = scope(); if (sc) m[1].split(',').forEach(n => sc.globals.add(n.trim())); return; }
        if (/^except\b.*:$/.test(line)) { f.i = bodyEnd(f.lines, f.i, indent); return; }
        if ((m = /^raise\b\s*(.*)$/.exec(line))) {
            const r = /^(\w+)\((.*)\)$/.exec(m[1]); const msg = r ? fmtVal(ev(r[2]) ?? r[2]) : '';
            hw.print?.(`Traceback (most recent call last):\n${r ? r[1] : 'Exception'}: ${msg}`);
            running = false; clearTimeout(timer); hw.done?.(); return WAIT;
        }
        if ((m = /^for\s+(.+?)\s+in\s+(.+):$/.exec(line))) {
            const end = bodyEnd(f.lines, f.i, indent), body = f.lines.slice(f.i, end); f.i = end;
            let it = ev(m[2]);
            if (it === undefined) { note(`for 반복의 '${m[2]}' 값을 알 수 없어 건너뛰었어요.`); return; }
            it = isDict(it) ? Object.keys(it) : typeof it === 'string' ? [...it] : Array.isArray(it) ? it : typeof it === 'number' ? [] : [];
            if (!it.length) return;
            assignTarget(m[1], it[0]);
            frames.push({ kind: 'loop', lines: body, i: 0, flow: branchFlow(), scope: f.scope, items: it, idx: 0, target: m[1] });
            return;
        }
        if ((m = /^while\s+(.+):$/.exec(line))) {
            const end = bodyEnd(f.lines, f.i, indent), body = f.lines.slice(f.i, end); f.i = end;
            if (!truth(m[1])) return;
            frames.push({ kind: 'loop', lines: body, i: 0, flow: branchFlow(), scope: f.scope, cond: m[1] });
            return;
        }
        if (line === 'break' || line === 'continue') {
            const top = frames.at(-1);   // if는 틀을 만들지 않으므로 맨 위가 곧 가장 안쪽 반복
            if (top.kind !== 'loop') return;
            if (line === 'break') frames.pop(); else top.i = top.lines.length;
            return;
        }
        if ((m = /^return\b\s*(.*)$/.exec(line))) {
            const parts = m[1] ? splitArgs(m[1]) : [];
            const v = parts.length > 1 ? parts.map(x => ev(x)) : m[1] ? (() => { const o = getVar(m[1].trim()); return o && o.type !== 'val' ? undefined : ev(m[1]); })() : undefined;
            const top = unwindTo(x => x.kind === 'fn' || x.kind === 'main');
            if (top.kind === 'fn') { top.ret = v; top.i = top.lines.length; }
            return;
        }
        if ((m = /^(?:u?time\.)?sleep(_ms|_us)?\((.*)\)$/.exec(line))) {
            let d = ev(m[2]); if (typeof d !== 'number' || !Number.isFinite(d) || d < 0) d = 0.5;
            return sleep(m[1] === '_ms' ? d : m[1] === '_us' ? d / 1000 : d * 1000);
        }
        if ((m = /^print\((.*)\)$/.exec(line))) { hw.print?.(printText(m[1])); return; }
        if ((m = /^([A-Za-z_]\w*)\.irq\((.*)\)$/.exec(line))) {
            const o = getObj(m[1]); if (!o || o.pin === undefined) return;
            const args = splitArgs(m[2]), fn = (kw(args, 'handler') ?? args.find(a => /^[A-Za-z_]\w*$/.test(a)) ?? '').trim();
            if (!defs[fn]) { if (fn && fn !== 'None') note(`irq 처리 함수 '${fn}'을 찾지 못했어요.`); delete irqs[o.pin]; return; }
            const trig = kw(args, 'trigger') || args.find(a => /IRQ_/.test(a)) || '';
            irqs[o.pin] = { fn, obj: o, fall: /FALLING/.test(trig) || !/RISING/.test(trig), rise: /RISING/.test(trig) || !/FALLING/.test(trig) };
            return;
        }
        if ((m = /^([A-Za-z_]\w*)\.init\((.*)\)$/.exec(line)) && getObj(m[1])?.type === 'timer') { timerInit(getObj(m[1]), splitArgs(m[2])); return; }
        // 인덱스에 넣기: np[i] = (r, g, b) / data[k] = v
        if ((m = /^([A-Za-z_]\w*)\s*\[(.+)\]\s*(=|\+=|-=)\s*(?!=)(.+)$/.exec(line))) {
            const o = getVar(m[1]), k = ev(m[2]); let v = ev(m[4]); const np = getObj(m[1]);
            if (k === undefined || v === undefined) { note(`'${line.slice(0, 40)}' 줄의 값을 계산하지 못해 건너뛰었어요.`); return; }
            if (np?.type === 'np') { const o = np; const n = k < 0 ? o.n + k : k; if (n >= 0 && n < o.n && Array.isArray(v)) o.px[n] = v.slice(0, 3).map(x => Math.max(0, Math.min(255, Math.round(+x || 0)))); return; }
            if (o?.type === 'val' && (Array.isArray(o.v) || isDict(o.v))) {
                const box = o.v; const key = Array.isArray(box) ? (k < 0 ? box.length + k : k) : String(k);
                if (m[3] !== '=') { const prev = box[key] ?? 0; v = m[3] === '+=' ? prev + v : prev - v; }
                if (Array.isArray(box) && (key < 0 || key >= box.length)) { note('목록 범위를 벗어난 위치에 넣으려 했어요.'); return; }
                box[key] = v; return;
            }
            return;
        }
        if ((m = /^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*|\(\s*[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+\s*\))\s*(=|\+=|-=|\*=|\/=|\/\/=|%=)\s*(?!=)(.+)$/.exec(line))) {
            const target = m[1], op = m[2], rhs = m[3].trim();
            if (op === '=') {
                const c = CTOR.exec(rhs);
                if (c && !target.includes(',')) { setVar(target, construct(c[1], c[2])); return; }
                if (target.includes(',')) { const parts = splitArgs(rhs.replace(/^\((.*)\)$/, '$1')), names = target.replace(/^\(|\)$/g, '').split(',').map(x => x.trim()); if (parts.length === names.length && parts.some(x => CTOR.test(x))) { const vals = parts.map(elementValue); names.forEach((n, k) => { const o = resolve(vals[k]); setVar(n, o || val(vals[k])); }); return; } }
                if (/^\[.*\]$/.test(rhs) && !/\sfor\s/.test(rhs) && splitArgs(rhs.slice(1, -1)).some(x => CTOR.test(x))) { setVar(target, val(splitArgs(rhs.slice(1, -1)).map(elementValue))); return; }
                const call = /^([A-Za-z_]\w*)\((.*)\)$/.exec(rhs);
                if (call && defs[call[1]]) { callFn(call[1], splitArgs(call[2]), { retTo: target }); return; }
                const same = getVar(rhs); if (same && same.type !== 'val' && /^[A-Za-z_]\w*$/.test(rhs)) { setVar(target, same); return; }
                const tupleParts = splitArgs(rhs);
                const v = tupleParts.length > 1 ? (vs => vs.some(x => x === undefined) ? undefined : vs)(tupleParts.map(x => ev(x))) : ev(rhs);
                if (v === undefined) { if (!/\b(network|socket|urequests|requests|wlan|ujson|json|uos|os|rp2|bluetooth|select|sys)\b/i.test(rhs)) note(`'${line.slice(0, 48)}' 값을 계산하지 못했어요.`); return; }
                assignTarget(target, v); return;
            }
            const prevObj = getVar(target), prev = prevObj?.type === 'val' ? prevObj.v : 0, r = ev(rhs);
            if (r === undefined) { note(`'${line.slice(0, 48)}' 값을 계산하지 못했어요.`); return; }
            const v = op === '+=' ? (typeof prev === 'string' || Array.isArray(prev) ? prev.concat(r) : prev + r) : op === '-=' ? prev - r : op === '*=' ? prev * r : op === '/=' ? prev / r : op === '//=' ? Math.floor(prev / r) : ((prev % r) + r) % r;
            setVar(target, val(v)); return;
        }
        if ((m = /^([A-Za-z_]\w*(?:\[[^\[\]]+\])?)\.init\((.*)\)$/.exec(line))) { // 핀 모드 바꾸기: row.init(Pin.OUT, value=0)
            const o = /\[/.test(m[1]) ? resolve(ev(m[1])) : getObj(m[1]);
            if (o?.type === 'Pin') { const args = splitArgs(m[2]); o.mode = /\bOUT\b/.test(m[2]) ? 'OUT' : /\bIN\b/.test(m[2]) ? 'IN' : o.mode; hw.pinMode?.(o.pin, o.mode, /PULL_UP/.test(m[2]) ? 'up' : /PULL_DOWN/.test(m[2]) ? 'down' : undefined); const v = kw(args, 'value'); if (v !== undefined && o.mode === 'OUT') hw.write?.(o.pin, pyTruthy(ev(v)) ? 1 : 0); return; }
        }
        if ((m = /^([A-Za-z_]\w*\[[^\[\]]+\])\.([A-Za-z_]\w*)\((.*)\)$/.exec(line))) { const o = resolve(ev(m[1])); if (o) objCall(o, m[2], m[3] ? splitArgs(m[3]).map(a => ev(a)) : []); return; }
        if ((m = /^([A-Za-z_]\w*)\.([A-Za-z_]\w*)\((.*)\)$/.exec(line))) {
            const o = getVar(m[1]), ho = objOf(o);
            if (ho && ho !== o) { objCall(ho, m[2], m[3] ? splitArgs(m[3]).map(a => ev(a)) : []); return; }
            if (o && o.type !== 'val') { objCall(o, m[2], m[3] ? splitArgs(m[3]).map(a => ev(a)) : []); return; }
            if (o?.type === 'val' && Array.isArray(o.v)) { // 목록 메서드
                const a = m[3] ? splitArgs(m[3]).map(x => ev(x)) : [];
                const cmp = (x, y) => Array.isArray(x) && Array.isArray(y) ? (x.length && y.length ? cmp(x[0], y[0]) || cmp(x.slice(1), y.slice(1)) : x.length - y.length) : x < y ? -1 : x > y ? 1 : 0;
                if (m[2] === 'sort') { const key = /key\s*=\s*lambda\s+\w+\s*:\s*\w+\[(\d+)\]/.exec(m[3] || ''); o.v.sort(key ? (x, y) => cmp(x[+key[1]], y[+key[1]]) : cmp); if (/reverse\s*=\s*True/.test(m[3] || '')) o.v.reverse(); }
                else if (m[2] === 'reverse') o.v.reverse();
                else if (m[2] === 'append' && a[0] !== undefined) o.v.push(a[0]); else if (m[2] === 'pop') o.v.pop(); else if (m[2] === 'clear') o.v.length = 0; else if (m[2] === 'insert') o.v.splice(a[0], 0, a[1]); else if (m[2] === 'remove') { const k = o.v.indexOf(a[0]); if (k >= 0) o.v.splice(k, 1); }
                if (o.v.length > 10000) o.v.splice(0, o.v.length - 10000);
            }
            return;
        }
        if ((m = /^([A-Za-z_]\w*)\((.*)\)$/.exec(line)) && defs[m[1]]) { callFn(m[1], splitArgs(m[2])); return; }
    }

    function exec() {
        const f = frames.at(-1);
        if (f.i >= f.lines.length) return endFrame(f);
        const raw = f.lines[f.i++], line = raw.trim();
        if (!line) return;
        if (!f.flow(raw, x => truth(x))) return;
        return statement(f, raw, line);
    }
    function step() {
        if (!running) return;
        if (pending) { const p = pending; pending = null; idle = false; callFn(p.fn, [], { raw: p.args, irq: true, resume: p.resume }); }
        if (idle) return;
        const t0 = Date.now(); let n = 0;
        while (running) {
            let r;
            try { r = exec(); } catch (e) { note('가상 실행 오류: ' + (e?.message || e)); }
            if (r === WAIT) return;
            if (++n >= maxSteps || Date.now() - t0 > 12) { schedule(4); return; }
        }
    }
    // 버튼 irq·Timer: 쉬는 중이어도 바로 실행(실제 Pico의 인터럽트처럼). 처리 중에 또 오면 무시.
    function interrupt(fn, args = []) {
        if (!running || !defs[fn] || pending || frames.some(x => x.irq)) return;
        const rest = wakeAt ? Math.max(0, (wakeAt - Date.now()) / timeScale) : 0;
        pending = { fn, args, resume: rest };
        schedule(0);
    }
    return {
        start() { step(); return this; },
        stop() { running = false; clearTimeout(timer); clearInterval(ambTimer); ambTimer = null; timers.splice(0).forEach(id => { clearInterval(id); clearTimeout(id); }); },
        // 시뮬레이터 표시용: Ambient(Attx4)의 트리거 값(0.0~1.0)·IRQ 상태
        ambientState: () => ambients.map(o => ({ lt: o.lt / 1024, st: o.st / 1024, irq: !!(o.latchL || o.latchS), irqPin: o.irqPin })),
        edge(pin, before, after) { const q = irqs[pin]; if (q && before !== after && ((after === 0 && q.fall) || (after === 1 && q.rise))) interrupt(q.fn, [q.obj]); },
        get running() { return running; },
        get globals() { return globals; },
        evaluate: ev,
    };
}
