// pin-info.js — 시뮬레이터 보드 핀 안내 카드 (2026-10-28)
//  · 핀에 마우스를 올리거나(미리 보기) 누르면(고정) 한글 카드: 역할 · 쉬운 설명 · 어울리는 부품 · 주의 · 지금 코드에서 쓰는 모습 · 바로 넣는 코드
//  · 편집기에서 커서가 있는 줄의 핀은 보드에서 깜빡이고, 코드에서 쓰는 핀에는 변수 이름 꼬리표가 붙는다
//  · 반대로 핀에 올리면 그 핀을 쓰는 코드 줄이 밝아진다
import { PICO_PINS, PIN_COLORS, gpFuncs } from './pico-pinmap.js?v=sinabro52';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 시뮬레이터 핀 id(0~28 숫자, GND1…, VBUS…) → 물리 핀 정보
const ID_TO_PHYS = { GND1: 3, GND2: 8, GND3: 13, GND4: 18, GND5: 38, GND6: 33, GND7: 28, GND8: 23, VBUS: 40, VSYS: 39, '3V3': 37, '3V3OUT': 36, ADC_REF: 35, RUN: 30 };
export function pinData(id) {
    const gp = /^\d+$/.test(String(id)) ? +id : null;
    const phys = gp !== null ? PICO_PINS.find(p => p.gp === gp) : PICO_PINS.find(p => p.n === ID_TO_PHYS[id]);
    return phys ? { ...phys, gp } : null;
}
const BUS_KO = { SPI: 'SPI: 빠른 통신(RFID·도트 매트릭스·SD카드)', I2C: 'I²C: 선 2개로 여러 센서(OLED·BME280·MPU6050)', UART: 'UART: 시리얼 통신(GPS·CO₂·블루투스)', PWM: 'PWM: 밝기·서보 각도·부저 음', ADC: 'ADC: 아날로그 값 읽기(0~3.3V → 0~65535)' };
// 핀별 추천(학교 수업에서 흔한 배치 + 공식 기본 버스)
function advice(p) {
    const gp = p.gp, f = gpFuncs(gp ?? -1);
    if (p.type === 'gnd' || p.type === 'agnd') return { role: '접지(0V)', easy: '모든 부품의 GND(−)를 여기에 연결해요. 전기가 돌아오는 길이에요.', good: p.type === 'agnd' ? ['가변저항·조도·가스 센서처럼 아날로그 센서의 GND'] : ['LED 짧은 다리', '버튼 한쪽', '센서 GND'], warn: ['GND끼리는 모두 이어져 있어요. 아무 GND나 써도 돼요.'] };
    if (p.name === 'VBUS') return { role: '5V 전원 (USB)', easy: 'USB에서 들어온 5V예요. 5V가 필요한 부품의 전원으로 써요.', good: ['서보 모터 빨간 선', '네오픽셀 5V', 'MQ 가스 센서·CO₂ 센서 전원', '초음파 HC-SR04 VCC'], warn: ['5V 부품의 신호선은 Pico 핀(3.3V까지)에 바로 꽂지 말고 분압하세요.', 'USB를 뺀 배터리 전원에서는 0V예요.'] };
    if (p.name === 'VSYS') return { role: '시스템 전원 입력 (1.8~5.5V)', easy: '배터리로 Pico를 돌릴 때 + 를 여기에 연결해요. USB를 쓰면 약 5V가 나와요.', good: ['AA 건전지 3개(4.5V)·리튬 배터리(3.7V)의 +'], warn: ['5.5V보다 높은 전원을 연결하면 Pico가 망가져요.'] };
    if (p.name === '3V3(OUT)') return { role: '3.3V 전원 출력', easy: '대부분의 센서·모듈 전원(VCC)은 여기에 연결해요.', good: ['DHT11·BME280·OLED·MPU6050 VCC', '가변저항 바깥 다리', '풀업 저항'], warn: ['모두 합쳐 300mA 이하로 써요. 모터·서보는 여기 말고 VBUS.'] };
    if (p.name === '3V3_EN') return { role: '3.3V 켜기/끄기', easy: '보통은 아무것도 연결하지 않아요.', good: [], warn: ['GND에 연결하면 3.3V 전원이 꺼져서 Pico가 멈춰요.'] };
    if (p.name === 'ADC_VREF') return { role: 'ADC 기준 전압', easy: '아날로그 값의 기준(3.3V)이에요. 보통은 연결하지 않아요.', good: [], warn: ['여기에 전원을 넣지 마세요.'] };
    if (p.name === 'RUN') return { role: '리셋', easy: '버튼으로 GND에 잠깐 연결하면 Pico가 처음부터 다시 시작해요.', good: ['리셋 버튼(다른 쪽은 GND)'], warn: [] };
    const good = [], warn = ['GPIO는 3.3V예요. 5V 신호를 바로 넣으면 망가져요.', '핀 하나에 흐르는 전류는 LED 하나 정도(약 12mA)까지. 모터·릴레이 코일은 드라이버를 거쳐요.'];
    if (f.includes('ADC0') || f.includes('ADC1') || f.includes('ADC2')) good.push('가변저항·조도·토양 수분·가스 센서처럼 아날로그 출력(AO)');
    if ([4, 5].includes(gp)) good.push(`I²C0 기본 ${gp === 4 ? 'SDA' : 'SCL'}: OLED·BME280·MPU6050·LCD`);
    if ([0, 1].includes(gp)) good.push(`UART0 기본 ${gp === 0 ? 'TX(→ 모듈 RX)' : 'RX(← 모듈 TX)'}: GPS·CO₂·블루투스`);
    if ([16, 17, 18, 19].includes(gp)) good.push(`SPI0 기본 ${{ 16: 'RX(MISO)', 17: 'CS', 18: 'SCK', 19: 'TX(MOSI)' }[gp]}: RFID·도트 매트릭스`);
    if (gp === 15) good.push('LED·네오픽셀·부저 (센서 가이드 예제 기본 핀)');
    if (gp === 14) good.push('버튼(Pin.PULL_UP, 다른 쪽은 GND)');
    if (gp === 16) good.push('DHT11·DHT22 DATA');
    if (gp === 17 || gp === 16) good.push('초음파 Trig/Echo(Echo는 5V라 분압)');
    if (gp === 19 || gp === 18) good.push('서보 모터 신호(주황 선)');
    if (!good.length) good.push('LED(220Ω 거쳐)', '버튼', '릴레이 IN', '서보 신호(PWM)');
    if ([0, 1].includes(gp)) warn.unshift('USB 대신 이 핀으로 시리얼을 쓰는 모듈이 연결되면 다른 용도로 쓰지 마세요.');
    return { role: f.some(x => /^ADC/.test(x)) ? '아날로그 입력 겸 GPIO' : 'GPIO (범용 입출력)', easy: f.some(x => /^ADC/.test(x)) ? '전압의 크기(0~3.3V)를 숫자로 읽을 수 있는 핀이에요. 켜고 끄는 디지털 핀으로도 써요.' : '켜기/끄기(출력), 버튼 읽기(입력), PWM(밝기·각도)을 할 수 있는 핀이에요.', good, warn };
}
function snippets(p) {
    const gp = p.gp; if (gp === null) return [];
    const out = [[`출력(LED 켜기)`, `led = Pin(${gp}, Pin.OUT)\nled.on()`], [`입력(버튼)`, `btn = Pin(${gp}, Pin.IN, Pin.PULL_UP)   # 누르면 0`], [`PWM(밝기·서보)`, `pwm = PWM(Pin(${gp}))\npwm.freq(1000)\npwm.duty_u16(32768)   # 0~65535`]];
    if ([26, 27, 28].includes(gp)) out.unshift([`아날로그 읽기`, `adc${gp} = ADC(Pin(${gp}))\nprint(adc${gp}.read_u16())   # 0~65535`]);
    if ([4, 5].includes(gp)) out.unshift(['I²C 버스', 'i2c = I2C(0, sda=Pin(4), scl=Pin(5))\nprint(i2c.scan())']);
    return out;
}
// 지금 코드에서 이 핀을 어떻게 쓰나: 변수 이름 + 줄
export function usesInCode(code, gp) {
    if (gp === null || gp === undefined) return [];
    const re = new RegExp(`(?:Pin|ADC|PWM)\\(\\s*${gp}\\b|\\b(?:sda|scl|tx|rx|sck|mosi|miso|cs|trig|echo|clk|dio)\\s*=\\s*(?:machine\\.)?Pin\\(\\s*${gp}\\b` + (gp >= 26 ? `|ADC\\(\\s*${gp - 26}\\s*\\)` : ''), 'i');
    const out = [];
    String(code).split('\n').forEach((line, i) => { const l = line.replace(/#.*/, ''); if (re.test(l)) { const v = (/^\s*([A-Za-z_]\w*)\s*=/.exec(l) || [])[1]; out.push({ line: i, text: line.trim(), name: v || '' }); } });
    return out;
}
export function pinsOnLine(line) {
    const l = String(line).replace(/#.*/, ''), out = new Set(); let m;
    const re = /(?:Pin|PWM)\(\s*(?:machine\.)?(?:Pin\(\s*)?(\d{1,2})\b|ADC\(\s*(?:machine\.)?(?:Pin\(\s*)?(\d{1,2})\s*\)?/g;
    while ((m = re.exec(l))) { let n = +(m[1] ?? m[2]); if (m[2] !== undefined && n <= 3 && !/Pin\(/.test(m[0])) n += 26; if (n <= 28) out.add(n); }
    return [...out];
}

let card = null, pinned = null, hoverTimer = null, hooks = {};
function ensureCard() {
    if (card) return card;
    card = document.createElement('div'); card.id = 'pin-card'; card.className = 'pin-card'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', '핀 안내');
    document.body.append(card);
    card.addEventListener('click', e => {
        const b = e.target.closest('[data-pc]'); if (!b) return;
        if (b.dataset.pc === 'close') return hide(true);
        if (b.dataset.pc === 'insert') { hooks.insert?.(decodeURIComponent(b.dataset.code)); b.textContent = '넣었어요 ✓'; setTimeout(() => { b.textContent = '편집기에 넣기'; }, 1500); }
        if (b.dataset.pc === 'goto') hooks.gotoLine?.(+b.dataset.line);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) hide(true); });
    document.addEventListener('pointerdown', e => { if (pinned && !card.contains(e.target) && !e.target.closest('.pin')) hide(true); });
    return card;
}
function render(id, el) {
    const p = pinData(id); if (!p) return;
    const a = advice(p), col = PIN_COLORS[p.type] || PIN_COLORS.gpio, live = hooks.state?.(id) || {};
    const uses = usesInCode(hooks.code?.() || '', p.gp);
    const funcs = p.gp !== null ? gpFuncs(p.gp) : [];
    const groups = {}; funcs.forEach(f => { const k = f.split(/\d|\s/)[0]; (groups[k] ||= []).push(f); });
    ensureCard().innerHTML = `<div class="pc-head" style="--pc:${col.bg};--pcf:${col.fg}"><span class="pc-name">${esc(p.name)}</span><span class="pc-phys">물리 핀 ${p.n}번</span><span class="pc-type">${esc(a.role)}</span>
        <button type="button" class="pc-x" data-pc="close" aria-label="닫기">×</button></div>
      <div class="pc-body"><p class="pc-easy">${esc(a.easy)}</p>
        ${live.text ? `<p class="pc-live ${live.on ? 'on' : ''}"><b>지금 실행 중:</b> ${esc(live.text)}</p>` : ''}
        ${uses.length ? `<div class="pc-sec"><b>내 코드에서</b>${uses.slice(0, 4).map(u => `<button type="button" class="pc-line" data-pc="goto" data-line="${u.line}" title="이 줄로 가기">${u.line + 1}줄 <code>${esc(u.text.slice(0, 60))}</code></button>`).join('')}</div>` : p.gp !== null ? '<p class="pc-muted">아직 코드에서 이 핀을 쓰지 않아요.</p>' : ''}
        ${a.good.length ? `<div class="pc-sec"><b>이런 부품을 연결해요</b><ul>${a.good.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>` : ''}
        ${Object.keys(groups).length ? `<div class="pc-sec"><b>할 수 있는 일</b><div class="pc-chips">${Object.entries(groups).map(([k, v]) => `<span class="pc-chip" title="${esc(BUS_KO[k] || k)}">${esc(v.join(' · '))}</span>`).join('')}</div><p class="pc-muted">${[...new Set(Object.keys(groups))].map(k => BUS_KO[k]).filter(Boolean).map(esc).join('<br>')}</p></div>` : ''}
        ${a.warn.length ? `<div class="pc-warn">${a.warn.map(w => `<p>⚠ ${esc(w)}</p>`).join('')}</div>` : ''}
        ${snippets(p).length ? `<div class="pc-sec"><b>바로 쓰는 코드</b>${snippets(p).map(([t, c]) => `<div class="pc-snip"><span>${esc(t)}</span><pre>${esc(c)}</pre><button type="button" class="aa-btn" data-pc="insert" data-code="${encodeURIComponent(c)}">편집기에 넣기</button></div>`).join('')}</div>` : ''}
      </div>`;
    place(el);
}
function place(el) {
    card.hidden = false;
    const r = el.getBoundingClientRect(), w = Math.min(340, innerWidth - 16); card.style.width = w + 'px';
    const h = card.offsetHeight, left = el.closest('.pins-left') ? r.left - w - 10 : r.right + 10;
    let x = left < 8 || left + w > innerWidth - 8 ? (r.left + r.width / 2 - w / 2) : left, y = r.top + r.height / 2 - 40;
    if (innerWidth < 640) { x = 8; y = innerHeight - h - 8; }
    card.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; card.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
}
function hide(force) { if (!card || (pinned && !force)) return; card.hidden = true; if (force) pinned = null; document.querySelectorAll('.pin.pin-picked').forEach(e => e.classList.remove('pin-picked')); hooks.highlightLines?.([]); }
function show(el, pin) {
    const id = el.dataset.id; render(id, el);
    document.querySelectorAll('.pin.pin-picked').forEach(e => e.classList.remove('pin-picked')); el.classList.add('pin-picked');
    const p = pinData(id); hooks.highlightLines?.(p ? usesInCode(hooks.code?.() || '', p.gp).map(u => u.line) : []);
    if (pin) pinned = id;
}
// h: { code(), state(id) → {text, on}, insert(text), gotoLine(n), highlightLines([n]) }
export function initPinInfo(h) {
    hooks = h; ensureCard();
    document.body.classList.add('pin-cards');
    const board = document.getElementById('pico-board-scaled') || document;
    board.addEventListener('pointerover', e => { const el = e.target.closest('.pin'); if (!el || pinned || e.pointerType === 'touch') return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => show(el, false), 120); });
    board.addEventListener('pointerout', e => { const el = e.target.closest('.pin'); if (!el || pinned) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => { if (!card.matches(':hover')) hide(); }, 200); });
    card.addEventListener('pointerleave', () => { if (!pinned) hide(); });
    board.addEventListener('click', e => { const el = e.target.closest('.pin'); if (!el) return; e.stopPropagation(); if (pinned === el.dataset.id) return hide(true); show(el, true); });
    board.addEventListener('keydown', e => { const el = e.target.closest('.pin'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(el, true); } });
    document.querySelectorAll('.pin').forEach(el => { el.tabIndex = 0; el.setAttribute('role', 'button'); const p = pinData(el.dataset.id); if (p) el.setAttribute('aria-label', `${p.name} 핀 안내`); el.removeAttribute('data-info'); });
}
export function refreshPinCard() { if (card && !card.hidden) { const el = document.querySelector(`.pin[data-id="${CSS.escape(String(pinned ?? document.querySelector('.pin.pin-picked')?.dataset.id ?? ''))}"]`); if (el) render(el.dataset.id, el); } }
// 코드에서 쓰는 핀에 변수 이름 꼬리표, 커서 줄의 핀은 깜빡임
export function markCodePins(code, cursorLine) {
    const tags = {};
    for (let gp = 0; gp <= 28; gp++) { const u = usesInCode(code, gp); if (u.length) tags[gp] = [...new Set(u.map(x => x.name).filter(Boolean))].join(',') || '사용'; }
    const blink = new Set(pinsOnLine(String(code).split('\n')[cursorLine] || ''));
    document.querySelectorAll('.pin').forEach(el => {
        const id = el.dataset.id, t = /^\d+$/.test(id) ? tags[+id] : null;
        el.classList.toggle('pin-used', !!t); if (t) el.dataset.tag = t.slice(0, 10); else delete el.dataset.tag;
        el.classList.toggle('pin-cursor', /^\d+$/.test(id) && blink.has(+id));
    });
}
