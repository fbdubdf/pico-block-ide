// assistant.js — 페이지 안 AI 도우미 패널 + 시나브로 AI 계정 표시 + 프로젝트 저장/불러오기
// 팝업 창 없이 이 페이지에서 질문하고, 답을 보고, 코드를 바로 편집기에 반영한다.
import { initAccount, onAccount, getAccount, refreshAccount, isReady, accountProblem, openLogin, logout, askAI, isAsking,
         pythonFromAnswer, listProjects, loadProject, saveProject, deleteProject, SCHOOL } from './school.js?v=sinabro52';
import { getCode, setCode } from './editor.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── 답변 렌더링(안전): 코드 펜스는 블록으로, 나머지는 문단·목록·굵게만 ──────────
function renderAnswer(text, final) {
    const parts = [];
    const re = /```([\w+-]*)\s*\n([\s\S]*?)(```|$)/g;
    let last = 0, m, codeIndex = 0;
    while ((m = re.exec(text))) {
        if (m.index > last) parts.push(renderProse(text.slice(last, m.index)));
        const closed = m[3] === '```';
        const lang = (m[1] || '').toLowerCase();
        const isPy = !lang || ['python', 'py', 'micropython'].includes(lang);
        const actions = final && closed && isPy
            ? `<div class="aa-code-actions">
                 <button type="button" class="aa-btn primary" data-apply="${codeIndex}"><span class="material-symbols-rounded">input</span>편집기에 반영</button>
                 <button type="button" class="aa-btn" data-insert="${codeIndex}"><span class="material-symbols-rounded">playlist_add</span>커서 위치에 넣기</button>
                 <button type="button" class="aa-btn" data-copy="${codeIndex}"><span class="material-symbols-rounded">content_copy</span>복사</button>
               </div>` : '';
        parts.push(`<div class="aa-code"><div class="aa-code-head">${esc(lang || 'python')}</div><pre data-code="${codeIndex}">${esc(m[2].replace(/\n$/, ''))}</pre>${actions}</div>`);
        codeIndex++;
        last = re.lastIndex;
        if (!closed) break;
    }
    if (last < text.length) parts.push(renderProse(text.slice(last)));
    return parts.join('');
}
function renderProse(s) {
    const lines = s.replace(/\r/g, '').split('\n');
    let html = '', list = false;
    for (const raw of lines) {
        const line = raw.trimEnd();
        const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
        if (li) { if (!list) { html += '<ul>'; list = true; } html += `<li>${inline(li[1])}</li>`; continue; }
        if (list) { html += '</ul>'; list = false; }
        const h = line.match(/^#{1,4}\s+(.*)/);
        if (h) { html += `<h4>${inline(h[1])}</h4>`; continue; }
        if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    if (list) html += '</ul>';
    return html;
}
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');

// ── 패널 ───────────────────────────────────────────────────────────────
let panel, controller = null, lastAnswer = '', submitting = false;
// 대화는 이 탭의 메모리에만 보관하고 계정 변경·새 대화 때 비운다.
let conversation = [], accountId, draftOwnerId;
function clearDraft() {
    for (const id of ['ai-prompt-input', 'ai-plan-wire', 'ai-plan-act']) if ($(id)) $(id).value = '';
    resizeQuestion();
}
async function signOut() {
    controller?.abort('signed-out'); conversation = []; lastAnswer = '';
    clearDraft(); conversationChanged();
    if (panel) { panel.hidden = true; $('aa-body').textContent = ''; $('aa-question').textContent = ''; }
    await logout();
}
function conversationChanged() {
    const fresh = $('ai-new-chat');
    if (fresh) fresh.hidden = !conversation.length;
    const hint = $('ai-composer-hint');
    if (hint) hint.textContent = conversation.length
        ? '막히면 설명·예시를 선택해 보세요 · 다른 주제는 새 대화'
        : 'AI와 한 단계씩 생각해요 · Enter 전송 · Shift+Enter 줄바꿈';
}
function resizeQuestion() {
    const input = $('ai-prompt-input');
    if (input) { input.style.height = 'auto'; input.style.height = Math.min(100, input.scrollHeight) + 'px'; }
}


function ensurePanel() {
    if (panel) return panel;
    const host = document.querySelector('.ai-prompt-container');
    panel = document.createElement('section');
    panel.id = 'ai-answer-panel';
    panel.className = 'ai-answer-panel';
    panel.setAttribute('aria-live', 'polite');
    panel.hidden = true;
    panel.innerHTML = `
      <div class="aa-head">
        <span class="material-symbols-rounded" aria-hidden="true">smart_toy</span>
        <b>시나브로 AI 탐구 코치</b>
        <span id="aa-status" class="aa-status"></span>
        <button type="button" id="aa-cancel" class="aa-btn" hidden>취소</button>
        <button type="button" id="aa-close" class="aa-x" aria-label="AI 답변 닫기" title="닫기"><span class="material-symbols-rounded">close</span></button>
      </div>
      <div id="aa-question" class="aa-question"></div>
      <div id="aa-body" class="aa-body"></div>`;
    host.prepend(panel);
    $('aa-close').onclick = () => { panel.hidden = true; };
    $('aa-cancel').onclick = () => controller?.abort();
    panel.addEventListener('click', e => {
        const b = e.target.closest('button[data-apply],button[data-insert],button[data-copy]');
        if (!b) return;
        const idx = b.dataset.apply ?? b.dataset.insert ?? b.dataset.copy;
        const code = panel.querySelector(`pre[data-code="${idx}"]`)?.textContent || '';
        if (b.dataset.apply !== undefined) {
            setCode(code);
            window.SinabroCognitive?.record('ai');
            import('./thinkfirst.js?v=sinabro52').then(m => m.markAICodeApplied());
            showToast('코드를 편집기에 반영했습니다. 되돌리려면 Ctrl+Z', 'success');
        } else if (b.dataset.insert !== undefined) {
            const cm = document.querySelector('.CodeMirror')?.CodeMirror;
            if (cm) { cm.replaceSelection(code + '\n', 'end', 'ai'); cm.focus(); window.SinabroCognitive?.record('ai'); import('./thinkfirst.js?v=sinabro52').then(m => m.markAICodeApplied()); showToast('커서 위치에 코드를 넣었습니다.', 'success'); }
        } else {
            navigator.clipboard?.writeText(code).then(() => showToast('복사했습니다.', 'success'), () => showToast('복사하지 못했습니다.', 'error'));
        }
    });
    return panel;
}

function status(text, busy) {
    $('aa-status').textContent = text;
    $('aa-status').classList.toggle('busy', !!busy);
    $('aa-cancel').hidden = !busy;
}

function showLoginPrompt(question) {
    ensurePanel(); panel.hidden = false;
    $('aa-question').textContent = question ? '질문: ' + question : '';
    status('', false);
    $('aa-body').innerHTML = `<div class="aa-login"><p>${esc(accountProblem())}</p>
      <button type="button" class="aa-btn primary" id="aa-login-btn"><span class="material-symbols-rounded">login</span>시나브로 AI 로그인</button>
      <p class="aa-muted">로그인 창에서 로그인하고 이 탭으로 돌아오면 자동으로 연결됩니다.</p></div>`;
    $('aa-login-btn').onclick = openLogin;
}

export async function ask(prompt, label, { history = conversation, context = '', help = $('ai-help-mode')?.value || 'auto' } = {}) {
    prompt = String(prompt || '').trim();
    if (!prompt) return { ok: false };
    if (controller || isAsking()) { showToast('앞 질문의 답변을 만드는 중입니다.', 'info'); return { ok: false }; }
    ensurePanel(); panel.hidden = false;
    $('aa-question').textContent = '질문: ' + (label || prompt);
    $('aa-question').title = label || prompt;
    $('aa-body').innerHTML = '<div class="aa-thinking"><span></span><span></span><span></span></div>';
    status('로그인 확인 중…', true);
    const active = new AbortController();
    controller = active;
    let owner = getAccount().user?.id;
    const started = Date.now();
    const sendBtn = $('ai-ask-btn-inline'); if (sendBtn) sendBtn.disabled = true;
    try {
        if (!isReady()) await refreshAccount({signal:active.signal});
        if (active.signal.aborted) throw new Error('질문을 취소했습니다.');
        if (!isReady()) { showLoginPrompt(label || prompt); return { ok: false }; }
        status('보내는 중…', true);
        owner = getAccount().user?.id;
        const answer = await askAI(prompt, {
            history, context, help, signal: active.signal,
            onProgress: ({ phase, answer }) => {
                if (active.signal.aborted) return;
                status(`${phase} · ${Math.round((Date.now() - started) / 1000)}초`, true);
                if (answer && answer.length > 20) $('aa-body').innerHTML = renderAnswer(answer, false);
            },
        });
        if (active.signal.aborted) throw new Error('질문을 취소했습니다.');
        if (owner !== getAccount().user?.id) return { ok: false };
        if (!answer.trim()) throw new Error('빈 답변이 도착했습니다. 질문은 남겨 두었으니 다시 보내 주세요.');
        lastAnswer = answer;
        conversation=[...history,{role:'user',content:prompt},{role:'assistant',content:answer}].slice(-6);
        conversationChanged();
        window.SinabroCognitive?.record('ai', { question: true });
        $('aa-body').innerHTML = renderAnswer(answer, true);
        const code = pythonFromAnswer(answer);
        status(`완료 · ${Math.round((Date.now() - started) / 1000)}초${code ? ' · 코드 1개' : ''}`, false);
        $('aa-body').scrollTop = 0;
        return { ok: true, answer };
    } catch (e) {
        if (active.signal.reason === 'signed-out' || active.signal.reason === 'account-changed') return { ok: false };
        if (owner && getAccount().user && owner !== getAccount().user.id) return { ok: false };
        status(active.signal.aborted ? '취소됨' : '전송 확인 필요', false);
        if (!active.signal.aborted && !isReady()) { showLoginPrompt(label || prompt); return { ok: false }; }
        $('aa-body').innerHTML = `<p class="aa-error">${esc(e.message)}</p><p class="aa-muted">${$('ai-prompt-input')?.value.trim() ? '작성한 질문은 입력 칸에 그대로 남아 있어요.' : '내용을 확인하고 다시 질문해 주세요.'}</p>`;
        return { ok: false };
    } finally {
        controller = null;
        if (sendBtn) sendBtn.disabled = false;
    }
}
export const getLastAnswer = () => lastAnswer;

// ── 헤더 계정 표시 ─────────────────────────────────────────────────────
function renderAccount(s) {
    const login = $('login-google-btn'), info = $('user-info'), name = $('user-name'), photo = $('user-photo');
    if (!login || !info) return;
    if (s.user) {
        login.style.display = 'none';
        info.classList.add('active');
        info.style.display = '';
        const label = s.user.name || s.user.email || '학생';
        name.textContent = s.user.role === 'pending' ? `${label} · 초대 코드 필요` : label;
        info.title = `시나브로 AI 계정: ${s.user.email || ''}`;
        const initial = (label.trim()[0] || '🙂').toUpperCase();
        photo.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><rect width='32' height='32' rx='16' fill='#D95F00'/><text x='16' y='21' font-size='15' text-anchor='middle' fill='white' font-family='sans-serif'>${esc(initial)}</text></svg>`)}`;
        photo.alt = '';
    } else {
        login.style.display = 'flex';
        info.classList.remove('active');
    }
}

// ── 프로젝트 모달 ──────────────────────────────────────────────────────
async function refreshProjects() {
    const list = $('project-list');
    if (!list) return;
    if (!isReady()) { list.innerHTML = `<div class="empty-state">${esc(accountProblem())} <button type="button" class="aa-btn primary" data-login>로그인</button></div>`; return; }
    list.innerHTML = '<div class="empty-state">불러오는 중…</div>';
    try {
        const items = await listProjects();
        if (!items.length) { list.innerHTML = '<div class="empty-state">저장된 프로젝트가 없습니다. 위에서 지금 코드를 저장해 보세요.</div>'; return; }
        list.innerHTML = items.map(p => `
          <div class="project-row">
            <span class="material-symbols-rounded" aria-hidden="true">description</span>
            <div class="project-meta"><b>${esc(p.name)}</b><small>${new Date(p.updated * 1000).toLocaleString()} · ${Math.max(1, Math.round(p.size / 1024))}KB</small></div>
            <button type="button" class="aa-btn" data-open="${esc(p.name)}">열기</button>
            <button type="button" class="aa-x" data-del="${esc(p.name)}" aria-label="${esc(p.name)} 삭제" title="삭제"><span class="material-symbols-rounded">delete</span></button>
          </div>`).join('');
    } catch (e) { list.innerHTML = `<div class="empty-state aa-error">${esc(e.message)}</div>`; }
}

async function saveCurrent() {
    if (!isReady()) { openProjects(); return; }
    const name = ($('project-name')?.value || 'main.py').trim() || 'main.py';
    try { await saveProject(name, getCode()); showToast(`'${name}' 저장했습니다.`, 'success'); if ($('profile-modal')?.classList.contains('active')) refreshProjects(); }
    catch (e) { showToast(e.message, 'error'); }
}

function openProjects() {
    $('profile-modal')?.classList.add('active');
    refreshProjects();
}

function setupProjects() {
    const modal = $('profile-modal');
    const body = modal?.querySelector('.modal-body');
    if (body) body.innerHTML = `
      <div class="proj-account" id="proj-account"></div>
      <div class="proj-save">
        <button type="button" class="aa-btn primary" id="proj-save-now"><span class="material-symbols-rounded">cloud_upload</span>지금 코드 저장</button>
        <span class="aa-muted">파일 이름은 편집기 위 이름 칸을 씁니다.</span>
      </div>
      <h3 class="proj-title">내 프로젝트 <small>시나브로 AI 계정에 저장</small></h3>
      <div id="project-list" class="project-list"></div>`;
    modal?.querySelector('.modal-header h2') && (modal.querySelector('.modal-header h2').innerHTML = '<span class="material-symbols-rounded">folder_open</span> 내 프로젝트');
    $('close-profile-modal')?.addEventListener('click', () => modal.classList.remove('active'));
    modal?.addEventListener('click', async e => {
        if (e.target === modal) return modal.classList.remove('active');
        const t = e.target.closest('button');
        if (!t) return;
        if (t.id === 'proj-save-now') return saveCurrent();
        if (t.hasAttribute('data-login')) return openLogin();
        if (t.id === 'proj-logout') { await signOut(); showToast('로그아웃했습니다.', 'info'); return refreshProjects(); }
        if (t.dataset.open) {
            try {
                const p = await loadProject(t.dataset.open);
                setCode(p.code); $('project-name').value = p.name;
                modal.classList.remove('active'); showToast(`'${p.name}' 불러왔습니다.`, 'success');
            } catch (err) { showToast(err.message, 'error'); }
        }
        if (t.dataset.del && confirm(`'${t.dataset.del}' 프로젝트를 삭제할까요?`)) {
            try { await deleteProject(t.dataset.del); refreshProjects(); } catch (err) { showToast(err.message, 'error'); }
        }
    });
    $('save-cloud-btn')?.addEventListener('click', saveCurrent);
    $('load-cloud-btn')?.addEventListener('click', openProjects);
    $('view-history-btn')?.addEventListener('click', openProjects);
    $('user-info')?.addEventListener('click', e => { if (!e.target.closest('#logout-btn')) openProjects(); });
}

function renderProjectAccount(s) {
    const box = $('proj-account');
    if (!box) return;
    box.innerHTML = s.user
        ? `<span class="material-symbols-rounded">verified_user</span><div><b>${esc(s.user.name || s.user.email)}</b><small>${esc(s.user.email || '')} · 시나브로 AI 계정</small></div>
           <a class="aa-btn" href="${SCHOOL}/account.html" target="_blank" rel="noopener">계정·사용량</a><button type="button" class="aa-btn" id="proj-logout">로그아웃</button>
           <details class="proj-withdraw"><summary>회원 탈퇴</summary>
             <p>Pico는 <b>시나브로 AI 계정</b>을 함께 씁니다. 탈퇴는 아래 단추로 여는 시나브로 AI 계정 화면의 [회원 탈퇴] 칸에서 합니다(로그인돼 있으면 그 칸으로 바로 가요). 탈퇴하면 시나브로 AI에 저장한 Pico 프로젝트·도전 과제 제출·공유·센서 장기 기록이 함께 지워지고 되살릴 수 없어요. 내 Google 드라이브 파일과 이 브라우저에 남은 코드는 그대로이니 필요하면 직접 지워 주세요.</p>
             <a class="aa-btn aa-danger" id="proj-withdraw" href="${SCHOOL}/account.html#withdraw" target="_blank" rel="noopener" aria-label="회원 탈퇴: 시나브로 AI 계정 화면 열기 (새 탭)">시나브로 AI 계정 화면에서 탈퇴하기</a></details>`
        : `<span class="material-symbols-rounded">account_circle</span><div><b>로그인되어 있지 않습니다</b><small>시나브로 AI와 같은 계정을 씁니다.</small></div>
           <button type="button" class="aa-btn primary" data-login>시나브로 AI 로그인</button>`;
}

// ── 초기화 ─────────────────────────────────────────────────────────────
export function initAssistant() {
    // 헤더 로그인/로그아웃
    const login = $('login-google-btn');
    if (login) {
        login.innerHTML = '<span class="material-symbols-rounded">account_circle</span><span class="auth-label">로그인</span>';
        login.title = '시나브로 AI 계정으로 로그인'; login.setAttribute('aria-label', '시나브로 AI 계정으로 로그인');
        login.addEventListener('click', openLogin);
    }
    const out = $('logout-btn');
    if (out) { out.textContent = '로그아웃'; out.addEventListener('click', async e => { e.stopPropagation(); await signOut(); showToast('로그아웃했습니다.', 'info'); }); }
    setupProjects();
    onAccount(s => {
        const next = s.user?.id || null;
        if (accountId !== undefined && accountId !== next) {
            if (next && draftOwnerId && draftOwnerId !== next) controller?.abort('account-changed');
            conversation = []; lastAnswer = '';
            if (panel) { panel.hidden = true; $('aa-body').textContent = ''; $('aa-question').textContent = ''; }
            // 세션 만료 때는 초안을 보존하고, 다른 계정으로 바뀌면 지운다.
            if (next && draftOwnerId && draftOwnerId !== next) clearDraft();
            conversationChanged(); resizeQuestion();
        }
        accountId = next;
        if (next) draftOwnerId = next;
        window.SinabroCognitive?.setUser(s.user?.id || null); renderAccount(s); renderProjectAccount(s); if ($('profile-modal')?.classList.contains('active')) refreshProjects(); });
    initAccount();

    // 전송은 한 번만. 계획은 선택 사항이며 질문의 의도를 코드 생성으로 바꾸지 않는다.
    const input = $('ai-prompt-input'), send = $('ai-ask-btn-inline');
    const plan = $('ai-plan-fields'), toggle = $('ai-plan-toggle');
    const closePlan = () => { if (plan) plan.hidden = true; toggle?.setAttribute('aria-expanded', 'false'); };
    toggle?.addEventListener('click', () => {
        plan.hidden = !plan.hidden; toggle.setAttribute('aria-expanded', String(!plan.hidden));
        if (!plan.hidden) { if (panel) panel.hidden = true; $('ai-plan-wire')?.focus(); }
    });
    $('ai-plan-done')?.addEventListener('click', () => { closePlan(); input?.focus(); });
    $('ai-new-chat')?.addEventListener('click', () => {
        if (submitting || controller || isAsking()) { showToast('답변을 기다리거나 취소한 뒤 새 대화를 시작해 주세요.', 'info'); return; }
        conversation = []; lastAnswer = ''; if (panel) panel.hidden = true;
        for (const id of ['ai-plan-wire', 'ai-plan-act']) if ($(id)) $(id).value = '';
        closePlan(); conversationChanged(); input?.focus();
    });
    if (input && send) {
        send.setAttribute('aria-label', 'AI에게 질문 보내기');
        input.addEventListener('input', resizeQuestion);
        send.addEventListener('click', async () => {
            const draft = input.value, q = draft.trim();
            if (!q || submitting || controller || isAsking()) return;
            submitting = true;
            const wire = $('ai-plan-wire')?.value.trim() || '', act = $('ai-plan-act')?.value.trim() || '';
            const prompt = q + (wire || act ? `\n\n[내가 적은 계획]\n연결: ${wire || '(미작성)'}\n동작: ${act || '(미작성)'}` : '');
            closePlan();
            try {
                const result = await ask(prompt, q, {
                    history: conversation,
                    context: $('ai-include-code')?.checked ? (window.picoProject?.context() ?? getCode()) : '',
                });
                if (result?.ok) {
                    if (wire || act) window.SinabroCognitive?.record('self');
                    // 기다리는 동안 새로 쓴 질문은 지우지 않는다.
                    if (input.value === draft) input.value = '';
                    if ($('ai-plan-wire')?.value.trim() === wire) $('ai-plan-wire').value = '';
                    if ($('ai-plan-act')?.value.trim() === act) $('ai-plan-act').value = '';
                    resizeQuestion(); conversationChanged();
                }
            } finally { submitting = false; }
        });
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
                e.preventDefault(); if (!e.repeat) send.click();
            }
        });
    }
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && panel && !panel.hidden && !isAsking()) panel.hidden = true; });
}
