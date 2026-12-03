// ux.js — 처음 쓰는 학생이 바로 할 일을 알 수 있게 (2026-10-29 sinabro40)
//  · 첫 방문 안내 한 줄(닫으면 다시 안 뜸, [더보기 → 처음 안내 다시 보기])
//  · 실행 상태: 가상 실행 중이거나 보드가 연결돼 있을 때만 [멈춤]을 보인다(body.sim-running / body.board-connected)
//  · 단축키: Ctrl(⌘)+Enter 실행, Ctrl(⌘)+S 저장, Ctrl(⌘)+/ 단축키 보기
const $ = id => document.getElementById(id);
const HINT_KEY = 'sinabro_hint_v40';
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

function modalOpen() {
    return [...document.querySelectorAll('.modal-overlay.active, dialog[open]')].some(el => el.getClientRects().length);
}

export function showHint(force = false) {
    if (!force && localStorage.getItem(HINT_KEY) === '1') return;
    let box = $('first-hint');
    if (!box) {
        box = document.createElement('section'); box.id = 'first-hint'; box.className = 'first-hint'; box.setAttribute('aria-label', '처음 쓰는 방법');
        box.innerHTML = `<span class="material-symbols-rounded fh-icon" aria-hidden="true">waving_hand</span>
          <ol class="fh-steps">
            <li><b>코드 쓰기</b><span class="fh-more">편집기에 바로 쓰거나 <button type="button" class="fh-link" data-go="open-sensor-guide-btn">센서 가이드</button>에서 예제를 넣어요</span><span class="fh-short">편집기에 쓰거나 예제 넣기</span></li>
            <li><b>▶ 실행</b><span class="fh-more">보드가 없으면 오른쪽 <b>가상 Pico</b>에서 바로 돌아가요</span><span class="fh-short">가상 Pico에서 바로 확인</span></li>
            <li><b>보드 연결</b><span class="fh-more">실제 Pico를 USB로 꽂고 연결하면 같은 ▶ 실행이 보드에서 돌아요</span><span class="fh-short">실제 Pico는 연결 후 같은 ▶ 실행</span></li>
            <li><b>막히면</b><span class="fh-more">아래 칸에 AI에게 물어보세요</span><span class="fh-short">아래 칸에 AI에게 질문</span></li>
          </ol>
          <button type="button" class="fh-ok" id="first-hint-ok">알겠어요</button>`;
        // 편집기 아래쪽 빈 곳에 띄운다(자리를 차지하면 작은 화면·확대 화면에서 편집기가 너무 작아졌다)
        (document.querySelector('.editor-container') || document.querySelector('.editor-header-row'))?.append(box);
        box.querySelector('#first-hint-ok').addEventListener('click', () => { hideHint(); $('sim-run-btn')?.focus({ preventScroll: true }); });
        box.querySelector('[data-go]')?.addEventListener('click', e => $(e.currentTarget.dataset.go)?.click());
    }
    box.hidden = false;
    if (force) box.querySelector('#first-hint-ok')?.focus({ preventScroll: true });
}
export function hideHint() { localStorage.setItem(HINT_KEY, '1'); const box = $('first-hint'); if (box) box.hidden = true; }

let keysDialog = null;
export function showKeys() {
    if (!keysDialog) {
        keysDialog = document.createElement('dialog'); keysDialog.className = 'keys-dialog'; keysDialog.setAttribute('aria-labelledby', 'keys-title');
        keysDialog.innerHTML = `<h2 id="keys-title">단축키</h2>
          <table><tbody>
            <tr><td><kbd>${MOD}</kbd> + <kbd>Enter</kbd></td><td>실행 (보드가 없으면 가상 Pico)</td></tr>
            <tr><td><kbd>${MOD}</kbd> + <kbd>S</kbd></td><td>내 계정에 저장</td></tr>
            <tr><td><kbd>${MOD}</kbd> + <kbd>Z</kbd></td><td>편집기에서 되돌리기</td></tr>
            <tr><td><kbd>Alt</kbd> + <kbd>P</kbd></td><td>시뮬레이터 고정 / 풀기</td></tr>
            <tr><td><kbd>Enter</kbd> / <kbd>Shift</kbd> + <kbd>Enter</kbd></td><td>AI 질문 보내기 / 줄 바꾸기</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>열린 창·메뉴 닫기</td></tr>
            <tr><td><kbd>${MOD}</kbd> + <kbd>/</kbd></td><td>이 표 보기</td></tr>
          </tbody></table>
          <form method="dialog"><button class="fh-ok" value="close">닫기</button></form>`;
        document.body.append(keysDialog);
        keysDialog.addEventListener('click', e => { if (e.target === keysDialog) keysDialog.close(); });
    }
    if (!keysDialog.open) keysDialog.showModal();
}

export function initUX() {
    document.body.classList.add('ux40');
    // 실행 상태
    const run = $('sim-run-btn'), stop = $('sim-stop-btn');
    addEventListener('pico:sim-state', e => {
        const on = !!e.detail?.running;
        document.body.classList.toggle('sim-running', on);
        run?.classList.toggle('is-running', on);
        if (run) run.title = on ? '다시 실행 (Ctrl+Enter) · 가상 Pico에서 실행 중' : '실행 (Ctrl+Enter) · 보드가 없으면 가상 Pico에서 실행해요';
    });
    // 멈춤을 누르면 실행 버튼으로 초점을 돌려 다음 조작이 쉽게
    stop?.addEventListener('click', () => setTimeout(() => { if (!document.body.classList.contains('board-connected') && document.activeElement === stop) run?.focus({ preventScroll: true }); }, 0));
    // 단축키
    document.addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
        const k = e.key.toLowerCase();
        if (k === '/' ) { e.preventDefault(); showKeys(); return; }
        if (modalOpen()) return;
        if (k === 'enter' && !e.shiftKey) {
            if (e.target.closest?.('textarea, input, select, [contenteditable="true"]') && !e.target.closest('.CodeMirror')) return;
            e.preventDefault(); if (!e.repeat) run?.click();
        } else if (k === 's' && !e.shiftKey) {
            e.preventDefault(); if (!e.repeat) $('save-cloud-btn')?.click();
        }
    }, true);
    // 처음 ▶ 실행을 눌렀으면 안내는 할 일을 다 한 것 → 닫는다
    run?.addEventListener('click', () => { if ($('first-hint') && !$('first-hint').hidden) hideHint(); });
    window.picoUX = { showHint, hideHint, showKeys };
    // 첫 방문 안내(시험·실시간 수업 링크로 들어온 학생에게도 같은 안내)
    if (localStorage.getItem(HINT_KEY) !== '1') showHint();
}
