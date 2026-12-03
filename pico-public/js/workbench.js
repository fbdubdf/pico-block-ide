// workbench.js — 브레드보드 작업대 화면 (2026-10-31)
// 부품 상자에서 [꽂기] → 핀 자동 배정·전기 점검 → 브레드보드 그림 + 따라 꽂기 → 코드 만들기·내 코드와 맞춰 보기.
// 시뮬레이터(simulator.js)는 mergeBenchComps로 작업대 부품을 실행 전부터 보여 주고, 작업대에 없는 핀을 읽으면 값이 떠다니게 한다.
import { GROUP_NAMES, solve, newPart, partInfo, pinChoices, applyChoice, pinsFromSolved, searchParts, RELAY_LOADS, ROLE_NAMES, I2C_INFO, hex } from './workbench-parts.js?v=sinabro52';
import { layout, renderBoard } from './workbench-board.js?v=sinabro52';
import { initLive, paintLive } from './workbench-live.js?v=sinabro52';
import { buildCode, compareCode, alignCodeToBench, alignBenchToCode } from './workbench-code.js?v=sinabro52';
import { appendConsole } from './serial.js?v=sinabro52';
import { paintViz, VIZ_KINDS } from './sim-viz.js?v=sinabro52';

const KEY = 'sinabro_bench_v1';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const isGP = p => /^GP\d+$/.test(String(p || ''));
const POWER = new Set(['3v3', '5v', 'gnd']);
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const cm = () => document.querySelector('.CodeMirror')?.CodeMirror;

let parts = [], solved = solve([]), lay = layout(solved), history = [], checked = new Set();
let tab = 'check', mpane = 'bin', group = 'all', query = '', focusStep = null, zoom = 0, lastGen = null, lastCmp = null, opener = null;

// ── 저장 ──
function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d?.v === 1 && Array.isArray(d.parts)) { parts = d.parts.filter(p => p && p.id && p.uid).slice(0, 16); checked = new Set(d.checked || []); } } catch { /* 저장 못 읽으면 빈 작업대 */ }
    recompute();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, parts, checked: [...checked].slice(-400) })); } catch { /* 저장 공간 없음 */ } }
function recompute() {
    solved = solve(parts);
    parts = parts.map((p, i) => ({ ...p, pins: pinsFromSolved(solved.parts[i]) }));   // 정해진 핀을 적어 두어 다음에도 그대로
    lay = layout(solved, { live: true });
}
function change(fn, { keepGen = false } = {}) {
    history.push(JSON.stringify(parts)); if (history.length > 30) history.shift();
    parts = fn(parts.map(p => ({ ...p })));
    recompute(); save();
    if (!keepGen) { lastGen = null; lastCmp = null; }
    render(); window.refreshCircuit?.();
}

// ── 시뮬레이터가 쓰는 것 ──
export const benchActive = () => parts.length > 0;
export function benchComps() {
    return solved.parts.map(p => ({ id: 'bench:' + p.uid, kind: p.id, bench: true, uid: p.uid, label: '',
        pins: Object.fromEntries(p.wires.filter(w => isGP(w.p) && !POWER.has(w.k)).map(w => [w.m, w.p])),
        wires: p.wires.filter(w => w.p).map(({ role, ...w }) => w) }));
}
const sigKey = c => (c.wires || []).filter(w => isGP(w.p) && !POWER.has(w.k)).map(w => w.p).sort().join(',');
export function mergeBenchComps(codeComps) {
    if (!parts.length) return codeComps;
    const bc = benchComps();
    const extra = codeComps.filter(c => !bc.some(b => (b.kind === c.kind || (b.kind === 'bme280' && c.kind === 'i2c_device')) && sigKey(b) === sigKey(c)))
        .map(c => ({ ...c, ghost: true, label: ((c.label ? c.label + ' · ' : '') + '코드에만 있음, 연결 안 됨') }));
    return [...bc, ...extra];
}
export const benchHasPin = n => solved.parts.some(p => p.wires.some(w => w.p === 'GP' + n && !POWER.has(w.k)));
export function benchRelayLoad(pin) {
    const p = solved.parts.find(x => x.id === 'relay' && x.wires.some(w => w.p === 'GP' + pin));
    return p ? (RELAY_LOADS[p.load] || RELAY_LOADS.dc5) : null;
}
// 작업대에 아무것도 안 꽂힌 아날로그 핀을 읽으면: 실제처럼 값이 떠다닌다(한 번만 알려 줌)
let floatNoted = new Set();
export function benchFloatingAdc(pin) {
    if (!parts.length || pin === 4 || benchHasPin(pin)) return null;
    if (!floatNoted.has(pin)) { floatNoted.add(pin); appendConsole(`[작업대] 코드가 GP${pin}을 읽는데 작업대에는 GP${pin}에 이은 부품이 없어요. 실제로도 이렇게 값이 제멋대로 떠다녀요. 작업대 → 코드 탭에서 맞춰 보세요.`, { line: true, kind: 'error' }); }
    return Math.round(18000 + Math.random() * 28000);
}

// ── 화면 ──
function shell() {
    const m = document.createElement('div');
    m.id = 'bench-modal'; m.className = 'wb-overlay'; m.hidden = true;
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'wb-title');
    m.innerHTML = `<div class="wb-dialog" data-mpane="bin">
      <div class="wb-head">
        <div class="wb-title"><span class="material-symbols-rounded" aria-hidden="true">cable</span><h2 id="wb-title">브레드보드 작업대</h2><small>부품을 꽂고 → 그림대로 따라 꽂고 → 코드와 맞춰 봐요</small></div>
        <div class="wb-head-act">
          <button type="button" class="wb-btn" data-act="undo" title="방금 한 것 되돌리기"><span class="material-symbols-rounded" aria-hidden="true">undo</span><span>되돌리기</span></button>
          <button type="button" class="wb-btn" data-act="clear" title="작업대 비우기"><span class="material-symbols-rounded" aria-hidden="true">delete_sweep</span><span>비우기</span></button>
          <button type="button" class="wb-x" data-act="close" aria-label="작업대 닫기">×</button>
        </div>
      </div>
      <nav class="wb-mtabs" aria-label="작업대 칸">
        <button type="button" data-mpane="bin">부품</button><button type="button" data-mpane="board">작업대</button><button type="button" data-mpane="check">점검</button><button type="button" data-mpane="steps">따라 꽂기</button><button type="button" data-mpane="code">코드</button>
      </nav>
      <div class="wb-sim-wrap">
        <div class="wb-sim" role="group" aria-label="가상 실행">
          <span class="hw-sim-bar">
            <button type="button" data-sim-act="run" title="코드를 가상 Pico에서 실행해요"><span class="material-symbols-rounded" aria-hidden="true">play_arrow</span><span class="t">실행</span></button>
            <button type="button" data-sim-act="stop" title="가상 실행 멈추기" hidden><span class="material-symbols-rounded" aria-hidden="true">stop</span><span class="t">멈춤</span></button>
            <button type="button" data-sim-act="mute" aria-pressed="false" title="부저 소리 끄기·켜기"><span class="material-symbols-rounded" aria-hidden="true">volume_up</span><span class="t">소리</span></button>
          </span>
          <span class="wb-sim-state" id="wb-sim-state" aria-live="polite"></span><small class="hw-sim-tip">시뮬레이션이라 실제와 다를 수 있어요</small>
        </div>
        <div class="wb-live" id="wb-live" hidden aria-label="출력 부품 움직임"></div>
      </div>
      <div class="wb-body">
        <aside class="wb-bin" aria-label="부품 상자">
          <label class="wb-search"><span class="material-symbols-rounded" aria-hidden="true">search</span><input type="search" id="wb-search" placeholder="이름·모델로 찾기 (가스, DHT, 초음파…)" aria-label="부품 찾기"></label>
          <div class="wb-groups" role="group" aria-label="부품 갈래">${Object.entries(GROUP_NAMES).map(([k, v]) => `<button type="button" data-group="${k}">${v}</button>`).join('')}</div>
          <ul class="wb-list" id="wb-list"></ul>
        </aside>
        <section class="wb-center" aria-label="내 작업대">
          <div class="wb-placed" id="wb-placed"></div>
          <div class="wb-board-wrap">
            <div class="wb-board-tools"><span class="wb-legend"><i class="lg-3"></i>3.3V <i class="lg-5"></i>5V <i class="lg-g"></i>GND <i class="lg-s"></i>신호</span>
              <span class="wb-zoom"><button type="button" class="wb-btn sm" data-act="zoom-out" aria-label="그림 작게">−</button><button type="button" class="wb-btn sm" data-act="zoom-fit">맞춤</button><button type="button" class="wb-btn sm" data-act="zoom-in" aria-label="그림 크게">+</button></span></div>
            <div class="wb-board" id="wb-board" tabindex="0" aria-label="브레드보드 그림"></div>
          </div>
        </section>
        <aside class="wb-side" aria-label="점검·따라 꽂기·코드">
          <div class="wb-tabs" role="tablist">
            <button type="button" role="tab" data-tab="check">점검 <b class="wb-n" id="wb-n-check"></b></button>
            <button type="button" role="tab" data-tab="steps">따라 꽂기 <b class="wb-n" id="wb-n-steps"></b></button>
            <button type="button" role="tab" data-tab="code">코드</button>
          </div>
          <div class="wb-pane" data-pane="check" id="wb-check" role="tabpanel"></div>
          <div class="wb-pane" data-pane="steps" id="wb-steps" role="tabpanel"></div>
          <div class="wb-pane" data-pane="code" id="wb-code" role="tabpanel"></div>
        </aside>
      </div>
    </div>`;
    document.body.appendChild(m);
    return m;
}

function render() {
    const m = $('bench-modal'); if (!m) return;
    renderBin(); renderPlaced(); renderBoardView(); renderCheck(); renderSteps(); renderCode();
    m.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    m.querySelectorAll('.wb-pane').forEach(p => { p.hidden = p.dataset.pane !== tab; });
    m.querySelector('.wb-dialog').dataset.mpane = mpane;
    m.querySelectorAll('.wb-mtabs [data-mpane]').forEach(b => b.classList.toggle('on', b.dataset.mpane === mpane));
    updateBadges();
}

function renderBin() {
    const list = $('wb-list'); if (!list) return;
    const items = searchParts(query, group);
    document.querySelectorAll('#bench-modal [data-group]').forEach(b => { b.classList.toggle('on', b.dataset.group === group); b.setAttribute('aria-pressed', String(b.dataset.group === group)); });
    const count = id => parts.filter(p => p.id === id).length;
    list.innerHTML = items.length ? items.map(p => `<li class="wb-item"><div><b>${esc(p.title)}</b>${p.model ? `<small>${esc(p.model)}</small>` : ''}<span class="wb-rail r-${p.rail}">${p.rail === '5v' ? '5V' : p.rail === '3v3' ? '3.3V' : '전원 없음'}</span></div>
        <button type="button" class="wb-add" data-add="${esc(p.id)}" aria-label="${esc(p.title)} 꽂기">${count(p.id) ? `꽂기 +1 <i>${count(p.id)}</i>` : '꽂기'}</button></li>`).join('')
        : '<li class="wb-empty">찾는 부품이 없어요. 다른 이름으로 찾아보세요.</li>';
}

function pinSelect(sp, w) {
    const ch = pinChoices(solved, sp.uid, w.m);
    if (!ch.length) return `<span class="wb-pin-fixed">${esc(w.p || '없음')}</span>`;
    const cur = (w.role === 'sda' || w.role === 'scl') ? (() => { const a = sp.wires.find(x => x.role === 'sda')?.p, b = sp.wires.find(x => x.role === 'scl')?.p; return `${String(a).slice(2)},${String(b).slice(2)}`; })()
        : (w.role === 'utx' || w.role === 'urx') ? (() => { const a = sp.wires.find(x => x.role === 'utx')?.p, b = sp.wires.find(x => x.role === 'urx')?.p; return `${String(a).slice(2)},${String(b).slice(2)}`; })()
        : String(w.p || '').slice(2);
    return `<select data-act="pin" data-uid="${esc(sp.uid)}" data-m="${esc(w.m)}" aria-label="${esc(w.m)} 핀 고르기">${w.p ? '' : '<option value="" selected>핀 없음</option>'}${ch.map(c => `<option value="${esc(c.value)}" ${c.value === cur ? 'selected' : ''} ${c.disabled && c.value !== cur ? 'disabled' : ''}>${esc(c.text)}</option>`).join('')}</select>`;
}

function renderPlaced() {
    const box = $('wb-placed'); if (!box) return;
    if (!parts.length) { box.innerHTML = `<div class="wb-hello"><b>아직 꽂은 부품이 없어요.</b><span>왼쪽 부품 상자에서 [꽂기]를 누르면 핀이 자동으로 정해지고, 브레드보드 그림과 따라 꽂기 순서가 바로 나와요.</span></div>`; return; }
    box.innerHTML = solved.parts.map(sp => {
        const info = partInfo(sp.id), errs = solved.problems.filter(p => p.uid === sp.uid && p.level === 'error').length;
        const shown = sp.wires.filter(w => !POWER.has(w.k) && !(w.role === 'scl' || w.role === 'urx'));
        const pins = shown.map(w => {
            const label = w.role === 'sda' ? 'I²C (SDA·SCL)' : w.role === 'utx' ? 'UART (TX·RX)' : w.m.replace(/\s*\(.*\)/, '');
            return `<label class="wb-pinrow" title="${esc(ROLE_NAMES[w.role] || '')}"><span>${esc(label)}</span>${pinSelect(sp, w)}${/분압/.test(w.via || '') ? '<em>저항 2개</em>' : w.via && !/레벨/.test(w.via) ? `<em>${esc(w.via.replace(/\s*\(.*\)/, ''))}</em>` : ''}</label>`;
        }).join('');
        const power = sp.wires.filter(w => POWER.has(w.k)).map(w => `${w.m.replace(/\s*\(.*\)/, '')}→${w.k === '3v3' ? '3.3V' : w.k === '5v' ? '5V' : 'GND'}`).join(' · ');
        const i2c = I2C_INFO[sp.id] ? `<small class="wb-addr">I²C 주소 ${hex(I2C_INFO[sp.id].addr)}${sp.bus ? ' · I2C1' : ''}</small>` : '';
        const load = sp.id === 'relay' ? `<label class="wb-pinrow wb-load"><span>부하</span><select data-act="load" data-uid="${esc(sp.uid)}" aria-label="릴레이에 이을 부하">${Object.entries(RELAY_LOADS).map(([k, v]) => `<option value="${k}" ${sp.load === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>${sp.load === 'ac220' ? stopCard(sp.uid) : ''}` : '';
        return `<article class="wb-card${errs ? ' bad' : ''}" data-uid="${esc(sp.uid)}"><div class="wb-card-h"><b>${esc(info.title)}</b>${info.model ? `<small>${esc(info.model)}</small>` : ''}${i2c}
            <button type="button" class="wb-x sm" data-act="remove" data-uid="${esc(sp.uid)}" aria-label="${esc(info.title)} 빼기">×</button></div>
            <div class="wb-pins">${pins}${load}</div><small class="wb-power">${esc(power)}</small></article>`;
    }).join('');
}

const stopCard = uid => `<div class="wb-stop" role="alert"><b>⛔ 학생은 220V를 직접 배선하지 않아요</b>
    <span>릴레이 기판 아래 납땜·나사 단자에 220V가 그대로 드러나 감전·화재 위험이 있어요. 모듈에 적힌 "10A 250VAC"는 학생이 배선해도 된다는 뜻이 아니에요.</span>
    <span class="wb-stop-act"><button type="button" class="wb-btn" data-act="set-load" data-uid="${esc(uid)}" data-load="iot">선생님과 IoT 릴레이 콘센트로</button><button type="button" class="wb-btn" data-act="set-load" data-uid="${esc(uid)}" data-load="dc12">12V 직류로 연습</button></span></div>`;

function renderBoardView() {
    const b = $('wb-board'); if (!b) return;
    b.innerHTML = renderBoard(lay, { live: true }); initLive();
    const svg = b.querySelector('svg');
    if (svg) {
        const vb = svg.viewBox.baseVal;
        if (zoom) { svg.style.width = Math.round(vb.width * zoom) + 'px'; svg.style.height = 'auto'; } else { svg.style.width = '100%'; svg.style.height = 'auto'; }
        if (focusStep != null) { svg.classList.add('has-focus'); svg.querySelectorAll(`[data-step="${focusStep}"]`).forEach(e => e.classList.add('focus')); }
    }
    if (lay.notes.length) b.insertAdjacentHTML('beforeend', `<p class="wb-board-note">${lay.notes.map(esc).join('<br>')}</p>`);
    markSimInputs(); paintLive(true); requestAnimationFrame(() => paintLive(true));   // 칸이 바뀌어 막 보이게 된 경우도 챙긴다. 다시 그려도 지금 상태(켜진 불·화면)를 곧바로 입힌다
}

const LV = { error: ['⛔', '위험'], warn: ['⚠', '주의'], info: ['ℹ', '알아 두기'], ok: ['✓', '좋음'] };
function renderCheck() {
    const box = $('wb-check'); if (!box) return;
    box.innerHTML = `<ul class="wb-checks">${solved.problems.map((p, i) => `<li class="lv-${p.level}"><b><span aria-hidden="true">${LV[p.level][0]}</span> <span class="sr">${LV[p.level][1]}: </span>${esc(p.text)}</b>${p.fix ? `<span>${esc(p.fix)}</span>` : ''}
        ${p.action?.type === 'bus' ? `<button type="button" class="wb-btn" data-act="fix" data-i="${i}">다른 I²C 버스(I2C${p.action.bus})로 옮기기</button>` : ''}
        ${p.action?.type === 'load' ? `<span class="wb-stop-act"><button type="button" class="wb-btn" data-act="fix" data-i="${i}">선생님과 IoT 릴레이 콘센트로</button><button type="button" class="wb-btn" data-act="set-load" data-uid="${esc(p.uid)}" data-load="dc12">12V 직류로 연습</button></span>` : ''}</li>`).join('')}</ul>`;
}

const stepKey = s => hash(s.text);
function renderSteps() {
    const box = $('wb-steps'); if (!box) return;
    if (!parts.length) { box.innerHTML = '<p class="wb-muted">부품을 꽂으면 한 단계씩 따라 꽂는 순서가 나와요.</p>'; return; }
    const done = lay.steps.filter(s => checked.has(stepKey(s))).length, total = lay.steps.length;
    box.innerHTML = `<div class="wb-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${Math.round(done / total * 100)}%"></i></div>
      <p class="wb-muted">${done === total ? '다 꽂았어요! 마지막 확인까지 했다면 USB를 꽂고 [실행]을 눌러요.' : `꽂은 단계 ${done} / ${total} · 단계를 누르면 그림에서 그 선만 진하게 보여요.`} USB를 뽑은 채로 꽂아요.</p>
      <ol class="wb-steps">${lay.steps.map(s => { const k = stepKey(s), d = checked.has(k); return `<li class="wb-step${d ? ' done' : ''}${focusStep === s.i ? ' focus' : ''}" data-kind="${s.kind}">
        <input type="checkbox" data-act="check" data-key="${k}" ${d ? 'checked' : ''} aria-label="${s.i + 1}단계 다 했어요">
        <button type="button" class="wb-step-t" data-act="focus" data-step="${s.i}"><b>${s.i + 1}</b> ${esc(s.text)}</button></li>`; }).join('')}</ol>
      <div class="wb-step-nav"><button type="button" class="wb-btn" data-act="step-prev">◀ 앞 단계</button><button type="button" class="wb-btn primary" data-act="step-next">다음 단계 ▶</button><button type="button" class="wb-btn" data-act="step-reset">처음부터</button></div>`;
}

function renderCode() {
    const box = $('wb-code'); if (!box) return;
    const gen = lastGen ? `<div class="wb-gen">${lastGen.results.map(r => `<p class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : '⚠'} ${esc(r.name)}${r.ok ? ' 핀 맞춤' : ': ' + esc(r.why || '')}</p>`).join('')}
        <p class="${lastGen.compare?.ok ? 'ok' : 'bad'}">${lastGen.compare?.ok ? '✓ 만든 코드와 작업대 배선이 모두 맞아요.' : '⚠ 일부 부품은 자동으로 맞추지 못했어요. 아래 맞춰 보기를 확인해요.'}</p>
        <pre class="wb-pre"><code>${esc(lastGen.code)}</code></pre>
        <div class="wb-row"><button type="button" class="wb-btn primary" data-act="insert">편집기에 넣기</button><button type="button" class="wb-btn primary" data-act="insert-run" title="코드를 넣고 바로 가상 실행해요">넣고 실행</button><button type="button" class="wb-btn" data-act="copy">복사</button></div></div>` : '';
    const cmp = lastCmp ? `<ul class="wb-cmp">${lastCmp.items.map(it => {
        if (it.status === 'ok') return `<li class="ok">✓ <b>${esc(it.name)}</b> 코드와 배선이 맞아요.</li>`;
        if (it.status === 'diff') return `<li class="bad">✗ <b>${esc(it.name)}</b> ${it.diffs.map(d => `${esc(d.m.replace(/\s*\(.*\)/, ''))}: 코드는 <b>${esc(d.code)}</b>, 작업대는 <b>${esc(d.bench)}</b>`).join(' · ')}</li>`;
        if (it.status === 'unused') return `<li class="info">• <b>${esc(it.name)}</b> 작업대에 꽂았지만 코드에서 쓰지 않아요.</li>`;
        return `<li class="bad">? <b>${esc(it.name)}</b> 코드에만 있어요(${esc(it.pins.join(', '))}).${it.empty?.length ? ` ${esc(it.empty.join(', '))}에는 작업대에 이은 부품이 없어서 실제로는 값이 떠다녀요.` : ''}</li>`;
    }).join('')}</ul>${lastCmp.items.some(i => i.status === 'diff') ? `<div class="wb-row"><button type="button" class="wb-btn" data-act="align-bench">작업대를 코드에 맞추기</button><button type="button" class="wb-btn" data-act="align-code">코드를 작업대에 맞추기</button></div>` : ''}
        ${lastCmp.ok ? '<p class="ok">✓ 편집기 코드와 작업대가 모두 맞아요. [실행]을 누른 뒤 그림의 버튼이나 센서를 바로 눌러 보세요.</p>' : ''}` : '';
    box.innerHTML = `<section class="wb-sec"><h3>이 배선에 맞는 코드</h3><p class="wb-muted">센서 가이드의 검증된 예제를 작업대 핀으로 바꿔서 만들어요. 부품이 여럿이면 하나의 반복문으로 합쳐요.</p>
        <button type="button" class="wb-btn primary" data-act="gen" ${parts.length ? '' : 'disabled'}>코드 만들기</button>${gen}</section>
      <section class="wb-sec"><h3>내 코드와 맞춰 보기</h3><p class="wb-muted">편집기의 코드가 읽는 핀과 작업대 배선을 하나씩 비교해요.</p>
        <button type="button" class="wb-btn" data-act="compare" ${parts.length ? '' : 'disabled'}>편집기 코드 확인</button>${cmp}</section>`;
}

function updateBadges() {
    const n = parts.length, errs = solved.problems.filter(p => p.level === 'error').length, warns = solved.problems.filter(p => p.level === 'warn').length;
    for (const id of ['bench-count', 'sim-bench-count']) { const b = $(id); if (b) { b.hidden = !n; b.textContent = n; b.classList.toggle('bad', !!errs); } }
    const c = $('wb-n-check'); if (c) { c.textContent = errs || warns ? String(errs + warns) : ''; c.classList.toggle('bad', !!errs); }
    const s = $('wb-n-steps'); if (s) s.textContent = parts.length ? `${lay.steps.filter(x => checked.has(stepKey(x))).length}/${lay.steps.length}` : '';
}

// ── 실행 중 출력 부품 움직임(작업대 창 안) ──
function renderLive() {
    const box = $('wb-live'), st = $('wb-sim-state'), m = $('bench-modal'); if (!box || !m || m.hidden) return;
    const api = window.picoSimApi, run = !!api?.running(), fin = document.body.classList.contains('sim-finished');
    if (st) st.textContent = run ? ($('wb-board')?.classList.contains('wb-has-inputs') ? '가상 실행 중 · 그림의 버튼과 센서를 바로 누르세요' : '가상 실행 중') : fin ? '코드가 끝났어요. 켜진 불과 화면은 그대로예요' : '';
    const comps = (window.picoSimInfo?.().comps || []).filter(c => VIZ_KINDS.has(c.kind) && !c.ghost);
    const bb = $('wb-board'), onBoard = !!bb && bb.offsetParent !== null;   // 브레드보드 그림이 보이면 부품이 그림 속에서 직접 움직인다 → 위쪽 띠는 그림이 안 보이는 칸(휴대폰)에서만
    const show = (run || fin) && comps.length > 0 && !onBoard && !document.body.classList.contains('board-connected');
    box.hidden = !show; if (!show) { if (box.childElementCount) box.innerHTML = ''; return; }
    const ids = comps.map(c => c.id);
    [...box.children].forEach(e => { if (!ids.includes(e.dataset.id)) e.remove(); });
    comps.forEach(c => {
        let w = [...box.children].find(e => e.dataset.id === c.id);
        if (!w) { w = document.createElement('div'); w.className = 'wl'; w.dataset.id = c.id; w.innerHTML = `<b>${esc(partInfo(c.kind).title)}</b><div class="wl-viz"></div>`; box.appendChild(w); }
        paintViz(w.querySelector('.wl-viz'), c, window.picoVizState);
    });
}
window.addEventListener('pico:sim-frame', renderLive);
window.addEventListener('pico:sim-state', () => setTimeout(renderLive, 0));
// ── 실행 중에는 브레드보드 그림의 입력 부품을 바로 조작한다 ──
//  버튼은 누르는 동안 눌리고 PIR은 눌러서 켜고 끈다. 센서·가변저항은 부품을 누르면 옆에 조절 칸이 뜬다. 멈추면 원래대로 부품을 고르는 그림으로 돌아간다.
let wbHeld = null;
const closePartPop = () => document.getElementById('wb-part-pop')?.remove();
function markSimInputs() {
    const b = $('wb-board'), api = window.picoSimApi; if (!b) return;
    const run = !!api?.running?.(); let any = false;
    b.querySelectorAll('.wb-mod[data-uid]').forEach(g => {
        const info = run ? api.inputInfo?.('bench:' + g.dataset.uid) : null;
        g.classList.toggle('wb-sim-press', !!info && info.type !== 'sliders'); g.classList.toggle('wb-sim-dial', !!info && info.type === 'sliders');
        if (!info) g.classList.remove('wb-pressed'); else any = true;
    });
    b.classList.toggle('wb-has-inputs', any);
    if (!run) closePartPop();
}
function openPartPop(g, info, e) {
    closePartPop();
    const pop = document.createElement('div'); pop.id = 'wb-part-pop'; pop.className = 'wb-part-pop'; pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', info.name + ' 값 조절');
    pop.innerHTML = `<b>${esc(info.name)}</b>${info.html}`;
    document.body.appendChild(pop);
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, e.clientX + 12)) + 'px';
    pop.style.top = Math.min(window.innerHeight - h - 8, Math.max(8, e.clientY + 12)) + 'px';
}
document.addEventListener('pointerdown', e => {
    if (e.target.closest?.('#wb-part-pop')) return;
    const g = e.target.closest?.('#wb-board .wb-mod[data-uid]'), api = window.picoSimApi;
    const info = g && e.button === 0 && api?.running?.() ? api.inputInfo?.('bench:' + g.dataset.uid) : null;
    if (!info) { closePartPop(); return; }
    e.preventDefault();
    if (info.type === 'hold') { closePartPop(); api.press(info.pin); g.classList.add('wb-pressed'); wbHeld = g; }
    else if (info.type === 'toggle') { closePartPop(); api.toggle(info.pin); g.classList.toggle('wb-pressed'); }
    else openPartPop(g, info, e);
});
['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, () => { if (!wbHeld) return; wbHeld.classList.remove('wb-pressed'); wbHeld = null; window.picoSimApi?.release?.(); }));
window.addEventListener('pico:sim-state', () => setTimeout(() => { markSimInputs(); renderLive(); }, 0));

// ── 열고 닫기 ──
export function openBench(paneTab) {
    const m = $('bench-modal') || shell(); bind(m);
    if (paneTab) { if (['check', 'steps', 'code'].includes(paneTab)) { tab = paneTab; mpane = paneTab; } else mpane = paneTab; }
    opener = document.activeElement;
    m.hidden = false; document.body.classList.add('wb-open'); render();
    requestAnimationFrame(() => m.classList.add('show'));
    setTimeout(() => (window.matchMedia('(max-width: 820px)').matches ? m.querySelector('.wb-mtabs .on') : $('wb-search'))?.focus(), 60);
}
export function closeBench() {
    const m = $('bench-modal'); if (!m || m.hidden) return;
    if (benchStarted && window.picoSimApi?.running()) { window.picoSimApi.stop(); toast('작업대를 닫아서 가상 실행을 멈췄어요.'); }
    benchStarted = false;
    m.classList.remove('show'); document.body.classList.remove('wb-open');
    setTimeout(() => { m.hidden = true; }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
    opener?.focus?.();
}
export function addPart(id, { open = true } = {}) {
    if (!partInfo(id) || !searchParts('', 'all').some(p => p.id === id)) return false;
    change(ps => [...ps, newPart(id)]);
    if (open) { if (!$('bench-modal') || $('bench-modal').hidden) openBench(); }
    return true;
}

let bound = false;
function bind(m) {
    if (bound) return; bound = true;
    m.addEventListener('click', e => {
        if (e.target === m) return closeBench();
        const t = e.target.closest('button, [data-act]'); if (!t) return;
        const a = t.dataset.act;
        if (t.dataset.add) { change(ps => [...ps, newPart(t.dataset.add)]); if (window.matchMedia('(max-width: 820px)').matches) { mpane = 'board'; render(); } return; }
        if (t.dataset.group) { group = t.dataset.group; renderBin(); return; }
        if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
        if (t.dataset.mpane && t.closest('.wb-mtabs')) { mpane = t.dataset.mpane; if (['check', 'steps', 'code'].includes(mpane)) tab = mpane; render(); return; }
        if (a === 'close') return closeBench();
        if (a === 'undo') { if (!history.length) return; parts = JSON.parse(history.pop()); recompute(); save(); lastGen = lastCmp = null; render(); window.refreshCircuit?.(); return; }
        if (a === 'clear') { if (!parts.length || !confirm('작업대의 부품을 모두 뺄까요? (되돌리기로 다시 꽂을 수 있어요)')) return; change(() => []); focusStep = null; return; }
        if (a === 'remove') { change(ps => ps.filter(p => p.uid !== t.dataset.uid)); focusStep = null; return; }
        if (a === 'set-load') { change(ps => ps.map(p => p.uid === t.dataset.uid ? { ...p, load: t.dataset.load } : p)); return; }
        if (a === 'fix') { const p = solved.problems[+t.dataset.i]?.action; if (!p) return;
            if (p.type === 'bus') change(ps => ps.map(x => x.uid === p.uid ? { ...x, bus: p.bus, pins: Object.fromEntries(Object.entries(x.pins || {}).filter(([m]) => !/SDA|SCL/i.test(m))) } : x));
            if (p.type === 'load') change(ps => ps.map(x => x.uid === p.uid ? { ...x, load: p.load } : x));
            return; }
        if (a === 'zoom-in') { zoom = Math.min(3, (zoom || fitZoom()) * 1.25); renderBoardView(); return; }
        if (a === 'zoom-out') { zoom = Math.max(0.4, (zoom || fitZoom()) / 1.25); renderBoardView(); return; }
        if (a === 'zoom-fit') { zoom = 0; renderBoardView(); return; }
        if (a === 'focus') { const i = +t.dataset.step; focusStep = focusStep === i ? null : i; renderBoardView(); renderSteps(); if (window.matchMedia('(max-width: 820px)').matches) { mpane = 'board'; render(); } else scrollToFocus(); return; }
        if (a === 'step-next' || a === 'step-prev' || a === 'step-reset') { stepMove(a); return; }
        if (a === 'gen') { lastGen = buildCode(solved); renderCode(); return; }
        if (a === 'copy' && lastGen) { navigator.clipboard?.writeText(lastGen.code).then(() => toast('코드를 복사했어요.'), () => toast('복사하지 못했어요. 코드를 길게 눌러 복사해요.')); return; }
        if (a === 'insert' && lastGen) { insertCode(lastGen.code); return; }
        if (a === 'insert-run' && lastGen) { if (insertCode(lastGen.code)) startFromBench(); return; }
        if (t.dataset.simAct === 'run') { e.stopPropagation(); startFromBench(); return; }
        if (a === 'compare') { lastCmp = compareCode(cm()?.getValue() || '', solved); renderCode(); return; }
        if (a === 'align-bench') { const code = cm()?.getValue() || ''; const next = alignBenchToCode(parts, solved, code); change(() => next, { keepGen: false }); lastCmp = compareCode(code, solved); renderCode(); toast('작업대 핀을 코드에 맞췄어요. 따라 꽂기 단계도 바뀌었어요.'); return; }
        if (a === 'align-code') { const ed = cm(); if (!ed) return; const r = alignCodeToBench(ed.getValue(), solved);
            if (!r.changed) { toast('자동으로 바꾸지 못했어요. 핀 번호를 변수에 담아 쓰는 코드는 직접 고쳐요.'); return; }
            ed.operation(() => ed.replaceRange(r.code, { line: 0, ch: 0 }, { line: ed.lastLine(), ch: ed.getLine(ed.lastLine()).length }));
            window.dispatchEvent(new Event('pico:code-set')); lastCmp = r.after; renderCode(); toast(`코드에서 ${r.changed}개 부품의 핀 번호를 작업대에 맞췄어요(Ctrl+Z로 되돌리기).`); return; }
    });
    m.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.act === 'pin') { const i = parts.findIndex(p => p.uid === t.dataset.uid), sp = solved.parts.find(p => p.uid === t.dataset.uid); if (i < 0 || !sp || !t.value) return; change(ps => ps.map((p, k) => k === i ? applyChoice(p, sp, t.dataset.m, t.value) : p)); return; }
        if (t.dataset.act === 'load') { change(ps => ps.map(p => p.uid === t.dataset.uid ? { ...p, load: t.value } : p)); return; }
        if (t.dataset.act === 'check') { if (t.checked) checked.add(t.dataset.key); else checked.delete(t.dataset.key); save(); renderSteps(); updateBadges(); }
    });
    let qt = null;
    m.addEventListener('input', e => { if (e.target.id !== 'wb-search') return; clearTimeout(qt); qt = setTimeout(() => { query = e.target.value; renderBin(); }, 80); });
    m.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.stopPropagation(); closeBench(); }
        if (e.key === 'Enter' && e.target.id === 'wb-search') { const first = m.querySelector('#wb-list [data-add]'); if (first) first.click(); }
    });
}
const fitZoom = () => { const b = $('wb-board'), svg = b?.querySelector('svg'); return svg && b.clientWidth ? b.clientWidth / svg.viewBox.baseVal.width : 1; };
function scrollToFocus() { const el = $('wb-board')?.querySelector('.focus'); el?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
function stepMove(a) {
    if (a === 'step-reset') { lay.steps.forEach(s => checked.delete(stepKey(s))); focusStep = 0; save(); }
    else {
        const cur = focusStep ?? lay.steps.findIndex(s => !checked.has(stepKey(s)));
        if (a === 'step-next') { if (cur >= 0 && lay.steps[cur]) checked.add(stepKey(lay.steps[cur])); focusStep = Math.min(lay.steps.length - 1, (cur < 0 ? lay.steps.length - 1 : cur + 1)); }
        else focusStep = Math.max(0, (cur < 0 ? lay.steps.length : cur) - 1);
        save();
    }
    renderSteps(); renderBoardView(); updateBadges(); scrollToFocus();
    $('wb-steps')?.querySelector('.wb-step.focus')?.scrollIntoView?.({ block: 'nearest' });
}
function insertCode(code) {
    const ed = cm(); if (!ed) { toast('편집기를 찾지 못했어요.'); return; }
    const cur = ed.getValue().trim();
    if (cur && cur !== code.trim() && !confirm('편집기의 코드를 작업대 코드로 바꿀까요?\n(Ctrl+Z로 되돌릴 수 있어요)')) return false;
    ed.operation(() => ed.replaceRange(code, { line: 0, ch: 0 }, { line: ed.lastLine(), ch: ed.getLine(ed.lastLine()).length }));
    window.dispatchEvent(new Event('pico:code-set'));
    lastCmp = compareCode(code, solved); renderCode();
    toast('편집기에 넣었어요. [실행]을 누른 뒤 회로 그림의 버튼이나 센서를 바로 눌러 보세요.');
    return true;
}
// 작업대 창 안에서 가상 실행을 시작한다. 창을 닫으면 여기서 시작한 실행은 멈춘다(돌던 실행이 남지 않게).
let benchRunAt = 0, benchStarted = false;
function startFromBench() {
    if (document.body.classList.contains('board-connected')) { toast('보드가 연결돼 있어요. 가상 실행은 보드 연결을 끊은 뒤에 해요.'); return; }
    benchRunAt = Date.now(); $('sim-run-btn')?.click();
}
function toast(msg) { import('./ui.js?v=sinabro52').then(m => m.showToast(msg, 'info')).catch(() => {}); }

// 실행할 때: 220V 부하는 막고, 코드↔작업대 비교를 실행 결과 창에 적는다
function onRunClick(e) {
    const run = e.target.closest?.('#sim-run-btn'); if (!run || !parts.length) return;
    if (solved.parts.some(p => p.id === 'relay' && p.load === 'ac220')) {
        e.preventDefault(); e.stopImmediatePropagation();
        toast('작업대의 릴레이 부하가 220V예요. 안전한 방법으로 바꾼 뒤 실행해요.');
        openBench('check'); return;
    }
    floatNoted = new Set(); benchStarted = Date.now() - benchRunAt < 400;
    const code = cm()?.getValue() || '';
    const c = compareCode(code, solved);
    setTimeout(() => {
        if (c.ok) appendConsole(`[작업대] 코드와 작업대 배선이 모두 맞아요 ✓ (부품 ${solved.parts.length}개)`, { line: true, kind: 'sensor' });
        else {
            const bad = c.items.filter(i => i.status !== 'ok');
            appendConsole(`[작업대] 코드와 배선이 다른 곳 ${bad.length}개: ` + bad.slice(0, 3).map(i => i.status === 'diff' ? `${i.name} ${i.diffs.map(d => `${d.m.replace(/\s*\(.*\)/, '')} 코드 ${d.code}·작업대 ${d.bench}`).join(', ')}` : i.status === 'unused' ? `${i.name}(코드에서 안 씀)` : `${i.name}(코드에만 ${i.pins.join(',')})`).join(' / ') + ' → [작업대] → 코드 탭에서 맞춰요.', { line: true, kind: 'error' });
        }
    }, 80);
}

export function initWorkbench() {
    load();
    // 머리글 [작업대] (index.html) + 시뮬레이터 안 바로가기
    $('open-bench-btn')?.addEventListener('click', () => openBench());
    const area = document.getElementById('pico-draggable-area');
    if (area && !$('sim-bench-btn')) {
        area.insertAdjacentHTML('beforeend', `<button type="button" id="sim-bench-btn" class="sim-bench-btn" title="브레드보드 작업대 열기"><span class="material-symbols-rounded" aria-hidden="true">cable</span>작업대<b id="sim-bench-count" hidden></b></button>`);
        $('sim-bench-btn').addEventListener('click', e => { e.stopPropagation(); openBench(); });
        $('sim-bench-btn').addEventListener('pointerdown', e => e.stopPropagation());
    }
    // 센서 가이드의 [작업대에 꽂기]
    document.addEventListener('click', e => {
        const t = e.target.closest?.('[data-bench-add]'); if (!t) return;
        document.getElementById('close-sensor-guide')?.click();
        addPart(t.dataset.benchAdd);
        openBench('steps');
    });
    document.addEventListener('click', onRunClick, true);
    window.addEventListener('pico:sim-state', e => { if (e.detail?.running) floatNoted = new Set(); });
    // 바로가기 주소 ?bench=mq2,dht11
    const q = new URLSearchParams(location.search).get('bench');
    if (q) {
        const ids = q.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).slice(0, 8);
        const known = ids.filter(id => searchParts('', 'all').some(p => p.id === id));
        if (known.length) { change(ps => [...ps.filter(p => !known.includes(p.id)), ...known.map(id => newPart(id))]); setTimeout(() => openBench('steps'), 50); }
    }
    updateBadges();
    if (parts.length) setTimeout(() => window.refreshCircuit?.(), 0);
    window.picoBench = { open: openBench, close: closeBench, add: addPart, parts: () => parts.map(p => ({ ...p })), solved: () => solved, active: benchActive };
}
