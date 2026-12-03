// project-record.js — 모둠 프로젝트 기록장 한 페이지 (2026-10-27)
// 아이디어 · 모둠원 · 사용 부품(코드에서 자동) · 배선 사진 · 시험 기록(받은 값 요약, 길잡이 진도) · 고친 점 · 안전 점검 → 인쇄(PDF)·HTML 저장·선생님께 제출
// 기록은 이 브라우저(localStorage)에만 저장된다. 제출할 때만 시나브로 AI 서버로 보낸다(코드 + 요약 글).
import { api, isReady, openLogin, getAccount } from './school.js?v=sinabro52';
import { getCode } from './editor.js?v=sinabro52';
import { getSensorLog } from './serial.js?v=sinabro52';
import { analyzeCode, CIRCUIT_KINDS } from './circuit.js?v=sinabro52';
import { STEPS, guideProgress } from './project-guide.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'sinabro_project_record';
const FIELDS = [
    ['team', '모둠 이름', 'input', '예: 3모둠 흔들면 열리는 상자'],
    ['members', '모둠원과 맡은 일', 'textarea', '예: 김OO 배선 · 이OO 코드 · 박OO 데이터 녹화'],
    ['idea', '해결하려는 문제와 아이디어', 'textarea', '누구의 어떤 불편을, 어떻게 감지하고 판단해서, 무엇을 움직여 해결하나요?'],
    ['how', '감지 → 판단 → 움직임', 'textarea', '예: MPU6050으로 흔들림 감지 → 학습한 모델이 흔들기/가만히 판단 → 서보가 뚜껑을 엶'],
    ['tests', '시험해 본 것과 결과', 'textarea', '예: 10번 흔들어서 9번 열림. 책상을 치면 잘못 열림.'],
    ['fixes', '고친 점 (무엇이 안 돼서 어떻게 바꿨나)', 'textarea', '예: 가만히 데이터를 책상 위·손 위 두 곳에서 더 모았더니 잘못 열림이 줄었다.'],
    ['learned', '배운 점과 다음에 할 것', 'textarea', ''],
];
const SAFETY = ['서보 각도 제한(부딪히는 범위 피함)', '비상 정지 버튼 또는 전원 스위치', '최대 작동 시간', '모델이 틀렸을 때도 위험하지 않음', '전원·GND 배선 다시 확인'];

// ── 서버 저장(모둠 기록장): r._server = { id, code, version, members } ──
const SERVER_KEYS = ['team', 'members', 'idea', 'how', 'tests', 'fixes', 'learned', 'photo', 'safety'];
const payload = r => Object.fromEntries(SERVER_KEYS.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
let syncTimer = null, syncState = { busy: false, conflict: null, at: 0, error: '', available: null };
function scheduleSync() { clearTimeout(syncTimer); const r = load(); if (!r._server || !isReady()) return; r._dirty = true; save(r); syncTimer = setTimeout(pushServer, 2500); paintSync(); }
async function pushServer(force = false) {
    const r = load(); if (!r._server || !isReady()) return;
    syncState.busy = true; paintSync();
    try {
        const out = await api('/api/pico/records/' + r._server.id, { method: 'PUT', body: JSON.stringify({ version: r._server.version, data: payload(r), force }) });
        const x = load(); x._server = { ...x._server, version: out.version, members: out.members }; delete x._dirty; save(x);
        syncState = { ...syncState, conflict: null, at: Date.now(), error: '' };
    } catch (e) {
        if (e.status === 409 && e.data?.data) syncState.conflict = e.data; else syncState.error = e.message;
    } finally { syncState.busy = false; paintSync(); }
}
async function pullServer(replace) {
    const r = load(); if (!r._server) return;
    try {
        const out = await api('/api/pico/records/' + r._server.id);
        const x = load();
        if (replace || !x._dirty) { SERVER_KEYS.forEach(k => delete x[k]); Object.assign(x, out.data || {}); delete x._dirty; }
        else if (out.version !== x._server.version) syncState.conflict = out;
        x._server = { id: out.id, code: out.code, version: replace || !x._dirty ? out.version : x._server.version, members: out.members }; save(x);
        syncState = { ...syncState, at: Date.now(), error: '', available: true, ...(replace ? { conflict: null } : {}) };
        return true;
    } catch (e) {
        if (e.status === 404 || e.status === 403) { const x = load(); delete x._server; save(x); syncState.error = e.status === 404 ? '서버에서 이 기록장을 찾을 수 없어 연결을 풀었어요.' : e.message; }
        else syncState.error = e.message;
        return false;
    }
}
function paintSync() {
    const box = $('rec-sync'); if (!box) return;
    const r = load(), s = r._server, acct = getAccount();
    if (!isReady()) { box.innerHTML = `<p><b>☁ 모둠원과 함께 쓰기</b> · 시나브로 AI로 로그인하면 기록장을 서버에 저장해 다른 컴퓨터에서도 이어 쓰고, 모둠 코드로 함께 고칠 수 있어요.</p><button type="button" class="aa-btn" data-rs="login">로그인</button>`; return; }
    if (syncState.available === false) { box.innerHTML = '<p class="aa-muted">서버 저장 기능을 준비하고 있어요. 지금은 이 브라우저에만 저장돼요.</p>'; return; }
    if (!s) {
        box.innerHTML = `<p><b>☁ 서버에 저장하기</b> · 한 명이 만들고, 나머지 모둠원은 모둠 코드로 참여해요.</p>
          <div class="think-row"><button type="button" class="aa-btn primary" data-rs="create">모둠 기록장 만들기</button><input id="rs-code" maxlength="8" placeholder="모둠 코드 6자리" aria-label="모둠 코드" style="width:9em;text-transform:uppercase"><button type="button" class="aa-btn" data-rs="join">참여</button></div>
          <div id="rs-list"></div>${syncState.error ? `<p class="rs-err">${esc(syncState.error)}</p>` : ''}`;
        listMine(); return;
    }
    const names = (s.members || []).map(m => m.name).join(', ');
    const status = syncState.busy ? '저장 중…' : r._dirty ? '저장 대기…' : syncState.at ? `서버에 저장됨 ${new Date(syncState.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : '서버와 연결됨';
    box.innerHTML = `<div class="rs-linked"><span>모둠 코드 <b class="rs-code">${esc(s.code)}</b></span><span class="aa-muted">모둠원: ${esc(names || '나')}</span><span class="rs-status">${status}</span>
        <button type="button" class="aa-btn" data-rs="pull">서버에서 새로 불러오기</button><button type="button" class="aa-btn" data-rs="unlink" title="이 컴퓨터에서만 연결을 풀어요. 서버의 기록장은 남아요.">연결 풀기</button><button type="button" class="aa-btn" data-rs="leave">모둠에서 나가기</button></div>
      ${syncState.conflict ? `<div class="rs-conflict" role="alert">⚠ <b>${esc(syncState.conflict.updated_by || '다른 모둠원')}</b>님이 먼저 고쳤어요. <button type="button" class="aa-btn primary" data-rs="take">서버 내용 불러오기</button><button type="button" class="aa-btn" data-rs="force">내 내용으로 덮어쓰기</button></div>` : ''}
      ${syncState.error ? `<p class="rs-err">${esc(syncState.error)}</p>` : ''}`;
    void acct;
}
async function listMine() {
    const box = $('rs-list'); if (!box) return;
    try {
        const out = await api('/api/pico/records'); syncState.available = true;
        box.innerHTML = (out.items.length ? `<p class="aa-muted">내가 참여한 기록장: ${out.items.map(i => `<button type="button" class="aa-btn" data-rs-open="${esc(i.id)}">${esc(i.team || i.code)} <small>${esc(i.code)}</small></button>`).join(' ')}</p>` : '')
            + (out.teacher ? '<button type="button" class="aa-btn" data-rs="all">📋 모든 모둠 기록장 보기 (선생님)</button><div id="rs-all"></div>' : '');
    } catch (e) { if (e.status !== 401 && /시나브로 AI 로그인/.test(e.message) === false) { syncState.available = false; paintSync(); } }   // 서버에 아직 기능이 없거나(404·403·CORS) 연결 실패
}
async function syncAction(a, el) {
    const r = load();
    try {
        if (a === 'login') return openLogin();
        if (a === 'create') { const out = await api('/api/pico/records', { method: 'POST', body: JSON.stringify({ data: payload(r) }) }); r._server = { id: out.id, code: out.code, version: out.version, members: out.members }; save(r); syncState.at = Date.now(); syncState.error = ''; }
        if (a === 'join') { const code = ($('rs-code')?.value || '').trim(); if (code.length < 6) { syncState.error = '모둠 코드 6자리를 넣어 주세요.'; return paintSync(); }
            const out = await api('/api/pico/records/join', { method: 'POST', body: JSON.stringify({ code }) });
            if (Object.keys(payload(r)).some(k => r[k]) && !confirm('지금 이 브라우저에 적은 내용 대신 모둠 기록장 내용을 불러올까요?\n(취소하면 참여만 하고 지금 내용은 그대로 둬요)')) { r._server = { id: out.id, code: out.code, version: out.version, members: out.members }; r._dirty = true; save(r); syncState.conflict = null; return openRecord(); }
            r._server = { id: out.id, code: out.code, version: 0, members: out.members }; save(r); await pullServer(true); return openRecord(); }
        if (a === 'open') { r._server = { id: el.dataset.rsOpen, version: 0 }; save(r); await pullServer(true); return openRecord(); }
        if (a === 'pull' || a === 'take') { await pullServer(true); return openRecord(); }
        if (a === 'force') return pushServer(true);
        if (a === 'unlink') { if (!confirm('이 컴퓨터에서만 서버 연결을 풀까요? 서버의 기록장은 그대로 남아요.')) return; delete r._server; delete r._dirty; save(r); syncState.conflict = null; }
        if (a === 'leave') { if (!confirm('모둠 기록장에서 나갈까요? 마지막 모둠원이 나가면 서버의 기록장이 지워져요.')) return; await api('/api/pico/records/' + r._server.id + '/leave', { method: 'POST' }); delete r._server; save(r); }
        if (a === 'all') { const out = await api('/api/pico/records/all'); $('rs-all').innerHTML = `<ul class="rs-all">${out.items.map(i => `<li><button type="button" class="aa-btn" data-rs-view="${esc(i.id)}">${esc(i.team || '(이름 없음)')}</button> <small>${esc(i.code)} · ${esc(i.members.map(m => m.name).join(', '))} · ${new Date(i.updated * 1000).toLocaleString('ko-KR')}</small></li>`).join('') || '<li>아직 없어요.</li>'}</ul><div id="rs-view"></div>`; return; }
        if (a === 'view') { const out = await api('/api/pico/records/' + el.dataset.rsView); $('rs-view').innerHTML = `<div class="rs-preview">${recordHTML(out.data || {}, { code: '', parts: [], summary: [], progress: {} })}</div>`; return; }
    } catch (e) { syncState.error = e.message; }
    paintSync();
}

function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function save(r) { try { localStorage.setItem(KEY, JSON.stringify(r)); return true; } catch { return false; } }

// 받은 값(CSV 기록) 요약: 열마다 개수·최소·최대·평균
export function sensorSummary(log = getSensorLog()) {
    if (!log.length) return [];
    const keys = [...new Set(log.flatMap(r => r.keys || r.cols.map((_, i) => `값${i + 1}`)))].slice(0, 8);
    return keys.map(k => {
        const vals = log.map(r => { const i = (r.keys || r.cols.map((_, j) => `값${j + 1}`)).indexOf(k); return i >= 0 ? Number(r.cols[i]) : NaN; }).filter(Number.isFinite);
        if (!vals.length) return null;
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length, f = v => String(+v.toFixed(2));
        return { name: k, n: vals.length, min: f(Math.min(...vals)), max: f(Math.max(...vals)), avg: f(avg) };
    }).filter(Boolean);
}
export function partsOf(code = getCode()) {
    try { return analyzeCode(code).map(c => ({ name: (CIRCUIT_KINDS[c.kind]?.name || c.kind) + (c.label ? ' ' + c.label : ''), pins: c.wires.filter(w => /^GP/.test(w.p)).map(w => `${w.m.replace(/\s*\(.*\)/, '')}→${w.p}`).join(', ') })); } catch { return []; }
}
// 한 페이지 HTML (인쇄·저장 공용). 사진은 data URL로 그 안에 들어간다.
export function recordHTML(r, { code = getCode(), parts = partsOf(code), summary = sensorSummary(), progress = guideProgress() } = {}) {
    const date = new Date().toLocaleDateString('ko-KR');
    const sec = (t, body) => body ? `<section><h2>${esc(t)}</h2>${body}</section>` : '';
    const para = v => v ? `<p>${esc(v).replace(/\n/g, '<br>')}</p>` : '';
    return `<article class="rec-page"><div class="rec-head"><h1>${esc(r.team || '모둠 프로젝트')}</h1><p class="rec-meta">시나브로 Pico 프로젝트 기록 · ${esc(date)}</p></div>
${sec('모둠원과 맡은 일', para(r.members))}${sec('해결하려는 문제와 아이디어', para(r.idea))}${sec('감지 → 판단 → 움직임', para(r.how))}
${sec('사용한 부품 (코드에서 자동)', parts.length ? `<ul>${parts.map(p => `<li>${esc(p.name)}${p.pins ? ` <small>${esc(p.pins)}</small>` : ''}</li>`).join('')}</ul>` : '')}
${r.photo ? `<section><h2>배선 사진</h2><img src="${esc(r.photo)}" alt="배선 사진" class="rec-photo"></section>` : ''}
${sec('시험해 본 것과 결과', para(r.tests))}
${sec('받은 값 요약 (최근 실행)', summary.length ? `<table><thead><tr><th>값</th><th>개수</th><th>최소</th><th>최대</th><th>평균</th></tr></thead><tbody>${summary.map(s => `<tr><td>${esc(s.name)}</td><td>${s.n}</td><td>${s.min}</td><td>${s.max}</td><td>${s.avg}</td></tr>`).join('')}</tbody></table>` : '')}
${sec('고친 점', para(r.fixes))}
${sec('안전 점검', `<ul class="rec-check">${SAFETY.map((s, i) => `<li>${r.safety?.[i] ? '☑' : '☐'} ${esc(s)}</li>`).join('')}</ul>`)}
${sec('길잡이 진도', `<p>${STEPS.map(s => `${progress[s.id]?.passed ? '✅' : '⬜'} ${esc(s.title)}`).join('<br>')}</p>`)}
${sec('배운 점과 다음에 할 것', para(r.learned))}
${code.trim() ? `<section class="rec-code"><h2>코드</h2><pre>${esc(code.slice(0, 20000))}</pre></section>` : ''}
</article>`;
}
const PAGE_CSS = `.rec-page *{box-sizing:border-box}.rec-head{background:none;color:#1e1a14;padding:0}body{font-family:"Noto Sans KR",system-ui,sans-serif;color:#1e1a14;margin:0;padding:24px;line-height:1.55}.rec-page{max-width:760px;margin:0 auto}h1{margin:0;font-size:24px}.rec-meta{color:#8a7b66;margin:2px 0 14px}h2{font-size:15px;margin:16px 0 4px;border-bottom:2px solid #f0c9a6;padding-bottom:2px;color:#a14a00}p{margin:4px 0}small{color:#8a7b66}table{border-collapse:collapse;font-size:13px}td,th{border:1px solid #ddd;padding:3px 8px;text-align:right}td:first-child,th:first-child{text-align:left}.rec-photo{max-width:100%;max-height:360px;border-radius:8px}.rec-check{list-style:none;padding:0}pre{white-space:pre-wrap;font-size:11px;background:#f6f3ee;padding:8px;border-radius:6px}`;

// 사진은 긴 변 1000px JPEG로 줄여 저장(로컬 저장 공간 보호)
function shrink(file) {
    return new Promise((ok, no) => {
        if (!/^image\//.test(file.type)) return no(new Error('사진 파일만 넣을 수 있어요.'));
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => { const k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8)); };
        img.onerror = () => { URL.revokeObjectURL(url); no(new Error('사진을 읽지 못했어요(HEIC면 JPG로 바꿔 주세요).')); };
        img.src = url;
    });
}
function modal() {
    let m = $('record-modal');
    if (!m) {
        m = document.createElement('div'); m.id = 'record-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'record-title');
        m.innerHTML = `<div class="modal-content class-modal record-modal"><div class="modal-header"><h2 id="record-title"><span class="material-symbols-rounded">assignment</span> 모둠 프로젝트 기록장</h2>
            <button type="button" class="close-btn" id="close-record" aria-label="닫기">&times;</button></div><div class="modal-body" id="record-body"></div></div>`;
        document.body.append(m);
        $('close-record').onclick = () => m.classList.remove('active');
        m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
    }
    m.classList.add('active'); return $('record-body');
}
let opening = false;
function openRecordNoPull() { opening = true; try { openRecord(); } finally { opening = false; } }
export function openRecord() {
    const body = modal(), r = load(), parts = partsOf(), sum = sensorSummary();
    body.innerHTML = `<p class="aa-muted">한 페이지로 모아 인쇄(PDF)하거나 선생님께 제출해요. 적은 내용은 이 브라우저에 자동 저장되고, 모둠 기록장을 만들면 서버에도 저장돼요. 부품·받은 값·길잡이 진도·코드는 자동으로 들어가요.</p>
      <div id="rec-sync" class="rec-sync"></div>
      <div class="rec-form">${FIELDS.map(([k, label, type, ph]) => `<label>${esc(label)}${type === 'input' ? `<input data-rec="${k}" maxlength="80" value="${esc(r[k])}" placeholder="${esc(ph)}">` : `<textarea data-rec="${k}" rows="2" maxlength="1200" placeholder="${esc(ph)}">${esc(r[k])}</textarea>`}</label>`).join('')}
        <label>배선 사진 <input type="file" accept="image/*" id="rec-photo"></label>${r.photo ? `<div class="rec-thumb"><img src="${esc(r.photo)}" alt="배선 사진"><button type="button" class="aa-btn" id="rec-photo-del">사진 빼기</button></div>` : ''}
        <fieldset class="rec-safety"><legend>안전 점검</legend>${SAFETY.map((s, i) => `<label><input type="checkbox" data-safety="${i}" ${r.safety?.[i] ? 'checked' : ''}> ${esc(s)}</label>`).join('')}</fieldset>
        <p class="aa-muted">자동으로 들어가는 것: 부품 ${parts.length}개 · 받은 값 ${sum.length ? sum.map(s => esc(s.name)).join(', ') : '없음(Run 해서 값을 받아 보세요)'} · 길잡이 ${STEPS.filter(s => guideProgress()[s.id]?.passed).length}/${STEPS.length}단계</p>
      </div>
      <div class="think-row"><button type="button" class="aa-btn" id="rec-print">한 페이지로 보기·인쇄(PDF)</button><button type="button" class="aa-btn" id="rec-html">HTML로 저장</button><button type="button" class="aa-btn primary" id="rec-submit">선생님께 제출</button></div>
      <p id="rec-msg" class="aa-muted" role="status"></p>`;
    const cur = () => load();
    body.querySelectorAll('[data-rec]').forEach(el => el.addEventListener('input', () => { const x = cur(); x[el.dataset.rec] = el.value; save(x); scheduleSync(); }));
    body.querySelectorAll('[data-safety]').forEach(el => el.addEventListener('change', () => { const x = cur(); x.safety = x.safety || []; x.safety[+el.dataset.safety] = el.checked; save(x); scheduleSync(); }));
    $('rec-photo').onchange = async e => { const f = e.target.files?.[0]; if (!f) return; try { const x = cur(); x.photo = await shrink(f); if (!save(x)) throw new Error('사진이 너무 커서 저장하지 못했어요.'); scheduleSync(); openRecord(); } catch (err) { $('rec-msg').textContent = err.message; } };
    $('rec-photo-del')?.addEventListener('click', () => { const x = cur(); delete x.photo; save(x); scheduleSync(); openRecord(); });
    $('rec-sync').addEventListener('click', e => { const b = e.target.closest('[data-rs],[data-rs-open],[data-rs-view]'); if (b) syncAction(b.dataset.rs || (b.dataset.rsOpen ? 'open' : 'view'), b); });
    paintSync();
    if (r._server && isReady() && !opening) { opening = true; pullServer(false).then(ok => { opening = false; if (ok && !load()._dirty && $('record-modal')?.classList.contains('active')) openRecordNoPull(); else paintSync(); }); }
    $('rec-print').onclick = () => printRecord(cur());
    $('rec-html').onclick = () => { const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(cur().team || '프로젝트 기록')}</title><style>${PAGE_CSS}</style></head><body>${recordHTML(cur())}</body></html>`;
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = (cur().team || 'project-record').replace(/[\\/:*?"<>|]/g, '_') + '.html'; document.body.append(a); a.click(); a.remove(); };
    $('rec-submit').onclick = () => submitRecord(cur());
}
function printRecord(r) {
    let host = $('record-print'); if (!host) { host = document.createElement('div'); host.id = 'record-print'; document.body.append(host); }
    host.innerHTML = `<style>${PAGE_CSS.replace(/body\{/, '#record-print{')}</style>${recordHTML(r)}`;
    document.body.classList.add('printing-record');
    const done = () => { document.body.classList.remove('printing-record'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50); setTimeout(done, 60000);
}
// 서버 제출 형식(코드·만든 것 600자·배운 점 600자)에 맞춰 요약한다
export function submission(r, code = getCode()) {
    const parts = partsOf(code).map(p => p.name).join(', ');
    const note = [r.team && `[${r.team}]`, r.idea, r.how && '감지→판단→움직임: ' + r.how, parts && '부품: ' + parts, r.tests && '시험: ' + r.tests].filter(Boolean).join(' / ').slice(0, 600);
    const safety = SAFETY.filter((_, i) => r.safety?.[i]).length;
    const reflection = [r.fixes && '고친 점: ' + r.fixes, r.learned && '배운 점: ' + r.learned, `안전 점검 ${safety}/${SAFETY.length}`, r.members && '모둠원: ' + r.members].filter(Boolean).join(' / ').slice(0, 600);
    return { name: ((r.team || '모둠 프로젝트') + '.py').slice(0, 80), code: code.trim() ? code : '# (코드 없음)\n', note, reflection };
}
async function submitRecord(r) {
    const m = $('rec-msg');
    if (!isReady()) { m.innerHTML = '제출하려면 시나브로 AI 계정으로 로그인해 주세요. <button type="button" class="aa-btn" id="rec-login">로그인</button>'; $('rec-login').onclick = openLogin; return; }
    if (!(r.fixes || r.learned) || (r.fixes || '').length + (r.learned || '').length < 5) { m.textContent = '‘고친 점’이나 ‘배운 점’을 한 문장 이상 써 주세요.'; return; }
    try { await api('/api/pico/submissions', { method: 'POST', body: JSON.stringify(submission(r)) }); m.textContent = '✅ 선생님께 제출했어요. 사진은 제출되지 않으니 필요하면 인쇄본이나 HTML 파일로 따로 내 주세요.'; window.SinabroCognitive?.record('self'); }
    catch (e) { m.textContent = e.message; }
}
export function initRecord() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (!host || $('record-btn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'record-btn'; b.className = 'icon-btn-small'; b.title = '모둠 프로젝트 기록장'; b.setAttribute('aria-label', b.title);
    b.innerHTML = '<span class="material-symbols-rounded">assignment</span>'; b.onclick = openRecord;
    const sh = $('share-btn'); sh ? host.insertBefore(b, sh) : host.append(b);
}
