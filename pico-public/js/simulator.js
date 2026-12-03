import { createInterpreter } from './sim-interp.js?v=sinabro52';
import { initPinInfo, markCodePins, refreshPinCard } from './pin-info.js?v=sinabro52';
import { initSensorTrainer, toggleTrainer, trainerFrame } from './sensor-train.js?v=sinabro52';
import { plotFields, logLine, clearSensorLog, appendConsole, isSerialConnected, runOnPico, stopOnPico } from './serial.js?v=sinabro52';
import { matchSensorReadings, parseSensorLine, variablePins } from './sensor-stream.js?v=sinabro52';
import { SENSOR_DB } from './sensor-data.js?v=sinabro52';
import { analyzeCode, renderCircuit, drawCircuitWires, setModuleValue, CIRCUIT_KINDS } from './circuit.js?v=sinabro52';
import { mergeBenchComps, benchFloatingAdc, benchRelayLoad } from './workbench.js?v=sinabro52';
import { unlockAudio, setTone, stopTone, stopAllTones, isMuted, setMuted, onMuteChange, activeTones } from './sim-audio.js?v=sinabro52';
import { paintViz, VIZ_KINDS } from './sim-viz.js?v=sinabro52';

let simulationRunningServer = false;
let virtualHTMLBuffer = "";
let inHTMLBlock = false;

const PIN_MAP = [
    // Left Side (Top to Bottom)
    { id: 0, label: "GP0", type: "gpio", side: "left", func: "SPI0 RX, I2C0 SDA, UART0 TX(기본), PWM0A" },
    { id: 1, label: "GP1", type: "gpio", side: "left", func: "SPI0 CSn, I2C0 SCL, UART0 RX(기본), PWM0B" },
    { id: "GND1", label: "GND", type: "gnd", side: "left", func: "Ground" },
    { id: 2, label: "GP2", type: "gpio", side: "left", func: "SPI0 SCK, I2C1 SDA, UART0 CTS, PWM1A" },
    { id: 3, label: "GP3", type: "gpio", side: "left", func: "SPI0 TX, I2C1 SCL, UART0 RTS, PWM1B" },
    { id: 4, label: "GP4", type: "gpio", side: "left", func: "SPI0 RX, I2C0 SDA(기본), UART1 TX, PWM2A" },
    { id: 5, label: "GP5", type: "gpio", side: "left", func: "SPI0 CSn, I2C0 SCL(기본), UART1 RX, PWM2B" },
    { id: "GND2", label: "GND", type: "gnd", side: "left", func: "Ground" },
    { id: 6, label: "GP6", type: "gpio", side: "left", func: "SPI0 SCK, I2C1 SDA, UART1 CTS, PWM3A" },
    { id: 7, label: "GP7", type: "gpio", side: "left", func: "SPI0 TX, I2C1 SCL, UART1 RTS, PWM3B" },
    { id: 8, label: "GP8", type: "gpio", side: "left", func: "SPI1 RX, I2C0 SDA, UART1 TX, PWM4A" },
    { id: 9, label: "GP9", type: "gpio", side: "left", func: "SPI1 CSn, I2C0 SCL, UART1 RX, PWM4B" },
    { id: "GND3", label: "GND", type: "gnd", side: "left", func: "Ground" },
    { id: 10, label: "GP10", type: "gpio", side: "left", func: "SPI1 SCK, I2C1 SDA, UART1 CTS, PWM5A" },
    { id: 11, label: "GP11", type: "gpio", side: "left", func: "SPI1 TX, I2C1 SCL, UART1 RTS, PWM5B" },
    { id: 12, label: "GP12", type: "gpio", side: "left", func: "SPI1 RX, I2C0 SDA, UART0 TX, PWM6A" },
    { id: 13, label: "GP13", type: "gpio", side: "left", func: "SPI1 CSn, I2C0 SCL, UART0 RX, PWM6B" },
    { id: "GND4", label: "GND", type: "gnd", side: "left", func: "Ground" },
    { id: 14, label: "GP14", type: "gpio", side: "left", func: "SPI1 SCK, I2C1 SDA, UART0 CTS, PWM7A" },
    { id: 15, label: "GP15", type: "gpio", side: "left", func: "SPI1 TX, I2C1 SCL, UART0 RTS, PWM7B" },

    // Right Side
    { id: "VBUS", label: "VBUS", type: "power", side: "right", func: "USB 5V 출력(5V 모듈 전원)" },
    { id: "VSYS", label: "VSYS", type: "power", side: "right", func: "System Voltage (1.8V-5.5V)" },
    { id: "GND5", label: "GND", type: "gnd", side: "right", func: "Ground" },
    { id: "3V3", label: "3V3_EN", type: "control", side: "right", func: "3.3V 레귤레이터 켜기/끄기(GND 연결 시 OFF)" },
    { id: "3V3OUT", label: "3V3(OUT)", type: "power", side: "right", func: "3.3V 출력(권장 300mA 이하)" },
    { id: "ADC_REF", label: "ADC_VREF", type: "adc", side: "right", func: "ADC Reference Voltage" },
    { id: 28, label: "GP28", type: "gpio", side: "right", func: "ADC2, SPI1 RX, I2C0 SDA, UART0 TX, PWM6A" },
    { id: "GND6", label: "AGND", type: "gnd", side: "right", func: "ADC 전용 접지" },
    { id: 27, label: "GP27", type: "gpio", side: "right", func: "ADC1, SPI1 TX, I2C1 SCL, UART1 RTS, PWM5B" },
    { id: 26, label: "GP26", type: "gpio", side: "right", func: "ADC0, SPI1 SCK, I2C1 SDA, UART1 CTS, PWM5A" },
    { id: "RUN", label: "RUN", type: "control", side: "right", func: "Reset" },
    { id: 22, label: "GP22", type: "gpio", side: "right", func: "SPI0 SCK, I2C1 SDA, UART1 CTS, PWM3A" },
    { id: "GND7", label: "GND", type: "gnd", side: "right", func: "Ground" },
    { id: 21, label: "GP21", type: "gpio", side: "right", func: "SPI0 CSn, I2C0 SCL, UART1 RX, PWM2B" },
    { id: 20, label: "GP20", type: "gpio", side: "right", func: "SPI0 RX, I2C0 SDA, UART1 TX, PWM2A" },
    { id: 19, label: "GP19", type: "gpio", side: "right", func: "SPI0 TX(기본), I2C1 SCL, UART0 RTS, PWM1B" },
    { id: 18, label: "GP18", type: "gpio", side: "right", func: "SPI0 SCK(기본), I2C1 SDA, UART0 CTS, PWM1A" },
    { id: "GND8", label: "GND", type: "gnd", side: "right", func: "Ground" },
    { id: 17, label: "GP17", type: "gpio", side: "right", func: "SPI0 CSn(기본), I2C0 SCL, UART0 RX, PWM0B" },
    { id: 16, label: "GP16", type: "gpio", side: "right", func: "SPI0 RX(기본), I2C0 SDA, UART0 TX, PWM0A" }
];

let connectedComponents = {};
let simulationInterval = null;
let simulationRunning = false;
let simulationId = 0; // Prevent overlapping loops
let pinModes = {}; // { pinId: 'IN' | 'OUT' }
let pinValues = {}; // { pinId: 0 | 1 }
let pinNames = {}, pinPulls = {}; // { pinId: 'up' | 'down' } 입력 핀 풀업/풀다운 → 버튼을 누를 때 읽히는 값
let interp = null; // 지금 돌고 있는 가상 실행기(sim-interp.js)
const pwmState = {}, pixelState = {}, screenState = {}; // 가상 실행 중 PWM(서보·밝기·부저)·네오픽셀·화면 상태
const bitmapState = {}, stepState = {}; let lcdState = null, buzPins = new Set(), stepDefs = []; // OLED·도트 점 그림, 스텝 모터 회전, LCD 칸, 부저·스텝 모터 핀
let zoomScale = 1.0;
let panX = 0;
let panY = 0;
let isPanning = false;
let startX, startY;

export function initSimulator(editor) {
    const container = document.getElementById('simulator-content');
    if (!container) return;

    renderSimulatorUI(container);
    renderPins();
    // 핀 안내 카드 + 코드↔핀 표시 (2026-10-28)
    let lineMarks = [];
    initPinInfo({
        code: () => editor.getValue(),
        state: id => {
            const k = /^\d+$/.test(String(id)) ? +id : id; if (typeof k !== 'number') return {};
            const pwm = pwmState[k], mode = pinModes[k], v = pinValues[k];
            if (!simulationRunning) return {};
            if (pwm) { const a = servoAngle(pwm); return { on: pwm.duty > 0, text: `PWM ${Math.round(pwm.freq)}Hz · 듀티 ${Math.round(pwm.duty / 655.35)}%${a !== null ? ` · 서보 ${a}°` : ''}` }; }
            if (mode === 'IN') { const lv = inputLevel(k); return { on: !!lv, text: `입력 (${pinPulls[k] === 'up' ? '풀업' : pinPulls[k] === 'down' ? '풀다운' : '풀 없음'}) · 지금 ${lv ? 'HIGH(1)' : 'LOW(0)'}` }; }
            if (mode === 'OUT') return { on: !!v, text: `출력 · 지금 ${v ? 'HIGH(켜짐)' : 'LOW(꺼짐)'}` };
            return {};
        },
        insert: text => { const cur = editor.getCursor(); const line = editor.getLine(cur.line); const at = line.trim() ? { line: cur.line + 1, ch: 0 } : { line: cur.line, ch: 0 }; if (line.trim()) editor.replaceRange('\n', { line: cur.line, ch: line.length }); const ind = (line.match(/^\s*/) || [''])[0]; editor.replaceRange(text.split('\n').map(l => ind + l).join('\n'), at); editor.focus(); },
        gotoLine: n => { editor.focus(); editor.setCursor({ line: n, ch: 0 }); editor.scrollIntoView({ line: n, ch: 0 }, 80); },
        highlightLines: lines => { lineMarks.forEach(l => editor.removeLineClass(l, 'background', 'cm-pin-line')); lineMarks = lines.map(n => editor.addLineClass(n, 'background', 'cm-pin-line')); },
    });
    const mark = () => markCodePins(editor.getValue(), editor.getCursor().line);
    let markTimer = null; const markSoon = () => { clearTimeout(markTimer); markTimer = setTimeout(mark, 150); };
    editor.on('change', markSoon); editor.on('cursorActivity', markSoon); window.addEventListener('pico:code-set', markSoon); window.addEventListener('pico:file-switch', markSoon); setTimeout(mark, 400);
    setInterval(() => { if (simulationRunning) refreshPinCard(); }, 500);

    // Pico가 연결돼 있으면 실제 Pico에서 실행, 아니면 가상 시뮬레이터
    document.getElementById('sim-run-btn').addEventListener('click', async () => {
        unlockAudio();   // 소리는 사용자가 누른 이 클릭 안에서 깨워야 브라우저가 막지 않는다
        if (window.picoBlocks?.commit() === false) return;
        // 여러 파일 프로젝트: 내 모듈을 고치고 있어도 main.py부터 실행
        const proj = window.picoProject, target = proj?.runTarget() || null;
        const files = proj?.files(), entryCode = target ? files.find(f => f.name === target)?.code ?? editor.getValue() : editor.getValue();
        const b = proj && target ? proj.bundle(files, target) : { code: entryCode, used: [], missing: [] };
        const notes = () => {
            if (target && target !== (document.getElementById('project-name')?.value || '')) appendConsole(`[파일] ${target}부터 실행해요${b.used.length ? ' (' + b.used.join(', ') + ' 함께)' : ''}.`, { line: true, kind: 'sensor' });
            else if (b.used.length) appendConsole(`[파일] ${b.used.join(', ')}을(를) 함께 실행해요.`, { line: true, kind: 'sensor' });
            if (b.missing.length) appendConsole(`[라이브러리] 쓸 수 없는 import: ${b.missing.join(', ')} → 편집기 위 '라이브러리' 줄의 설명을 보세요(없는 파일이면 [새 파일]·[올리기]).`, { line: true, kind: 'error' });
            if (b.external?.length && !isSerialConnected()) appendConsole(`[라이브러리] ${b.external.join(', ')}는 가상 실행이 흉내 내지 않아요. 그 줄은 건너뛰고, Pico를 연결해 Run 하면 자동 설치 후 실제로 돌아요.`, { line: true, kind: 'sensor' });
            proj?.checkNow?.().then(r => { const pr = r?.problems || []; if (pr.length) appendConsole(`[검사] 라이브러리·이름 문제 ${pr.length}개: ` + pr.slice(0, 3).map(p => `${p.file} ${p.n}줄 ${p.text}`).join(' / '), { line: true, kind: 'error' }); });
        };
        const code = b.code;
        if (isSerialConnected()) {
            try { stopSimulation();refreshCircuit(code);notes();if(proj&&target)await proj.syncToBoard(target);await runOnPico(entryCode); }
            catch (e) { alert('Pico 실행 실패: ' + e.message + '\nUSB를 다시 연결하거나 Thonny가 포트를 쓰고 있지 않은지 확인하세요.'); }
        } else {
            runSimulation(code); notes();
        }
    });

    document.getElementById('sim-stop-btn').addEventListener('click', async () => {
        if (isSerialConnected()) { try { await stopOnPico(); } catch (e) { appendConsole(e.message, {line:true,kind:"error"}); } }
        else stopSimulation();
    });

    // Zoom Listeners
    document.getElementById('zoom-in-btn').addEventListener('click', () => {
        let nextScale = parseFloat((zoomScale + 0.1).toFixed(1));
        if (zoomScale < 1.0 && nextScale > 1.0) nextScale = 1.0; // Snap to 1.0
        zoomScale = Math.min(3.0, nextScale);
        applyPanAndZoom();
    });

    document.getElementById('zoom-out-btn').addEventListener('click', () => {
        let nextScale = parseFloat((zoomScale - 0.1).toFixed(1));
        if (zoomScale > 1.0 && nextScale < 1.0) nextScale = 1.0; // Snap to 1.0
        zoomScale = Math.max(0.2, nextScale);
        applyPanAndZoom();
    });

    document.getElementById('zoom-reset-btn').addEventListener('click', () => {
        zoomScale = 1.0;
        panX = 0;
        panY = 0;
        computeFit(); applyPanAndZoom();
    });

    // Fullscreen Listener
    document.getElementById('zoom-fullscreen-btn').addEventListener('click', toggleSimulatorFullscreen);

    // 코드가 바뀌면 배선 그림을 다시 그린다(실행 전에도 배선을 볼 수 있게)
    let t = null;
    const cm = document.querySelector('.CodeMirror')?.CodeMirror;
    const projectCode = () => { const p = window.picoProject; if (!p) return editor.getValue(); try { const tg = p.runTarget(); return p.bundle(p.files(), tg).code; } catch { return editor.getValue(); } };
    const update = () => { clearTimeout(t); t = setTimeout(() => refreshCircuit(projectCode()), 400); };
    cm?.on('change', update);
    // 코드를 통째로 바꾼 경우(센서 예제·AI 반영)는 기다리지 않고 바로 그린다 → 이전 모듈이 잠깐 남았다 사라지는 깜빡임 방지
    window.addEventListener('pico:code-set', () => { clearTimeout(t); refreshCircuit(projectCode()); });
    window.addEventListener('pico:file-switch', () => { clearTimeout(t); refreshCircuit(projectCode()); });
    window.addEventListener('resize', () => refreshCircuit(projectCode()));
    new ResizeObserver(() => { computeFit(); applyPanAndZoom(); }).observe(document.getElementById('pico-draggable-area'));
    setTimeout(() => refreshCircuit(projectCode()), 300);
    window.refreshCircuit = () => refreshCircuit(projectCode());

    // Pan Listeners (on wrapper)
    const wrapper = container.querySelector('.sim-wrapper');
    wrapper.addEventListener('pointerdown', startPan);
    window.addEventListener('pointermove', doPan);
    window.addEventListener('pointerup', endPan);
}

function renderSimulatorUI(container) {
    container.innerHTML = `
        <div class="sim-wrapper">
            <div class="sim-zoom-controls">
                <button id="zoom-fullscreen-btn" class="zoom-btn" title="시뮬레이터 전체화면" aria-label="시뮬레이터 전체화면"><span class="material-symbols-rounded">fullscreen</span></button>
                <div class="zoom-divider"></div>
                <button id="zoom-in-btn" class="zoom-btn" title="확대" aria-label="확대"><span class="material-symbols-rounded">zoom_in</span></button>
                <button id="zoom-reset-btn" class="zoom-btn" title="화면에 맞추기" aria-label="화면에 맞추기"><span class="material-symbols-rounded">fit_screen</span></button>
                <button id="zoom-out-btn" class="zoom-btn" title="축소" aria-label="축소"><span class="material-symbols-rounded">zoom_out</span></button>
            </div>

            <!-- 회로: [왼쪽 모듈들] [Pico 보드] [오른쪽 모듈들] + 배선. 전체를 패널 크기에 맞춘다 -->
            <div class="pico-simulator circuit-area" id="pico-draggable-area">
                <div class="sim-stage" id="sim-stage">
                    <div class="circuit-col" id="circuit-left"></div>
                    <div class="pico-board" id="pico-board-scaled">
                        <div class="pico-usb"></div>
                        <div class="pico-wireless-module"></div>
                        <div class="pico-bootsel-btn" data-info="BOOTSEL 버튼\n기능: USB 부팅 모드 진입"></div>
                        <div class="pico-chip">PICO 2WH</div>
                        <div id="sim-onboard-led" class="pico-led-onboard" data-info="내장 LED\n코드: Pin(&quot;LED&quot;)\n(무선칩 WL_GPIO0에 연결)"></div>
                        <div class="pins-left" id="pins-left"></div>
                        <div class="pins-right" id="pins-right"></div>
                    </div>
                    <div class="circuit-col" id="circuit-right"></div>
                    <svg id="circuit-wires" class="circuit-wires" aria-hidden="true"></svg>
                </div>
                <div id="sim-external-components" hidden></div><svg id="sim-wiring-layer" aria-hidden="true"></svg>
                <p class="circuit-hint" id="circuit-hint">코드에 센서·부품을 쓰면 배선이 여기에 그려집니다.</p>
            </div>

            <!-- 실시간 하드웨어 + 센서 수치를 한 창에 -->
            <section class="sim-right-panel hw-live" id="sim-hw-panel" aria-label="실시간 하드웨어와 센서 수치">
                <div class="hw-live-head" id="connected-devices">
                    <span class="material-symbols-rounded" aria-hidden="true">sensors</span>
                    <b>실시간 하드웨어 · 센서 수치</b>
                    <span class="hw-live-mode" id="hw-live-mode">가상 실행</span>
                    <span class="hw-sim-bar" id="hw-sim-bar">
                        <button type="button" data-sim-act="run" title="가상 Pico에서 실행"><span class="material-symbols-rounded" aria-hidden="true">play_arrow</span><span class="t">실행</span></button>
                        <button type="button" data-sim-act="stop" title="가상 실행 멈추기" hidden><span class="material-symbols-rounded" aria-hidden="true">stop</span><span class="t">멈춤</span></button>
                        <button type="button" data-sim-act="mute" aria-pressed="false" title="부저 소리 끄기·켜기"><span class="material-symbols-rounded" aria-hidden="true">volume_up</span><span class="t">소리</span></button>
                    </span>
                </div>
                <div id="devices-list" class="devices-list hw-rows">
                    <div class="empty-hardware-state"><span class="material-symbols-rounded">developer_board_off</span><p>코드에 센서·부품이 없습니다.</p></div>
                </div>
                <div class="live-pin-panel" id="live-pin-panel"></div>
                <div class="hw-monitor" id="hw-monitor" hidden></div>
                <div class="hw-train" id="hw-train" hidden></div>
                <div class="sensor-graph-panel" id="sensor-graph-panel">
                    <div class="hw-chart-title"><span class="material-symbols-rounded" aria-hidden="true">show_chart</span> 그래프 <small>받은 값에서 체크한 값(최대 4개)</small></div>
                    <div class="chart-wrapper"><canvas id="realtime-sensor-chart"></canvas></div>
                </div>
            </section>
        </div>

        <div class="web-preview-pane">
            <div class="browser-toolbar"><span class="url-bar">http://pico.local/</span></div>
            <iframe id="virtual-browser" src="about:blank"></iframe>
        </div>
    `;
}

function toggleSimulatorFullscreen() {
    const wrapper = document.querySelector('.sim-wrapper');
    wrapper.classList.toggle('expanded');

    // Update icon
    const btn = document.getElementById('zoom-fullscreen-btn');
    const icon = btn.querySelector('.material-symbols-rounded');
    if (wrapper.classList.contains('expanded')) {
        icon.innerText = 'fullscreen_exit';
        btn.title = "전체화면 종료";
    } else {
        icon.innerText = 'fullscreen';
        btn.title = "시뮬레이터 전체화면";
    }
}

function startPan(e) {
    if (e.target.closest('.pin') || e.target.closest('.zoom-btn') || e.target.closest('.sim-right-panel') || e.target.closest('.mod-press') || e.target.closest('.mod-ctl') || !e.target.closest('#pico-draggable-area')) return;
    isPanning = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    document.querySelector('.sim-wrapper').style.cursor = 'grabbing';
}

function doPan(e) {
    if (!isPanning) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    applyPanAndZoom();
}

function endPan() {
    isPanning = false;
    const wrapper = document.querySelector('.sim-wrapper');
    if (wrapper) wrapper.style.cursor = 'grab';
}

// 회로 전체(모듈+보드)를 패널 안에 들어가게 맞춘 배율 × 사용자가 고른 확대 배율
let fitScale = 1;
function computeFit() {
    const area = document.getElementById('pico-draggable-area'), stage = document.getElementById('sim-stage');
    if (!area || !stage) return 1;
    const w = stage.offsetWidth, h = stage.offsetHeight, aw = area.clientWidth - 16, ah = area.clientHeight - 16;
    fitScale = w && h && aw > 0 && ah > 0 ? Math.min(1, aw / w, ah / h) : 1;
    return fitScale;
}
function applyPanAndZoom() {
    const stage = document.getElementById('sim-stage');
    if (stage) stage.style.transform = `translate(-50%, -50%) translate(${panX}px, ${panY}px) scale(${fitScale * zoomScale})`;
}
let circuitComps = [], circuitVarPins = {};
// 가상 입력 핀이 지금 읽히는 값. 풀업(PULL_UP)은 누르면 0, 풀다운은 누르면 1. 풀 설정이 없으면 이름으로 짐작(btn·button·sw는 풀업 버튼).
function inputLevel(pin, name = pinNames[pin] || '') {
    const pressed = !!simState.input[pin], pull = pinPulls[pin];
    const activeLow = pull === 'up' || (!pull && /btn|button|sw/i.test(name) && !/pir|motion/i.test(name));
    return pressed ? (activeLow ? 0 : 1) : (activeLow ? 1 : 0);
}
export function refreshCircuit(code) {
    const stage = document.getElementById('sim-stage');
    if (!stage) return;
    circuitComps = mergeBenchComps(analyzeCode(code)); circuitVarPins = variablePins(code);   // 작업대 부품(실행 전에도 보임) + 코드에서 찾은 부품
    renderCircuit(stage, circuitComps, { values: moduleValues });
    document.querySelectorAll('.pin.connected').forEach(p => p.classList.remove('connected'));
    const hint = document.getElementById('circuit-hint');
    hint.hidden = circuitComps.length > 0;
    hint.textContent = /Pin\(\s*["']LED["']/.test(code) ? '내장 LED(Pin("LED"))는 보드 위 초록 점입니다. 배선이 필요 없습니다.' : '코드에 센서·부품을 쓰거나 [작업대]에서 부품을 꽂으면 배선이 여기에 그려집니다.';
    renderHardwareRows(); refreshLiveValues(); // 다시 그린 회로에 서보 각도·LED 빛·화면 글자를 바로 반영
    computeFit(); applyPanAndZoom();
    requestAnimationFrame(() => drawCircuitWires(stage, circuitComps, fitScale * zoomScale));
}

// ── 가상 센서 값(가상 실행 때 센서 읽기가 돌려주는 값). 회로 그림의 슬라이더로 바꾼다 ──
const simState = { temp: 24, hum: 55, dist: 20, adc: {}, input: {}, accel: 0, screen: '', mpuX: 0, mpuY: 0, shake: false, lux: 300, co2: 600, ambLight: 0.5, ambSound: 0.1, ambClapUntil: 0 };
// Tessel Ambient(Attx4): [박수 짝!]을 누르면 0.5초 동안 소리를 0.9로(트리거 시험용, 2026-11-01)
const ambSound = () => (Date.now() < simState.ambClapUntil ? 0.9 : simState.ambSound);
// 숫자 하나로 흉내 내는 센서(회로 그림의 슬라이더): 부품 → [상태 이름, 최소, 최대, 간격, 단위, 이름표, 기본값]
const NUM = { mlx90614: ['objTemp', 15, 45, 0.5, '℃', '물체 온도', 36.5], sen0322: ['o2', 0, 25, 0.1, '%', '산소', 20.9], max30102: ['bpm', 0, 160, 1, 'bpm', '심박(0=손가락 없음)', 75],
    hx711: ['weight', 0, 5000, 10, 'g', '무게', 0], vl53l0x: ['tof', 30, 2000, 10, 'mm', '거리', 200], flow_sensor: ['flow', 0, 30, 0.5, 'L/min', '흐름', 0], ppd42ns: ['dust', 0, 100, 1, '', '먼지 양', 10] };
for (const [k, , , , , , d] of Object.values(NUM)) simState[k] = d;
const moduleValues = {};
const realValues=new Map();
// ── 받은 값 모니터: print로 나온 '이름=값'·'이름: 값'·숫자들을 모두 모아 보여 주고, 체크한 값을 그래프에 그린다 ──
const monitor = new Map(); let chartPick = null, monitorQueued = false;
const monAge = at => { const s = Math.floor((Date.now() - at) / 1000); return s < 2 ? '방금' : s + '초 전'; };
const escHtml = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function pickedKeys() { return chartPick ? [...chartPick].filter(k => monitor.has(k)).slice(0, 4) : [...monitor.keys()].slice(0, 1); }
function renderMonitor() {
    monitorQueued = false;
    const box = document.getElementById('hw-monitor'); if (!box) return;
    box.hidden = !monitor.size; if (!monitor.size) { box.innerHTML = ''; return; }
    const picked = pickedKeys();
    box.innerHTML = `<div class="hw-mon-title"><span class="material-symbols-rounded" aria-hidden="true">monitoring</span><b>받은 값</b><small>체크하면 그래프에 그려요</small><button type="button" class="hw-train-btn" data-train-open title="받은 값에 이름표를 붙여 녹화하고 학습해요">학습</button></div>` +
        [...monitor].map(([k, m]) => `<label class="hw-mon-row"><input type="checkbox" data-mon="${escHtml(k)}" ${picked.includes(k) ? 'checked' : ''} aria-label="${escHtml(m.name)} 그래프에 그리기"><b>${escHtml(m.name)}</b><span class="hw-mon-val">${escHtml(+Number(m.v).toFixed(3))}</span><small>${monAge(m.at)}</small></label>`).join('');
}
function feedMonitor(frame) {
    if (!frame?.keys?.length) return;
    const at = frame.at || Date.now();
    frame.keys.forEach((k, i) => { monitor.set(k, { name: frame.names?.[i] || k, v: frame.values[i], at }); });
    while (monitor.size > 16) monitor.delete(monitor.keys().next().value);
    const picked = pickedKeys();
    if (picked.some(k => frame.keys.includes(k))) { const all = {}; picked.forEach(k => { const i = frame.keys.indexOf(k); all[monitor.get(k).name] = i >= 0 ? frame.values[i] : NaN; }); plotFields(all); }
    if (!monitorQueued) { monitorQueued = true; requestAnimationFrame(renderMonitor); }
    trainerFrame(monitor);
}
function clearMonitor() { monitor.clear(); renderMonitor(); }
document.addEventListener('change', e => {
    const k = e.target.dataset?.mon; if (k === undefined) return;
    chartPick = new Set(pickedKeys()); if (e.target.checked) chartPick.add(k); else chartPick.delete(k);
    if (chartPick.size > 4) { chartPick.delete(k); e.target.checked = false; }
    renderMonitor();
});
setInterval(() => { if (monitor.size) renderMonitor(); }, 1000);
document.addEventListener('click', e => { if (e.target.closest?.('[data-train-open]')) { toggleTrainer(); trainerFrame(monitor); } });
// 녹화하는 동안은 가상 센서값을 0.1초마다 내보내 데이터를 넉넉히 모은다
initSensorTrainer({
    fastSensors: on => { if (!sensorTimer) return; clearInterval(sensorTimer); sensorTimer = setInterval(publishVirtualSensors, on ? 100 : 1000); },
    circuit: () => ({ comps: circuitComps, varPins: circuitVarPins }),
});
let realLastAt=0, realPreview='', sensorTimer=null, sensorChangeTimer=null, autoSensors=true, lastAutoAt=0;
window.picoSimState = simState;
window.picoSimInfo = () => ({ comps: circuitComps, varPins: circuitVarPins, monitorNames: [...monitor].map(([, m]) => m.name) });
function liveText(c) {
    if(isSerialConnected()){
        const reading=realValues.get(c.id);
        return reading?reading.text+(Date.now()-reading.at>5000?' · 마지막 값':''):realLastAt?'받은 값 목록 확인':'데이터 대기';
    }
    const kind = CIRCUIT_KINDS[c.kind]?.value;
    const sig = c.wires.find(w => /^GP\d+$/.test(w.p));
    const pin = sig ? +sig.p.slice(2) : null;
    if (kind === 'dht') return `${simState.temp.toFixed(1)}℃ · ${Math.round(simState.hum)}%`;
    if (kind === 'dist') return `${simState.dist} cm`;
    if (kind === 'adc') return String(simState.adc[pin] ?? 32768);
    if (kind === 'input') return simState.input[pin] ? (c.kind === 'pir_sensor' ? '감지' : '눌림') : (c.kind === 'pir_sensor' ? '없음' : '안 눌림');
    if (c.kind === 'led_external' && pwmState[pin]) return `밝기 ${Math.round(pwmState[pin].duty / 655.35)}%`;
    if (kind === 'state') { const on = !!pinValues[pin], ld = c.kind === 'relay' ? benchRelayLoad(pin) : null; return ld ? `${on ? 'ON' : 'OFF'} · ${ld.short} ${on ? '켜짐' : '꺼짐'}` : on ? 'ON' : 'OFF'; }
    if (c.kind === 'servo') { const a = servoAngle(pwmState[pin]); return a === null ? (pwmState[pin] ? '신호 없음' : '') : a + '°'; }
    if (c.kind === 'buzzer_pwm' && pwmState[pin]) return pwmState[pin].duty > 0 ? `♪ ${Math.round(pwmState[pin].freq)}Hz` : '조용';
    if (c.kind === 'neopixel') { const px = pixelState[pin]; return px ? `${px.filter(p => p.some(v => v > 0)).length}/${px.length}개 켜짐` : ''; }
    if (NUM[c.kind]) { const [k, , , , u] = NUM[c.kind]; return `${+(+simState[k]).toFixed(1)}${u ? ' ' + u : ''}`; }
    if (c.kind === 'ambient_attx4') { const a = interp?.ambientState?.()[0]; return `빛 ${simState.ambLight.toFixed(2)} · 소리 ${ambSound().toFixed(2)}${a?.lt ? ` · 빛≥${a.lt.toFixed(2)}` : ''}${a?.st ? ` · 소리≥${a.st.toFixed(2)}` : ''}${a?.irq ? ' · IRQ HIGH' : ''}`; }   // ≥ 뒤 = 코드가 정한 트리거 값
    if (c.kind === 'mpu6050') return `X ${simState.mpuX} · Y ${simState.mpuY}${simState.shake ? ' · 흔들림' : ''}`;
    if (kind === 'oled' || c.kind === 'lcd1602' || c.kind === 'max7219') { const rows = screenState[c.kind === 'ssd1306_oled' ? 'oled' : c.kind === 'lcd1602' ? 'lcd' : 'matrix']; return rows ? '“' + rows.filter(Boolean).join(' / ').slice(0, 40) + '”' : ''; }
    return '';
}
// 센서 값을 바꾸는 손잡이. 회로 그림 속 모듈과 아래 칸(휴대폰)이 같은 것을 쓴다.
function sensorControls(c, kind, pin) {
    let ctl = '';
            if (kind === 'dht') ctl = `<label>온도 <input type="range" min="-10" max="50" step="0.5" value="${simState.temp}" data-sim="temp" aria-label="가상 온도"></label><label>습도 <input type="range" min="0" max="100" value="${simState.hum}" data-sim="hum" aria-label="가상 습도"></label>`;
            else if (NUM[c.kind]) { const [k, mn, mx, st, u, lb] = NUM[c.kind]; ctl = `<label>${lb} <input type="range" min="${mn}" max="${mx}" step="${st}" value="${simState[k]}" data-sim="${k}" aria-label="가상 ${lb}"></label>`; }
            else if (c.kind === 'ambient_attx4') ctl = `<label>빛 <input type="range" min="0" max="1" step="0.01" value="${simState.ambLight}" data-sim="ambLight" aria-label="가상 빛 크기 0.0~1.0"></label><label>소리 <input type="range" min="0" max="1" step="0.01" value="${simState.ambSound}" data-sim="ambSound" aria-label="가상 소리 크기 0.0~1.0"></label><button type="button" class="hw-press" data-sim="ambClap" title="0.5초 동안 소리를 0.9로 올려 트리거를 시험해요">박수 짝!</button>`;
            else if (c.kind === 'mpu6050') ctl = `<label>기울기 X <input type="range" min="-16384" max="16384" step="512" value="${simState.mpuX}" data-sim="mpuX" aria-label="가상 기울기 X"></label><label>기울기 Y <input type="range" min="-16384" max="16384" step="512" value="${simState.mpuY}" data-sim="mpuY" aria-label="가상 기울기 Y"></label><button type="button" class="hw-press${simState.shake ? ' pressed' : ''}" data-sim="shake" aria-pressed="${simState.shake}">흔들기</button>`;
            else if (kind === 'dist') ctl = `<label>거리 <input type="range" min="2" max="400" value="${simState.dist}" data-sim="dist" aria-label="가상 거리"></label>`;
            else if (kind === 'adc') ctl = `<label>값 <input type="range" min="0" max="65535" step="256" value="${simState.adc[pin] ?? 32768}" data-sim="adc" data-pin="${pin}" aria-label="가상 아날로그 값"></label>`;
    return ctl;
}
// 입력 부품은 회로 그림에서 바로 조작한다. 버튼·PIR은 모듈 자체를 누르고, 센서 값은 모듈 안 슬라이더로 바꾼다.
function moduleInput(c) {
    if (isSerialConnected() || c.ghost) return null;
    const kind = CIRCUIT_KINDS[c.kind]?.value, sig = c.wires.find(w => /^GP\d+$/.test(w.p)), pin = sig ? +sig.p.slice(2) : null;
    if (kind === 'input') return pin === null ? null : { type: c.kind === 'pir_sensor' ? 'toggle' : 'hold', pin };
    const html = sensorControls(c, kind, pin);
    return html ? { type: 'sliders', pin, html, name: CIRCUIT_KINDS[c.kind]?.name || c.kind } : null;
}
function renderModuleControls() {
    for (const c of circuitComps) {
        const mod = document.getElementById('mod-' + c.id.replace(/[^\w-]/g, '_')), box = mod?.querySelector('.mod-ctl'), body = mod?.querySelector('.mod-body'); if (!box || !body) continue;
        body.querySelector('.mod-press')?.remove(); box.innerHTML = ''; mod.classList.remove('mod-pressable');
        const info = moduleInput(c); if (!info) continue;
        if (info.type === 'sliders') { box.innerHTML = info.html; continue; }
        const on = !!simState.input[info.pin], pir = info.type === 'toggle', say = pir ? '눌러서 움직임 켜고 끄기' : '누르고 있는 동안 버튼이 눌려요';
        body.insertAdjacentHTML('afterbegin', `<button type="button" class="mod-press${on ? ' pressed' : ''}" data-sim="input"${pir ? '' : ' data-hold="1"'} data-pin="${info.pin}" aria-pressed="${on}" aria-label="${say}" title="${say}"></button>`);
        box.innerHTML = `<small class="mod-hint">${pir ? '눌러서 켜고 끄기' : '눌러 보세요'}</small>`;
        mod.classList.add('mod-pressable');
    }
}
function renderHardwareRows() {
    renderModuleControls();
    const stageEl = document.getElementById('sim-stage'); if (stageEl) requestAnimationFrame(() => drawCircuitWires(stageEl, circuitComps, fitScale * zoomScale));   // 조절 칸이 생기면 모듈 높이가 바뀐다
    const list = document.getElementById('devices-list');
    if (!list) return;
    const real = isSerialConnected();
    updateHardwareMode();
    if (!circuitComps.length) { list.innerHTML = '<div class="empty-hardware-state"><span class="material-symbols-rounded">developer_board_off</span><p>코드에 센서·부품이 없습니다. 블록이나 코드로 센서를 쓰면 여기에 나타납니다.</p></div>'; return; }
    list.innerHTML = circuitComps.map(c => {
        const info = CIRCUIT_KINDS[c.kind] || { name: c.kind, icon: 'memory' };
        const kind = info.value;
        const sig = c.wires.find(w => /^GP\d+$/.test(w.p)); const pin = sig ? +sig.p.slice(2) : null;
        const pins = c.wires.filter(w => /^GP/.test(w.p)).map(w => `${w.m.replace(/\s*\(.*\)/, '')}→${w.p}`).join(' · ');
        let ctl = '';
        if (!real && c.ghost) ctl = '<small class="hw-ghost">작업대에 이 연결이 없어요 → 값이 떠다녀요</small>';
        else if (!real) {
            if (kind === 'input') ctl = `<small class="hw-press-tip">회로 그림의 ${c.kind === 'pir_sensor' ? '센서' : '버튼'}을 바로 누르세요</small>`;
            else ctl = sensorControls(c, kind, pin);
        }
        return `<div class="hw-row" data-comp="${c.id}"><span class="material-symbols-rounded hw-ic" aria-hidden="true">${info.icon}</span>
            <div class="hw-meta"><b>${info.name}${c.label ? ' ' + c.label : ''}</b><small>${pins}</small></div>
            <span class="hw-val" data-live="${c.id}">${liveText(c)}</span>${ctl ? `<div class="hw-ctl">${ctl}</div>` : ''}${!real && VIZ_KINDS.has(c.kind) ? `<div class="hw-viz" data-hviz="${escHtml(c.id)}"></div>` : ''}</div>`;
    }).join('')+`<div class="hw-data-help">${real
        ? '<p>실제 수신값만 표시합니다. <span id="hw-rx-preview"></span></p><details><summary>센서값이 안 보일 때</summary><p>코드에서 값을 <b>이름=값</b> 모양으로 print하면 아래 받은 값에 바로 나타납니다. 이름을 코드의 변수 이름과 같게 쓰면 그 부품 칸에도 붙습니다.</p><code>print(f"DATA: temp={t}, hum={h}")</code><br><code>print(f"DATA: light={light.read_u16()}, btn={btn.value()}")</code><p>이름 없이 숫자 하나만 보내면 센서가 하나일 때만 부품 칸에 붙입니다. 어느 부품 값인지 모르면 임의로 넣지 않습니다.</p></details>'
        : `<label><input id="sim-auto-sensors" type="checkbox" ${autoSensors?'checked':''}> 센서값 자동 출력 · 1초마다</label><p>Run 후 가상 센서값을 콘솔과 CSV에 기록해요. 직접 만든 print 기록을 모으려면 꺼 주세요. CSV는 최근 10,000행을 보관해요.</p><p class="hw-sim-tip">시뮬레이션이라 실제 기기와 다를 수 있어요. 속도, 소리 크기, 불빛 밝기가 달라요. 코드가 끝나도 켜진 불과 화면은 실제처럼 그대로 있고, [끄기]를 누르면 꺼져요.</p>`}</div>`;
    updateHardwareMode();
}
function updateHardwareMode(){
    const real=isSerialConnected(),age=realLastAt?Math.floor((Date.now()-realLastAt)/1000):null;
    const mode=document.getElementById('hw-live-mode');
    if(mode){mode.textContent=real?(age===null?'Pico · 데이터 대기':age>5?`Pico · ${age}초 전 수신`:'실제 센서 · 수신 중'):'가상 센서';mode.classList.toggle('real',real);}
    const preview=document.getElementById('hw-rx-preview');if(preview)preview.textContent=realPreview?'최근: '+realPreview:'';
}
function virtualSensorFields(){
    const fields={};
    for(const c of circuitComps){
        if(c.ghost)continue;   // 작업대에 연결 안 된(코드에만 있는) 부품은 값을 만들지 않는다
        const kind=CIRCUIT_KINDS[c.kind]?.value,pin=c.wires.find(w=>/^GP\d+$/.test(w.p))?.p.slice(2);
        if(kind==='dht'){fields.temp=simState.temp;fields.hum=simState.hum;}
        if(kind==='dist')fields.dist=simState.dist;
        if(NUM[c.kind])fields[NUM[c.kind][0].toLowerCase()]=simState[NUM[c.kind][0]];
        if(c.kind==='mpu6050'){const v=mpuValues();fields.acx=v.AcX;fields.acy=v.AcY;fields.acz=v.AcZ;}
        if(c.kind==='ambient_attx4'){fields.light=simState.ambLight;fields.sound=ambSound();}
        if(kind==='adc'&&pin!==undefined)fields['adc'+pin]=simState.adc[pin]??32768;
        if(kind==='input'&&pin!==undefined)fields['gp'+pin]=pinModes[+pin]==='IN'?inputLevel(+pin):(simState.input[pin]?1:0);
    }
    return fields;
}
function publishVirtualSensors(){
    if(!simulationRunning||isSerialConnected()||!autoSensors)return;
    const fields=virtualSensorFields(),values=Object.values(fields);if(!values.length)return;
    const text=Object.entries(fields).map(([k,v])=>`${k}=${v}`).join(', ');
    lastAutoAt=Date.now();appendConsole('[가상 센서] '+text,{line:true,kind:'sensor'});
    logLine('DATA: '+text);feedMonitor(parseSensorLine('DATA: '+text));refreshLiveValues();
    window.dispatchEvent(new CustomEvent('pico-console-activity',{detail:{source:'virtual'}}));
}
function sensorChanged(){
    refreshLiveValues();
    clearTimeout(sensorChangeTimer);
    sensorChangeTimer=setTimeout(publishVirtualSensors,Math.max(0,250-(Date.now()-lastAutoAt)));
}
window.addEventListener('pico-sensor-frame',e=>{
    if(!isSerialConnected()||e.detail?.source!=='real')return;
    const frame=e.detail;realLastAt=frame.at;
    realPreview=frame.keys.map((k,i)=>`${k}=${frame.values[i]}`).join(', ').slice(0,140);
    for(const reading of matchSensorReadings(frame,circuitComps,CIRCUIT_KINDS,circuitVarPins))realValues.set(reading.id,{...reading,at:frame.at});
    feedMonitor(frame);refreshLiveValues();updateHardwareMode();
    window.dispatchEvent(new CustomEvent('pico-console-activity',{detail:{source:'real'}}));
});
function resetRealSensors(){realValues.clear();realLastAt=0;realPreview='';clearMonitor();renderHardwareRows();refreshLiveValues();}
window.addEventListener('pico-sensor-reset',resetRealSensors);
window.addEventListener('pico-connection-change',e=>{
    if(e.detail.connected){stopSimulation();clearSensorLog();}
    resetRealSensors();
});
setInterval(()=>{if(isSerialConnected()){updateHardwareMode();refreshLiveValues();}},1000);
// 회로 그림 속 움직임: 서보 팔 각도, 네오픽셀 색, OLED·LCD·도트 글자
// 출력·표시 부품이 쓰는 지금 상태 (그림은 sim-viz.js가 그린다)
const vizState = {
    val: p => (pinValues[p] ? 1 : 0), pwm: p => pwmState[p], px: p => pixelState[p], bitmap: k => bitmapState[k], lcd: () => lcdState,
    angle: p => servoAngle(pwmState[p]), relayLoad: p => benchRelayLoad(p), step: id => stepState[id], muted: isMuted,
    tone: p => activeTones().find(t => t.pin === p) || null,
};
const escA = v => String(v).replace(/["\\]/g, '');
function paintAllViz() {
    circuitComps.forEach(c => {
        if (!VIZ_KINDS.has(c.kind)) return;
        const id = escA(c.id);
        document.querySelectorAll(`.mod-viz[data-viz="${id}"], .hw-viz[data-hviz="${id}"]`).forEach(el => paintViz(el, c, vizState));
    });
    window.dispatchEvent(new CustomEvent('pico:sim-frame'));
}
function refreshLiveValues() {
    circuitComps.forEach(c => { const t = liveText(c); moduleValues[c.id] = t; setModuleValue(c.id, t); document.querySelectorAll(`[data-live="${CSS.escape(c.id)}"]`).forEach(e => e.textContent = t); });
    // 출력 부품(LED·릴레이·부저 등)은 켜지면 회로 그림에서도 빛나게
    if (!isSerialConnected()) circuitComps.forEach(c => {
        const pin = +(c.wires.find(w => /^GP\d+$/.test(w.p))?.p.slice(2)), mod = document.getElementById('mod-' + c.id.replace(/[^\w-]/g, '_'));
        if (CIRCUIT_KINDS[c.kind]?.value === 'state') { mod?.classList.toggle('on', !!pinValues[pin]); mod?.style.setProperty('--glow', pwmState[pin] ? (pwmState[pin].duty / 65535).toFixed(2) : 1); }
    });
    if (!isSerialConnected()) paintAllViz();
}
document.addEventListener('input', e => {
    const t = e.target; if (isSerialConnected()||!t.dataset || !t.dataset.sim || t.type !== 'range') return;
    if (t.dataset.sim === 'adc') simState.adc[t.dataset.pin] = +t.value; else simState[t.dataset.sim] = +t.value;
    document.querySelectorAll(`input[type="range"][data-sim="${CSS.escape(t.dataset.sim)}"]${t.dataset.pin != null ? `[data-pin="${CSS.escape(String(t.dataset.pin))}"]` : ''}`).forEach(x => { if (x !== t) x.value = t.value; });
    sensorChanged();
});
// 가상 입력: 버튼은 누르고 있는 동안만 눌림(짧게 눌러도 0.3초는 유지해 코드가 읽을 수 있게), PIR은 눌러서 켜고 끔.
// 값이 바뀌는 순간 irq(IRQ_FALLING/RISING) 콜백을 바로 부른다.
function setSimInput(pin, pressed) {
    if (!!simState.input[pin] === pressed) return;
    const before = inputLevel(+pin); simState.input[pin] = pressed; const after = inputLevel(+pin);
    document.querySelectorAll(`button[data-sim="input"][data-pin="${CSS.escape(String(pin))}"]`).forEach(b => { b.setAttribute('aria-pressed', String(pressed)); b.classList.toggle('pressed', pressed); });
    interp?.edge(+pin, before, after);
    sensorChanged();
}
const holdTimers = {}; let holding = null;
function pressDown(t) { const pin = t.dataset.pin; clearTimeout(holdTimers[pin]); holding = { pin, at: Date.now() }; setSimInput(pin, true); }
function pressUp() { if (!holding) return; const { pin, at } = holding; holding = null; clearTimeout(holdTimers[pin]); holdTimers[pin] = setTimeout(() => setSimInput(pin, false), Math.max(0, 300 - (Date.now() - at))); }
const simInputBtn = e => { const t = e.target.closest?.('button[data-sim="input"]'); return t && !isSerialConnected() ? t : null; };
document.addEventListener('pointerdown', e => { const t = simInputBtn(e); if (!t || t.dataset.hold !== '1' || e.button > 0) return; e.preventDefault(); pressDown(t); });
['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, pressUp)); window.addEventListener('blur', pressUp);
document.addEventListener('keydown', e => { const t = simInputBtn(e); if (!t || t.dataset.hold !== '1' || !(e.key === ' ' || e.key === 'Enter') || e.repeat) return; e.preventDefault(); pressDown(t); });
document.addEventListener('keyup', e => { if (holding && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); pressUp(); } });
document.addEventListener('click', e => {
    const t = simInputBtn(e); if (!t) return;
    if (t.dataset.hold === '1') { if (e.detail === 0 && !holding && !simState.input[t.dataset.pin]) { pressDown(t); pressUp(); } return; } // 화면 읽기 프로그램 등 포인터 없는 클릭은 짧게 누름
    setSimInput(t.dataset.pin, !simState.input[t.dataset.pin]);
});
document.addEventListener('click', e => { const t = e.target.closest?.('button[data-sim="ambClap"]'); if (!t || isSerialConnected()) return; simState.ambClapUntil = Date.now() + 500; sensorChanged(); setTimeout(sensorChanged, 550); });
document.addEventListener('click', e => { const t = e.target.closest?.('button[data-sim="shake"]'); if (!t || isSerialConnected()) return; simState.shake = !simState.shake; t.setAttribute('aria-pressed', String(simState.shake)); t.classList.toggle('pressed', simState.shake); sensorChanged(); });
document.addEventListener('change',e=>{if(e.target.id==='sim-auto-sensors'){autoSensors=e.target.checked;if(autoSensors)publishVirtualSensors();}});

function renderPins() {
    const leftContainer = document.getElementById('pins-left');
    const rightContainer = document.getElementById('pins-right');

    PIN_MAP.forEach(pin => {
        const pinEl = document.createElement('div');
        pinEl.className = `pin ${pin.type}`;
        pinEl.dataset.id = pin.id;


        pinEl.innerHTML = `<span>${pin.label}</span>`;

        if (pin.side === 'left') leftContainer.appendChild(pinEl);
        else rightContainer.appendChild(pinEl);
    });
}


function addComponent(type, assignedPin = null) {
    const devicesList = document.getElementById('devices-list');
    const id = "comp_" + Date.now() + "_" + Math.floor(Math.random() * 1000);

    // Find sensor data for icons/categories
    const sensorInfo = SENSOR_DB.find(s => s.id.includes(type)) || { name: type, category: 'General' };

    const div = document.createElement('div');
    div.className = "hw-item-badge";
    div.dataset.id = id;

    let defaultPin = assignedPin !== null ? assignedPin : 15;

    div.innerHTML = `
        <div class="hw-status-indicator hw-status-off" id="hw-status-${id}"></div>
        <div class="hw-info-group">
            <h4>${sensorInfo.name}</h4>
            <p>PIN: ${defaultPin !== null ? defaultPin : 'Auto'}</p>
        </div>
        <button class="icon-btn-small" onclick="this.parentElement.remove(); window.updateConnections()"><span class="material-symbols-rounded">close</span></button>
        <input type="hidden" class="pin-select" value="${defaultPin}">
        <input type="hidden" class="comp-type" value="${type}">
    `;

    devicesList.appendChild(div);
    updateConnections();
}

function updateConnections() {
    connectedComponents = {};
    document.querySelectorAll('.hw-item-badge').forEach(card => {
        const id = card.dataset.id;
        const pin = parseInt(card.querySelector('.pin-select').value);
        const type = card.querySelector('.comp-type').value;

        connectedComponents[pin] = {
            id: id,
            type: type,
            state: 0,
            values: { temp: 25, hum: 50 }
        };
    });

    // Highlight Pins on Board
    document.querySelectorAll('.pin').forEach(p => p.classList.remove('connected'));
    Object.keys(connectedComponents).forEach(pin => {
        const pEl = document.querySelector(`.pin[data-id="${pin}"]`);
        if (pEl) pEl.classList.add('connected');
    });

    renderExternalVisuals();
}

function renderExternalVisuals() {
    const container = document.getElementById('sim-external-components');
    if (!container) return;
    container.innerHTML = "";

    let leftCount = 0;
    let rightCount = 0;

    for (let pin in connectedComponents) {
        const comp = connectedComponents[pin];
        const visual = document.createElement('div');
        visual.className = `ext-comp-card`;
        visual.id = `visual-${comp.id}`;

        // Get icon from SENSOR_DB if possible
        let icon = "settings_input_component";
        if (comp.type.includes('led')) icon = "lightbulb";
        if (comp.type.includes('dht') || comp.type.includes('sensor')) icon = "sensors";
        if (comp.type.includes('oled') || comp.type.includes('lcd')) icon = "screenshot_monitor";
        if (comp.type.includes('servo') || comp.type.includes('motor')) icon = "settings_motion_mode";
        if (comp.type.includes('button')) icon = "smart_button";

        // Logic for positioning relative to board
        const isRight = parseInt(pin) >= 16;
        if (isRight) {
            visual.style.right = "-120px";
            visual.style.top = `${rightCount * 100 + 40}px`;
            rightCount++;
        } else {
            visual.style.left = "-120px";
            visual.style.top = `${leftCount * 100 + 40}px`;
            leftCount++;
        }

        visual.innerHTML = `
            <span class="material-symbols-rounded comp-icon">${icon}</span>
            <span class="comp-name">${comp.type}</span>
        `;

        container.appendChild(visual);
    }

    // Delay wire drawing to ensure layouts are settled
    requestAnimationFrame(() => drawWires());
}

function drawWires() {
    const svg = document.getElementById('sim-wiring-layer');
    if (!svg) return;
    svg.innerHTML = "";

    const sRect = svg.getBoundingClientRect();

    for (let pin in connectedComponents) {
        const comp = connectedComponents[pin];
        const picoPin = document.querySelector(`.pin[data-id="${pin}"]`);
        const compVisual = document.getElementById(`visual-${comp.id}`);

        if (picoPin && compVisual) {
            const pRect = picoPin.getBoundingClientRect();
            const cRect = compVisual.getBoundingClientRect();

            // Calculate start/end relative to SVG
            const x1 = (pRect.left + pRect.width / 2) - sRect.left;
            const y1 = (pRect.top + pRect.height / 2) - sRect.top;
            const x2 = (cRect.left + cRect.width / 2) - sRect.left;
            const y2 = (cRect.top + cRect.height / 2) - sRect.top;

            // Draw Data Wire (Color)
            addWire(svg, x1, y1, x2, y2, getPinColor(pin));

            // Draw GND Wire (Black) - Offset slightly
            const gndPin = document.querySelector('.pin[data-id="GND1"]') || picoPin;
            const gRect = gndPin.getBoundingClientRect();
            const gx = (gRect.left + gRect.width / 2) - sRect.left;
            const gy = (gRect.top + gRect.height / 2) - sRect.top;
            addWire(svg, gx, gy, x2, y2 + 5, "#000");

            // Draw VCC Wire (Red) - Only if not basic LED
            if (comp.type !== 'led') {
                const vccPin = document.querySelector('.pin[data-id="3V3OUT"]') || picoPin;
                const vRect = vccPin.getBoundingClientRect();
                const vx = (vRect.left + vRect.width / 2) - sRect.left;
                const vy = (vRect.top + vRect.height / 2) - sRect.top;
                addWire(svg, vx, vy, x2, y2 - 5, "#f00");
            }
        }
    }
}

function addWire(svg, x1, y1, x2, y2, color) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    line.setAttribute("stroke", color);
    line.setAttribute("stroke-width", "1.5");
    line.setAttribute("stroke-linecap", "round");
    line.style.opacity = "0.7";
    svg.appendChild(line);
}

function getPinColor(pin) {
    const colors = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4"];
    return colors[parseInt(pin) % colors.length];
}

// Ensure global accessibility
window.updateConnections = updateConnections;

// Global helpers for HTML event attributes
window.controlPinFromAI = (pinId, state) => {
    // Only update visuals, don't interfere with running simulation logic too much
    // But updatePinVisual expects pinId to be int or string
    updatePinVisual(pinId, state ? 1 : 0);
};

window.setSimPin = (deviceId, val) => {
    // Find pin for device
    // This acts as "Physical input"
    // We update the state in connectedComponents so the Code can read it
    for (let pin in connectedComponents) {
        if (connectedComponents[pin].id == deviceId) {
            connectedComponents[pin].state = val;
        }
    }
};

window.setSimValue = (deviceId, key, val) => {
    document.getElementById(`val-${key}-${deviceId}`).innerText = val;
    for (let pin in connectedComponents) {
        if (connectedComponents[pin].id == deviceId) {
            connectedComponents[pin].values[key] = parseFloat(val);
        }
    }
};

// ==========================
// MOCK INTERPRETER ENGINE
// ==========================
// ── 가상 센서 값(가상 실행기 sim-interp.js가 묻는다) ──
const I2C_ADDR = { mlx90614: 0x5a, sen0322: 0x73, max30102: 0x57, vl53l0x: 0x29, ssd1306_oled: 0x3c, lcd1602: 0x27, mpu6050: 0x68, bh1750: 0x23, ds3231: 0x68, bme280: 0x76, i2c_device: 0x3c };
function mpuValues() {
    // 흔들 때는 값이 늘 크게(부호만 무작위) 바뀐다: 실제로 흔들면 작은 값이 연달아 나오지 않는다
    const big = (lo, hi) => (Math.random() < 0.5 ? -1 : 1) * Math.round(lo + Math.random() * (hi - lo));
    const n = () => simState.shake ? big(5000, 14000) : Math.round((Math.random() * 2 - 1) * 120);
    const x = simState.mpuX + n(), y = simState.mpuY + n();
    const z = Math.round(Math.sqrt(Math.max(0, 16384 ** 2 - simState.mpuX ** 2 - simState.mpuY ** 2))) + n();
    const g = () => simState.shake ? big(7000, 20000) : Math.round((Math.random() * 2 - 1) * 60);
    return { AcX: x, AcY: y, AcZ: z, Tmp: +(simState.temp + 0.5).toFixed(1), GyX: g(), GyY: g(), GyZ: g() };
}
function virtualSensor(name, arg) {
    switch (name) {
        case 'temp': return simState.temp; case 'hum': return simState.hum; case 'dist': return simState.dist;
        case 'lux': return simState.lux; case 'co2': return simState.co2; case 'pressure': return 1013.25;
        case 'adc': { if (arg !== 4) { const f = benchFloatingAdc(+arg); if (f != null) return f; } return arg === 4 ? Math.round((0.706 - (simState.temp - 27) * 0.001721) / 3.3 * 65535) : Math.round(simState.adc[arg] ?? 32768); }
        case 'mpu': return mpuValues();
        case 'objTemp': case 'o2': case 'bpm': case 'weight': case 'tof': return simState[name];
        case 'amb_light': return simState.ambLight;
        case 'amb_sound': return ambSound();
        case 'pulse': { const c = circuitComps.find(x => x.kind === 'ppd42ns' && +x.wires.find(w => /^GP\d+$/.test(w.p))?.p.slice(2) === +arg); return c ? Math.round(400 + simState.dust * 60) : undefined; }
        case 'i2c_scan': { const set = new Set(circuitComps.filter(c => !c.ghost).map(c => /bme280/i.test(c.label || '') ? 0x76 : I2C_ADDR[c.kind]).filter(Boolean)); if (/bme280/i.test(lastCode)) set.add(0x76); return [...set].sort((a, b) => a - b); }
        case 'ai_label': return window.SinabroAI?.ready ? window.SinabroAI.lastLabel : '';
        case 'ai_conf': return window.SinabroAI?.ready ? window.SinabroAI.lastConfidence : 0;
    }
    return undefined;
}
// 서보 각도: duty_u16 1638(0.5ms)~8192(2.5ms)를 0~180도로(freq 50Hz 기준)
const servoAngle = st => st && st.freq >= 40 && st.freq <= 60 && st.duty > 0 ? Math.round(Math.max(0, Math.min(180, (st.duty * 20 / 65535 - 0.5) / 2 * 180))) : null;
const pinKey = p => p === 'LED' ? 'ONBOARD' : p;
let lastCode = '', printBurst = { at: 0, n: 0, warned: false };
function simPrint(text) {
    const now = Date.now(); if (now - printBurst.at > 1000) printBurst = { at: now, n: 0, warned: false };
    if (++printBurst.n > 200) { if (!printBurst.warned) { printBurst.warned = true; appendConsole('[가상 실행 안내] 출력이 1초에 200줄을 넘어 일부만 보여요. 반복문에 time.sleep을 넣어 보세요.', { line: true, kind: 'sensor' }); } return; }
    appendConsole('> ' + text, { line: true });
    // CSV 로깅(가상 실행): print된 텍스트도 로거로 전달
    if (!autoSensors || !Object.keys(virtualSensorFields()).length) logLine(text);
    refreshLiveValues();
    feedMonitor(parseSensorLine(text));
}
async function runSimulation(code) {
    stopSimulation();
    simulationRunning = true;
    window.dispatchEvent(new CustomEvent('pico:sim-state', { detail: { running: true } }));   // 실행 중 표시·[멈춤] 버튼(ux.js)
    const currentSimId = ++simulationId;
    lastCode = code;

    simulationRunningServer = false;
    virtualHTMLBuffer = "";
    inHTMLBlock = false;

    refreshCircuit(code);
    connectedComponents = {};
    pinModes = {};
    pinValues = {}; pinNames = {}; pinPulls = {};
    // 첫 센서 기록부터 버튼 값이 맞도록 입력 핀의 풀업/풀다운을 미리 읽어 둔다
    for (const m of code.matchAll(/^\s*([A-Za-z_]\w*)\s*=\s*(?:machine\.)?Pin\(\s*(\d+)[^\n]*Pin\.IN[^\n]*/gm)) { pinModes[+m[2]] = 'IN'; pinNames[+m[2]] = m[1]; pinPulls[+m[2]] = /PULL_UP/.test(m[0]) ? 'up' : /PULL_DOWN/.test(m[0]) ? 'down' : undefined; }

    const consoleDiv = document.getElementById('serial-output');
    consoleDiv.innerHTML = "<div><span class='status-dot connected'></span> Simulation started.</div>";
    clearSensorLog(); clearMonitor();
    publishVirtualSensors();sensorTimer=setInterval(publishVirtualSensors,1000);

    // 웹 서버·HTML 예제는 가상 브라우저에 보여 준다
    code.split('\n').forEach(line => {
        if (line.includes('socket.socket') || line.includes('listen(')) simulationRunningServer = true;
        if (line.includes('<html>') || line.includes('<!DOCTYPE html>')) {
            const match = line.match(/["'](.*?)["']/);
            if (match) virtualHTMLBuffer += match[1];
            inHTMLBlock = true;
        } else if (inHTMLBlock) {
            virtualHTMLBuffer += line + "\n";
            if (line.includes('</html>')) inHTMLBlock = false;
        }
    });
    if (simulationRunningServer) {
        showToast("가상 웹 서버 감지됨!", "info");
        updateVirtualBrowser();
    }

    const alive = () => simulationRunning && currentSimId === simulationId;
    // 릴레이를 1초에 여러 번 켜고 끄면 알려 준다(실제 릴레이는 접점이 닳고, 큰 부하에서는 불꽃이 튄다)
    const relayPins = new Set(circuitComps.filter(c => c.kind === 'relay' && !c.ghost).map(c => +c.wires.find(w => /^GP\d+$/.test(w.p))?.p.slice(2)).filter(Number.isFinite));
    // 소리 나는 부저(작업대에 실제로 꽂힌 것만)와 스텝 모터 핀
    const sigPin = c => +c.wires.find(w => /^GP\d+$/.test(w.p))?.p.slice(2);
    buzPins = new Set(circuitComps.filter(c => c.kind === 'buzzer_pwm' && !c.ghost).map(sigPin).filter(Number.isFinite));
    stepDefs = circuitComps.filter(c => c.kind === 'step_motor' && !c.ghost).map(c => ({ id: c.id, pins: c.wires.filter(w => /^IN/i.test(w.m) && /^GP\d+$/.test(w.p)).map(w => +w.p.slice(2)).slice(0, 4), phase: null }));
    stepDefs.forEach(d => { stepState[d.id] = { angle: 0, dir: 1, steps: 0, coils: [0, 0, 0, 0] }; });
    const relayHist = {}; let relayWarned = false;
    const watchRelay = (pin, v) => {
        if (!relayPins.has(+pin) || relayWarned) return;
        const now = Date.now(), h = (relayHist[pin] ||= []);
        if (h.length && h[h.length - 1].v === v) return;
        h.push({ t: now, v }); while (h.length && now - h[0].t > 3000) h.shift();
        if (h.length >= 7) { relayWarned = true; appendConsole('[안전] 릴레이를 1초에 여러 번 켜고 끄고 있어요. 실제 릴레이는 접점이 빨리 닳고, 큰 부하에서는 불꽃이 튈 수 있어요. 켜고 끄는 간격을 1초 이상으로 해요.', { line: true, kind: 'error' }); }
    };
    const it = createInterpreter(code, {
        write: (pin, v) => { if (alive()) { watchRelay(pin, v); updatePinVisual(pinKey(pin), v); if (buzPins.has(+pin) && !pwmState[pin]) { if (v) setTone(+pin, 2700, 0.5); else stopTone(+pin); } stepWrite(pin, v); } },
        read: pin => { const p = pinKey(pin); return pinModes[p] === 'IN' ? inputLevel(p) : (pinValues[p] ? 1 : 0); },
        pinMode: (pin, mode, pull) => { const p = pinKey(pin); pinModes[p] = mode; if (mode === 'IN' && pull !== undefined) pinPulls[p] = pull; refreshPinSignalVisual(p); },
        pwm: (pin, st) => { if (!alive()) return; pwmState[pin] = st; updatePinVisual(pin, st.duty > 0 ? 1 : 0); if (buzPins.has(+pin)) setTone(+pin, st.freq, st.duty / 65535); queueLiveRefresh(); },
        pixels: (pin, list) => { if (!alive()) return; pixelState[pin] = list; queueLiveRefresh(); },
        bitmap: (kind, bm) => { if (!alive()) return; bitmapState[kind] = bm; queueLiveRefresh(); },
        screen: (kind, rows, meta) => { if (!alive()) return; screenState[kind] = rows; if (kind === 'lcd') lcdState = meta || null; simState.screen = rows.filter(Boolean).join(' / ').slice(0, 48); queueLiveRefresh(); },
        print: text => { if (alive()) simPrint(text); },
        note: text => { if (alive()) appendConsole('[가상 실행 안내] ' + text, { line: true, kind: 'sensor' }); },
        sensor: virtualSensor,
        done: () => { if (!alive()) return; finishSimulation(); },
    });
    interp = it;
    it.start();
    // 유량 센서: 흐름(L/min)×7.5 Hz로 펄스를 만들어 irq에 보낸다
    const flows = circuitComps.filter(c => c.kind === 'flow_sensor').map(c => +c.wires.find(w => /^GP\d+$/.test(w.p))?.p.slice(2)).filter(Number.isFinite);
    if (flows.length) { let acc = 0; const t = setInterval(() => { if (!alive()) { clearInterval(t); return; } acc += simState.flow * 7.5 * 0.05; while (acc >= 1) { acc -= 1; flows.forEach(p => { it.edge(p, 1, 0); it.edge(p, 0, 1); }); } }, 50); }
}

// 스텝 모터: 코일 4개를 켜는 순서로 돌아간 걸음 수를 센다(28BYJ-48 기준 반걸음 4096번이 한 바퀴). 순서를 거꾸로 하면 반대로 돈다.
const HALF = { '1000': 0, '1100': 1, '0100': 2, '0110': 3, '0010': 4, '0011': 5, '0001': 6, '1001': 7 };
function stepWrite(pin, v) {
    for (const d of stepDefs) {
        const i = d.pins.indexOf(+pin); if (i < 0) continue;
        const st = stepState[d.id]; st.coils[i] = v ? 1 : 0;
        const ph = HALF[st.coils.join('')]; if (ph === undefined) continue;
        if (d.phase !== null && ph !== d.phase) { let dl = (ph - d.phase + 8) % 8; if (dl > 4) dl -= 8; if (dl === 4) dl = 1; st.angle += dl * 360 / 4096; st.dir = dl >= 0 ? 1 : -1; st.steps += Math.abs(dl); }
        d.phase = ph;
    }
}
// 코드가 끝까지 돌았을 때: 실제 Pico처럼 핀 상태는 그대로 두고(화면·불은 켜진 채) 소리만 끈다. [멈춤]을 누르면 모두 꺼진다.
function finishSimulation() {
    if (!simulationRunning) return;
    simulationRunning = false;
    interp?.stop(); interp = null;
    clearInterval(sensorTimer); clearTimeout(sensorChangeTimer); sensorTimer = null; sensorChangeTimer = null;
    const hadSound = activeTones().length > 0; stopAllTones();
    document.body.classList.add('sim-finished');
    window.dispatchEvent(new CustomEvent('pico:sim-state', { detail: { running: false, finished: true } }));
    appendConsole('가상 실행 완료' + (hadSound ? ' (소리는 껐어요)' : ''), { line: true });
    queueLiveRefresh();
}

function stopSimulation() {
    const wasRunning=simulationRunning, wasFinished=document.body.classList.contains('sim-finished');
    simulationRunning = false;
    if (wasRunning) window.dispatchEvent(new CustomEvent('pico:sim-state', { detail: { running: false } }));
    interp?.stop(); interp = null;
    for (const o of [pwmState, pixelState, screenState, bitmapState, stepState]) for (const k in o) delete o[k];
    lcdState = null; buzPins = new Set(); stepDefs = []; stopAllTones();
    document.body.classList.remove('sim-finished');
    clearInterval(sensorTimer);clearTimeout(sensorChangeTimer);sensorTimer=null;sensorChangeTimer=null;
    if(wasRunning)appendConsole('가상 실행 중지',{line:true});
    else if(wasFinished)appendConsole('부품을 모두 껐어요',{line:true});

    // Reset Visuals
    document.querySelectorAll('.pin').forEach(p => {
        p.classList.remove('signal-out', 'signal-in', 'pin-active');
    });
    document.querySelectorAll('.pico-led-onboard').forEach(e => e.classList.remove('active'));
    document.querySelectorAll('.device-state').forEach(e => e.innerText = "OFF");

    // Reset external component visuals
    document.querySelectorAll('.sim-component-visual.component-led').forEach(el => {
        el.style.background = "#333";
        el.style.boxShadow = "none";
    });
    document.querySelectorAll('.sim-component-visual.component-servo .servo-arm').forEach(el => {
        el.style.transform = "rotate(0deg)";
    });
    document.querySelectorAll('.oled-screen').forEach(el => {
        el.innerText = "Ready...";
    });


    pinValues = {};
    simState.screen = '';
    updatePinActivityUI();
    refreshLiveValues();
}

function refreshPinSignalVisual(pinId) {
    const pEl = document.querySelector(`.pin[data-id="${pinId}"]`);
    if (!pEl) return;

    pEl.classList.remove('signal-out', 'signal-in');
    if (pinModes[pinId] === 'OUT') pEl.classList.add('signal-out');
    else if (pinModes[pinId] === 'IN') pEl.classList.add('signal-in');
}

let refreshQueued = false;
function queueLiveRefresh() { if (refreshQueued) return; refreshQueued = true; requestAnimationFrame(() => { refreshQueued = false; refreshLiveValues(); }); }
function updatePinVisual(pinId, state) {
    const changed = pinValues[pinId] !== state;
    pinValues[pinId] = state;
    if (changed) { updatePinActivityUI(); queueLiveRefresh(); }

    // Sync Pin 25 with ONBOARD
    if (pinId === "ONBOARD" || pinId === 25 || pinId === "25") {
        const el = document.getElementById('sim-onboard-led');
        if (state) el.classList.add('active'); else el.classList.remove('active');
        // If it's 25, also update the physical pin visual if exists
        pinId = 25;
    }

    const pEl = document.querySelector(`.pin[data-id="${pinId}"]`);
    if (pEl) {
        if (state) pEl.classList.add('pin-active');
        else pEl.classList.remove('pin-active');
    }

    // Update LED visual if exists
    const ledVisual = document.getElementById(`led-visual-${pinId}`);
    if (ledVisual) {
        ledVisual.style.background = state ? "#f00" : "#333";
        ledVisual.style.boxShadow = state ? "0 0 15px #f00" : "none";
    }

    // Update Servo visual if exists
    for (let p in connectedComponents) {
        if (p == pinId && connectedComponents[p].type === 'servo') {
            const arm = document.querySelector(`#visual-${connectedComponents[p].id} .servo-arm`);
            if (arm) {
                // Approximate angle conversion 0-180 to transform
                const angle = state ? 180 : 0; // Simple toggle for now
                arm.style.transform = `rotate(${angle}deg)`;
            }
        }
    }

    if (connectedComponents[pinId]) {
        const comp = connectedComponents[pinId];
        const statusEl = document.getElementById(`device-state-${comp.id}`);
        if (statusEl) {
            statusEl.innerText = state ? "ON" : "OFF";
            statusEl.style.color = state ? "#48bb78" : "#f56565";
        }
    }
}

function togglePinVisual(pinId) {
    const newState = pinValues[pinId] ? 0 : 1;
    updatePinVisual(pinId, newState);
}

function updatePinActivityUI() {
    const panel = document.getElementById('live-pin-panel');
    if (!panel) return;

    // Clear and Redraw based on current pinValues
    panel.innerHTML = "";
    Object.keys(pinValues).forEach(pin => {
        const val = pinValues[pin];
        const div = document.createElement('div');
        div.className = "live-pin-item";
        div.innerHTML = `
            <span class="pin-num">PIN ${pin}</span>
            <span class="pin-val" style="color: ${val ? '#48bb78' : '#cbd5e0'}">${val ? 'HIGH' : 'LOW'}</span>
        `;
        panel.appendChild(div);
    });
}

// ── 가상 실행 실행·멈춤·소리 단추 (시뮬레이터 패널, 작업대 창, 머리글 소리 단추가 함께 쓴다. 2026-11-06) ──
// 실제 Pico가 연결돼 있으면 이 단추들은 숨긴다(머리글 [실행]·[멈춤]이 실제 보드를 다룬다).
export const isVirtualRunning = () => simulationRunning;
window.picoSimApi = { running: () => simulationRunning, stop: () => stopVirtual(),
    inputInfo: id => { const c = circuitComps.find(x => x.id === id); return c ? moduleInput(c) : null; },
    press: pin => pressDown({ dataset: { pin: String(pin) } }), release: () => pressUp(), toggle: pin => setSimInput(String(pin), !simState.input[pin]) };
window.picoVizState = vizState;
export const stopVirtual = () => { if (simulationRunning || document.body.classList.contains('sim-finished')) stopSimulation(); };
function paintSimBars() {
    const fin = document.body.classList.contains('sim-finished'), on = simulationRunning;
    document.querySelectorAll('[data-sim-act]').forEach(b => {
        const a = b.dataset.simAct;
        if (a === 'run') { const t = b.querySelector('.t'); if (t) t.textContent = on || fin ? '다시 실행' : '실행'; }
        else if (a === 'stop') { b.hidden = !(on || fin); const t = b.querySelector('.t'); if (t) t.textContent = on ? '멈춤' : '끄기'; b.title = on ? '가상 실행 멈추기 (부저·LED·화면이 꺼져요)' : '켜진 채 남은 LED·화면 끄기'; }
        else if (a === 'mute') { const m = isMuted(); b.setAttribute('aria-pressed', String(m)); const ic = b.querySelector('.material-symbols-rounded'); if (ic) ic.textContent = m ? 'volume_off' : 'volume_up'; const t = b.querySelector('.t'); if (t) t.textContent = m ? '소리 꺼짐' : '소리 켜짐'; b.title = m ? '부저 소리 켜기' : '부저 소리 끄기(교실용)'; }
    });
}
document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-sim-act]'); if (!b) return;
    const a = b.dataset.simAct;
    if (a === 'mute') { setMuted(!isMuted()); return; }
    if (isSerialConnected()) return;
    if (a === 'run') { document.getElementById('sim-run-btn')?.click(); }
    else if (a === 'stop') stopVirtual();
});
window.addEventListener('pico:sim-state', paintSimBars);
window.addEventListener('pico:sim-frame', paintSimBars);
onMuteChange(() => { paintSimBars(); queueLiveRefresh(); });
// 코드를 새로 넣으면(작업대 [편집기에 넣기], 예제 불러오기 등) 돌던 가상 실행과 소리를 먼저 끈다
window.addEventListener('pico:code-set', () => { if (!isSerialConnected()) stopVirtual(); });
document.addEventListener('DOMContentLoaded', paintSimBars);
setTimeout(paintSimBars, 300);
