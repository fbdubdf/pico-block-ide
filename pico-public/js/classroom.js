// 도전 과제(가상 피코 자동 확인) · 선생님께 제출 · 공유 링크/QR (2026-10-19)
import { api, isReady, openLogin, getAccount, SCHOOL } from './school.js?v=sinabro52';
import { JUDGE_URL } from './config.js';
import { getCode, setCode } from './editor.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function modal(id, title, icon) {
    let m = $(id);
    if (!m) {
        m = document.createElement('div'); m.id = id; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="modal-content class-modal"><div class="modal-header"><h2><span class="material-symbols-rounded">${icon}</span> ${title}</h2>
            <button type="button" class="close-btn" id="close-${id}" aria-label="닫기">&times;</button></div><div class="modal-body" id="${id}-body"></div></div>`;
        document.body.append(m);
        $('close-' + id).onclick = () => m.classList.remove('active');
        m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
    }
    m.classList.add('active'); return $(id + '-body');
}
function needLogin(body) {
    if (isReady()) return false;
    body.innerHTML = `<p>시나브로 AI 계정으로 로그인해야 쓸 수 있어요.</p><button type="button" class="aa-btn primary" id="cls-login">로그인</button>`;
    $('cls-login').onclick = openLogin; return true;
}

// ── 도전 과제 ──
// 같은 생각(반복·조건·누적·구간·elif 순서)을 시나브로 저지 파이썬 문제로 연습하기 (2026-10-29 sinabro41)
// 슬러그는 judge-server/problems/tut_02·tut_03.json에서 확인함. 저지 쪽 app.js PICO_FOR와 같은 대응표.
const JUDGE = JUDGE_URL;
const JUDGE_PRACTICE = {
    'blink': [['tut-print-1-to-n', '1부터 N까지 출력'], ['tut-countdown', '카운트다운']],
    'button-led': [['tut-compare-gt', '더 큰 수 찾기'], ['tut-pass-fail', '합격 판정']],
    'counter': [['tut-sum-1-to-n', '1부터 N까지 합'], ['tut-count-while', '0이 나올 때까지']],
    'pot-percent': [['tut-in-range', '범위 안에 있는지'], ['tut-bmi-category', '구간 분류']],
    'traffic': [['tut-grade', '학점 매기기'], ['tut-sign', '양수 음수 0 판별']],
};
function judgeLinks(id) {
    const list = JUDGE_PRACTICE[id]; if (!list || !JUDGE) return '';
    return `<p class="chal-judge aa-muted">📝 저지에서 연습하기: ${list.map(([slug, title]) =>
        `<a href="${JUDGE}${encodeURIComponent(slug)}" target="_blank" rel="noopener" aria-label="${esc(title)} (시나브로 저지, 새 탭)">${esc(title)}</a>`).join(' · ')}</p>`;
}
async function openChallenges() {
    const body = modal('challenge-modal', '도전 과제', 'flag');
    if (needLogin(body)) return;
    body.innerHTML = '<p class="aa-muted">불러오는 중…</p>';
    let data; try { data = await api('/api/pico/challenges'); } catch (e) { body.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    body.innerHTML = `<p class="aa-muted">편집기에 코드를 쓰고 <b>채점하기</b>를 누르면, 서버의 가상 피코가 버튼을 누르거나 가변저항을 돌려 보며 확인해요. 틀리면 무엇이 달랐는지만 알려 줘요.</p>
      <div class="chal-list">${data.challenges.map(c => {
        const me = c.me, st = me?.passed_at ? '✅ 통과' : me ? `🔁 ${me.best}/${me.total} · ${me.attempts}번 시도` : '아직 안 함';
        return `<article class="chal" data-id="${esc(c.id)}"><div class="chal-head"><b>${esc(c.title)}</b><span class="chal-lv">${esc(c.level)}</span><span class="chal-st">${esc(st)}</span></div>
          <p>${esc(c.task)}</p><p class="aa-muted">🔌 ${esc(c.wiring)}</p>${judgeLinks(c.id)}
          <div class="think-row"><button type="button" class="aa-btn primary" data-check="${esc(c.id)}">지금 코드로 채점하기</button></div><div class="chal-result" id="chal-r-${esc(c.id)}"></div></article>`; }).join('')}</div>
      ${data.teacher ? '<button type="button" class="aa-btn" id="chal-progress-btn">📊 반 진도 보기 (선생님)</button><div id="chal-progress"></div>' : ''}`;
    body.querySelectorAll('[data-check]').forEach(b => b.onclick = async () => {
        const id = b.dataset.check, out = $('chal-r-' + id); b.disabled = true; out.innerHTML = '<p class="aa-muted">가상 피코에서 돌려 보는 중…</p>';
        try {
            const r = await api(`/api/pico/challenges/${id}/check`, { method: 'POST', body: JSON.stringify({ code: getCode() }) });
            window.SinabroCognitive?.record('self');
            out.innerHTML = `<p class="chal-score ${r.passed ? 'ok' : 'no'}">${r.passed ? '🎉 통과!' : '조금만 더!'} (${esc(r.score)})</p><ul class="chal-checks">${r.checks.map(c => `<li class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✔' : '✘'} ${esc(c.name)}${c.hint ? `<div class="chal-hint">💡 ${esc(c.hint)}</div>` : ''}</li>`).join('')}</ul>`
                + (r.stdout ? `<details><summary>가상 피코 콘솔</summary><pre>${esc(r.stdout)}</pre></details>` : '');
            const st = b.closest('.chal').querySelector('.chal-st'); if (r.passed) st.textContent = '✅ 통과';
        } catch (e) { out.innerHTML = `<p>${esc(e.message)}</p>`; } finally { b.disabled = false; }
    });
    $('chal-progress-btn')?.addEventListener('click', async () => {
        const box = $('chal-progress'); box.innerHTML = '<p class="aa-muted">불러오는 중…</p>';
        try { const p = await api('/api/pico/challenges/progress');
            box.innerHTML = `<p>통과한 학생 수: ${p.challenges.map(c => `${esc(c.title)} <b>${p.summary[c.id]}</b>`).join(' · ')}</p>
              <div class="chal-table"><table><thead><tr><th>학생</th>${p.challenges.map(c => `<th>${esc(c.title.slice(0, 2))}</th>`).join('')}<th>통과</th></tr></thead><tbody>
              ${p.rows.map(r => `<tr><td>${esc(r.who)}</td>${p.challenges.map(c => { const x = r.results[c.id]; return `<td>${x ? (x.passed ? '✅' : `${x.best}/${x.total}`) : '·'}</td>`; }).join('')}<td>${r.done}</td></tr>`).join('') || '<tr><td colspan="9">아직 기록이 없어요.</td></tr>'}</tbody></table></div>`;
        } catch (e) { box.innerHTML = `<p>${esc(e.message)}</p>`; }
    });
}

// ── 제출 · 공유 ──
// QR: 이름난 공개 라이브러리(qrcode-generator 1.4.4, MIT)를 필요할 때만, 무결성(SRI) 확인 후 불러온다.
function loadQR() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
        s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k'; s.crossOrigin = 'anonymous';
        s.onload = () => ok(window.qrcode); s.onerror = () => no(new Error('QR 그리기 도구를 불러오지 못했어요.')); document.head.append(s); });
}
export async function qrBlock(text) {
    let svg = '';
    try { const q = (await loadQR())(0, 'M'); q.addData(text); q.make(); svg = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch { /* 주소만 보여 준다 */ }
    return `<div class="share-qr" role="img" aria-label="공유 주소 QR 코드">${svg}</div><div class="share-url" tabindex="0">${esc(text)}</div>`;
}
async function openShare() {
    const body = modal('share-modal', '제출 · 공유', 'ios_share');
    if (needLogin(body)) return;
    const name = $('project-name')?.value || 'main.py';
    body.innerHTML = `<section class="share-sec"><h3>📤 선생님께 제출</h3>
        <label>무엇을 만들었나요? (선택)<input id="sub-note" maxlength="600" placeholder="예: 버튼으로 켜는 LED 신호등"></label>
        <label>배운 점이나 어려웠던 점 (필수)<textarea id="sub-refl" rows="2" maxlength="600" placeholder="예: 풀업 버튼은 누르면 0이 된다는 걸 알았다"></textarea></label>
        <button type="button" class="aa-btn primary" id="sub-go">'${esc(name)}' 제출하기</button><p id="sub-msg" class="aa-muted" role="status"></p>
        <div id="sub-list"></div></section>
      <section class="share-sec"><h3>🔗 친구에게 공유</h3><p class="aa-muted">읽기 전용 링크를 만들어요. 받은 사람은 코드를 자기 편집기에 불러와 고쳐 볼 수 있어요. 30일 뒤 사라져요.</p>
        <button type="button" class="aa-btn" id="share-go">공유 링크 만들기</button><div id="share-out"></div></section>`;
    $('sub-go').onclick = async () => {
        const refl = $('sub-refl').value.trim(); if (refl.length < 5) { $('sub-msg').textContent = '배운 점을 한 문장 이상 써 주세요.'; $('sub-refl').focus(); return; }
        try { await api('/api/pico/submissions', { method: 'POST', body: JSON.stringify({ name, code: getCode(), note: $('sub-note').value, reflection: refl }) });
            $('sub-msg').textContent = '✅ 제출했어요.'; window.SinabroCognitive?.record('self'); list(); } catch (e) { $('sub-msg').textContent = e.message; }
    };
    $('share-go').onclick = async () => {
        try { const r = await api('/api/pico/share', { method: 'POST', body: JSON.stringify({ name, code: getCode() }) });
            $('share-out').innerHTML = (await qrBlock(r.url)) + `<div class="think-row"><button type="button" class="aa-btn" id="share-copy">📋 링크 복사</button></div>`;
            $('share-copy').onclick = () => navigator.clipboard?.writeText(r.url).then(() => showToast('링크를 복사했어요.', 'success'), () => showToast('직접 선택해 복사하세요.', 'info'));
        } catch (e) { $('share-out').textContent = e.message; }
    };
    async function list() {
        try { const s = await api('/api/pico/submissions'); const box = $('sub-list'); if (!box) return;
            box.innerHTML = s.teacher ? `<h4>받은 제출 (선생님)</h4>${s.items.map(x => `<details class="sub-item"><summary>${esc(x.who)} · ${esc(x.name)} · ${new Date(x.created * 1000).toLocaleString('ko-KR')}</summary>
                <p><b>만든 것</b> ${esc(x.note)}</p><p><b>배운 점</b> ${esc(x.reflection)}</p><pre>${esc(x.code)}</pre><button type="button" class="aa-btn" data-load="${esc(x.id)}">편집기로 불러오기</button></details>`).join('') || '<p class="aa-muted">아직 없어요.</p>'}`
                : s.items.length ? `<h4>내가 낸 것</h4><ul>${s.items.map(x => `<li>${esc(x.name)} · ${new Date(x.created * 1000).toLocaleString('ko-KR')}</li>`).join('')}</ul>` : '';
            if (s.teacher) box.querySelectorAll('[data-load]').forEach(b => b.onclick = () => { const it = s.items.find(x => x.id === b.dataset.load); if (it && confirm('지금 편집기 코드를 이 제출물로 바꿀까요?')) { setCode(it.code); showToast('제출물을 불러왔어요.', 'success'); } });
        } catch { /* 목록 실패는 조용히 */ }
    }
    list();
}

async function loadSharedFromURL() {
    const sid = new URLSearchParams(location.search).get('share'); if (!sid || !/^[A-Za-z0-9_-]{8,40}$/.test(sid)) return;
    try {
        if (!SCHOOL) return;
        const r = await fetch(SCHOOL + '/api/pico/share/' + sid, { mode: 'cors', cache: 'no-store' });
        const d = await r.json(); if (!r.ok) throw new Error(d.detail || '공유 코드를 불러오지 못했어요.');
        const cur = getCode().trim();
        if (!cur || cur.startsWith('from machine import Pin\nimport utime') || confirm(`친구가 공유한 '${d.name}'을 편집기에 불러올까요? (지금 코드는 바뀝니다)`)) { setCode(d.code); showToast(`공유된 '${d.name}'을 불러왔어요. 고쳐 보고 내 이름으로 저장하세요.`, 'success'); }
        history.replaceState(null, '', location.pathname);
    } catch (e) { showToast(e.message, 'error'); }
}

export function initClassroom() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (host && !$('challenge-btn')) {
        const mk = (id, icon, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'icon-btn-small'; b.title = title; b.setAttribute('aria-label', title);
            b.innerHTML = `<span class="material-symbols-rounded">${icon}</span>`; b.onclick = fn; host.append(b); };
        mk('challenge-btn', 'flag', '도전 과제 (가상 피코 자동 확인)', openChallenges);
        mk('share-btn', 'ios_share', '선생님께 제출 · 친구에게 공유', openShare);
    }
    setTimeout(loadSharedFromURL, 800);
}
