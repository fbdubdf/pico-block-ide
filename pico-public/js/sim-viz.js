// sim-viz.js — 출력·표시 부품이 가상 실행 중 실제처럼 움직이는 그림 (2026-11-06)
//  LED·신호등·네오픽셀(불·색·밝기), 부저(소리 표시), 릴레이(딸깍), 서보(팔), 스텝 모터(회전), OLED·도트 매트릭스(점), LCD(글자)
//  hw-row(실시간 하드웨어 칸)·회로 모듈·작업대 창이 같은 그림을 쓴다. 상태 S는 simulator.js가 만들어 넘긴다.
export const VIZ_KINDS = new Set(['led_external', 'traffic_light', 'buzzer_pwm', 'relay', 'servo', 'step_motor', 'neopixel', 'ssd1306_oled', 'lcd1602', 'max7219']);
export const sig = c => { const w = c.wires.find(x => /^GP\d+$/.test(x.p)); return w ? +w.p.slice(2) : null; };
export const pinOf = (c, re) => { const w = c.wires.find(x => re.test(x.m) && /^GP\d+$/.test(x.p)); return w ? +w.p.slice(2) : null; };
export const lift = v => (v ? Math.round(70 + v * 185 / 255) : 0);
const GLYPH = { led_external: 'lightbulb', traffic_light: 'traffic', buzzer_pwm: 'volume_up', relay: 'electrical_services', servo: 'settings_motion_mode', step_motor: 'settings', neopixel: 'palette' };

function skeleton(k, c) {
    switch (k) {
        case 'led_external': return '<i class="sv-led"></i>';
        case 'traffic_light': return '<span class="sv-tl"><i class="r"></i><i class="y"></i><i class="g"></i></span>';
        case 'buzzer_pwm': return '<span class="sv-spk"><span class="material-symbols-rounded">volume_up</span><b></b><b></b><b></b></span><span class="sv-hz"></span>';
        case 'relay': return '<span class="sv-relay"><i class="coil"></i><i class="arm"></i></span><span class="sv-load"><span class="material-symbols-rounded">mode_fan</span></span>';
        case 'servo': return '<span class="sv-servo"><i class="horn"></i><i class="hub"></i></span>';
        case 'step_motor': return '<span class="sv-step"><i class="rotor"></i><i class="mark"></i></span><span class="sv-coils"><i></i><i></i><i></i><i></i></span>';
        case 'neopixel': return '<span class="sv-np"></span>';
        case 'ssd1306_oled': return '<canvas class="sv-oled" width="384" height="192" role="img" aria-label="OLED 화면"></canvas>';
        case 'max7219': return '<canvas class="sv-dots" role="img" aria-label="도트 매트릭스"></canvas>';
        case 'lcd1602': return '<span class="sv-lcd" role="img" aria-label="LCD 글자 화면"></span>';
    }
    return '';
}
const txt = (el, sel, t) => { const e = el.querySelector(sel); if (e && e.textContent !== t) e.textContent = t; };

export function paintViz(el, c, S) {
    if (!el) return;
    const k = c.kind;
    if (el.dataset.vk !== k) { el.dataset.vk = k; el.innerHTML = skeleton(k, c) + '<small class="sv-note"></small>'; el.classList.add('sv', 'sv-' + k); }
    const off = !!c.ghost;
    el.classList.toggle('sv-ghost', off);
    const note = el.querySelector('.sv-note'); const nt = off ? '작업대에 이 부품이 없어서 움직이지 않아요' : '';
    if (note && note.textContent !== nt) note.textContent = nt;
    if (off) return;
    const p = sig(c);
    if (k === 'led_external') {
        const pw = S.pwm(p), on = pw ? pw.duty > 0 : !!S.val(p), b = pw ? Math.max(0.12, Math.sqrt(pw.duty / 65535)) : 1;
        el.classList.toggle('on', on); el.style.setProperty('--b', on ? b.toFixed(2) : '0');
    } else if (k === 'traffic_light') {
        const pr = pinOf(c, /^빨강/), py = pinOf(c, /^노랑/), pg = pinOf(c, /^초록/);
        [['r', pr], ['y', py], ['g', pg]].forEach(([cl, pn]) => el.querySelector('.' + cl)?.classList.toggle('on', !!(pn != null && (S.val(pn) || S.pwm(pn)?.duty > 0))));
    } else if (k === 'buzzer_pwm') {
        const t = S.tone(p), sing = !!t;
        el.classList.toggle('sing', sing); el.classList.toggle('muted', sing && S.muted());
        txt(el, '.sv-hz', sing ? `${Math.round(t.freq)}Hz${S.muted() ? ' · 소리 꺼 둠' : ''}` : '조용');
    } else if (k === 'relay') {
        const on = !!S.val(p), ld = S.relayLoad(p);
        el.classList.toggle('on', on); el.classList.toggle('lamp', !!ld && !/팬|모터/.test(ld.short));
        const ic = el.querySelector('.sv-load .material-symbols-rounded'); if (ic) { const g = ld && !/팬|모터/.test(ld.short) ? 'lightbulb' : 'mode_fan'; if (ic.textContent !== g) ic.textContent = g; }
        const h = el.querySelector('.sv-load'); if (h) h.dataset.t = ld ? `${ld.short} ${on ? '켜짐' : '꺼짐'}` : '';
    } else if (k === 'servo') {
        const a = S.angle(p);
        el.style.setProperty('--a', (a ?? 90) + 'deg'); el.classList.toggle('idle', a === null);
        if (note) note.textContent = a === null ? '' : a + '°';
    } else if (k === 'step_motor') {
        const st = S.step(c.id);
        el.style.setProperty('--r', (st ? st.angle : 0).toFixed(1) + 'deg');
        el.querySelectorAll('.sv-coils i').forEach((d, i) => d.classList.toggle('on', !!st?.coils[i]));
        if (note) note.textContent = st && st.steps ? `${st.dir >= 0 ? '시계 방향' : '반시계 방향'} · ${Math.abs(Math.round(st.angle / 360 * 100) / 100)}바퀴` : '';
    } else if (k === 'neopixel') {
        const px = S.px(p) || Array.from({ length: 8 }, () => [0, 0, 0]), n = Math.min(px.length, 32), box = el.querySelector('.sv-np');
        if (box.childElementCount !== n) box.innerHTML = '<i></i>'.repeat(n);
        [...box.children].forEach((d, i) => { const [r, g, b] = px[i] || [0, 0, 0], on = r || g || b, col = `rgb(${lift(r)},${lift(g)},${lift(b)})`; d.style.background = on ? col : ''; d.style.boxShadow = on ? `0 0 10px 2px ${col}` : ''; d.classList.toggle('on', !!on); });
    } else if (k === 'ssd1306_oled' || k === 'max7219') {
        const bm = S.bitmap(k === 'ssd1306_oled' ? 'oled' : 'matrix'), cv = el.querySelector('canvas'); drawBitmap(cv, bm, k === 'max7219');
        el.classList.toggle('blank', !bm);
        if (note) note.textContent = bm ? '' : (k === 'ssd1306_oled' ? 'show()를 불러야 글자가 나타나요' : 'show()를 불러야 점이 켜져요');
    } else if (k === 'lcd1602') {
        const lc = S.lcd(), box = el.querySelector('.sv-lcd'), rows = lc?.cells || [Array(16).fill(' '), Array(16).fill(' ')];
        const key = JSON.stringify([rows, lc?.light, lc?.on, lc?.cursor, lc?.cursorAt]);
        if (box.dataset.k !== key) {
            box.dataset.k = key; box.classList.toggle('dark', lc ? !lc.light : false); box.classList.toggle('off', lc ? !lc.on : false);
            box.innerHTML = rows.map((r, y) => `<span class="row">${r.map((ch, x) => `<i${lc?.cursor && lc.cursorAt && lc.cursorAt[0] === x && lc.cursorAt[1] === y ? ' class="cur"' : ''}>${ch === ' ' ? '&nbsp;' : ch.replace(/[<>&]/g, '')}</i>`).join('')}</span>`).join('');
        }
    }
}

export function drawBitmap(cv, bm, dots) {
    if (!cv) return;
    const w = bm?.w || (dots ? 8 : 128), h = bm?.h || (dots ? 8 : 64), cell = dots ? 12 : 3;
    if (cv.width !== w * cell || cv.height !== h * cell) { cv.width = w * cell; cv.height = h * cell; }
    const g = cv.getContext('2d'); if (!g) return;
    const on = bm ? bm.on !== false : false, inv = !!bm?.inv;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = dots ? '#1b0b0b' : '#02060b'; g.fillRect(0, 0, cv.width, cv.height);
    if (!bm || !on) return;
    const a = dots ? 0.45 + 0.55 * Math.min(1, (bm.bright ?? 8) / 15) : 0.35 + 0.65 * Math.min(1, (bm.bright ?? 255) / 255);
    g.globalAlpha = a; g.fillStyle = dots ? '#ff4a3a' : '#d6efff';
    const r = dots ? 4.6 : 1.3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = bm.px[y * w + x] ? 1 : 0; if ((v ^ (inv ? 1 : 0)) === 0) continue;
        if (dots) { g.beginPath(); g.arc(x * cell + cell / 2, y * cell + cell / 2, r, 0, 6.2832); g.fill(); } else g.fillRect(x * cell, y * cell, cell - 0.4, cell - 0.4);
    }
    if (dots) { g.globalAlpha = 0.18; g.fillStyle = '#ff4a3a'; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((bm.px[y * w + x] ? 1 : 0) ^ (inv ? 1 : 0)) === 0) { g.beginPath(); g.arc(x * cell + cell / 2, y * cell + cell / 2, 2.2, 0, 6.2832); g.fill(); } }
    g.globalAlpha = 1;
}
export const glyphOf = k => GLYPH[k] || 'memory';
