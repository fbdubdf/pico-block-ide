// files.js — 프로젝트 파일 탭: main.py + 내가 만든 모듈(mylib.py 등) + 라이브러리 (2026-10-27)
//  · 편집기 위 탭으로 파일을 오가며 편집. 이 브라우저에 자동 저장(localStorage).
//  · Run(가상 실행): main.py가 import 하는 내 파일을 함께 실행한다(bundle).
//  · Run(실제 Pico): 바뀐 내 파일과 필요한 /lib 드라이버를 먼저 보드에 올린 뒤 main.py를 실행한다(syncToBoard).
import { getCode, setCode, codeEditor } from './editor.js?v=sinabro52';
import { isSerialConnected, appendConsole } from './serial.js?v=sinabro52';
import { LIBS, listFiles, writeFile, installLib, openBoardFiles } from './board.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';
import { classify, importsOf as libImports, filesFor, checkProject, loadIndex, CURATED, escLib } from './libs.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'sinabro_project_files', MAX_FILES = 12, MAX_SIZE = 60000;
// 펌웨어에 들어 있거나 가상 실행기가 직접 흉내 내는 모듈: 파일이 없어도 된다
const BUILTIN = new Set('machine time utime dht onewire ds18x20 neopixel math random urandom os uos sys json ujson network socket usocket urequests requests rp2 gc struct ustruct binascii ubinascii micropython _thread select uselect bluetooth aioble umqtt asyncio uasyncio array collections re ure hashlib uhashlib io uio errno framebuf ntptime mip'.split(' '));
// 우리 사이트 /lib 드라이버: 모듈 이름 → LIBS 항목 이름
const SITE_LIB = {};
for (const [name, [files]] of Object.entries(LIBS)) for (const f of files) SITE_LIB[f.replace(/\.py$/, '')] = name;
SITE_LIB.bme280 = 'BME280';

export const validName = n => /^(lib\/)?[A-Za-z_][A-Za-z0-9_]{0,40}\.(py|txt|csv|json)$/.test(n);
const modName = f => f.replace(/^lib\//, '').replace(/\.py$/, '');
let P = null;   // { files: [{name, code}], active }

function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.files?.length && s.files.every(f => validName(f.name) && typeof f.code === 'string')) return s; } catch { /* 새로 시작 */ }
    return null;
}
let saveTimer = null;
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { showToast('파일을 이 브라우저에 저장하지 못했어요(저장 공간 부족).', 'error'); } }, 400); }
const file = n => P.files.find(f => f.name === n);
const active = () => file(P.active) || P.files[0];
export const projectFiles = () => (syncActive(), P.files.map(f => ({ ...f })));

// 편집기 내용 → 지금 탭
function syncActive() { if (!P) return; const f = active(); const code = getCode(); if (f && f.code !== code) { f.code = code; persist(); } }
function select(name) {
    syncActive(); const f = file(name); if (!f) return;
    P.active = name; switching = true; setCode(f.code); switching = false;
    const input = $('project-name'); if (input) input.value = name;
    persist(); render();
    window.dispatchEvent(new CustomEvent('pico:file-switch', { detail: name }));
}
let switching = false;

function addFile(name, code = '') {
    name = name.trim();
    if (!/\.\w+$/.test(name)) name += '.py';
    if (!validName(name)) { showToast('파일 이름은 영어·숫자·밑줄만 쓸 수 있어요(예: mylib.py). 숫자로 시작하면 안 돼요.', 'error'); return false; }
    if (file(name)) { select(name); return true; }
    if (P.files.length >= MAX_FILES) { showToast(`파일은 ${MAX_FILES}개까지 만들 수 있어요.`, 'error'); return false; }
    if (code.length > MAX_SIZE) { showToast('파일이 너무 커요(60KB까지).', 'error'); return false; }
    if (name !== 'main.py' && BUILTIN.has(modName(name))) { showToast(`'${modName(name)}'는 이미 있는 모듈 이름이라 헷갈려요. 다른 이름을 쓰세요.`, 'error'); return false; }
    syncActive(); P.files.push({ name, code }); select(name); return true;
}
function removeFile(name) {
    if (name === 'main.py') return;
    if (!confirm(`'${name}' 파일을 프로젝트에서 지울까요? (보드에 올린 파일은 그대로 남아요)`)) return;
    P.files = P.files.filter(f => f.name !== name);
    if (P.active === name) { P.active = 'main.py'; switching = true; setCode(file('main.py').code); switching = false; $('project-name').value = 'main.py'; }
    persist(); render();
}
function renameActive(next) {
    const f = active(); next = next.trim(); if (!/\.\w+$/.test(next)) next += '.py';
    if (next === f.name) return true;
    if (f.name === 'main.py') { showToast('main.py는 보드가 켜질 때 실행되는 파일이라 이름을 바꾸지 않아요. 새 파일은 [새 파일]로 만드세요.', 'info'); return false; }
    if (!validName(next) || file(next) || next === 'main.py') { showToast('그 이름은 쓸 수 없어요(영어·숫자·밑줄, 겹치지 않게).', 'error'); return false; }
    f.name = next; P.active = next; persist(); render(); return true;
}

// ── import 찾기 ──
export function importsOf(code) {
    const out = [];
    for (const raw of String(code).split('\n')) {
        const line = raw.replace(/#.*/, '').trim(); let m;
        if ((m = /^import\s+(.+)$/.exec(line))) for (const part of m[1].split(',')) { const [mod, alias] = part.trim().split(/\s+as\s+/); if (mod) out.push({ mod: mod.split('.')[0], alias: (alias || mod).trim(), names: null, line: raw }); }
        else if ((m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(line))) out.push({ mod: m[1].split('.')[0], alias: null, names: m[2].replace(/[()]/g, '').split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean), line: raw });
    }
    return out;
}
// 가상 실행용: main.py + 내 모듈을 한 코드로 합친다. 모듈 코드를 앞에 두고 'mylib.이름' → '이름'.
export function bundle(files = projectFiles(), entry = 'main.py') {
    const byMod = Object.fromEntries(files.filter(f => /\.py$/.test(f.name)).map(f => [modName(f.name), f]));
    const done = new Set(), parts = [], missing = new Set(), used = [], external = new Set();
    const ownMods = new Set(Object.keys(byMod));
    const strip = (code, mods) => {
        let c = code;
        for (const im of importsOf(code)) if (mods.has(im.mod)) {
            c = c.replace(im.line, im.line.replace(/\S.*/, 'pass  # ' + im.line.trim()));
            if (im.alias) c = c.replace(new RegExp('\\b' + im.alias.replace('.', '\\.') + '\\.(?=[A-Za-z_])', 'g'), '');
        }
        return c;
    };
    const visit = (f, isEntry) => {
        const imps = importsOf(f.code), mods = new Set();
        for (const im of imps) {
            if (byMod[im.mod] && byMod[im.mod] !== f && !SITE_LIB[im.mod]) { mods.add(im.mod); if (!done.has(im.mod)) { done.add(im.mod); visit(byMod[im.mod], false); used.push(byMod[im.mod].name); } }
            else if (!byMod[im.mod]) {
                const full = libImports(im.line)[0]?.mod || im.mod, k = classify(full, ownMods);
                if (['unknown', 'typo', 'wrong'].includes(k.kind)) missing.add(full);
                else if (k.kind === 'curated' || k.kind === 'mip') external.add(full);
            }
        }
        let code = strip(f.code, mods);
        if (!isEntry) code = code.replace(/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/gm, 'if False:  # (모듈로 불러올 때는 실행 안 함)');
        parts.push(isEntry ? code : `# ── ${f.name} ──\n${code}`);
    };
    const main = files.find(f => f.name === entry) || files[0];
    visit(main, true);
    return { code: parts.join('\n'), used, missing: [...missing], external: [...external] };
}
// 실행할 코드: 내 모듈을 고치고 있어도 Run은 main.py를 돌린다
export function runTarget() {
    syncActive();
    const a = active();
    if (a.name === 'main.py' || !/\.py$/.test(a.name)) return 'main.py';
    const main = file('main.py');
    return main && importsOf(main.code).some(im => im.mod === modName(a.name)) ? 'main.py' : a.name;
}

// ── 실제 Pico: 바뀐 파일·필요한 드라이버 올리기 ──
const sent = new Map(); let boardList = null;   // 연결마다 새로
window.addEventListener('pico-connection-change', () => { sent.clear(); boardList = null; });
const h = s => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return x + ':' + s.length; };
export async function syncToBoard(entry = 'main.py', { all = false } = {}) {
    syncActive();
    const files = P.files, main = file(entry) || active(), msgs = [];
    // 필요한 것: entry가 (간접으로) import 하는 내 파일 + 외부 라이브러리(사이트·이름난 드라이버·micropython-lib)
    const need = new Set(), ext = new Set(), seen = new Set(), own = new Set(files.filter(x => /\.py$/.test(x.name)).map(x => modName(x.name)));
    const walk = f => { if (seen.has(f.name)) return; seen.add(f.name); for (const im of libImports(f.code)) { const o = files.find(x => /\.py$/.test(x.name) && modName(x.name) === im.top); if (o) { need.add(o.name); walk(o); } else ext.add(im.mod); } };
    walk(main);
    const targets = all ? files.filter(f => f.name !== 'main.py') : files.filter(f => need.has(f.name));
    for (const f of targets) {
        const path = '/' + f.name;
        if (!all && sent.get(path) === h(f.code)) continue;
        appendConsole(`[파일] ${path} 보드에 올리는 중…`, { line: true, kind: 'sensor' });
        await writeFile(path, new TextEncoder().encode(f.code)); sent.set(path, h(f.code)); msgs.push(path);
    }
    await loadIndex();
    const todo = [...ext].map(m => [m, classify(m, own)]).filter(([, k]) => ['site', 'curated', 'mip'].includes(k.kind));
    if (todo.length) {
        if (!boardList) { try { boardList = new Set((await listFiles()).files.map(([p]) => p)); } catch { boardList = new Set(); } }
        const done = new Set();
        while (todo.length) {
            const [mod, k] = todo.shift(); if (done.has(mod)) continue; done.add(mod);
            const list = await filesFor(k), miss = list.filter(f => !boardList.has(f.path));
            const from = k.kind === 'mip' ? 'micropython-lib(공식)' : k.kind === 'curated' ? `${k.repo} · ${k.license}` : '이 사이트';
            if (miss.length) appendConsole(`[라이브러리] ${mod}가 보드에 없어 설치해요 (${from}): ${miss.map(f => f.path).join(', ')}`, { line: true, kind: 'sensor' });
            for (const f of list) {
                const bytes = await f.get();
                if (!boardList.has(f.path)) { await writeFile(f.path, bytes); boardList.add(f.path); msgs.push(f.path); }
                // 그 라이브러리가 또 쓰는 것(예: pico_i2c_lcd → lcd_api)
                if (/\.py$/.test(f.path) && k.kind !== 'mip') for (const im of libImports(new TextDecoder().decode(bytes))) { const kk = classify(im.mod, own); if (['site', 'curated', 'mip'].includes(kk.kind) && !done.has(im.mod)) todo.push([im.mod, kk]); }
            }
        }
    }
    if (all) { await writeFile('/main.py', new TextEncoder().encode(file('main.py').code)); msgs.push('/main.py'); }
    return msgs;
}

// ── 라이브러리 줄: import를 읽어 무엇인지·문제가 있는지 보여 준다 ──
const KIND_TEXT = { firmware: ['check_circle', '기본 포함'], project: ['description', '내 파일'], site: ['inventory_2', '자동 설치'], curated: ['inventory_2', '자동 설치'], mip: ['cloud_download', '자동 설치'], wrong: ['block', '다른 보드용'], typo: ['spellcheck', '이름 확인'], unknown: ['help', '찾을 수 없음'], checking: ['hourglass_empty', '확인 중'] };
let checkTimer = null, checkSeq = 0, lastCheck = null;
function scheduleCheck(ms = 900) { clearTimeout(checkTimer); checkTimer = setTimeout(runCheck, ms); }
async function runCheck() {
    const seq = ++checkSeq; syncActive();
    let r; try { r = await checkProject(P.files); } catch { return; }
    if (seq !== checkSeq) return;
    lastCheck = r; renderLibs();
    window.dispatchEvent(new CustomEvent('pico:libs-checked', { detail: r }));
}
export const lastLibCheck = () => lastCheck;
export async function checkNow() { clearTimeout(checkTimer); await runCheck(); return lastCheck; }
function itemTitle(it) {
    if (it.kind === 'site') return '이 사이트의 드라이버. Pico에서 Run 하면 보드 /lib에 없을 때 자동 설치';
    if (it.kind === 'curated') return `${it.what} · 출처 github.com/${it.repo} (${it.license}, 커밋 고정·해시 확인). Pico에서 Run 하면 자동 설치. 가상 실행은 흉내 내지 않아요`;
    if (it.kind === 'mip') return `MicroPython 공식 저장소(micropython-lib)의 ${it.pkg}. Pico에서 Run 하면 USB로 자동 설치(와이파이 필요 없음). 가상 실행은 흉내 내지 않아요`;
    if (it.kind === 'firmware') return 'Pico 2 W 펌웨어에 들어 있어요. 설치할 필요 없음';
    if (it.kind === 'project') return '프로젝트 안의 내 파일';
    return it.why || '';
}
function renderLibs() {
    const box = $('lib-strip'); if (!box || !lastCheck) return;
    const { items, problems } = lastCheck, show = items.filter(i => i.kind !== 'firmware');
    // 펌웨어 기본 모듈만 쓰고 문제도 없으면 줄을 감춘다(편집기 공간 아끼기)
    box.hidden = !show.length && !problems.length;
    if (box.hidden) { box.innerHTML = ''; return; }
    const here = problems.filter(p => p.file === active().name), other = problems.length - here.length;
    box.innerHTML = `<div class="ls-row"><span class="ls-label">라이브러리</span>${show.map(it => { const [ic, tx] = KIND_TEXT[it.kind] || KIND_TEXT.unknown; return `<span class="ls-chip ls-${it.kind}" title="${escLib(itemTitle(it))}" tabindex="0"><span class="material-symbols-rounded" aria-hidden="true">${ic}</span>${escLib(it.mod)} <small>${tx}</small></span>`; }).join('')}${items.length > show.length ? `<span class="ls-more" title="${escLib(items.filter(i => i.kind === 'firmware').map(i => i.mod).join(', '))}">기본 모듈 ${items.length - show.length}개 ✓</span>` : ''}
      <span class="ls-sum ${problems.length ? 'bad' : 'good'}">${problems.length ? `문제 ${problems.length}개` : '✓ 검사 통과'}</span></div>
      ${here.length ? `<ul class="ls-problems${box.classList.contains('open') ? '' : ' folded'}">${here.map((p, i) => `<li><button type="button" class="ls-line" data-ls-go="${p.n}" title="이 줄로 가기">${p.n}줄</button> ${escLib(p.text)}${p.fix ? ` <button type="button" class="ls-fix" data-ls-fix="${i}">'${escLib(p.fix.to)}'(으)로 고치기</button>` : ''}</li>`).join('')}</ul>${here.length > 1 ? `<button type="button" class="ls-toggle" data-ls-toggle>${box.classList.contains('open') ? '접기' : `문제 ${here.length}개 모두 보기`}</button>` : ''}` : ''}
      ${other ? `<p class="ls-other">다른 파일에 문제 ${other}개: ${[...new Set(problems.filter(p => p.file !== active().name).map(p => p.file))].map(f => `<button type="button" class="ls-line" data-ls-file="${escLib(f)}">${escLib(f)}</button>`).join(' ')}</p>` : ''}`;
    box._here = here;
}
function applyFix(p) {
    const f = file(p.fix.file); if (!f) return;
    syncActive();
    const re = new RegExp('(?<![\\w.])' + p.fix.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])', 'g');
    const next = f.code.replace(re, p.fix.to);
    if (next === f.code) return;
    f.code = next; if (f.name === active().name) { switching = true; setCode(next); switching = false; }
    persist(); scheduleCheck(50); showToast(`'${p.fix.from}' → '${p.fix.to}'로 고쳤어요.`, 'success');
}

// ── 화면 ──
function render() {
    const bar = $('file-tabs'); if (!bar) return;
    const a = active();
    const main = file('main.py'), imported = new Set(main ? importsOf(main.code).map(i => i.mod) : []);
    bar.innerHTML = `<div class="ft-list" role="tablist" aria-label="프로젝트 파일">${P.files.map(f => `<div class="ft-tab${f.name === a.name ? ' active' : ''}" role="presentation">
        <button type="button" role="tab" aria-selected="${f.name === a.name}" data-ft="${esc(f.name)}" title="${f.name === 'main.py' ? '보드가 켜지면 실행되는 파일' : imported.has(modName(f.name)) ? 'main.py가 import 하는 파일' : 'main.py에서 아직 import 하지 않은 파일'}"><span class="material-symbols-rounded" aria-hidden="true">${f.name === 'main.py' ? 'play_circle' : /^lib\//.test(f.name) ? 'inventory_2' : 'description'}</span>${esc(f.name)}${f.name !== 'main.py' && /\.py$/.test(f.name) && !imported.has(modName(f.name)) ? ' <small>안 씀</small>' : ''}</button>
        ${f.name === 'main.py' ? '' : `<button type="button" class="ft-x" data-ft-del="${esc(f.name)}" aria-label="${esc(f.name)} 지우기" title="프로젝트에서 지우기">×</button>`}</div>`).join('')}</div>
      <div class="ft-actions"><button type="button" class="ft-btn" id="ft-new" title="새 파일(내 모듈) 만들기"><span class="material-symbols-rounded" aria-hidden="true">note_add</span>새 파일</button>
        <label class="ft-btn" for="ft-up" title="내 컴퓨터의 .py 파일을 프로젝트에 넣기"><span class="material-symbols-rounded" aria-hidden="true">upload_file</span>올리기</label><input type="file" id="ft-up" accept=".py,.txt,.csv,.json" multiple hidden>
        <button type="button" class="ft-btn" id="ft-board" title="Pico 보드 안의 파일 보기·저장, 라이브러리 설치"><span class="material-symbols-rounded" aria-hidden="true">developer_board</span>보드 파일</button>
        <button type="button" class="ft-btn" id="ft-help" title="파일과 라이브러리 쓰는 법" aria-label="파일과 라이브러리 쓰는 법"><span class="material-symbols-rounded" aria-hidden="true">help</span></button></div>`;
}
function helpHTML() {
    const main = file('main.py'), b = bundle(), libs = [...new Set(importsOf(main?.code || '').map(i => SITE_LIB[i.mod]).filter(Boolean))];
    return `<ol class="ft-help">
      <li><b>main.py</b>가 시작 파일이에요. Run을 누르면 언제나 main.py부터 실행해요(다른 탭을 보고 있어도).</li>
      <li>함수를 따로 모으고 싶으면 <b>[새 파일]</b>로 <code>mylib.py</code>를 만들고, main.py 맨 위에 <code>import mylib</code> 또는 <code>from mylib import 함수이름</code>을 써요.</li>
      <li><b>라이브러리는 코드에서 자동으로 알아봐요.</b> <code>import</code>를 쓰면 편집기 위 '라이브러리' 줄에 무엇인지 나와요: 펌웨어 기본 · 이 사이트 드라이버(<code>ssd1306</code>, <code>mpu6050</code> 등) · 이름난 드라이버(${Object.keys(CURATED).join(', ')}) · MicroPython 공식 저장소(<code>umqtt.simple</code>, <code>nrf24l01</code>, <code>sdcard</code> 등 100여 개). Pico에서 Run 하면 보드에 없는 것만 <code>/lib</code>에 자동 설치해요(와이파이 필요 없음).</li>
      <li>이름이 틀리면 알려 줘요: 없는 모듈, 대소문자(<code>SSD1306</code>), 다른 보드용(<code>RPi.GPIO</code>, <code>board</code>), 모듈에 없는 이름(<code>from umqtt.simple import MQTClient</code>, <code>time.delay</code>). [고치기]를 누르면 바로 바뀌어요.</li>
      <li>그 밖의 라이브러리 파일(.py)을 받았다면 <b>[올리기]</b>로 프로젝트에 넣으면 돼요.</li>
      <li>Pico에서 Run 하면 바뀐 파일을 먼저 보드에 올리고 main.py를 실행해요. 컴퓨터 없이 돌리려면 <b>보드 파일 → 프로젝트 전체를 보드에 저장</b>.</li></ol>
      <p class="aa-muted">지금 프로젝트: ${P.files.map(f => esc(f.name)).join(', ')}${b.used.length ? ` · main.py가 쓰는 내 파일: ${b.used.map(esc).join(', ')}` : ''}${libs.length ? ` · 필요한 드라이버: ${libs.map(esc).join(', ')}` : ''}${b.missing.length ? ` · <b style="color:#b3261e">없는 모듈: ${b.missing.map(esc).join(', ')}</b>` : ''}</p>
      <p class="aa-muted">파일은 이 브라우저에 저장돼요. 다른 컴퓨터에서 이어 하려면 ☁ 저장(파일마다) 또는 보드에 저장하세요.</p>`;
}
function openHelp() {
    let m = $('ft-help-modal');
    if (!m) { m = document.createElement('div'); m.id = 'ft-help-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="modal-content class-modal"><div class="modal-header"><h2><span class="material-symbols-rounded">folder_code</span> 파일 · 라이브러리 쓰는 법</h2><button type="button" class="close-btn" id="close-ft-help" aria-label="닫기">&times;</button></div><div class="modal-body" id="ft-help-body"></div></div>`;
        document.body.append(m); $('close-ft-help').onclick = () => m.classList.remove('active'); m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); }); }
    $('ft-help-body').innerHTML = helpHTML(); m.classList.add('active');
}

export function initFiles() {
    const view = $('code-view'); if (!view || $('file-tabs')) return;
    const bar = document.createElement('div'); bar.id = 'file-tabs'; bar.className = 'file-tabs';
    view.parentElement.insertBefore(bar, view);
    const strip = document.createElement('div'); strip.id = 'lib-strip'; strip.className = 'lib-strip'; strip.hidden = true; strip.setAttribute('aria-live', 'polite');
    view.parentElement.insertBefore(strip, view);
    strip.addEventListener('click', e => {
        const fx = e.target.closest('[data-ls-fix]'); if (fx) { applyFix(strip._here[+fx.dataset.lsFix]); return; }
        const go = e.target.closest('[data-ls-go]'); if (go && codeEditor) { const n = +go.dataset.lsGo - 1; codeEditor.focus(); codeEditor.setCursor({ line: n, ch: 0 }); codeEditor.scrollIntoView({ line: n, ch: 0 }, 80); return; }
        const fl = e.target.closest('[data-ls-file]'); if (fl) select(fl.dataset.lsFile);
        if (e.target.closest('[data-ls-toggle]')) { strip.classList.toggle('open'); renderLibs(); }
    });
    P = load() || { files: [{ name: 'main.py', code: getCode() }], active: 'main.py' };
    if (!file('main.py')) P.files.unshift({ name: 'main.py', code: '' });
    const a = active(); if (getCode() !== a.code) { switching = true; setCode(a.code); switching = false; }
    $('project-name').value = a.name;
    render();
    codeEditor?.on('change', () => { if (!switching) syncActive(); scheduleCheck(); });
    window.addEventListener('pico:file-switch', () => { renderLibs(); scheduleCheck(200); });
    scheduleCheck(300);
    // 다른 기능(AI·불러오기·공유·길잡이)이 편집기 코드를 바꾸면 지금 탭 내용이 바뀐 것
    window.addEventListener('pico:code-set', () => { if (!switching) syncActive(); scheduleCheck(); });
    bar.addEventListener('click', e => {
        const t = e.target.closest('[data-ft]'); if (t) { select(t.dataset.ft); return; }
        const d = e.target.closest('[data-ft-del]'); if (d) { removeFile(d.dataset.ftDel); return; }
        if (e.target.closest('#ft-new')) { const n = prompt('새 파일 이름 (예: mylib.py)\n만든 뒤 main.py에서 import mylib 처럼 불러 써요.', 'mylib.py'); if (n) addFile(n, `# ${n.replace(/\.py$/, '')} — main.py에서 import 해서 쓰는 내 모듈\n\n\ndef hello(name):\n    return "안녕, " + name\n`); }
        if (e.target.closest('#ft-help')) openHelp();
        if (e.target.closest('#ft-board')) openBoardFiles();
    });
    bar.addEventListener('change', async e => {
        if (e.target.id !== 'ft-up') return;
        for (const f of [...e.target.files]) {
            if (f.size > MAX_SIZE) { showToast(`${f.name}: 60KB보다 커서 넣지 않았어요.`, 'error'); continue; }
            const name = f.name.replace(/[^\w.]/g, '_'), text = await f.text();
            if (name === 'main.py') { if (confirm('main.py를 올린 파일 내용으로 바꿀까요?')) { syncActive(); file('main.py').code = text; select('main.py'); } continue; }
            if (file(name) && !confirm(`${name}이 이미 있어요. 올린 내용으로 바꿀까요?`)) continue;
            if (file(name)) { file(name).code = text; select(name); } else addFile(name, text);
        }
        e.target.value = '';
    });
    // 이름 칸을 고치면 지금 파일 이름이 바뀐다
    $('project-name').addEventListener('change', e => { if (!renameActive(e.target.value)) e.target.value = active().name; });
    window.picoProject = { bundle, runTarget, syncToBoard, files: projectFiles, context, open: openFromBoard, lastCheck: lastLibCheck, checkNow };
}
// 보드에서 '편집기로' 연 파일: 같은 이름 탭이 있으면 바꿀지 묻고, 없으면 새 탭
function openFromBoard(name, text) {
    if (name === 'main.py' || file(name)) { if (!confirm(`프로젝트의 ${name}을 보드의 내용으로 바꿀까요?`)) return; syncActive(); file(name).code = text; select(name); return; }
    if (!validName(name)) name = name.split('/').pop().replace(/[^\w.]/g, '_');
    addFile(name, text);
}
// AI에게 보낼 '현재 코드': 지금 파일 + main.py가 쓰는 내 파일
export function context() {
    syncActive(); const a = active(), b = bundle();
    const others = P.files.filter(f => f.name !== a.name && (f.name === 'main.py' || b.used.includes(f.name)));
    return others.length ? `# === ${a.name} (지금 보고 있는 파일) ===\n${a.code}\n` + others.map(f => `\n# === ${f.name} ===\n${f.code}`).join('\n') : a.code;
}
