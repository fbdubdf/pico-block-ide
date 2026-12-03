// sensor-train.js — 센서값에 이름표를 붙여 녹화 → KNN 학습 → 실시간 판단 → Pico 혼자 판단하는 코드 (2026-10-27)
// '받은 값'(가상 실행·실제 Pico 모두)에 들어오는 숫자를 그대로 쓴다. 데이터는 이 브라우저 안에만 있다.
import { KNN, evaluate } from './ml-core.js?v=sinabro52';
import { buildPicoCode } from './train-code.js?v=sinabro52';
import { setCode, getCode } from './editor.js?v=sinabro52';
import { loadCSVText } from './orange.js?v=sinabro52';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_ROWS = 400, REC_MS = 3000;
const T = { open: false, feats: null, label: '', rows: [], rec: null, model: null, M: null, score: null, live: false, last: null, hooks: null };
let names = {};      // 받은 값 key → 화면 이름

export function initSensorTrainer(hooks) { T.hooks = hooks; }
export const trainerOpen = () => T.open;
export function toggleTrainer(force) { T.open = force ?? !T.open; render(); }

// 받은 값 한 묶음이 들어올 때마다(simulator.js의 feedMonitor가 부른다)
export function trainerFrame(monitor) {
    if (!T.open) return;
    for (const [k, m] of monitor) names[k] = m.name;
    const fresh = [...monitor].filter(([, m]) => Date.now() - m.at < 2500).map(([k]) => k);
    if (!T.feats) T.feats = fresh.slice(0, 3);
    const feats = T.feats.filter(k => monitor.has(k));
    if (feats.length !== T.feats.length || !feats.length) { renderSoon(); return; }
    const row = feats.map(k => +monitor.get(k).v);
    if (row.some(v => !Number.isFinite(v))) return;
    if (T.rec && Date.now() < T.rec.until) {
        // 같은 값이 연달아 오면(1초마다 같은 출력) 한 번만: 데이터가 부풀지 않게
        const key = row.join(',') + '|' + Math.floor(Date.now() / 90);
        if (key !== T.rec.lastKey) { T.rec.lastKey = key; T.rows.push({ label: T.rec.label, x: row }); T.rec.n++; if (T.rows.length > MAX_ROWS) T.rows.shift(); T.model = null; }
    }
    if (T.live && T.model) {
        const p = T.model.proba(row), label = T.model.predict(row);
        T.last = { label, conf: p[label] ?? 0 };
        window.dispatchEvent(new CustomEvent('pico-sensor-prediction', { detail: T.last }));
    }
    renderSoon();
}
let queued = false;
function renderSoon() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); }

const counts = () => { const c = {}; T.rows.forEach(r => c[r.label] = (c[r.label] || 0) + 1); return c; };
function startRecording() {
    const label = (document.getElementById('st-label')?.value || '').trim().slice(0, 20);
    if (!label) { msg('이름표(예: 흔들기, 가만히)를 먼저 적어 주세요.'); return; }
    if (!T.feats?.length) { msg('학습에 쓸 값을 하나 이상 체크해 주세요.'); return; }
    T.label = label; T.rec = { label, until: Date.now() + REC_MS, n: 0 };
    T.hooks?.fastSensors?.(true);
    setTimeout(() => { T.hooks?.fastSensors?.(false); const n = T.rec?.n ?? 0; T.rec = null; msg(n ? `'${label}' ${n}개를 모았어요.` : '값이 들어오지 않았어요. Run 중인지, 체크한 값이 받은 값에 있는지 확인하세요.'); render(); }, REC_MS + 50);
    render();
}
function train() {
    const c = counts(), labels = Object.keys(c);
    if (labels.length < 2) return msg('이름표가 2가지 이상 있어야 구분하는 법을 배울 수 있어요.');
    const few = labels.filter(l => c[l] < 5); if (few.length) return msg(`'${few.join("', '")}' 데이터가 5개보다 적어요. 조금 더 녹화해 주세요.`);
    const M = { X: T.rows.map(r => r.x), y: T.rows.map(r => r.label), task: 'cls', labels: labels.sort(), names: T.feats.map(k => names[k] || k), specs: T.feats.map(k => ({ type: 'num', name: names[k] || k })), target: '판단' };
    const k = Math.min(5, Math.max(1, Math.min(...Object.values(c)) - 1));
    const ev = evaluate(() => new KNN({ k }), M, { method: 'cv', k: 5 });
    T.model = new KNN({ k }).fit(M.X, M.y, 'cls', M.labels); T.M = M;
    T.score = { acc: ev.metrics.accuracy, per: ev.metrics.per, k, n: M.y.length };
    T.live = true; render();
}

function toPico() {
    if (!T.model) return;
    const info = T.hooks?.circuit?.() || {};
    const code = buildPicoCode(T.model, T.M, T.feats.map(k => names[k] || k), info);
    if (getCode().trim() && !confirm('편집기의 지금 코드를 학습한 모델 코드로 바꿀까요?\n(지금 코드가 필요하면 먼저 저장해 두세요)')) return;
    setCode(code); msg('Pico 혼자 판단하는 코드를 편집기에 넣었어요. 가상 실행(Run)으로 먼저 확인하고, 그다음 Pico에 올리세요.');
}
function csv() { const h = ['label', ...T.feats.map(k => names[k] || k)]; return [h, ...T.rows.map(r => [r.label, ...r.x])].map(r => r.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n'); }
function toStudio() { if (!T.rows.length) return; const text = csv(); (document.getElementById('open-data-studio-header-btn') || document.getElementById('open-data-studio-btn'))?.click(); setTimeout(() => { try { loadCSVText(text, '센서 학습 데이터'); } catch (e) { msg('데이터 분석으로 보내지 못했어요: ' + e.message); } }, 300); }
function saveCSV() { const b = new Blob(['\ufeff' + csv()], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'sensor-train.csv'; document.body.appendChild(a); a.click(); a.remove(); }

let note = '';
function msg(t) { note = t; render(); }
function render() {
    const box = document.getElementById('hw-train'); if (!box) return;
    box.hidden = !T.open; if (!T.open) return;
    if (box.contains(document.activeElement) && document.activeElement.id === 'st-label' && !T.rec) { // 입력 중엔 글자 칸을 다시 그리지 않는다
        box.querySelector('.st-counts')?.replaceWith(countsEl()); box.querySelector('.st-live')?.replaceWith(liveEl()); return;
    }
    const keys = Object.keys(names), c = counts();
    box.innerHTML = `<div class="st-head"><span class="material-symbols-rounded" aria-hidden="true">model_training</span><b>센서값으로 학습하기</b><button type="button" class="st-x" data-st="close" aria-label="학습 창 닫기">×</button></div>
      ${keys.length ? '' : '<p class="st-help">Run 해서 받은 값이 나오면 여기서 고를 수 있어요. 예: MPU6050을 흔들 때와 가만히 둘 때.</p>'}
      <div class="st-feats">${keys.map(k => `<label><input type="checkbox" data-st-feat="${esc(k)}" ${T.feats?.includes(k) ? 'checked' : ''}> ${esc(names[k])}</label>`).join('')}</div>
      <div class="st-rec"><input id="st-label" maxlength="20" placeholder="이름표 (예: 흔들기)" value="${esc(T.label)}" aria-label="이름표"><button type="button" class="aa-btn primary" data-st="rec" ${T.rec ? 'disabled' : ''}>${T.rec ? `● 녹화 중 ${T.rec.n}개` : '● 3초 녹화'}</button></div>
      ${countsEl().outerHTML}
      <div class="st-row"><button type="button" class="aa-btn" data-st="train" ${Object.keys(c).length < 2 ? 'disabled' : ''}>학습하기</button>${T.model ? `<label><input type="checkbox" data-st="live" ${T.live ? 'checked' : ''}> 실시간 판단</label>` : ''}</div>
      ${T.score ? `<p class="st-score">교차검증 정확도 <b>${Math.round(T.score.acc * 100)}%</b> · 데이터 ${T.score.n}개 · k=${T.score.k}<br>${T.score.per.map(p => `${esc(p.label)} 맞힘 ${Math.round(p.recall * 100)}%`).join(' · ')}</p>` : ''}
      ${liveEl().outerHTML}
      ${T.model ? `<div class="st-row"><button type="button" class="aa-btn primary" data-st="pico">Pico 코드로 만들기</button><button type="button" class="aa-btn" data-st="studio">데이터 분석으로</button><button type="button" class="aa-btn" data-st="csv">CSV</button></div>` : ''}
      ${note ? `<p class="st-note">${esc(note)}</p>` : ''}
      <details class="st-why"><summary>생각해 보기</summary><p>· 이름표마다 값이 어떻게 다르게 나왔나요? · 데이터를 한 가지 상황에서만 모으면 어떤 일이 생길까요? · 판단이 틀렸을 때 기계가 움직이면 위험하지 않을까요?</p></details>`;
}
function countsEl() {
    const c = counts(), d = document.createElement('div'); d.className = 'st-counts';
    d.innerHTML = Object.keys(c).length ? Object.entries(c).map(([l, n]) => `<span>${esc(l)} <b>${n}</b> <button type="button" data-st-del="${esc(l)}" aria-label="${esc(l)} 데이터 지우기">지우기</button></span>`).join('') : '<small>아직 녹화한 데이터가 없어요.</small>';
    return d;
}
function liveEl() {
    const d = document.createElement('div'); d.className = 'st-live';
    if (T.live && T.last) d.innerHTML = `지금 판단: <b>${esc(T.last.label)}</b> <small>(확신 ${Math.round(T.last.conf * 100)}%)</small>`;
    return d;
}
document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-st],[data-st-del]'); if (!t || !document.getElementById('hw-train')?.contains(t)) return;
    if (t.dataset.stDel !== undefined) { T.rows = T.rows.filter(r => r.label !== t.dataset.stDel); T.model = null; T.score = null; T.live = false; render(); return; }
    const a = t.dataset.st;
    if (a === 'close') toggleTrainer(false); else if (a === 'rec') startRecording(); else if (a === 'train') train(); else if (a === 'pico') toPico(); else if (a === 'studio') toStudio(); else if (a === 'csv') saveCSV();
});
document.addEventListener('change', e => {
    const t = e.target; if (!document.getElementById('hw-train')?.contains(t)) return;
    if (t.dataset.stFeat !== undefined) {
        const k = t.dataset.stFeat, set = new Set(T.feats || []); t.checked ? set.add(k) : set.delete(k);
        if (T.rows.length && !confirm('학습에 쓸 값을 바꾸면 지금까지 녹화한 데이터를 지워야 해요. 지울까요?')) { t.checked = !t.checked; return; }
        T.feats = Object.keys(names).filter(x => set.has(x)); T.rows = []; T.model = null; T.score = null; T.live = false; render();
    }
    if (t.dataset.st === 'live') { T.live = t.checked; T.last = null; render(); }
});
document.addEventListener('input', e => { if (e.target.id === 'st-label') T.label = e.target.value; });
// 시험용
export const _trainerState = T;
