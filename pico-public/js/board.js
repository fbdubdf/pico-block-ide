import { uploadPlan, validBoardPath } from './board-transfer.js?v=sinabro52';
// 보드 파일·라이브러리·펌웨어 안내 (2026-10-19)
// Thonny 없이 IDE 안에서: 보드 파일 목록, 내 컴퓨터 파일 올리기, 보드 파일 받기/지우기, 라이브러리 설치(/lib), main.py로 저장.
import { execOnPico, isSerialConnected } from './serial.js?v=sinabro52';
import { getCode, setCode } from './editor.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAFE = validBoardPath;
const pyStr = s => JSON.stringify(s);   // JSON 문자열 = 파이썬 문자열 리터럴로도 안전
// 우리 사이트의 /lib 폴더(시뮬레이터가 쓰는 것과 같은 드라이버). [파일들, 설명]
export const LIBS = {
    'BME280': [['bme280_float.py'], '온도·습도·기압 (I²C)'],
    'OLED SSD1306': [['ssd1306.py'], '0.96인치 OLED 화면'],
    'I2C LCD 1602': [['lcd_api.py', 'pico_i2c_lcd.py'], '16×2 글자 LCD'],
    'MPU6050': [['mpu6050.py'], '가속도·자이로'],
    'BH1750': [['BH1750.py'], '정밀 조도(럭스)'],
    'DS3231': [['ds3231.py'], '정밀 시계(RTC)'],
    'MAX7219': [['max7219.py'], '8×8 도트 매트릭스'],
    'RFID RC522': [['mfrc522.py'], '카드 인식기'],
    'GPS NEO-6M': [['micropyGPS.py'], 'GPS 문장 해석'],
    'Tessel Ambient(Attx4)': [['ambient_attx4.py'], '빛·소리 트리거(SPI, 실물 미확인)'],
};

const LIST = `import os, json
def w(p):
    r = []
    for n in sorted(os.listdir(p)):
        f = (p.rstrip('/') + '/' + n)
        st = os.stat(f); d = bool(st[0] & 0x4000)
        r.append([f, d, 0 if d else st[6]])
        if d: r += w(f)
    return r
try:
    s = os.statvfs('/'); free = s[0] * s[3]
except Exception:
    free = -1
print(json.dumps({'files': w('/'), 'free': free}))`;
export async function listFiles() { return JSON.parse((await execOnPico(LIST)).trim().split('\n').pop()); }
export async function readFile(path) {
    if (!SAFE(path)) throw new Error('파일 이름을 확인하세요.');
    const out = await execOnPico(`import os, binascii\nsize=os.stat(${pyStr(path)})[6]\nif size>200000:\n    raise OSError("200KB file limit")\nprint(size)\nf=open(${pyStr(path)},'rb')\nwhile True:\n    b=f.read(384)\n    if not b: break\n    print(binascii.b2a_base64(b).decode().strip())\nf.close()`, 30000);
    const [size,...parts] = out.trim().split(/\s+/), bin = atob(parts.join(''));
    if (!/^\d+$/.test(size) || bin.length !== Number(size)) throw new Error('파일을 끝까지 받지 못했어요. 다시 받아 주세요.');
    return Uint8Array.from(bin, c => c.charCodeAt(0));
}
let uploading = false;
export async function writeFile(path, bytes) {
    if (uploading) throw new Error('파일을 올리는 중이에요. 완료 후 다시 시도하세요.');
    const plan = uploadPlan(path, bytes, crypto.randomUUID());
    uploading = true;
    window.dispatchEvent(new CustomEvent('pico-file-transfer', { detail: true }));
    try {
        for (const command of plan.commands) await execOnPico(command, 30000, {fileTransfer:true});
        await execOnPico(plan.commit, 30000, {fileTransfer:true});
    } catch (error) {
        if (isSerialConnected()) await execOnPico(plan.cleanup, 3000, {fileTransfer:true}).catch(() => {});
        throw error;
    } finally {
        uploading = false;
        window.dispatchEvent(new CustomEvent('pico-file-transfer', { detail: false }));
    }
}
export async function removeFile(path) { if (!SAFE(path)) throw new Error('파일 이름을 확인하세요.'); await execOnPico(`import os\nos.remove(${pyStr(path)})`); }
export async function installLib(name) {
    if (!isSerialConnected()) throw new Error('목록은 연결 없이 볼 수 있어요. 설치하려면 먼저 Pico를 연결하세요.');
    const [files] = LIBS[name] || [];
    if (!files) throw new Error('모르는 라이브러리예요.');
    for (const f of files) {
        const r = await fetch('/lib/' + f, { cache: 'no-store' }); if (!r.ok) throw new Error(f + ' 파일을 찾지 못했어요.');
        await writeFile('/lib/' + f, new Uint8Array(await r.arrayBuffer()));
    }
    return files;
}

function modal() {
    let m = $('board-modal');
    if (!m) {
        m = document.createElement('div'); m.id = 'board-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="modal-content class-modal"><div class="modal-header"><h2><span class="material-symbols-rounded">developer_board</span> 보드 파일 · 라이브러리</h2>
          <button type="button" class="close-btn" id="close-board-modal" aria-label="닫기">&times;</button></div>
          <div class="ds-tabs" role="tablist"><button type="button" class="ai-tab active" data-btab="files">📁 보드 파일</button><button type="button" class="ai-tab" data-btab="libs">📦 라이브러리</button><button type="button" class="ai-tab" data-btab="fw">🧰 펌웨어·처음 연결</button></div>
          <div class="modal-body" id="board-body"></div></div>`;
        document.body.append(m);
        $('close-board-modal').onclick = () => m.classList.remove('active');
        m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); const t = e.target.closest('[data-btab]'); if (t) { m.querySelectorAll('[data-btab]').forEach(x => x.classList.toggle('active', x === t)); show(t.dataset.btab); } });
    }
    m.classList.add('active'); return $('board-body');
}
function notConnected(body) {
    if (isSerialConnected()) return false;
    body.innerHTML = `<p>먼저 위쪽 <b>Pico 연결</b> 버튼으로 보드를 연결하세요.</p>${serialSupported() ? '' : deviceNote()}<p class="aa-muted">보드가 목록에 안 보이면 <b>🧰 펌웨어·처음 연결</b> 탭을 보세요.</p>`;
    return true;
}
let showSeq = 0;
async function show(tab) {
    const body = $('board-body'), seq = ++showSeq;   // 늦게 끝난 이전 탭 작업이 지금 화면을 덮어쓰지 않게
    document.querySelectorAll('#board-modal [data-btab]').forEach(x => x.classList.toggle('active', x.dataset.btab === tab));
    if (tab === 'fw') { body.innerHTML = firmwareGuide(); return; }
    if (tab === 'libs') {
        body.innerHTML = `<p class="aa-muted">${isSerialConnected() ? '연결된 Pico에 설치합니다.' : '연결 없이 목록과 파일을 볼 수 있어요. 설치할 때 Pico를 연결하세요.'} 보드의 <code>/lib</code> 폴더에 드라이버 파일을 넣어요. 그다음 코드에서 <code>import ssd1306</code>처럼 쓰면 돼요.</p>
          <div class="lib-grid">${Object.entries(LIBS).map(([n, [f, d]]) => `<div class="lib-item"><b>${esc(n)}</b><span>${esc(d)}</span><code>${esc(f.join(', '))}</code><div>${f.map(file=>`<a href="/lib/${file}" download>파일 받기</a>`).join(' · ')}</div><button type="button" class="aa-btn" data-lib="${esc(n)}" ${isSerialConnected()?'':'disabled'}>Pico에 설치</button></div>`).join('')}</div>
          <p class="aa-muted">기본 포함: <code>machine</code> · <code>time</code> · <code>dht</code> · <code>onewire</code> · <code>ds18x20</code> · <code>neopixel</code> (공식 Pico 펌웨어 기준). 별도 설치 없이 import해요.</p><p><a href="/lib/README.txt" target="_blank" rel="noopener">드라이버 출처·라이선스</a></p>
          <details><summary>그 밖의 라이브러리 (Wi-Fi에 연결된 Pico 2 W에서 mip으로)</summary><p class="aa-muted">보드가 먼저 Wi-Fi에 연결돼 있어야 해요. 예: <code>aioble</code>, <code>umqtt.simple</code></p>
            <div class="think-row"><input id="mip-name" maxlength="80" placeholder="패키지 이름"><button type="button" class="aa-btn" id="mip-go" ${isSerialConnected()?'':'disabled'}>mip 설치</button></div></details>
          <p id="lib-msg" class="aa-muted" role="status"></p>`;
        const message = text => { const el=seq===showSeq?body.querySelector('#lib-msg'):null; if(el)el.textContent=text; };
        body.querySelectorAll('[data-lib]').forEach(button => button.onclick = async () => {
            button.disabled=true; message(`${button.dataset.lib} 설치 중…`);
            try { const files=await installLib(button.dataset.lib); message(`/lib/${files.join(', /lib/')} 설치 완료`); }
            catch(error){ message(error.message); }
            finally { button.disabled=!isSerialConnected(); }
        });
        $('mip-go').onclick = async event => {
            const name=$('mip-name').value.trim(), button=event.currentTarget;
            if(!/^[\w.-]{1,80}$/.test(name)){message('패키지 이름을 확인하세요.');return;}
            button.disabled=true; message(`${name} 설치 중… (1분까지 걸릴 수 있어요)`);
            try { const out=await execOnPico(`import mip\nmip.install(${pyStr(name)})`,90000);message(out.trim().split('\n').pop()||'설치 완료'); }
            catch(error){message(error.message+' · Wi-Fi 연결을 확인하세요.');}
            finally {button.disabled=!isSerialConnected();}
        };
        return;
    }
    if (notConnected(body)) return;
    body.innerHTML = '<p class="aa-muted">보드 파일을 읽는 중…</p>';
    let r; try { r = await listFiles(); } catch (e) { if (seq === showSeq) body.innerHTML = `<p>❌ ${esc(e.message)}</p>`; return; }
    if (seq !== showSeq) return;
    body.innerHTML = `<div class="think-row"><button type="button" class="aa-btn primary" id="bf-save-main">${(window.picoProject?.files().length || 1) > 1 ? '프로젝트 전체를 보드에 저장' : '지금 코드를 보드에 main.py로 저장'}</button>
        <label class="aa-btn" for="bf-up">내 컴퓨터 파일 올리기</label><input type="file" id="bf-up" hidden accept=".py,.txt,.csv,.json">
        <button type="button" class="aa-btn" id="bf-refresh">새로고침</button><span class="aa-muted">남은 공간 ${r.free >= 0 ? Math.round(r.free / 1024) + 'KB' : '알 수 없음'}</span></div>
      <p class="aa-muted">main.py는 보드에 전원이 들어오면 저절로 실행돼요. 컴퓨터 없이 돌리고 싶을 때 쓰세요.</p>
      <table class="bf-table"><thead><tr><th>파일</th><th>크기</th><th></th></tr></thead><tbody>${r.files.map(([p, d, n]) => `<tr><td>${d ? '📁' : '📄'} ${esc(p)}</td><td>${d ? '' : n + 'B'}</td><td>${d ? '' :
        `<button type="button" class="aa-btn" data-open="${esc(p)}">편집기로</button><button type="button" class="aa-btn" data-get="${esc(p)}">받기</button><button type="button" class="aa-btn" data-del="${esc(p)}">지우기</button>`}</td></tr>`).join('') || '<tr><td colspan="3">파일이 없어요.</td></tr>'}</tbody></table><p id="bf-msg" class="aa-muted" role="status"></p>`;
    const msg = t => { if(seq===showSeq) body.querySelector('#bf-msg').textContent = t; };
    $('bf-refresh').onclick = () => show('files');
    $('bf-save-main').onclick = async () => { const proj = window.picoProject, many = (proj?.files().length || 1) > 1;
        if (!confirm(many ? `보드에 프로젝트 파일 ${proj.files().map(f => f.name).join(', ')}를 저장할까요? (같은 이름의 보드 파일은 바뀌어요)` : '보드의 main.py를 지금 코드로 바꿀까요?')) return; msg('저장 중…');
        try { if (many) { const sent = await proj.syncToBoard('main.py', { all: true }); showToast(`보드에 저장: ${sent.join(', ')}`, 'success'); if (seq === showSeq) show('files'); return; }
            const mainCode = proj?.files().find(f => f.name === 'main.py')?.code ?? getCode();
            await writeFile('/main.py', new TextEncoder().encode(mainCode)); showToast('보드에 main.py로 저장했어요.', 'success'); if(seq===showSeq)show('files'); } catch (e) { msg('❌ ' + e.message); } };
    $('bf-up').onchange = async e => { const f = e.target.files[0]; if (!f) return; const path = (/\.py$/i.test(f.name) && !/^main\.py$/i.test(f.name) && confirm(`${f.name}을 라이브러리 폴더(/lib)에 넣을까요? (취소하면 맨 위에 넣어요)`) ? '/lib/' : '/') + f.name.replace(/[^\w.-]/g, '_');
        msg(`${path} 올리는 중…`); try { await writeFile(path, new Uint8Array(await f.arrayBuffer())); if(seq===showSeq)show('files'); } catch (err) { msg('❌ ' + err.message); } };
    body.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => { try { const t = new TextDecoder().decode(await readFile(b.dataset.open)); const name = b.dataset.open.replace(/^\//, ''); if (window.picoProject?.open) { window.picoProject.open(name, t); $('board-modal')?.classList.remove('active'); } else if (confirm(`편집기 코드를 ${b.dataset.open} 내용으로 바꿀까요?`)) { setCode(t); $('project-name').value = name.split('/').pop(); } } catch (e) { msg('❌ ' + e.message); } });
    body.querySelectorAll('[data-get]').forEach(b => b.onclick = async () => { try { const bytes = await readFile(b.dataset.get); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = b.dataset.get.split('/').pop(); document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); } catch (e) { msg('❌ ' + e.message); } });
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!confirm(`보드에서 ${b.dataset.del}을 지울까요? 되돌릴 수 없어요.`)) return; try { await removeFile(b.dataset.del); if(seq===showSeq)show('files'); } catch (e) { msg('❌ ' + e.message); } });
}

function firmwareGuide() {
    return `<ol class="fw-steps">
      <li><b>MicroPython 펌웨어 받기</b> — <a href="https://micropython.org/download/RPI_PICO2_W/" target="_blank" rel="noopener">micropython.org (Pico 2 W)</a>에서 최신 <code>.uf2</code> 파일을 받아요. (일반 Pico 2는 RPI_PICO2, 예전 Pico W는 RPI_PICO_W)</li>
      <li><b>BOOTSEL 버튼을 누른 채</b> USB 선을 컴퓨터에 꽂고, 꽂은 뒤 버튼을 놓아요.</li>
      <li>컴퓨터에 <b>RP2350</b>(또는 RPI-RP2)라는 USB 드라이브가 생기면, 받은 <code>.uf2</code> 파일을 끌어다 넣어요. 보드가 저절로 다시 켜져요.</li>
      <li>이 화면 위쪽 <b>Pico 연결</b>을 누르고, 목록에서 <b>Board in FS mode</b> 또는 USB 직렬 장치를 골라요.</li>
      <li>콘솔에 <code>MicroPython v1.2x</code>가 보이면 성공! 이제 Run으로 코드를 보드에서 돌릴 수 있어요.</li></ol>
      <p class="aa-muted">목록에 아무것도 안 나오면: 데이터 전송이 되는 USB 선인지(충전 전용 선 아님), 다른 프로그램(Thonny)이 보드를 쓰고 있지 않은지 확인하세요.</p>${serialSupported() ? '' : deviceNote()}`;
}
export const serialSupported = () => 'serial' in navigator;
function deviceNote() {
    return `<div class="device-note">⚠️ 이 기기·브라우저는 USB로 피코에 연결할 수 없어요(Web Serial은 <b>PC의 크롬·엣지</b>에서만 돼요). 아이패드·휴대폰에서는 <b>시뮬레이터</b>로 코드를 연습하고, 피코 연결은 학교 PC에서 해 보세요.</div>`;
}

export function openBoardLibraries() { modal(); show('libs'); }
export function openBoardFiles() { modal(); show('files'); }

export function initBoard() {
    const host = document.querySelector('.console-status');
    if (host && !$('board-files-btn')) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'board-files-btn'; b.className = 'icon-text-btn'; b.style.marginLeft = '4px'; b.title = '보드 파일 · 라이브러리 설치 · 펌웨어 안내';
        b.innerHTML = '<span class="material-symbols-rounded" style="font-size:16px;">developer_board</span> 보드 파일';
        b.onclick = () => { modal(); show('files'); };
        host.append(b);
    }
    // 이 기기에서 USB 연결이 안 되면 연결 버튼을 누를 때 분명히 알려 준다
    if (!serialSupported()) {
        document.getElementById('header-connect-btn')?.addEventListener('click', e => { e.stopImmediatePropagation(); e.preventDefault(); modal(); show('fw'); }, true);
    }
}
