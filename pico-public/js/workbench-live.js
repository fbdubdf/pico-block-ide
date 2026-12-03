// workbench-live.js — 작업대 브레드보드 그림 속 부품이 실행 중 그 자리에서 움직인다 (2026-11-06)
//  · renderBoard(lay, {live:true})가 부품 자리에 빈 틀(.bbv)을 넣고, 여기서 상태(window.picoVizState)대로 속을 채운다.
//  · 부품마다 작업대 부품 uid로 찾으므로 같은 부품이 둘이어도 각자의 핀대로만 움직인다. 상태는 simulator.js의 것을 그대로 쓴다.
//  · 클릭을 가로채지 않는다(pointer-events:none). 초당 15회 이내, 바뀐 것만, 숨은 창·숨은 칸에서는 그리지 않는다. 타이머는 한 번에 하나뿐.
import { drawBitmap, sig, pinOf, lift } from './sim-viz.js?v=sinabro52';

export const LIVE_A = { ssd1306_oled: 68, lcd1602: 38, max7219: 54, neopixel: 24, traffic_light: 30, relay: 34, servo: 40, step_motor: 40 };   // 모듈 그림 속 표시 칸의 높이
export const LIVE_W = { ssd1306_oled: 10, lcd1602: 11, max7219: 7 };   // 핀 머리 모듈의 몸체 칸 수(그림이 읽히도록 넓힘)
const NS = 'http://www.w3.org/2000/svg';
const f = n => Math.round(n * 100) / 100;

export function liveDefs() {
    const g = (id, c) => `<radialGradient id="bbv-g-${id}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".45" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
    return `<defs>${g('led', '#ff4a3a')}${g('r', '#ff3b30')}${g('y', '#ffcc00')}${g('g', '#34c759')}${g('lamp', '#ffb300')}</defs>`;
}
// 다리 있는 부품(LED·부저) 위에 얹는 표시. (cx, cy) 부품 중심, r 크기
export function liveOverlay(kind, uid, cx, cy, r, domePath) {
    const a = `<g class="bbv" data-uid="${uid}" data-k="${kind}" pointer-events="none">`;
    if (kind === 'led_external') return a + `<circle class="halo" cx="${cx}" cy="${cy}" r="${f(r * 2.8)}" fill="url(#bbv-g-led)" opacity="0"/><path class="dome" d="${domePath}" fill="#ffb4a8" opacity="0"/></g>`;
    return a + [1, 2, 3].map(i => `<circle class="wv w${i}" cx="${cx}" cy="${cy}" r="${f(r + 3 + i * 5)}" fill="none" stroke="#e8590c" stroke-width="2"/>`).join('') + `<circle class="ring" cx="${cx}" cy="${cy}" r="${f(r)}" fill="none" stroke="#ffb066" stroke-width="2.5" opacity="0"/></g>`;
}
// 핀 머리 모듈 박스 안 표시 칸 (x, y: 칸의 왼쪽 위, w×a)
export function liveSkeleton(id, uid, x, y, w, a) {
    const head = `<g class="bbv" data-uid="${uid}" data-k="${id}" transform="translate(${f(x)} ${f(y)})" pointer-events="none">`;
    let s = '';
    switch (id) {
        case 'ssd1306_oled': s = `<rect width="${w}" height="${a}" rx="3" fill="#0b1220"/><foreignObject x="3" y="3" width="${w - 6}" height="${a - 6}"><canvas xmlns="http://www.w3.org/1999/xhtml" class="bbv-cv" width="256" height="128"></canvas></foreignObject>`; break;
        case 'max7219': s = `<rect width="${w}" height="${a}" rx="3" fill="#1b0b0b"/><foreignObject x="3" y="3" width="${w - 6}" height="${a - 6}"><canvas xmlns="http://www.w3.org/1999/xhtml" class="bbv-cv dots" width="96" height="96"></canvas></foreignObject>`; break;
        case 'lcd1602': s = `<rect class="bg" width="${w}" height="${a}" rx="3" fill="#7fae3a" stroke="#384b17" stroke-width="1.5"/>` + [0, 1].map(r => `<text class="r${r}" x="4" y="${f(a * (r ? 0.82 : 0.42))}" font-size="9.4" font-weight="700" font-family="ui-monospace,Menlo,Consolas,monospace" fill="#10230a" textLength="${w - 8}" lengthAdjust="spacingAndGlyphs" xml:space="preserve" style="white-space:pre"></text>`).join('') + `<rect class="cur" width="4.6" height="1.6" fill="#10230a" opacity="0"/>`; break;
        case 'traffic_light': s = `<rect width="${w}" height="${a}" rx="5" fill="#222"/>` + [['r', '#ff3b30', .22], ['y', '#ffcc00', .5], ['g', '#34c759', .78]].map(([k, c, p]) => `<circle class="h ${k}" cx="${f(w * p)}" cy="${a / 2}" r="${f(a * .62)}" fill="url(#bbv-g-${k})" opacity="0"/><circle class="l ${k}" cx="${f(w * p)}" cy="${a / 2}" r="${f(a * .3)}" fill="${c}" opacity=".22"/>`).join(''); break;
        case 'neopixel': s = `<rect width="${w}" height="${a}" rx="4" fill="#1d1d1d"/><g class="px"></g>`; break;
        case 'servo': { const cx = w / 2, cy = a - 5, R = a - 9; s = `<path d="M${f(cx - R)} ${cy} A${R} ${R} 0 0 1 ${f(cx + R)} ${cy}" fill="none" stroke="#cdbba0" stroke-width="1.5" stroke-dasharray="3 3"/><line class="arm" x1="${cx}" y1="${cy}" x2="${cx}" y2="${f(cy - R)}" stroke="#f2a600" stroke-width="5" stroke-linecap="round" transform="rotate(0 ${cx} ${cy})"/><circle cx="${cx}" cy="${cy}" r="4.5" fill="#333"/><text class="t" x="${w - 3}" y="9" font-size="9" font-weight="800" text-anchor="end" fill="#8a5a14"></text>`; break; }
        case 'step_motor': { const cx = w * .3, cy = a / 2, R = a / 2 - 2; s = `<circle cx="${f(cx)}" cy="${cy}" r="${R}" fill="#e6eef9" stroke="#2e5aa8" stroke-width="2.5"/><g class="rot" transform="rotate(0 ${f(cx)} ${cy})"><path d="M${f(cx)} ${cy}L${f(cx)} ${cy - R + 3}M${f(cx)} ${cy}L${f(cx + R - 3)} ${cy}M${f(cx)} ${cy}L${f(cx)} ${cy + R - 3}M${f(cx)} ${cy}L${f(cx - R + 3)} ${cy}" stroke="#8aa7d6" stroke-width="3"/><line x1="${f(cx)}" y1="${cy}" x2="${f(cx)}" y2="${cy - R + 2}" stroke="#d9480f" stroke-width="3.5" stroke-linecap="round"/></g><circle cx="${f(cx)}" cy="${cy}" r="2.5" fill="#333"/>` + [0, 1, 2, 3].map(i => `<circle class="c" cx="${f(w * .62 + i * 9)}" cy="${f(cy - 5)}" r="3.4" fill="#bbb"/>`).join('') + `<text class="t" x="${f(w * .62)}" y="${f(cy + 12)}" font-size="7.5" font-weight="800" fill="#8a5a14"></text>`; break; }
        case 'relay': s = `<rect width="${w}" height="${a}" rx="4" fill="#2e5aa8"/><circle class="coil" cx="13" cy="${f(a / 2 - 4)}" r="5.5" fill="#555"/><line class="arm" x1="24" y1="${f(a / 2 + 2)}" x2="${f(w * .46)}" y2="${f(a / 2 + 2)}" stroke="#ddd" stroke-width="2.5" stroke-linecap="round" transform="rotate(-24 24 ${f(a / 2 + 2)})"/>`
            + `<g class="ld"><circle class="halo" cx="${f(w * .74)}" cy="${f(a / 2 - 4)}" r="15" fill="url(#bbv-g-lamp)" opacity="0"/><g class="fan"><g class="spin" style="transform-origin:${f(w * .74)}px ${f(a / 2 - 4)}px">${[0, 120, 240].map(d => `<ellipse cx="${f(w * .74)}" cy="${f(a / 2 - 9.5)}" rx="2.8" ry="5" fill="#cfe3ff" transform="rotate(${d} ${f(w * .74)} ${f(a / 2 - 4)})"/>`).join('')}</g><circle cx="${f(w * .74)}" cy="${f(a / 2 - 4)}" r="2" fill="#fff"/></g><circle class="bulb" cx="${f(w * .74)}" cy="${f(a / 2 - 4)}" r="6.5" fill="#6b6b6b" display="none"/></g><text class="t" x="${f(w * .74)}" y="${a - 3}" font-size="7.5" font-weight="800" text-anchor="middle" fill="#fff"></text>`; break;
        default: return '';
    }
    return head + s + '</g>';
}

// ── 그리기 ──
const set = (el, k, v) => { if (el && el.getAttribute(k) !== String(v)) el.setAttribute(k, v); };
const q = (g, s) => g.querySelector(s);
const nothing = { val: () => 0, pwm: () => null, px: () => null, bitmap: () => null, lcd: () => null, angle: () => null, relayLoad: () => null, step: () => null, muted: () => false, tone: () => null };
const rgbOf = ([r, g, b]) => `rgb(${lift(r)},${lift(g)},${lift(b)})`;

function paintOne(g, c, S) {
    const k = g.dataset.k, p = c ? sig(c) : null; let key = '';
    if (k === 'led_external') {
        const pw = S.pwm(p), on = pw ? pw.duty > 0 : !!S.val(p), b = on ? (pw ? Math.max(0.12, Math.sqrt(pw.duty / 65535)) : 1) : 0;
        key = f(b); if (g.dataset.sig === String(key)) return; g.dataset.sig = key;
        set(q(g, '.halo'), 'opacity', f(b)); set(q(g, '.dome'), 'opacity', f(b * .8));
    } else if (k === 'buzzer_pwm') {
        const t = S.tone(p), sing = !!t; key = sing ? 1 + (S.muted() ? 'm' : '') : 0; if (g.dataset.sig === String(key)) return; g.dataset.sig = key;
        g.classList.toggle('sing', sing); g.classList.toggle('muted', sing && S.muted()); set(q(g, '.ring'), 'opacity', sing ? 1 : 0);
    } else if (k === 'traffic_light') {
        const pins = { r: pinOf(c || { wires: [] }, /^빨강/), y: pinOf(c || { wires: [] }, /^노랑/), g: pinOf(c || { wires: [] }, /^초록/) };
        const on = Object.fromEntries(Object.entries(pins).map(([n, pn]) => [n, !!(pn != null && (S.val(pn) || S.pwm(pn)?.duty > 0))]));
        key = JSON.stringify(on); if (g.dataset.sig === key) return; g.dataset.sig = key;
        for (const n of 'ryg') { set(q(g, '.h.' + n), 'opacity', on[n] ? 1 : 0); set(q(g, '.l.' + n), 'opacity', on[n] ? 1 : .22); }
    } else if (k === 'neopixel') {
        const px = S.px(p) || Array.from({ length: 8 }, () => [0, 0, 0]), n = Math.min(px.length, 32);
        key = JSON.stringify(px.slice(0, n)); if (g.dataset.sig === key) return; g.dataset.sig = key;
        const box = q(g, '.px');
        const bg = g.firstElementChild, W = +bg.getAttribute('width'), A = +bg.getAttribute('height');
        if (box.childElementCount !== n) {
            const cols = n <= 8 ? n : n <= 16 ? 8 : 16, rows = Math.ceil(n / cols), sp = Math.min((W - 8) / cols, (A - 4) / rows), r = Math.min(5.2, sp * .42), x0 = (W - sp * cols) / 2 + sp / 2, y0 = (A - sp * rows) / 2 + sp / 2;
            box.innerHTML = Array.from({ length: n }, (_, i) => { const cx = f(x0 + (i % cols) * sp), cy = f(y0 + Math.floor(i / cols) * sp); return `<circle class="o" cx="${cx}" cy="${cy}" r="${f(r * 1.9)}" fill="none" opacity="0"/><circle class="d" cx="${cx}" cy="${cy}" r="${f(r)}" fill="#3a3a3a"/>`; }).join('');
        }
        px.slice(0, n).forEach(([r, gg, b], i) => { const on = r || gg || b, col = rgbOf([r, gg, b]); const d = box.children[i * 2 + 1], o = box.children[i * 2]; set(d, 'fill', on ? col : '#3a3a3a'); set(o, 'fill', on ? col : 'none'); set(o, 'opacity', on ? .38 : 0); });
    } else if (k === 'servo') {
        const a = S.angle(p); key = String(a); if (g.dataset.sig === key) return; g.dataset.sig = key;
        const arm = q(g, '.arm'), cx = arm.getAttribute('x1'), cy = arm.getAttribute('y1');
        set(arm, 'transform', `rotate(${(a ?? 90) - 90} ${cx} ${cy})`); set(arm, 'opacity', a === null ? .4 : 1); q(g, '.t').textContent = a === null ? '' : a + '°';
    } else if (k === 'step_motor') {
        const st = c ? S.step(c.id) : null; key = st ? st.angle.toFixed(1) + st.coils.join('') + st.steps : ''; if (g.dataset.sig === key) return; g.dataset.sig = key;
        const rot = q(g, '.rot'), cx = rot.getAttribute('transform').match(/ ([\d.]+) ([\d.]+)\)/);
        set(rot, 'transform', `rotate(${st ? st.angle.toFixed(1) : 0} ${cx[1]} ${cx[2]})`);
        g.querySelectorAll('.c').forEach((d, i) => set(d, 'fill', st?.coils[i] ? '#ff6b00' : '#bbb'));
        q(g, '.t').textContent = st && st.steps ? (st.dir >= 0 ? '시계 방향' : '반시계 방향') : '';
    } else if (k === 'relay') {
        const on = !!S.val(p), ld = S.relayLoad(p), lamp = !!ld && !/팬|모터/.test(ld.short); key = on + '|' + (ld?.short || ''); if (g.dataset.sig === key) return; g.dataset.sig = key;
        set(q(g, '.coil'), 'fill', on ? '#ffd54a' : '#555');
        const arm = q(g, '.arm'); set(arm, 'transform', on ? 'rotate(0 24 ' + arm.getAttribute('y1') + ')' : 'rotate(-24 24 ' + arm.getAttribute('y1') + ')');
        set(q(g, '.fan'), 'display', lamp ? 'none' : 'inline'); set(q(g, '.bulb'), 'display', lamp ? 'inline' : 'none');
        q(g, '.spin').classList.toggle('on', on && !lamp); set(q(g, '.bulb'), 'fill', on && lamp ? '#ffd54a' : '#6b6b6b'); set(q(g, '.halo'), 'opacity', on && lamp ? 1 : 0);
        q(g, '.t').textContent = ld ? `${ld.short} ${on ? '켜짐' : '꺼짐'}` : (on ? '켜짐' : '꺼짐');
    } else if (k === 'ssd1306_oled' || k === 'max7219') {
        const bm = S.bitmap(k === 'ssd1306_oled' ? 'oled' : 'matrix'), cv = q(g, 'canvas');
        key = bm ? [bm.on, bm.inv, bm.bright].join() : 'x'; if (g.__bm === bm && g.dataset.sig === key && g.__drawn) return; g.__bm = bm; g.dataset.sig = key; g.__drawn = true;
        drawBitmap(cv, bm, k === 'max7219');
    } else if (k === 'lcd1602') {
        const lc = S.lcd(), rows = lc?.cells || [Array(16).fill(' '), Array(16).fill(' ')];
        key = JSON.stringify([rows, lc?.light, lc?.on, lc?.cursor, lc?.cursorAt]); if (g.dataset.sig === key) return; g.dataset.sig = key;
        set(q(g, '.bg'), 'fill', lc ? (!lc.on ? '#556b33' : lc.light ? '#7fae3a' : '#3f5a1d') : '#7fae3a');
        [0, 1].forEach(r => { const t = q(g, '.r' + r), s = (lc && !lc.on) ? ' '.repeat(16) : (rows[r] || []).join('').padEnd(16, ' ').slice(0, 16); if (t.textContent !== s) t.textContent = s; });
        const cur = q(g, '.cur'), a = lc?.cursor && lc.cursorAt && lc.on; set(cur, 'opacity', a ? 1 : 0);
        if (a) { const W = +q(g, '.bg').getAttribute('width') - 8, H = +q(g, '.bg').getAttribute('height'); set(cur, 'x', f(4 + lc.cursorAt[0] * W / 16)); set(cur, 'y', f(H * (lc.cursorAt[1] ? 0.86 : 0.46))); }
    }
}

let last = 0, timer = 0;
const boardEl = () => document.getElementById('wb-board');
export function paintLive(force = false) {
    const b = boardEl(), m = document.getElementById('bench-modal'); if (!b || !m || m.hidden || document.hidden) return;
    const gs = b.querySelectorAll('.bbv'); if (!gs.length || b.offsetParent === null) return;
    const S = window.picoVizState || nothing, comps = window.picoSimInfo?.().comps || [];
    gs.forEach(g => { if (force) { delete g.dataset.sig; g.__drawn = false; } const c = comps.find(x => x.id === 'bench:' + g.dataset.uid); try { paintOne(g, c, S); } catch (e) { /* 한 부품 그림이 깨져도 나머지는 계속 */ } });
}
function schedule() {
    if (timer) return;
    const wait = Math.max(0, 70 - (performance.now() - last));
    timer = setTimeout(() => { timer = 0; last = performance.now(); paintLive(); }, wait);   // 초당 15회 이내
}
export function initLive() {
    if (initLive.done) return; initLive.done = true;
    window.addEventListener('pico:sim-frame', schedule);
    window.addEventListener('pico:sim-state', schedule);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
}
