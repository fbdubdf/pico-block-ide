// sim-dock.js — 오른쪽 시뮬레이터·실시간 하드웨어 패널을 접어 두고, 실행할 때만 펼친다.
//  · 처음에는 접힌 상태(오른쪽 가장자리의 "시뮬레이터" 손잡이만 보임)
//  · Run → 펼침, Stop → 다시 접힘. 📌 고정을 누르면 Stop 해도 펼친 채로 둔다.
const KEY = 'sinabro_sim_pinned';
const $ = id => document.getElementById(id);
let pinned = localStorage.getItem(KEY) === '1';

export function setSimOpen(open) {
    document.body.classList.toggle('sim-collapsed', !open);
    const h = $('sim-dock-handle');
    if (h) { h.setAttribute('aria-expanded', String(open)); h.title = open ? '시뮬레이터 접기' : '시뮬레이터 펼치기'; h.querySelector('.material-symbols-rounded').textContent = open ? 'chevron_right' : 'chevron_left'; }
    // 펼쳐진 뒤 크기가 정해지면 회로·그래프를 다시 맞춘다
    setTimeout(() => { window.refreshCircuit?.(); window.dispatchEvent(new Event('resize')); }, 320);
}
export const isSimOpen = () => !document.body.classList.contains('sim-collapsed');

export function initSimDock() {
    const panel = document.querySelector('.right-panel');
    if (!panel) return;
    const handle = document.createElement('button');
    handle.type = 'button'; handle.id = 'sim-dock-handle'; handle.className = 'sim-dock-handle';
    handle.setAttribute('aria-controls', 'simulator-content');
    handle.innerHTML = '<span class="material-symbols-rounded" aria-hidden="true">chevron_left</span><span class="sim-dock-label">시뮬레이터</span>';
    handle.addEventListener('click', () => setSimOpen(!isSimOpen()));
    document.body.appendChild(handle);

    // 📌 고정: 예전엔 펼친 패널 안 왼쪽 위의 작은 아이콘이라 잘 안 보였다 → 손잡이 바로 위에 글자와 함께 항상 보이게
    const pin = document.createElement('button');
    pin.type = 'button'; pin.id = 'sim-pin-btn'; pin.className = 'sim-pin-btn sim-pin-dock';
    const paint = () => { pin.setAttribute('aria-pressed', String(pinned)); pin.title = pinned ? '고정됨: 멈춰도 시뮬레이터를 펼쳐 둡니다 (누르면 해제)' : '고정하기: 멈춰도 시뮬레이터를 펼쳐 둡니다';
        pin.setAttribute('aria-label', pin.title); pin.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${pinned ? 'push_pin' : 'keep_off'}</span><span class="sim-pin-label">${pinned ? '고정됨' : '고정'}</span>`; };
    paint();
    pin.addEventListener('click', () => { pinned = !pinned; localStorage.setItem(KEY, pinned ? '1' : '0'); paint(); if (pinned) setSimOpen(true);
        window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: pinned ? '📌 시뮬레이터를 고정했어요. 멈춰도 접히지 않아요.' : '고정을 풀었어요. 멈추면 시뮬레이터가 접혀요.' })); });
    document.body.appendChild(pin);
    document.addEventListener('keydown', e => { if (e.altKey && (e.key === 'p' || e.key === 'P')) { e.preventDefault(); pin.click(); } });

    // Stop 뒤 0.6초 안에 다시 Run 하면 접기 예약을 취소한다(실행 중인데 패널이 접히던 문제, 2026-10-26)
    let closeTimer = null;
    document.getElementById('sim-run-btn')?.addEventListener('click', () => { clearTimeout(closeTimer); setSimOpen(true); });
    document.getElementById('sim-stop-btn')?.addEventListener('click', () => { clearTimeout(closeTimer); if (!pinned) closeTimer = setTimeout(() => setSimOpen(false), 600); });
    initResizer(panel);
    setSimOpen(pinned);
    window.picoSimDock = { open: () => setSimOpen(true), close: () => setSimOpen(false), isOpen: isSimOpen };
}

// ── 너비 조절 (2026-10-20) ──
// 기본 너비를 화면의 약 38%로 넓혔고(1366px 화면에서 400→519px), 왼쪽 가장자리를 끌면 바꿀 수 있다. 두 번 누르면 기본값.
const WKEY = 'sinabro_sim_width';
const MIN_W = 320;
const maxW = () => Math.max(MIN_W, Math.round(innerWidth * 0.65));
const defaultW = () => Math.round(Math.max(400, Math.min(620, innerWidth * 0.38)));
const clampW = w => Math.round(Math.min(maxW(), Math.max(MIN_W, w)));
let simW = null;
export function setSimWidth(w, save = true) {
    simW = clampW(w);
    document.documentElement.style.setProperty('--sim-w', simW + 'px');
    const r = $('sim-resizer'); if (r) { r.setAttribute('aria-valuenow', String(simW)); r.setAttribute('aria-valuemax', String(maxW())); }
    if (save) localStorage.setItem(WKEY, String(simW));
}
const refit = () => { window.refreshCircuit?.(); window.dispatchEvent(new Event('resize')); };
function initResizer(panel) {
    const saved = +localStorage.getItem(WKEY);
    setSimWidth(saved > 0 ? saved : defaultW(), false);
    const r = document.createElement('div');
    r.id = 'sim-resizer'; r.className = 'sim-resizer'; r.tabIndex = 0;
    r.setAttribute('role', 'separator'); r.setAttribute('aria-orientation', 'vertical'); r.setAttribute('aria-controls', 'simulator-content');
    r.setAttribute('aria-label', '시뮬레이터 너비 조절 (끌거나 ← → 키, 두 번 누르면 기본 크기)'); r.title = '끌어서 시뮬레이터 너비 조절 · 두 번 누르면 기본 크기';
    r.setAttribute('aria-valuemin', String(MIN_W));
    setSimWidth(simW, false);
    panel.prepend(r);
    let startX = 0, startW = 0, moved = false;
    r.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault(); r.setPointerCapture(e.pointerId); startX = e.clientX; startW = simW; moved = false;
        document.body.classList.add('sim-resizing');
    });
    r.addEventListener('pointermove', e => {
        if (!document.body.classList.contains('sim-resizing')) return;
        moved = true; setSimWidth(startW + (startX - e.clientX), false);   // 왼쪽으로 끌면 넓어진다
    });
    const end = e => {
        if (!document.body.classList.contains('sim-resizing')) return;
        document.body.classList.remove('sim-resizing'); try { r.releasePointerCapture(e.pointerId); } catch {}
        if (moved) { setSimWidth(simW); refit(); }
    };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
    r.addEventListener('dblclick', () => { localStorage.removeItem(WKEY); setSimWidth(defaultW(), false); refit(); });
    r.addEventListener('keydown', e => {
        const step = e.shiftKey ? 80 : 20;
        if (e.key === 'ArrowLeft') setSimWidth(simW + step);
        else if (e.key === 'ArrowRight') setSimWidth(simW - step);
        else if (e.key === 'Home') setSimWidth(maxW());
        else if (e.key === 'End') setSimWidth(MIN_W);
        else return;
        e.preventDefault(); refit();
    });
    // 창 크기가 바뀌면 최대 너비 안으로 다시 맞춘다(저장값은 그대로)
    let t; window.addEventListener('resize', e => { if (!e.isTrusted) return; clearTimeout(t); t = setTimeout(() => setSimWidth(+localStorage.getItem(WKEY) || defaultW(), false), 150); });
    window.picoSimWidth = { get: () => simW, set: setSimWidth, reset: () => r.dispatchEvent(new MouseEvent('dblclick')) };
}
