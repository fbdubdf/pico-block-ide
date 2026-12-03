// 실시간 수업(여러 기기) (2026-10-20)
// 선생님: 방 만들기 → 큰 코드·링크·QR → 학생 판(반응·Run 횟수·코드 보기), 코드 보내기, 투표
// 학생: 코드나 ?class= 링크로 들어오기 → 아래 수업 막대(반응 4개, 내 코드 보내기, 투표), 선생님 코드 알림
import { api, isReady, openLogin } from './school.js?v=sinabro52';
import { getCode, setCode } from './editor.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'pico-class';
const REACT = [['ok', '👍', '이해했어요'], ['q', '✋', '질문 있어요'], ['done', '🎉', '됐어요'], ['stuck', '😵', '막혔어요']];
let room = null, timer = null, lastVer = 0, teacher = false, reactAt = 0;
const ago = t => { const s = Date.now() / 1000 - t; return s < 60 ? '방금' : s < 3600 ? Math.round(s / 60) + '분 전' : ''; };

function modal() {
    let m = $('class-modal');
    if (!m) {
        m = document.createElement('div'); m.id = 'class-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="modal-content class-modal live-modal"><div class="modal-header"><h2><span class="material-symbols-rounded">groups</span> 실시간 수업</h2>
          <button type="button" class="close-btn" id="close-class-modal" aria-label="닫기">&times;</button></div><div class="modal-body" id="class-body"></div></div>`;
        document.body.append(m);
        $('close-class-modal').onclick = () => m.classList.remove('active');
        m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
    }
    m.classList.add('active'); return $('class-body');
}

async function openClass() {
    const body = modal();
    if (!isReady()) { body.innerHTML = `<p>시나브로 AI 계정으로 로그인해야 수업에 들어올 수 있어요.</p><button type="button" class="aa-btn primary" id="lc-login">로그인</button>`; $('lc-login').onclick = openLogin; return; }
    if (room) return teacher ? renderTeacher() : renderStudentPanel();
    body.innerHTML = `<section class="share-sec"><h3>🙋 학생: 수업 들어가기</h3><p class="aa-muted">선생님 화면의 6자리 코드를 넣으세요.</p>
        <div class="think-row"><input id="lc-code" maxlength="6" placeholder="예: K7P2QX" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:.2em;font-weight:800;width:160px">
        <button type="button" class="aa-btn primary" id="lc-join">들어가기</button></div><p id="lc-msg" class="aa-muted" role="status"></p></section>
      <section class="share-sec"><h3>🧑‍🏫 선생님: 수업 방 열기</h3><p class="aa-muted">선생님(관리자) 계정만 열 수 있어요. 학생 기기 화면을 한눈에 보고, 코드를 한 번에 보내고, 투표를 열 수 있어요.</p>
        <div class="think-row"><input id="lc-title" maxlength="60" placeholder="수업 이름 (예: 3반 버튼과 LED)"><button type="button" class="aa-btn" id="lc-new">방 열기</button></div></section>`;
    $('lc-code').focus();
    $('lc-join').onclick = () => join($('lc-code').value.trim().toUpperCase());
    $('lc-code').onkeydown = e => { if (e.key === 'Enter') $('lc-join').click(); };
    $('lc-new').onclick = async () => {
        try { const r = await api('/api/pico/class', { method: 'POST', body: JSON.stringify({ title: $('lc-title').value }) }); start(r.code, true); }
        catch (e) { $('lc-msg').textContent = e.message; showToast(e.message, 'error'); }
    };
}

async function join(code) {
    if (!/^[A-Z0-9]{6}$/.test(code)) { const m = $('lc-msg'); if (m) m.textContent = '6자리 코드를 확인하세요.'; return; }
    try { const r = await api(`/api/pico/class/${code}/join`, { method: 'POST', body: '{}' }); start(code, r.teacher); showToast(r.teacher ? '내 수업 방으로 돌아왔어요.' : `'${r.title}' 수업에 들어왔어요.`, 'success'); }
    catch (e) { const m = $('lc-msg'); if (m) m.textContent = e.message; else showToast(e.message, 'error'); }
}

function start(code, isTeacher) {
    room = code; teacher = !!isTeacher; lastVer = 0; sessionStorage.setItem(KEY, JSON.stringify({ code, teacher }));
    document.body.classList.toggle('in-class', true);
    renderBar(); tick(); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) tick(); }, 3000);
    if (teacher) renderTeacher(); else $('class-modal')?.classList.remove('active');
}
function leave(msg) {
    clearInterval(timer); room = null; sessionStorage.removeItem(KEY); document.body.classList.remove('in-class');
    $('class-bar')?.remove(); $('class-modal')?.classList.remove('active'); if (msg) showToast(msg, 'info');
}

// ── 학생 아래 막대 ──
function renderBar() {
    $('class-bar')?.remove();
    const b = document.createElement('div'); b.id = 'class-bar'; b.className = 'class-bar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', '실시간 수업');
    b.innerHTML = teacher
        ? `<b>🧑‍🏫 수업 ${esc(room)}</b><span id="cb-sum" class="cb-sum"></span><button type="button" class="aa-btn" id="cb-open">학생 판 열기</button>`
        : `<b>🏫 ${esc(room)}</b><span id="cb-title" class="cb-title"></span><div class="cb-react" role="group" aria-label="내 반응">${REACT.map(([k, e, t]) => `<button type="button" class="cb-r" data-r="${k}" aria-pressed="false" title="${t}">${e}<span>${t}</span></button>`).join('')}</div>
           <button type="button" class="aa-btn" id="cb-send" title="지금 편집기 코드를 선생님께">📤 내 코드 보내기</button><button type="button" class="aa-btn" id="cb-leave" title="수업 나가기">나가기</button><div id="cb-poll" class="cb-poll" hidden></div>`;
    document.body.append(b);
    if (teacher) { $('cb-open').onclick = () => { modal(); renderTeacher(); }; return; }
    b.querySelectorAll('[data-r]').forEach(x => x.onclick = async () => {
        const on = x.getAttribute('aria-pressed') === 'true'; reactAt = Date.now(); paintReact(on ? null : x.dataset.r);
        try { await api(`/api/pico/class/${room}/react`, { method: 'POST', body: JSON.stringify({ kind: on ? null : x.dataset.r }) });
            paintReact(on ? null : x.dataset.r); } catch (e) { handle(e); }
    });
    $('cb-send').onclick = async () => { try { await api(`/api/pico/class/${room}/share`, { method: 'POST', body: JSON.stringify({ code: getCode() }) }); showToast('선생님께 코드를 보냈어요.', 'success'); } catch (e) { handle(e); } };
    $('cb-leave').onclick = () => { if (confirm('수업에서 나갈까요?')) leave('수업에서 나왔어요.'); };
}
function paintReact(k) { document.querySelectorAll('#class-bar [data-r]').forEach(y => y.setAttribute('aria-pressed', String(y.dataset.r === k))); }
function handle(e) { if (/없거나 끝났|먼저 수업/.test(e.message)) leave('수업이 끝났어요.'); else showToast(e.message, 'error'); }

async function tick() {
    if (!room) return;
    let s; try { s = await api(`/api/pico/class/${room}`); } catch (e) { return handle(e); }
    if (teacher) { const sm = $('cb-sum'); if (sm) sm.textContent = `학생 ${s.count}명 · ✋${s.summary.q} · 😵${s.summary.stuck} · 🎉${s.summary.done}`; if ($('class-modal')?.classList.contains('active')) paintBoard(s); return; }
    $('cb-title').textContent = s.title;
    if (Date.now() - reactAt > 5000) paintReact(s.me?.reaction || null);   // 방금 누른 것은 늦게 온 예전 상태로 덮지 않는다
    if (s.push && s.push.ver > lastVer) {
        const first = lastVer === 0; lastVer = s.push.ver;
        if (!first || Date.now() / 1000 - s.push.at < 600) notifyPush(s.push);
    }
    const pb = $('cb-poll'), p = s.poll;
    if (!p) { pb.hidden = true; return; }
    pb.hidden = false;
    const total = (p.counts || []).reduce((a, b) => a + b, 0) || 1;
    pb.innerHTML = `<b>🗳️ ${esc(p.q)}</b>${p.options.map((o, i) => `<button type="button" class="cb-opt" data-v="${i}" aria-pressed="${s.me.vote === i}" ${p.open ? '' : 'disabled'}>${esc(o)}${p.counts ? ` <small>${Math.round(p.counts[i] / total * 100)}%</small>` : ''}</button>`).join('')}${p.open ? '' : '<small>투표 끝</small>'}`;
    pb.querySelectorAll('[data-v]').forEach(x => x.onclick = async () => { pb.querySelectorAll('[data-v]').forEach(y => y.setAttribute('aria-pressed', String(y === x))); try { await api(`/api/pico/class/${room}/vote`, { method: 'POST', body: JSON.stringify({ choice: +x.dataset.v }) }); tick(); } catch (e) { handle(e); } });
}
function notifyPush(p) {
    let n = $('cb-push'); n?.remove(); n = document.createElement('div'); n.id = 'cb-push'; n.className = 'cb-push'; n.setAttribute('role', 'alert');
    n.innerHTML = `<b>📩 선생님:</b> ${esc(p.msg || '코드를 보냈어요.')} ${p.code ? '<button type="button" class="aa-btn primary" id="cbp-load">편집기에 불러오기</button>' : ''}<button type="button" class="aa-btn" id="cbp-x">닫기</button>`;
    document.body.append(n);
    $('cbp-x').onclick = () => n.remove();
    if (p.code) $('cbp-load').onclick = () => { const cur = getCode().trim(); if (cur && cur !== p.code.trim() && !confirm('지금 편집기 코드를 선생님 코드로 바꿀까요? (되돌리려면 Ctrl+Z)')) return; setCode(p.code); n.remove(); showToast('선생님 코드를 불러왔어요.', 'success'); };
}
function renderStudentPanel() { const body = modal(); body.innerHTML = `<p>지금 <b>${esc(room)}</b> 수업에 들어와 있어요. 화면 아래 막대에서 반응을 보내고, 코드를 선생님께 보낼 수 있어요.</p><button type="button" class="aa-btn" id="lc-leave2">수업 나가기</button>`; $('lc-leave2').onclick = () => leave('수업에서 나왔어요.'); }

// ── 선생님 학생 판 ──
async function renderTeacher() {
    const body = modal(); const url = `${location.origin}/?class=${room}`;
    body.innerHTML = `<div class="lc-head"><div><div class="aa-muted">학생 기기에서 ${esc(location.host)} → 👥 수업 → 코드 입력</div><div class="lc-code">${esc(room)}</div><div class="share-url">${esc(url)}</div></div><div id="lc-qr" class="share-qr"></div></div>
      <div class="think-row"><button type="button" class="aa-btn primary" id="lc-push">📤 내 편집기 코드를 모두에게 보내기</button><input id="lc-msg2" maxlength="200" placeholder="함께 보낼 말 (선택)" style="flex:1;min-width:160px"><button type="button" class="aa-btn" id="lc-say">말만 보내기</button></div>
      <details class="lc-poll"><summary><b>🗳️ 빠른 투표</b></summary><div class="think-row"><input id="lc-pq" maxlength="200" placeholder="질문 (예: LED가 켜졌나요?)" style="flex:1"><input id="lc-po" maxlength="200" placeholder="보기를 쉼표로 (네, 아니요)" style="flex:1"><button type="button" class="aa-btn" id="lc-pgo">투표 열기</button><button type="button" class="aa-btn" id="lc-pclose">투표 닫기</button></div></details>
      <div id="lc-summary" class="lc-summary"></div><div id="lc-board" class="lc-board" aria-live="polite"></div><div id="lc-view"></div>
      <div class="think-row" style="margin-top:12px"><button type="button" class="aa-btn" id="lc-end">수업 끝내기</button><span class="aa-muted">3초마다 새로 고쳐요. 방은 끝내거나 3시간 동안 쓰지 않으면 사라져요.</span></div>`;
    import('./classroom.js?v=sinabro52').then(m => m.qrBlock?.(url)).then(h => { if (h && $('lc-qr')) $('lc-qr').innerHTML = h.replace(/<div class="share-url"[\s\S]*$/, ''); }).catch(() => {});
    const send = async (code) => { try { const r = await api(`/api/pico/class/${room}/push`, { method: 'POST', body: JSON.stringify({ code, msg: $('lc-msg2').value }) }); showToast(`학생들에게 보냈어요 (${r.ver}번째).`, 'success'); } catch (e) { showToast(e.message, 'error'); } };
    $('lc-push').onclick = () => send(getCode()); $('lc-say').onclick = () => { if (!$('lc-msg2').value.trim()) return $('lc-msg2').focus(); send(null); };
    $('lc-pgo').onclick = async () => { try { await api(`/api/pico/class/${room}/poll`, { method: 'POST', body: JSON.stringify({ q: $('lc-pq').value, options: $('lc-po').value.split(',') }) }); showToast('투표를 열었어요.', 'success'); tick(); } catch (e) { showToast(e.message, 'error'); } };
    $('lc-pclose').onclick = async () => { await api(`/api/pico/class/${room}/poll`, { method: 'POST', body: JSON.stringify({ close: true }) }); tick(); };
    $('lc-end').onclick = async () => { if (!confirm('수업을 끝낼까요? 학생 화면의 수업 막대도 사라져요.')) return; await api(`/api/pico/class/${room}/end`, { method: 'POST', body: '{}' }).catch(() => {}); leave('수업을 끝냈어요.'); };
    tick();
}
function paintBoard(s) {
    const em = Object.fromEntries(REACT.map(([k, e, t]) => [k, e + ' ' + t]));
    $('lc-summary').innerHTML = `학생 <b>${s.count}</b>명 · ${REACT.map(([k, e]) => `${e} <b>${s.summary[k]}</b>`).join(' · ')}` + (s.poll ? ` · 🗳️ ${esc(s.poll.q)}: ${s.poll.options.map((o, i) => `${esc(o)} <b>${s.poll.counts?.[i] ?? 0}</b>`).join(' / ')}${s.poll.open ? '' : ' (닫힘)'}` : '');
    $('lc-board').innerHTML = s.students.length ? s.students.map(x => `<div class="lc-st ${x.reaction ? 'r-' + x.reaction : ''} ${x.online ? '' : 'off'}">
        <b>${esc(x.name)}</b><span>${x.reaction ? esc(em[x.reaction]) : (x.online ? '접속 중' : '떠남')}</span><small>Run ${x.runs} · ${x.has_code ? '코드 ' + ago(x.code_at) : '코드 없음'}${x.vote !== null && x.vote !== undefined ? ' · 투표함' : ''}</small>
        ${x.has_code ? `<button type="button" class="aa-btn" data-sid="${esc(x.id)}">코드 보기</button>` : ''}</div>`).join('') : '<p class="aa-muted">아직 들어온 학생이 없어요. 위 코드를 칠판에 보여 주세요.</p>';
    $('lc-board').querySelectorAll('[data-sid]').forEach(b => b.onclick = async () => {
        const r = await api(`/api/pico/class/${room}/student/${b.dataset.sid}`);
        $('lc-view').innerHTML = `<div class="share-sec"><h3>${esc(r.name)}의 코드</h3><pre class="lc-pre">${esc(r.code)}</pre><div class="think-row"><button type="button" class="aa-btn" id="lc-take">편집기로 가져오기(화면에 띄워 함께 보기)</button></div></div>`;
        $('lc-take').onclick = () => { if (confirm('지금 편집기 코드를 이 학생 코드로 바꿀까요?')) { setCode(r.code); showToast(`${r.name}의 코드를 열었어요.`, 'success'); } };
    });
}

export function initLiveClass() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (host && !$('class-btn')) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'class-btn'; b.className = 'icon-btn-small'; b.title = '실시간 수업 (여러 기기)'; b.setAttribute('aria-label', '실시간 수업');
        b.innerHTML = '<span class="material-symbols-rounded">groups</span>'; b.onclick = openClass; host.append(b);
    }
    // 학생이 Run 하면 선생님 판의 Run 횟수가 오른다
    document.getElementById('sim-run-btn')?.addEventListener('click', () => { if (room && !teacher) api(`/api/pico/class/${room}/share`, { method: 'POST', body: JSON.stringify({ ran: true }) }).catch(() => {}); });
    const q = new URLSearchParams(location.search).get('class');
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    const go = code => { const t = setInterval(() => { if (isReady()) { clearInterval(t); join(code); } }, 500); setTimeout(() => clearInterval(t), 20000);
        setTimeout(() => { if (!room && !isReady()) { modal(); openClass(); } }, 3000); };
    if (q && /^[A-Za-z0-9]{6}$/.test(q)) { history.replaceState(null, '', location.pathname); go(q.toUpperCase()); }
    else if (saved?.code) go(saved.code);
}
