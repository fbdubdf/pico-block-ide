// 먼저 생각하기 (2026-10-19)
// 1) AI에게 코드를 받기 전: 무엇을 어느 핀에 연결했고, 어떻게 동작해야 하는지 학생이 먼저 적는다(건너뛸 수 있음).
// 2) AI 코드를 편집기에 넣은 뒤 처음 Run 할 때: "무엇이 일어날지" 한 줄 예측 → 실행 → 실제 콘솔 출력과 나란히 비교.
// 학생이 직접 쓴 것은 인지적 외주 게이지에 '직접 해 봄'으로 기록한다.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
let needPredict = false, bypass = false;

function box(id, cls) {
    let b = $(id);
    if (!b) { b = document.createElement('section'); b.id = id; b.className = 'think-box ' + cls; b.setAttribute('aria-live', 'polite');
        const host = document.querySelector('.ai-prompt-container'); host?.parentElement.insertBefore(b, host); }
    b.hidden = false; return b;
}
const hasPlan = q => /GP\s?\d|핀\s*\d|\d+\s*번\s*핀|pin\s*\d/i.test(q) && q.length >= 25;

// 질문 보내기 전에 부르면 Promise로 최종 질문(생각을 덧붙인)을 돌려준다. 학생이 닫으면 null.
export function thinkBeforeAsk(q) {
    if (hasPlan(q) || sessionStorage.getItem('think-skip') === '1') return Promise.resolve({ prompt: q, own: hasPlan(q) });
    return new Promise(resolve => {
        const b = box('think-ask', 'think-ask');
        b.innerHTML = `<b>🤔 AI에게 묻기 전에 내 계획을 적어 볼까요?</b>
          <p class="think-help">적어 두면 AI가 내 회로에 맞춰 답하고, 나중에 틀린 곳을 찾기도 쉬워요.</p>
          <label>무엇을 어느 핀에 연결했나요?<input id="think-wire" maxlength="160" placeholder="예: LED는 GP15, 버튼은 GP14와 GND"></label>
          <label>어떻게 동작해야 하나요?<input id="think-act" maxlength="200" placeholder="예: 버튼을 누르는 동안만 LED가 켜진다"></label>
          <div class="think-row"><button type="button" class="aa-btn primary" id="think-send">내 계획 담아 보내기</button>
            <button type="button" class="aa-btn" id="think-skip">그냥 보내기</button>
            <label class="think-check"><input type="checkbox" id="think-skip-session"> 이번 수업 동안 묻지 않기</label>
            <button type="button" class="aa-btn" id="think-close" aria-label="닫기">취소</button></div>`;
        $('think-wire').focus();
        const done = r => { if ($('think-skip-session').checked) sessionStorage.setItem('think-skip', '1'); b.hidden = true; resolve(r); };
        $('think-send').onclick = () => { const w = $('think-wire').value.trim(), a = $('think-act').value.trim();
            if (!w && !a) { $('think-wire').focus(); return; }
            window.SinabroCognitive?.record('self');
            done({ prompt: q + `\n\n[학생이 먼저 적은 계획]\n연결: ${w || '(안 적음)'}\n동작: ${a || '(안 적음)'}\n이 계획과 다른 점이 있으면 코드보다 먼저 짚어 주세요.`, own: true }); };
        $('think-skip').onclick = () => done({ prompt: q, own: false });
        $('think-close').onclick = () => done(null);
        b.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('think-send').click(); } };
    });
}

export function markAICodeApplied() { needPredict = true; }

function lastOutput() { return ($('serial-output')?.innerText || '').trim().split('\n').slice(-8).join('\n'); }

function runNow() { bypass = true; $('sim-run-btn')?.click(); bypass = false; }

function askPredict() {
    const b = box('think-predict', 'think-predict');
    b.innerHTML = `<b>🔮 실행하기 전에 예측해 보세요</b>
      <p class="think-help">AI가 쓴 코드예요. Run 하면 무엇이 일어날까요? 콘솔에 무엇이 찍히고, 부품은 어떻게 움직일까요?</p>
      <textarea id="think-guess" rows="2" maxlength="300" placeholder="예: 콘솔에 'Hello Pico!'가 1초마다 찍히고 내장 LED가 깜빡인다"></textarea>
      <div class="think-row"><button type="button" class="aa-btn primary" id="think-run">예측하고 실행</button><button type="button" class="aa-btn" id="think-run-skip">그냥 실행</button></div>`;
    $('think-guess').focus();
    $('think-run').onclick = () => { const g = $('think-guess').value.trim(); if (g.length < 4) { $('think-guess').focus(); return; }
        window.SinabroCognitive?.record('self'); needPredict = false; const before = lastOutput(); runNow(); compareLater(g, before); };
    $('think-run-skip').onclick = () => { needPredict = false; b.hidden = true; runNow(); };
}

function compareLater(guess, before) {
    const b = box('think-predict', 'think-predict');
    b.innerHTML = `<b>🔮 내 예측과 실제 비교</b><div class="think-cmp"><div><span>내 예측</span><p>${esc(guess)}</p></div><div><span>실제 콘솔 (실행 4초 뒤)</span><pre id="think-actual">실행 중…</pre></div></div>`;
    setTimeout(() => {
        let out = lastOutput(); if (out === before) out = out ? out + '\n(새 출력 없음)' : '(출력 없음)';
        $('think-actual').textContent = out;
        b.insertAdjacentHTML('beforeend', `<div class="think-row"><span>예측이 맞았나요?</span><button type="button" class="aa-btn" id="think-yes">맞았어요 👍</button><button type="button" class="aa-btn" id="think-no">달랐어요</button><button type="button" class="aa-btn" id="think-done">닫기</button></div>`);
        $('think-yes').onclick = () => { b.innerHTML = '<b>👍 잘 예측했어요!</b> <span class="think-help">코드를 조금 바꿔서 또 예측해 보세요.</span>'; setTimeout(() => { b.hidden = true; }, 4000); };
        $('think-done').onclick = () => { b.hidden = true; };
        $('think-no').onclick = () => {
            b.hidden = true;
            const code = document.querySelector('.CodeMirror')?.CodeMirror?.getValue() || '';
            import('./assistant.js?v=sinabro52').then(m => m.ask(`내가 예측한 것과 실행 결과가 달랐어요. 내 예상과 다른 원인을 짧게 설명하고, 먼저 확인할 곳 한 곳과 필요한 최소 수정 예시를 주세요. 내가 이미 적은 예측을 다시 묻지 마세요.\n\n[내 예측]\n${guess}\n\n[실제 콘솔]\n${out}\n\n[코드]\n\`\`\`python\n${code.slice(0, 6000)}\n\`\`\``, '예측과 결과가 달랐던 이유'));
        };
    }, 4000);
}

export function initThinkFirst() {
    // AI 코드를 넣은 뒤 첫 Run을 가로채 예측을 묻는다(캡처 단계라 다른 Run 처리보다 먼저)
    document.addEventListener('click', e => {
        const run = e.target.closest?.('#sim-run-btn'); if (!run || bypass || !needPredict) return;
        e.preventDefault(); e.stopImmediatePropagation(); askPredict();
    }, true);
    // 학생이 직접 코드를 고치면 'AI 코드'가 아니므로 예측을 묻지 않는다
    const cm = document.querySelector('.CodeMirror')?.CodeMirror;
    cm?.on('change', (_, ch) => { if (ch.origin === '+input' || ch.origin === '+delete') needPredict = false; });
}
