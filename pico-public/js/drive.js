// drive.js — Google 드라이브 자동 동기화 (처음 한 번 동의를 받는다)
//  · 권한은 drive.file 하나만: 이 앱이 만든 파일만 보고 쓸 수 있다(학생 드라이브의 다른 파일은 볼 수 없음).
//  · 드라이브의 "시나브로 Pico" 폴더에 편집기 파일 이름 그대로 저장한다. 코드를 고치면 5초 뒤 자동 저장.
//  · Google 접근 토큰은 메모리에만 두고(약 1시간), 만료되면 "다시 연결"을 눌러야 한다(브라우저가 팝업을 막기 때문).
import { getAccount, onAccount } from './school.js?v=sinabro52';
import { getCode } from './editor.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = '시나브로 Pico';
const API = 'https://www.googleapis.com';
const $ = id => document.getElementById(id);

let token = null, tokenExp = 0, folderId = null, timer = null, lastSaved = '', status = 'off';
let sessionEpoch = 0, sessionController = new AbortController(), syncing = false, syncAgain = false;
const consentKey = () => 'sinabro_drive_consent:' + (getAccount().user?.id || 'anon');
export const getConsent = () => { try { return localStorage.getItem(consentKey()); } catch { return null; } };       // 'yes' | 'no' | null
const setConsent = v => { try { localStorage.setItem(consentKey(), v); } catch {} };
export const driveStatus = () => status;

function setStatus(s, detail = '') {
    status = s;
    const b = $('drive-sync-btn'); if (!b) return;
    const map = { off: ['cloud_off', '드라이브 동기화 꺼짐'], need: ['cloud_sync', '드라이브 다시 연결 필요'], saving: ['cloud_upload', '드라이브에 저장 중…'], ok: ['cloud_done', '드라이브에 저장됨'], error: ['error', '드라이브 저장 실패'] };
    const [ic, label] = map[s] || map.off;
    b.innerHTML = `<span class="material-symbols-rounded">${ic}</span>`;
    b.title = label + (detail ? ` · ${detail}` : '');
    b.setAttribute('aria-label', b.title);
    b.dataset.state = s;
}

// Google 드라이브 권한(drive.file) 받기 (2026-10-20): Firebase 로그인 대신 학교 서버의 연결 창에서 Google 토큰을 받는다.
// Firebase 팝업은 사파리·앱 안 브라우저·쿠키 차단에서 'missing initial state' 오류가 났다. 이 방식은 Firebase를 거치지 않는다.
import { SCHOOL_SERVER } from './config.js';
const BRIDGE = SCHOOL_SERVER.replace(/\/+$/, '');
function connect() {
    return new Promise((resolve, reject) => {
        if (!BRIDGE) return reject(new Error('이 판에는 학교 서버가 설정되어 있지 않아 드라이브 연결을 쓸 수 없어요(js/config.js).'));
        const w = window.open(BRIDGE + '/drive-bridge.html', 'sinabro-drive', 'width=520,height=640');
        if (!w) return reject(new Error('팝업이 막혔어요. 주소창 오른쪽의 팝업 차단 아이콘을 눌러 허용한 뒤 다시 눌러 주세요.'));
        const email = getAccount().user?.email || '', epoch = sessionEpoch; let finished = false;
        const timeout = setTimeout(() => done(new Error('연결 시간이 초과되었습니다. 다시 연결해 주세요.')), 300000);
        const done = (err, v) => { if (finished) return; finished = true; clearTimeout(timeout); clearInterval(poll); window.removeEventListener('message', onMsg); err ? reject(err) : resolve(v); };
        const onMsg = e => {
            if (e.origin !== BRIDGE || e.source !== w) return;
            if (epoch !== sessionEpoch) return done(new Error('계정이 변경되어 연결을 중단했습니다.'));
            if (e.data?.type === 'sinabro-drive-ready' && email) w.postMessage({ type: 'sinabro-drive-hint', email }, BRIDGE);
            if (e.data?.type === 'sinabro-drive-token' && typeof e.data.token === 'string') {
                token = e.data.token; tokenExp = Date.now() + Math.max(60, (+e.data.expires_in || 3600) - 300) * 1000; folderId = null; done(null, true);
            }
        };
        window.addEventListener('message', onMsg);
        const poll = setInterval(() => { if (w.closed) done(new Error('연결 창을 닫았어요. 다시 눌러 주세요.')); }, 700);
    });
}
export const _setTokenForTest = (t, exp = Date.now() + 3600e3) => { token = t; tokenExp = exp; folderId = null; };

function currentSession() { return { epoch: sessionEpoch, token, signal: sessionController.signal }; }
function requireSession(session) {
    if (session.epoch !== sessionEpoch || session.signal.aborted || session.token !== token) throw new Error('계정이 변경되어 드라이브 작업을 중단했습니다.');
    if (!session.token || Date.now() > tokenExp) { token = null; setStatus('need'); throw new Error('드라이브 연결이 만료되었습니다. 구름 버튼을 눌러 다시 연결하세요.'); }
}
async function api(path, opts = {}, session = currentSession()) {
    requireSession(session);
    const control = new AbortController(), stop = () => control.abort(), timeout = setTimeout(stop, 25000);
    session.signal.addEventListener('abort', stop, { once: true });
    try {
        const r = await fetch(API + path, { ...opts, signal: control.signal, redirect: 'error', headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + session.token } });
        requireSession(session);
        if (r.status === 401) { token = null; setStatus('need'); throw new Error('드라이브 연결이 만료되었습니다.'); }
        if (!r.ok) { let why = ''; try { why = (await r.json())?.error?.errors?.[0]?.reason || ''; } catch {}
            if (/accessNotConfigured|SERVICE_DISABLED/i.test(why)) throw new Error('학교 서버의 Google 프로젝트에서 Drive API가 아직 켜져 있지 않아요. 선생님께 알려 주세요.');
            if (/storageQuotaExceeded/i.test(why)) throw new Error('Google 드라이브 저장 공간이 가득 찼어요.');
            throw new Error('드라이브 오류 ' + r.status + (why ? ' · ' + why : '')); }
        const result = r.status === 204 ? null : await r.json(); requireSession(session); return result;
    } catch (error) { if (control.signal.aborted) throw new Error('드라이브 저장이 중단되었습니다. 계정과 연결 상태를 확인하세요.'); throw error; }
    finally { clearTimeout(timeout); session.signal.removeEventListener('abort', stop); }
}
const q = s => encodeURIComponent(s);
async function ensureFolder(session) {
    requireSession(session);
    if (folderId) return folderId;
    const found = await api(`/drive/v3/files?q=${q(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)&spaces=drive`, {}, session);
    folderId = found.files?.[0]?.id || (await api('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) }, session)).id;
    return folderId;
}
export async function saveToDrive(name, code) {
    const session = currentSession(), fid = await ensureFolder(session);
    const safe = String(name || 'main.py').replace(/['\\]/g, '_');
    const found = await api(`/drive/v3/files?q=${q(`name='${safe}' and '${fid}' in parents and trashed=false`)}&fields=files(id)`, {}, session);
    const id = found.files?.[0]?.id;
    const boundary = 'sinabro' + Math.random().toString(36).slice(2);
    const meta = id ? {} : { name: safe, parents: [fid], mimeType: 'text/x-python' };
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: text/x-python; charset=UTF-8\r\n\r\n${code}\r\n--${boundary}--`;
    return api(`/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart&fields=id,name,modifiedTime`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, session);
}

async function syncNow() {
    if (getConsent() !== 'yes') return;
    if (!token) { setStatus('need'); return; }
    if (syncing) { syncAgain = true; return; }
    const name = ($('project-name')?.value || 'main.py').trim() || 'main.py', code = getCode(), saved = name + '\n' + code, epoch = sessionEpoch;
    if (saved === lastSaved) return;
    syncing = true; setStatus('saving');
    try { await saveToDrive(name, code); if (epoch === sessionEpoch) { lastSaved = saved; setStatus('ok', `${name} · ${new Date().toLocaleTimeString()}`); } }
    catch (e) { if (epoch === sessionEpoch && status !== 'need') setStatus('error', e.message); }
    finally { syncing = false; if (syncAgain) { syncAgain = false; clearTimeout(timer); timer = setTimeout(syncNow, 0); } }
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(syncNow, 5000); };

// ── 첫 동의 창 ──
function askConsent() {
    if ($('drive-consent')) return;
    const box = document.createElement('div');
    box.id = 'drive-consent'; box.className = 'modal-overlay active'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'drive-consent-title');
    box.innerHTML = `<div class="modal-content drive-consent">
      <div class="modal-header"><h2 id="drive-consent-title"><span class="material-symbols-rounded">add_to_drive</span> Google 드라이브에 자동 저장할까요?</h2></div>
      <div class="modal-body">
        <p>작성 중인 코드를 내 Google 드라이브의 <b>"${FOLDER}"</b> 폴더에 자동으로 저장합니다. 코드를 고치고 5초가 지나면 저장됩니다.</p>
        <ul><li>이 앱이 만든 파일만 다룹니다. 드라이브의 다른 파일은 보거나 바꾸지 않습니다.</li>
            <li>저장된 파일은 내 드라이브에 있고, 선생님이나 다른 학생은 볼 수 없습니다.</li>
            <li>'동의하고 연결'을 누르면 학교 서버의 작은 창이 열립니다. 거기서 Google 계정을 고르면 됩니다.</li>\n            <li>보안을 위해 연결은 약 1시간 유지됩니다. 끊기면 드라이브 버튼을 눌러 다시 연결합니다.</li>
            <li>언제든 구름 버튼에서 끌 수 있습니다.</li></ul>
        <div class="drive-actions"><button type="button" class="aa-btn primary" data-drive="yes"><span class="material-symbols-rounded">check</span>동의하고 연결</button>
          <button type="button" class="aa-btn" data-drive="later">나중에</button><button type="button" class="aa-btn" data-drive="no">사용 안 함</button></div>
        <p class="aa-muted" id="drive-consent-msg"></p></div></div>`;
    document.body.appendChild(box);
    box.querySelector('[data-drive="yes"]').focus();
    box.addEventListener('click', async e => {
        const v = e.target.closest('[data-drive]')?.dataset.drive; if (!v) return;
        if (v === 'later') { sessionStorage.setItem('sinabro_drive_later', '1'); box.remove(); return; }
        if (v === 'no') { setConsent('no'); setStatus('off'); box.remove(); showToast('드라이브 동기화를 쓰지 않습니다. 구름 버튼에서 다시 켤 수 있어요.', 'info'); return; }
        // 로그인 창이 떠 있는 동안 '나중에'를 눌러 이 창이 사라질 수 있다 → 사라진 창에 글을 쓰지 않는다(예전 JS 오류).
        const yes = box.querySelector('[data-drive="yes"]'); if (yes.disabled) return; yes.disabled = true;
        try { await connect(); setConsent('yes'); box.remove(); showToast('드라이브와 연결했습니다.', 'success'); lastSaved = ''; syncNow(); }
        catch (err) { const msg = err.message;
            const el = box.querySelector('#drive-consent-msg'); if (box.isConnected && el) el.textContent = msg; else showToast(msg, 'error'); }
        finally { yes.disabled = false; }
    });
}

async function onButton() {
    if (getConsent() !== 'yes' || !token) {
        if (getConsent() !== 'yes') return askConsent();
        try { await connect(); lastSaved = ''; await syncNow(); showToast('드라이브와 다시 연결했습니다.', 'success'); } catch (e) { showToast(e.message, 'error'); }
        return;
    }
    if (confirm('드라이브 자동 저장을 끌까요? (드라이브에 저장된 파일은 그대로 남습니다)')) {
        setConsent('no'); sessionEpoch++; sessionController.abort(); sessionController = new AbortController();
        clearTimeout(timer); syncAgain = false; token = null; folderId = null; lastSaved = ''; setStatus('off');
    }
    else syncNow();
}

export function initDrive() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (host && !$('drive-sync-btn')) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'drive-sync-btn'; b.className = 'icon-btn-small drive-btn';
        b.addEventListener('click', onButton); host.appendChild(b);
    }
    setStatus('off');
    document.querySelector('.CodeMirror')?.CodeMirror?.on('change', schedule);
    window.addEventListener('pico:code-set', schedule);
    $('project-name')?.addEventListener('change', schedule);
    onAccount(s => {
        sessionEpoch++; sessionController.abort(); sessionController = new AbortController(); clearTimeout(timer); syncAgain = false;
        token = null; folderId = null; lastSaved = ''; $('drive-consent')?.remove();
        if (!s.user || s.user.role === 'pending') { setStatus('off'); return; }
        const c = getConsent();
        if (c === 'yes') setStatus('need', '구름 버튼을 눌러 연결하세요');
        else if (c === null && !sessionStorage.getItem('sinabro_drive_later')) setTimeout(() => { if (getAccount().user?.id === s.user.id) askConsent(); }, 600);
        else setStatus('off');
    });
    window.picoDrive = { syncNow, status: driveStatus, getConsent };
}
