// adc-live.js — ADC 센서의 입력값을 실시간 그래프로 보여준다.
//  · Pico 실측: 시리얼로 들어오는 줄에서 첫 숫자를 읽어 그린다(예제 코드가 read_u16 값을 print).
//  · 가상 입력: Pico가 없을 때 슬라이더로 0~3.3V를 넣어 raw 값(0~65535) 변환 원리를 체험.
let chart = null, mode = 'virtual', timer = null, onLine = null;
const MAX_POINTS = 60;

function toVolt(raw) { return raw * 3.3 / 65535; }

function push(raw) {
    if (!chart) return;
    const v = toVolt(raw);
    const ds = chart.data;
    ds.labels.push('');
    ds.datasets[0].data.push(Math.round(raw));
    if (ds.labels.length > MAX_POINTS) { ds.labels.shift(); ds.datasets[0].data.shift(); }
    chart.update('none');
    const out = document.getElementById('adc-readout');
    if (out) out.innerHTML = `raw <strong>${Math.round(raw)}</strong> / 65535 · 전압 <strong>${v.toFixed(2)} V</strong> · 비율 <strong>${(raw / 655.35).toFixed(0)}%</strong>`;
}

export function destroyADCLive() {
    if (timer) { clearInterval(timer); timer = null; }
    if (onLine) { window.removeEventListener('pico-serial-line', onLine); onLine = null; }
    if (chart) { chart.destroy(); chart = null; }
}

export function adcLiveHTML(adc) {
    return `
    <div class="sensor-section adc-live">
        <h3 class="section-title"><span class="material-symbols-rounded">monitoring</span> ADC 입력값 실시간 그래프 — ${adc.pin} (ADC${adc.ch})</h3>
        <div class="adc-modes">
            <button class="ai-tab active" data-adcmode="virtual">🎚 가상 입력</button>
            <button class="ai-tab" data-adcmode="real">🔌 Pico 실측</button>
        </div>
        <div id="adc-virtual-ctl" class="adc-ctl">
            <label>${adc.label} — 입력 전압 <span id="adc-v-label">1.65 V</span></label>
            <input type="range" id="adc-slider" min="0" max="3.3" step="0.01" value="1.65">
            <p class="pm-note">가상 입력은 원리 학습용입니다. 실제 센서값은 'Pico 실측'에서 확인하세요.</p>
        </div>
        <div id="adc-real-ctl" class="adc-ctl" style="display:none">
            <p class="pm-note">① 상단 <b>Pico 연결</b> → ② 아래 <b>예제를 에디터로</b> → ③ <b>Run</b>. 예제가 print 하는 read_u16 값을 그래프로 그립니다.
            <span id="adc-real-status">대기 중…</span></p>
        </div>
        <div style="position:relative;height:180px;width:100%"><canvas id="adc-live-chart"></canvas></div>
        <div id="adc-readout" class="adc-readout">raw — / 65535</div>
    </div>`;
}

export function mountADCLive(adc) {
    destroyADCLive();
    const ctx = document.getElementById('adc-live-chart');
    if (!ctx || typeof Chart === 'undefined') return;
    chart = new Chart(ctx, {
        type: 'line',
        data: { labels: [], datasets: [{ label: `${adc.pin} raw`, data: [], borderColor: '#458031', backgroundColor: 'rgba(69,128,49,0.15)', fill: true, borderWidth: 2, tension: 0.25, pointRadius: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            scales: {
                y: { min: 0, max: 65535, title: { display: true, text: 'read_u16 (0~65535)' } },
                y2: { position: 'right', min: 0, max: 3.3, grid: { drawOnChartArea: false }, title: { display: true, text: '전압 (V)' } },
                x: { display: false },
            },
            plugins: { legend: { display: false } },
        },
    });
    const slider = document.getElementById('adc-slider');
    const startVirtual = () => {
        if (timer) clearInterval(timer);
        timer = setInterval(() => {
            const v = parseFloat(slider.value);
            const noise = (Math.random() - 0.5) * 0.02;            // 실제 ADC처럼 약간의 잡음
            push(Math.max(0, Math.min(65535, (v + noise) / 3.3 * 65535)));
        }, 150);
    };
    slider.addEventListener('input', () => { document.getElementById('adc-v-label').textContent = `${(+slider.value).toFixed(2)} V`; });
    onLine = (e) => {
        if (mode !== 'real') return;
        const m = String(e.detail).match(/-?\d+(\.\d+)?/);
        if (!m) return;
        let val = parseFloat(m[0]);
        if (val >= 0 && val <= 3.3 && m[0].includes('.')) val = val / 3.3 * 65535; // 전압으로 출력한 경우
        if (val < 0 || val > 65535) return;
        document.getElementById('adc-real-status').textContent = '수신 중 ✅';
        push(val);
    };
    window.addEventListener('pico-serial-line', onLine);
    document.querySelectorAll('[data-adcmode]').forEach(b => b.addEventListener('click', () => {
        document.querySelectorAll('[data-adcmode]').forEach(x => x.classList.remove('active'));
        b.classList.add('active'); mode = b.dataset.adcmode;
        document.getElementById('adc-virtual-ctl').style.display = mode === 'virtual' ? 'block' : 'none';
        document.getElementById('adc-real-ctl').style.display = mode === 'real' ? 'block' : 'none';
        if (mode === 'virtual') startVirtual(); else { clearInterval(timer); timer = null; }
    }));
    startVirtual();
}
