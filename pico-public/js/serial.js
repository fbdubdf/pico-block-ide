import { parseSensorLine } from './sensor-stream.js?v=sinabro52';
let port;
let connecting=false;
let disconnecting=false;
let writer;
let reader;
let keepReading = false;
let readLoopDone;
let editorInstance;
let sensorChart = null;
let chartData = { labels: [], datasets: [{ label: 'Sensor Value', data: [], borderColor: '#48bb78', backgroundColor: 'rgba(72,187,120,0.2)', borderWidth: 2, tension: 0.3 }]};

// ── 센서 데이터 CSV 로깅 ──────────────────────────────────────────
// Thonny로 피코 파일을 열어 다운로드하는 번거로움 없이, 실행 중 시리얼로 들어오는
// 센서값을 브라우저가 바로 누적해 CSV로 저장한다. (오렌지식 ML에 바로 투입 가능)
let sensorLog = [];          // [{t, raw, cols:[...]}]
let loggingEnabled = true;   // 실행 중 자동 로깅
let logStartTime = null;

export function setLogging(on) { loggingEnabled = !!on; }
export function clearSensorLog() {
    sensorLog = []; logStartTime = null;
    chartData.labels.length=0;chartData.datasets.forEach(d=>{d.data.length=0;});
    sensorChart?.update();
}
export function getSensorLog() { return sensorLog.slice(); }
export function getSensorLogCount() { return sensorLog.length; }
// 시뮬레이터(가상 실행)에서도 CSV 로깅할 수 있게 공개
export function logLine(line) { return logSensorLine(String(line).trim()); }

// Preserve scrolling while reading earlier output, and bound long classroom sessions.
export function appendConsole(text, { line=false, kind='' }={}) {
    const out=document.getElementById('serial-output');if(!out)return;
    const follow=out.scrollHeight-out.scrollTop-out.clientHeight<50;
    const node=document.createElement(line?'div':'span');
    node.className='console-line'+(kind?' console-'+kind:'');
    node.textContent=String(text);out.appendChild(node);
    while(out.childNodes.length>500)out.firstChild.remove();
    if(out.textContent.length>100000)out.textContent=out.textContent.slice(-80000);
    if(follow)out.scrollTop=out.scrollHeight;
}

// 한 줄을 로그에 추가. "DATA: 25.5" / "[SENSOR] 25.5" / CSV("a,b,c") 모두 처리.
function logSensorLine(line) {
    if (!loggingEnabled||line.length>8192) return;
    const frame=parseSensorLine(line);
    const now = Date.now();
    if (logStartTime === null) logStartTime = now;
    const elapsed = ((now - logStartTime) / 1000).toFixed(2); // 초

    let cols = frame?.values.map(String) || null;
    const tagged = line.match(/(?:DATA:|\[SENSOR\])\s*(.+)$/i);
    if (!cols && tagged) {
        cols = tagged[1].split(',').map(s => s.trim());
    } else if (!cols && /^-?\d+(\.\d+)?(\s*,\s*-?\d+(\.\d+)?)*$/.test(line)) {
        // 순수 CSV 숫자 라인 (예: "25.5,60,1013")
        cols = line.split(',').map(s => s.trim());
    }
    if (cols && cols.length) {
        sensorLog.push({ t: elapsed, cols, keys:frame?.keys });
        if(sensorLog.length>10000)sensorLog.splice(0,sensorLog.length-10000);
    }
    return frame;
}

// CSV 문자열 생성 (헤더: time, col1, col2, ...)
export function buildCSV(headerNames) {
    if (sensorLog.length === 0) return "";
    const names=headerNames?.length?headerNames:[...new Set(sensorLog.flatMap(r=>r.keys||r.cols.map((_,i)=>`value${i+1}`)))];
    const cell=v=>/[",\n\r]/.test(String(v??''))?'"'+String(v).replace(/"/g,'""')+'"':String(v??'');
    const rows=sensorLog.map(r=>{
        const keys=r.keys||r.cols.map((_,i)=>`value${i+1}`);
        return [r.t,...(headerNames?.length?r.cols:names.map(k=>r.cols[keys.indexOf(k)]??''))].map(cell).join(',');
    });
    return ['time_s',...names].map(cell).join(',')+'\n'+rows.join('\n')+'\n';
}

// 브라우저에서 CSV 파일 다운로드
export function downloadCSV(filename, headerNames) {
    const csv = buildCSV(headerNames);
    if (!csv) { alert('저장할 센서 데이터가 없습니다. 코드를 실행해 데이터를 수집하세요.'); return false; }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `pico_sensor_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    return true;
}

// Exported for AI or other modules
export async function sendData(data) {
    if (capturing || runStarting || fileTransferActive) throw new Error('보드 작업이 끝난 뒤 데이터를 보내세요.');
    await writeRaw(String(data) + '\n');
}

export function initSerial(editor) {
    editorInstance = editor;
    const connectButton = document.getElementById('connect-serial');
    const headerConnectButton = document.getElementById('header-connect-btn');
    const sendButton = document.getElementById('serial-send');
    const clearButton = document.getElementById('serial-clear');
    const inputField = document.getElementById('serial-input');

    const handleToggle = () => {
        if (port) disconnectSerial();
        else connectSerial();
    };

    if (connectButton) connectButton.addEventListener('click', handleToggle);
    if (headerConnectButton) headerConnectButton.addEventListener('click', handleToggle);

    if (sendButton) sendButton.addEventListener('click', async () => {
        const val = inputField.value;
        if (val) {
            try { await sendSerial(val); inputField.value = ''; }
            catch(error) { appendConsole(error.message, {line:true,kind:'error'}); }
        }
    });

    if (inputField) {
        inputField.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') sendButton.click();
        });
    }

    if (clearButton) {
        clearButton.addEventListener('click', () => {
            document.getElementById('serial-output').innerText = "";
        });
    }

    updateStatus("연결 안 됨", "status-disconnected");

    // Initialize Chart
    const ctx = document.getElementById('realtime-sensor-chart');
    if (ctx && !sensorChart) {
        sensorChart = new Chart(ctx, {
            type: 'line',
            data: chartData,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { display: false },
                    y: { beginAtZero: false, grid: { color: '#4a5568' } }
                },
                plugins: {
                    legend: { display: false, labels: { boxWidth: 10, font: { size: 10 } } }
                },
                animation: { duration: 0 }
            }
        });
    }
}

// 여러 값을 한 그래프에: { 이름: 값 }. 고른 이름마다 선 하나(최대 4개), 고르지 않은 이름의 선은 지운다.
const LINE_COLORS = ['#48bb78', '#ed8936', '#4299e1', '#d53f8c'];
export function plotFields(obj) {
    if (!sensorChart) return;
    const names = Object.keys(obj).slice(0, 4);
    chartData.datasets = chartData.datasets.filter(d => names.includes(d.label));
    for (const n of names) if (!chartData.datasets.some(d => d.label === n)) {
        const c = LINE_COLORS.find(c => !chartData.datasets.some(d => d.borderColor === c)) || '#718096';
        chartData.datasets.push({ label: n, data: new Array(chartData.labels.length).fill(null), borderColor: c, backgroundColor: c + '33', borderWidth: 2, tension: 0.3, spanGaps: true });
    }
    chartData.labels.push(new Date().toLocaleTimeString());
    chartData.datasets.forEach(d => d.data.push(Number.isFinite(obj[d.label]) ? obj[d.label] : null));
    while (chartData.labels.length > 50) { chartData.labels.shift(); chartData.datasets.forEach(d => d.data.shift()); }
    sensorChart.data = chartData;
    sensorChart.options.plugins.legend.display = chartData.datasets.length > 1;
    sensorChart.update();
}
export function updateSensorChart(val) { plotFields({ '값': Number(val) }); }

// Exported for AI or UI control
export async function connectSerial() {
    if(connecting||disconnecting)return false;
    if(port)return true;
    if ("serial" in navigator) {
        connecting=true;
        try {
            const candidate = await navigator.serial.requestPort();
            await candidate.open({ baudRate: 115200 });
            port=candidate;

            // Update Main UI Button
            const btn = document.getElementById('connect-serial');
            if (btn) btn.innerText = "연결 끊기";

            updateStatus("● 연결됨", "status-connected");

            keepReading = true;
            readLoopDone = readSerialLoop(candidate).then(() => {
                // USB가 뽑혀 읽기가 끝났으면 상태를 '연결 안 됨'으로 정리
                if (port === candidate && keepReading) handleUnplug();
            });

            return true; // Success

        } catch (err) {
            port=null;
            updateStatus('연결 안 됨', 'status-disconnected');
            console.error("Serial Connection Error:", err);
            // Don't alert if user cancelled? 
            if (err.name !== 'NotFoundError') {
                alert("시리얼 연결 실패: " + err.message);
            }
            return false;
        } finally {connecting=false;}
    } else {
        alert("Web Serial API를 지원하지 않는 브라우저입니다.");
        return false;
    }
}

function handleUnplug() {
    if (writer) { try { writer.releaseLock(); } catch (e) {} writer = null; }
    port = null; keepReading = false;
    updateStatus("● 연결 안됨 (USB 분리됨)", "status-disconnected");
}
if ('serial' in navigator) navigator.serial.addEventListener?.('disconnect', e => { if (port && e.target === port) handleUnplug(); });

export async function disconnectSerial() {
    const closingPort=port;
    if (!closingPort||disconnecting)return;
    disconnecting=true;
    try {
        keepReading = false;
        if (reader) await reader.cancel().catch(()=>{});
        if (readLoopDone) await readLoopDone;
        if (writer) { try { writer.releaseLock(); } catch (e) {} writer = null; }
        await closingPort.close();
    } catch (error) {
        // The USB cable may be removed while the reader is shutting down.
        console.warn("Pico 연결 종료:", error.message);
    } finally {
        if(port===closingPort)port=null;
        disconnecting=false;
        const btn = document.getElementById('connect-serial');
        if (btn) btn.innerText = "연결";

        updateStatus("● 연결 안됨", "status-disconnected");
    }
}

export function isSerialConnected() {
    return !!port;
}

async function readSerialLoop(activePort) {
    const textDecoder = new TextDecoderStream();
    const readableStreamClosed = activePort.readable.pipeTo(textDecoder.writable);
    const activeReader = textDecoder.readable.getReader();
    reader=activeReader;
    
    let buffer = "";

    try {
        while (true) {
            const { value, done } = await activeReader.read();
            if (done) break;
            if(port!==activePort){await activeReader.cancel();break;}
            if (value) {
                rxTail = (rxTail + value).slice(capturing ? -400000 : -4000);
                rxWaiters.forEach(w => w());
                if (capturing) { buffer='';continue; } // 내부 명령을 학생 데이터와 분리
                {
                    // raw REPL 제어 문자(\x04 끝 표시, \x01/\x02/\x03, 'raw REPL; ...>' 안내, 'OK')를 학생 화면에서는 숨긴다
                    const shown = value.replace(/raw REPL; CTRL-B to exit\r?\n>/g, '').replace(/\x04+>?/g, '\n').replace(/^OK/, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
                    if(shown)appendConsole(shown);
                }
                
                // Parse for Chart
                buffer += value;
                let lines = buffer.split('\n');
                buffer = lines.pop().slice(-8192); // Bound incomplete or malformed device output.
                
                for (let line of lines) {
                    line = line.trim();
                    if (!line) continue;
                    // CSV 로깅 (실행 중 자동 누적)
                    const frame=parseSensorLine(line);
                    logSensorLine(line);
                    // ADC 실시간 그래프 등 다른 화면에 줄 단위로 전달
                    window.dispatchEvent(new CustomEvent('pico-serial-line', { detail: line }));
                    // Match "DATA: 25.5" or "[SENSOR] 25.5" → 차트 (첫 숫자값)
                    if (frame) {
                        window.dispatchEvent(new CustomEvent('pico-sensor-frame',{detail:{...frame,source:'real',at:Date.now()}}));
                    }
                }
            }
        }
    } catch (error) {
        console.error(error);
    } finally {
        activeReader.releaseLock();
        await readableStreamClosed.catch(()=>{});
        if(reader===activeReader)reader=null;
    }
}

// ── 쓰기 ── 포트 writable 은 한 번만 잠그고 계속 재사용한다(매번 pipeTo 하면 두 번째부터 실패)
let rxTail = '';
const rxWaiters = new Set();
const enc = new TextEncoder();
async function writeRaw(bytes) {
    if (!port || !port.writable) throw new Error('Pico가 연결되지 않았습니다.');
    if (!writer) writer = port.writable.getWriter();
    await writer.write(typeof bytes === 'string' ? enc.encode(bytes) : bytes);
}
// 사용자가 콘솔에 입력한 한 줄(REPL 명령)
async function sendSerial(data) {
    if (capturing || runStarting || fileTransferActive) throw new Error('보드 작업이 끝난 뒤 명령을 보내세요.');
    await writeRaw(String(data) + '\r');
}

// 수신 텍스트에 marker 가 나올 때까지 대기
function waitFor(marker, ms = 3000) {
    return new Promise((resolve, reject) => {
        // Callers clear rxTail before writing. A fast board may already have
        // replied by the time write() resolves; include that buffered response.
        const check = () => { if (rxTail.includes(marker)) { done(); resolve(); } };
        const t = setTimeout(() => { done(); reject(new Error(`Pico 응답 없음(${marker.replace(/\r|\n/g, '')})`)); }, ms);
        const done = () => { clearTimeout(t); rxWaiters.delete(check); };
        rxWaiters.add(check); check();
    });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// MicroPython raw REPL 로 코드 실행 (mpremote 와 같은 절차)
//  Ctrl-C ×2(실행 중지) → Ctrl-A(raw REPL, 'raw REPL; CTRL-B to exit' 대기)
//  → 코드를 256바이트씩 전송 → Ctrl-D(실행, 'OK' 대기) → 출력은 읽기 루프가 콘솔·CSV·그래프로 전달
let runStarting = false, fileTransferActive = false;
window.addEventListener('pico-file-transfer', event => { fileTransferActive = event.detail === true; });
export async function runOnPico(code) {
    if (capturing || runStarting || fileTransferActive) throw new Error('보드 파일 작업이나 코드 전송이 진행 중입니다. 완료 후 실행하세요.');
    runStarting = true;
    try {
    window.dispatchEvent(new Event('pico-control-start'));
    await writeRaw('\r\x03\x03'); await sleep(120);
    rxTail = '';
    await writeRaw('\r\x01');
    await waitFor('raw REPL; CTRL-B to exit\r\n>', 3000);
    const data = enc.encode(code.replace(/\r\n/g, '\n'));
    for (let i = 0; i < data.length; i += 256) { await writeRaw(data.slice(i, i + 256)); await sleep(10); }
    rxTail = '';
    clearSensorLog();                       // Clear before execution, so the first received sample survives.
    window.dispatchEvent(new CustomEvent('pico-sensor-reset'));
    await writeRaw('\x04');
    await waitFor('OK', 3000);
    } finally { runStarting = false; }
}
// 보드에서 짧은 코드를 실행하고 출력만 받아 온다(파일 목록·읽기·쓰기·라이브러리 설치용).
// raw REPL 응답 형식: OK<표준출력>\x04<오류>\x04>
let capturing = false;
export async function execOnPico(code, ms = 15000, { fileTransfer = false } = {}) {
    if (!isSerialConnected()) throw new Error('먼저 Pico를 연결하세요.');
    if (capturing || runStarting || (fileTransferActive && !fileTransfer)) throw new Error('보드가 다른 작업 중이에요. 잠시 뒤 다시 하세요.');
    window.dispatchEvent(new Event('pico-control-start'));
    capturing = true;
    try {
        await writeRaw('\r\x03\x03'); await sleep(120);
        rxTail = '';
        await writeRaw('\r\x01');
        await waitFor('raw REPL; CTRL-B to exit\r\n>', 3000);
        const data = enc.encode(code.replace(/\r\n/g, '\n'));
        for (let i = 0; i < data.length; i += 256) { await writeRaw(data.slice(i, i + 256)); await sleep(8); }
        rxTail = '';
        await writeRaw('\x04');
        await new Promise((resolve, reject) => {
            const check = () => { const i = rxTail.indexOf('OK'); if (i >= 0 && (rxTail.slice(i).match(/\x04/g) || []).length >= 2) { done(); resolve(); } };
            const t = setTimeout(() => { done(); reject(new Error('보드 응답 시간이 초과됐어요.')); }, ms);
            const done = () => { clearTimeout(t); rxWaiters.delete(check); };
            rxWaiters.add(check); check();
        });
        const body = rxTail.slice(rxTail.indexOf('OK') + 2), [out, err] = body.split('\x04');
        await writeRaw('\x02');
        if (err && err.trim()) throw new Error(err.trim().split('\n').pop());
        return out;
    } finally { await sleep(50); rxTail = ''; capturing = false; }
}
export async function stopOnPico() {
    if (capturing || runStarting || fileTransferActive) throw new Error('파일 작업이나 코드 전송이 끝난 뒤 중지해 주세요.');
    window.dispatchEvent(new Event('pico-control-start'));
    await writeRaw('\x03\x03'); await sleep(100);
    await writeRaw('\x02');                // 일반 REPL 로 복귀
}


function updateStatus(text, className) {
    const el = document.getElementById('connection-status');
    const headerButton = document.getElementById('header-connect-btn');
    const consoleDot = document.getElementById('console-status-dot');
    const consoleText = document.getElementById('console-status-text');

    const connected = className === "status-connected";

    if (el) {
        el.textContent = text;
        el.className = className;
    }

    if (headerButton) {
        // 짧은 글자(보드 연결 / 보드 연결됨) + 화면 읽기용 자세한 이름 (2026-10-29)
        const label = connected ? '보드 연결됨' : '보드 연결';
        const full = connected ? 'Pico 보드 연결됨 · 누르면 연결 끊기' : 'Pico 보드 연결하기 (지금은 연결 안 됨)';
        headerButton.dataset.state = connected ? 'connected' : 'disconnected';
        headerButton.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${connected ? 'usb' : 'usb_off'}</span><span id="pico-connection-label">${label}</span>`;
        headerButton.title = full; headerButton.setAttribute('aria-label', full);
        document.body.classList.toggle('board-connected', connected);
    }

    if (consoleDot && consoleText) {
        consoleDot.className = `status-dot ${connected ? 'connected' : 'disconnected'}`;
        consoleText.innerText = connected ? 'Pico 연결됨' : '가상 실행';
    }
    window.dispatchEvent(new CustomEvent('pico-connection-change',{detail:{connected}}));
}
