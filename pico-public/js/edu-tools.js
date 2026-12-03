// edu-tools.js — 교육용 도구 모음
//  1) 화면 판서(펜/형광펜/지우개) — 전체 화면 오버레이 캔버스
//  2) 메모 패드(접착 메모)
//  3) 확대(줌) — 화면 배율 조절
//  4) 인지적 외주 지수(AI 의존도) 게이지 — 직접 작성/실행 vs AI 사용 비율
//
// 교육 철학: 계산·반복은 AI에 위임하되, 질문·판단·공감의 힘은 학생이 유지.
// 게이지는 "지금 내가 얼마나 AI에 인지적 외주를 하고 있는가"를 가시화한다.

// 버그 수정(2026-10-12): 예전 게이지는 ① 브라우저 전체에서 기록을 공유해(다른 사람·지난 수업 기록이 남음)
// ② 질문 한 번에 Enter+전송 버튼으로 두 번 세고 ③ AI 스튜디오(학생이 직접 학습시키는 활동)를 열기만 해도 AI로 세고
// ④ 직접 한 일은 Run만 셌다. 그래서 처음 로그인하자마자 100%에 가까웠다.
// 이제: 계정별로 따로 저장, AI는 '답을 실제로 받았을 때'와 'AI 코드를 편집기에 반영했을 때'만,
// 직접 한 일은 Run·직접 코드 작성·블록 조립·데이터 분석 학습을 센다. 3회 미만이면 판단하지 않는다.
const LS_PREFIX = 'sinabro_cognitive_v2:';
const MIN_ACTIONS = 3;
let userKey = 'anon';
const emptyStats = () => ({ ai: 0, self: 0, questions: 0 });
function loadStats() {
    try { const v = JSON.parse(localStorage.getItem(LS_PREFIX + userKey)); return v && typeof v.ai === 'number' ? { ...emptyStats(), ...v } : emptyStats(); }
    catch { return emptyStats(); }
}
function saveStats(s) { try { localStorage.setItem(LS_PREFIX + userKey, JSON.stringify(s)); } catch { } }
try { localStorage.removeItem('sinabro_cognitive_v1'); } catch { }   // 공유되던 옛 기록 정리
let stats = loadStats();
let lastSelf = 0;

// kind: 'ai' | 'self'. throttle(ms)가 있으면 그 시간 안의 같은 행동은 한 번만 센다(타자 입력 등).
export function recordAction(kind, { throttle = 0, question = false } = {}) {
    if (kind === 'self' && throttle) { const now = Date.now(); if (now - lastSelf < throttle) return; lastSelf = now; }
    if (kind === 'ai') stats.ai++; else stats.self++;
    if (kind === 'ai' && question) stats.questions++;
    saveStats(stats);
    renderGauge();
    window.dispatchEvent?.(new CustomEvent('pico-learning-activity',{detail:{kind,question,stats:{...stats}}}));
}
export function setCognitiveUser(id) {
    const k = id ? String(id) : 'anon';
    if (k === userKey) return;
    userKey = k; stats = loadStats(); renderGauge();
    window.dispatchEvent?.(new CustomEvent('pico-learning-account'));
}
window.SinabroCognitive = { record: recordAction, setUser: setCognitiveUser, get: () => ({ ...stats, user: userKey }),
    reset: () => { stats = emptyStats(); saveStats(stats); renderGauge(); } };

function outsourcingPct() {
    const total = stats.ai + stats.self;
    return total < MIN_ACTIONS ? null : Math.round(stats.ai / total * 100);
}

function gaugeColor(pct) {
    if (pct < 34) return '#48bb78';   // 녹색: 주도적
    if (pct < 67) return '#ed8936';   // 주황: 균형
    return '#e53e3e';                 // 빨강: 과의존
}
function gaugeLabel(pct) {
    if (pct < 34) return '직접 활동이 많은 편';
    if (pct < 67) return '균형';
    return 'AI 활용이 많은 편';
}

function renderGauge() {
    const count = document.getElementById('ai-question-count');
    if (count) count.textContent = `AI 질문 ${stats.questions}회`;
    const el = document.getElementById('cog-gauge');
    if (!el) return;
    const pct = outsourcingPct();
    if (pct === null) {
        el.querySelector('.cog-fill').style.width = '0%';
        el.querySelector('.cog-pct').textContent = '–';
        el.querySelector('.cog-pct').style.color = '#a0aec0';
        el.title = `인지적 외주 지수: 아직 기록이 적어 판단하지 않습니다 (AI ${stats.ai}회 / 직접 ${stats.self}회, ${MIN_ACTIONS}회부터 표시)`;
        el.setAttribute('aria-label', '인지적 외주 지수 측정 전');
        return;
    }
    const color = gaugeColor(pct);
    el.querySelector('.cog-fill').style.width = pct + '%';
    el.querySelector('.cog-fill').style.background = color;
    el.querySelector('.cog-pct').textContent = pct + '%';
    el.querySelector('.cog-pct').style.color = color;
    el.title = `인지적 외주 지수 ${pct}% · ${gaugeLabel(pct)}\nAI 사용 ${stats.ai}회 / 직접 ${stats.self}회`;
    el.setAttribute('aria-label', `인지적 외주 지수 ${pct}%, ${gaugeLabel(pct)}`);
}

// ── 화면 판서 ──
let drawCanvas, drawCtx, drawing = false, tool = 'pen', last = null;
function ensureCanvas() {
    if (drawCanvas) return;
    drawCanvas = document.createElement('canvas');
    drawCanvas.id = 'annotation-canvas';
    Object.assign(drawCanvas.style, { position: 'fixed', inset: '0', zIndex: '9998', pointerEvents: 'none', cursor: 'crosshair' });
    document.body.appendChild(drawCanvas);
    const resize = () => { drawCanvas.width = innerWidth; drawCanvas.height = innerHeight; };
    resize(); addEventListener('resize', resize);
    drawCtx = drawCanvas.getContext('2d');
    const pos = e => { const t = e.touches ? e.touches[0] : e; return { x: t.clientX, y: t.clientY }; };
    const start = e => { drawing = true; last = pos(e); e.preventDefault(); };
    const move = e => {
        if (!drawing) return;
        const p = pos(e);
        drawCtx.lineCap = 'round'; drawCtx.lineJoin = 'round';
        if (tool === 'eraser') { drawCtx.globalCompositeOperation = 'destination-out'; drawCtx.lineWidth = 24; }
        else { drawCtx.globalCompositeOperation = 'source-over';
            if (tool === 'highlighter') { drawCtx.strokeStyle = 'rgba(255,235,59,0.45)'; drawCtx.lineWidth = 18; }
            else { drawCtx.strokeStyle = '#e53e3e'; drawCtx.lineWidth = 3; } }
        drawCtx.beginPath(); drawCtx.moveTo(last.x, last.y); drawCtx.lineTo(p.x, p.y); drawCtx.stroke();
        last = p; e.preventDefault();
    };
    const end = () => { drawing = false; };
    drawCanvas.addEventListener('mousedown', start); drawCanvas.addEventListener('mousemove', move);
    addEventListener('mouseup', end);
    drawCanvas.addEventListener('touchstart', start, {passive:false});
    drawCanvas.addEventListener('touchmove', move, {passive:false});
    addEventListener('touchend', end);
}
function setDrawActive(on) {
    ensureCanvas();
    drawCanvas.style.pointerEvents = on ? 'auto' : 'none';
    document.getElementById('edu-draw-tools').style.display = on ? 'flex' : 'none';
}
function clearDraw() { if (drawCtx) drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height); }

// ── 줌 ──
let zoom = 1;
// 수업 화면 확대(🔍+/−): 예전엔 body 전체를 transform: scale로 키워서, 코드 편집기의 커서가 클릭한 곳과 30px쯤
// 어긋나고(CodeMirror가 변형 좌표를 모름) 머리말 고정·스크롤도 깨졌다. 이제는 칠판에 보여 줄 부분만 키운다:
// 코드 글자, 블록 크기, 콘솔 글자. 화면 전체 확대는 브라우저 확대(Ctrl +)가 가장 정확하다.
function applyZoom() {
    zoom = Math.round(zoom * 10) / 10;
    try { localStorage.setItem('pico-class-zoom', String(zoom)); } catch (_) {}
    const cmEl = document.querySelector('.CodeMirror');
    if (cmEl) { cmEl.style.fontSize = Math.round(15 * zoom) + 'px'; cmEl.CodeMirror?.refresh(); }
    const out = document.getElementById('serial-output'); if (out) out.style.fontSize = Math.round(13 * zoom) + 'px';
    const ws = window.Blockly?.getMainWorkspace?.(); if (ws) ws.setScale(Math.max(0.5, Math.min(2.4, zoom)));
    const pct = Math.round(zoom * 100) + '%';
    for (const id of ['edu-zoom-in', 'edu-zoom-out']) { const b = document.getElementById(id); if (b) b.title = (id === 'edu-zoom-in' ? '수업용 확대' : '수업용 축소') + ` (지금 ${pct}) · 코드·블록·콘솔 글자만 바뀝니다. 화면 전체는 Ctrl +`; }
}

// ── 메모 ──
function toggleMemo() {
    let memo = document.getElementById('edu-memo');
    if (memo) { memo.style.display = memo.style.display === 'none' ? 'flex' : 'none'; return; }
    memo = document.createElement('div');
    memo.id = 'edu-memo';
    memo.innerHTML = `<div class="edu-memo-head">📝 메모<span class="edu-memo-x">×</span></div>
        <textarea placeholder="수업 메모를 적어두세요...">${localStorage.getItem('sinabro_memo')||''}</textarea>`;
    document.body.appendChild(memo);
    const ta = memo.querySelector('textarea');
    ta.addEventListener('input', () => localStorage.setItem('sinabro_memo', ta.value));
    memo.querySelector('.edu-memo-x').addEventListener('click', () => memo.style.display = 'none');
    // 드래그 이동
    const head = memo.querySelector('.edu-memo-head'); let dx, dy, dragging = false;
    head.addEventListener('mousedown', e => { dragging = true; dx = e.clientX - memo.offsetLeft; dy = e.clientY - memo.offsetTop; });
    addEventListener('mousemove', e => { if (dragging) { memo.style.left = (e.clientX - dx) + 'px'; memo.style.top = (e.clientY - dy) + 'px'; } });
    addEventListener('mouseup', () => dragging = false);
}

export function initEduTools() {
    // 툴바 주입(헤더 우측에)
    const header = document.querySelector('.header-right') || document.body;
    const bar = document.createElement('div');
    bar.className = 'edu-toolbar';
    bar.innerHTML = `
        <div class="cog-summary"><div id="cog-gauge" class="cog-gauge" aria-describedby="cog-explainer">
            <span class="material-symbols-rounded" style="font-size:16px;">psychology</span>
            <div class="cog-track"><div class="cog-fill"></div></div>
            <span>인지적 외주</span><span class="cog-pct">0%</span>
        </div><small id="cog-explainer">AI 활용 ÷ 전체 활동 · 능력 평가가 아니에요</small></div>
        <button id="edu-pen" class="edu-btn" title="화면 판서" aria-label="화면 판서">✏️</button>
        <button id="edu-memo-btn" class="edu-btn" title="메모" aria-label="메모">📝</button>
        <button id="edu-zoom-in" class="edu-btn" title="확대" aria-label="확대">🔍+</button>
        <button id="edu-zoom-out" class="edu-btn" title="축소" aria-label="축소">🔍−</button>`;
    header.insertBefore(bar, header.firstChild);

    // 판서 도구막대: 캔버스(z-index 9998) 위에 확실히 뜨도록 body 직속 fixed 로 둔다.
    const drawTools = document.createElement('div');
    drawTools.id = 'edu-draw-tools';
    drawTools.className = 'edu-draw-tools';
    drawTools.style.display = 'none';
    drawTools.innerHTML = `
        <button data-tool="pen" class="edu-dt active">펜</button>
        <button data-tool="highlighter" class="edu-dt">형광펜</button>
        <button data-tool="eraser" class="edu-dt">지우개</button>
        <button id="edu-draw-clear" class="edu-dt">전체지우기</button>
        <button id="edu-draw-close" class="edu-dt">✕ 닫기</button>`;
    document.body.appendChild(drawTools);

    let drawOn = false;
    document.getElementById('edu-pen').addEventListener('click', () => { drawOn = !drawOn; setDrawActive(drawOn); document.getElementById('edu-pen').classList.toggle('active', drawOn); });
    document.getElementById('edu-draw-close').addEventListener('click', () => { drawOn = false; setDrawActive(false); document.getElementById('edu-pen').classList.remove('active'); });
    document.getElementById('edu-draw-clear').addEventListener('click', clearDraw);
    document.querySelectorAll('#edu-draw-tools [data-tool]').forEach(b => b.addEventListener('click', () => {
        tool = b.dataset.tool;
        document.querySelectorAll('#edu-draw-tools [data-tool]').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
    }));
    document.getElementById('edu-memo-btn').addEventListener('click', toggleMemo);
    document.getElementById('edu-zoom-in').addEventListener('click', () => { zoom = Math.min(2, zoom + 0.1); applyZoom(); });
    document.getElementById('edu-zoom-out').addEventListener('click', () => { zoom = Math.max(0.6, zoom - 0.1); applyZoom(); });
    const savedZoom = parseFloat(localStorage.getItem('pico-class-zoom') || '1');
    if (savedZoom && savedZoom !== 1 && savedZoom >= 0.6 && savedZoom <= 2) { zoom = savedZoom; setTimeout(applyZoom, 0); }

    renderGauge();

    // ── 행동 추적 ── AI 쪽은 assistant.js(답을 받았을 때·코드 반영 때)가 기록한다.
    document.getElementById('sim-run-btn')?.addEventListener('click', () => recordAction('self'));
    // 직접 코드 작성: 사람이 입력한 변경만(+input/+delete), 30초에 한 번
    const cm = document.querySelector('.CodeMirror')?.CodeMirror;
    cm?.on('change', (_, ch) => { if (ch.origin === '+input' || ch.origin === '+delete' || ch.origin === 'paste') recordAction('self', { throttle: 30000 }); });
    window.addEventListener('pico:self-action', () => recordAction('self', { throttle: 30000 }));
}
