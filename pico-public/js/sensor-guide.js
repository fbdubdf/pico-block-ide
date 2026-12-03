import { sensorLesson } from './sensor-additions.js?v=sinabro52';
import { SENSOR_DB } from './sensor-data.js?v=sinabro52';
import { LEARN_BASE } from './sensor-topics.js?v=sinabro52';
import { WIRING } from './wiring-data.js?v=sinabro52';
import { wiringSVG, wiringTable, pinmapHTML } from './wiring-diagram.js?v=sinabro52';
import { adcLiveHTML, mountADCLive, destroyADCLive } from './adc-live.js?v=sinabro52';
import { breadboardSVG } from './breadboard.js?v=sinabro52';
import { setCode } from './editor.js?v=sinabro52';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 학생이 실제로 치는 말(부품 번호·일상어)로도 찾을 수 있게 하는 별칭. 2026-10-16 검색 적중 33/46 → 개선
const ALIASES = {
    i2c_scanner: 'i2c i²c 주소 스캔 scanner 연결 진단', ds18b20: 'ds18b20 방수온도 onewire 디지털온도 물온도', bme280: 'bme280 온도 습도 기압 환경센서 날씨',
    led_onboard: '내장led 보드led 기본led led', led_external: 'led 엘이디 발광다이오드 전구 불빛',
    push_button: '버튼 스위치 택트 누름 button switch', traffic_light: '신호등 3색 빨강 노랑 초록',
    buzzer_pwm: '부저 스피커 소리 음악 멜로디 피에조 buzzer speaker', potentiometer: '가변저항 포텐셔미터 볼륨 다이얼 노브 pot',
    ldr_sensor: 'ky-018 ky018 조도 빛 밝기 광센서 cds 포토레지스터 light', ultrasonic: '초음파 거리 hcsr04 hc-sr04 sr04 장애물 sonar',
    dht11: '온도 습도 온습도 dht22 dht11 am2302 기온 temperature humidity', pir_sensor: 'pir 인체감지 움직임 동작감지 hcsr501 hc-sr501 적외선 사람감지 motion',
    ssd1306_oled: 'oled 디스플레이 화면 ssd1306 0.96 display', lcd1602: 'lcd 1602 lcd1602 문자화면 캐릭터lcd i2clcd',
    neopixel: '네오픽셀 ws2812 ws2812b rgbled 풀컬러 led스트립 neopixel', servo: '서보 sg90 mg90s 모터 각도 servo',
    joystick: '조이스틱 방향 게임 joystick', rfid_rc522: 'rfid rc522 mfrc522 nfc 카드 태그 출입',
    mpu6050: 'xyz 3축 mpu6050 자이로 가속도 기울기 imu 흔들림 충격 걸음 gyro accelerometer', gp2y10: '미세먼지 먼지 pm2.5 pm10 gp2y1010 공기질 dust',
    gps_neo6m: 'gy-gps6mv2 속도 고도 gps 위치 위도 경도 neo6m neo-6m', soil_moisture: 'yl-69 yl69 fc-28 토양 흙 수분 화분 물주기 soil',
    flame_sensor: '불꽃 화재 불 flame fire', ph_meter: 'ph 산도 산성 염기성 수소이온',
    tds_meter: 'tds 수질 물 순도 정수', mhz19b: 'co2 이산화탄소 mhz19 mh-z19 mh-z19b 환기 공기',
    bh1750: 'bh1750 조도 럭스 lux 밝기 정밀조도', ds3231: 'rtc ds3231 시계 시간 날짜 clock',
    relay: '릴레이 220v 전원 가전 스위치 relay', keypad: '키패드 숫자 비밀번호 키보드 keypad',
    step_motor: '스텝 스테핑 28byj 28byj-48 uln2003 stepper', max7219: 'max7219 도트 도트매트릭스 매트릭스 8x8 전광판 dot matrix',
};
// 가이드에는 없지만 학생들이 자주 찾는 부품: AI 도우미로 바로 물어볼 수 있게 안내한다
const NOT_IN_GUIDE = ['bmp280', 'hx711', '로드셀', '무게', 'max30102', '심박', 'mq-2', 'mq2', '가스',
    'vl53l0x', '레이저거리', 'tcs34725', '컬러센서', '색상센서', '홀센서', '자기장', 'a3144', '사운드센서', '마이크', 'ky-038', '수위', '빗물', '진동센서', 'sw-420', 'hc-05', 'hc-06', '블루투스'];
const norm = v => String(v || '').toLowerCase().replace(/[\s_\-()]/g, '');
function matches(sensor, q) {
    const n = norm(q); if (!n) return true;
    const hay = norm(sensor.name + ' ' + sensor.description + ' ' + sensor.category + ' ' + (ALIASES[sensor.id] || '') + ' ' + (sensor.aliases || ''));
    return String(q).split(/[,/]/).some(group => { const terms=group.trim().split(/\s+/).map(norm).filter(Boolean); return terms.length && terms.every(term=>hay.includes(term)); });
}
export const _searchForTest = q => SENSOR_DB.filter(s => matches(s, q)).map(s => s.id);

// '이 센서로 잴 수 있는 탐구': 학습 글(cmhong95.com/learn/sensors)에서 옮긴 질문·바꾸는 것·재는 것·방법 + 그 글 링크(2026-11-01)
const codeText = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');   // 학습 글의 `값 이름`
export function topicsHTML(sensor) {
    if (!sensor?.topics?.length) return '';
    const named = sensor.topics.some(t => /`/.test(t.q + t.iv + t.dv + t.how));
    return `<section class="sensor-topics" aria-label="이 센서로 잴 수 있는 탐구">
        <h3>이 센서로 잴 수 있는 탐구 <small>${sensor.topics.length}가지</small></h3>
        <p class="st-lead">질문 하나에 바꾸는 것 하나, 재는 것은 숫자와 단위로 정했어요.</p>
        ${sensor.topics.map((t, i) => `<details class="st-item"${i === 0 ? ' open' : ''}><summary><b>${i + 1}. ${codeText(t.title)}</b><span>${codeText(t.q)}</span></summary>
            <dl><dt>질문</dt><dd>${codeText(t.q)}</dd><dt>바꾸는 것</dt><dd>${codeText(t.iv)}</dd><dt>재는 것</dt><dd>${codeText(t.dv)}</dd><dt>방법</dt><dd>${codeText(t.how)}</dd></dl></details>`).join('')}
        ${sensor.topicsNote ? `<p class="st-note">${codeText(sensor.topicsNote)}</p>` : ''}
        ${named ? '<p class="st-note"><code>이름</code>처럼 쓴 것은 학습 글 예제 코드가 출력하는 값 이름이에요. 이 가이드의 예제와 다를 수 있어요.</p>' : ''}
        ${sensor.learn ? `<a class="st-link" href="${LEARN_BASE}${encodeURIComponent(sensor.learn.slug)}.html" target="_blank" rel="noopener">학습 글에서 자세히 보기: ${esc(sensor.learn.title)}<span class="material-symbols-rounded" aria-hidden="true">open_in_new</span></a>` : ''}
    </section>`;
}

// 바로가기 주소 ?guide=mq2 (id 또는 별칭, 예: hc-sr04): 시작이 끝나면 센서 가이드를 그 센서 상세로 연다.
// cmhong95.com 수업 자료 글의 [센서 가이드에서 보기]가 이 주소로 온다(2026-10-31). 모르는 값은 조용히 무시.
let deepTarget = null;
export function openGuideFromURL() {
    const want = new URLSearchParams(location.search).get('guide'); if (!want) return;
    const s = SENSOR_DB.find(x => norm(x.id) === norm(want)) || SENSOR_DB.find(x => matches(x, want)); if (!s) return;
    deepTarget = s.id;
    const t = setInterval(() => { if (!window.__picoReady) return; clearInterval(t); document.getElementById('open-sensor-guide-btn')?.click(); }, 100);
    setTimeout(() => clearInterval(t), 20000);
}

export function initSensorGuide() {
    const listContainer = document.getElementById('sensor-list');
    const searchInput = document.getElementById('sensor-search');
    const detailView = document.getElementById('sensor-detail-view');
    if (!listContainer || !searchInput || !detailView) return;

    document.getElementById('guide-libraries')?.addEventListener('click', () => {
        destroyADCLive(); document.getElementById('sensor-guide-modal').classList.remove('active');
        import('./board.js?v=sinabro52').then(m=>m.openBoardLibraries());
    });
    document.querySelectorAll('[data-sensor-shortcut]').forEach(button=>button.addEventListener('click',()=>{
        searchInput.value=button.dataset.sensorShortcut; searchInput.dispatchEvent(new Event('input')); searchInput.focus();
    }));
    renderList(SENSOR_DB);
    // 처음 열 때 오른쪽에 센서 지식맵을 보여 준다(센서를 고르면 그 내용으로 바뀐다)
    if (window.KnowledgeMap && !detailView.children.length) {
        const KO = { Sensor: '환경 센서', Motion: '움직임', Display: '화면', Basic: '기본 입력·출력', Actuator: '움직이는 부품', Communication: '통신' };
        const cats = [...new Set(SENSOR_DB.map(s => s.category))];
        const nodes = cats.map(c => ({ id: 'c:' + c, label: KO[c] || c, hint: (KO[c] || c) + ' 부품' }));
        SENSOR_DB.forEach(s => nodes.push({ id: s.id, parent: 'c:' + s.category, label: s.name.split('(')[0].trim().slice(0, 18), hint: s.name, href: '#' }));
        const box = document.createElement('div'); box.style.padding = '14px';
        const h = document.createElement('h2'); h.textContent = '센서 지식맵'; h.style.cssText = 'margin:0 0 4px;font-size:20px';
        const p = document.createElement('p'); p.textContent = '묶음을 누르면 부품이 밝아지고, 부품을 누르면 설명이 열립니다.'; p.style.cssText = 'margin:0 0 10px;font-size:14px;opacity:.75';
        const m = document.createElement('div'); box.append(h, p, m); detailView.append(box);
        const start = () => { if (!box.isConnected || m.children.length || !detailView.getBoundingClientRect().width) return; window.KnowledgeMap.mount(m, { center: { label: '피코 부품' }, nodes, height: 420, onNavigate: n => { listContainer.querySelector(`.sensor-item[data-id="${n.id}"]`)?.click(); } }); };
        document.getElementById('open-sensor-guide-btn')?.addEventListener('click', () => setTimeout(start, 120));
        setTimeout(start, 200);
    } else showPinmap();
    if (deepTarget) { const id = deepTarget; deepTarget = null; setTimeout(() => listContainer.querySelector(`.sensor-item[data-id="${CSS.escape(id)}"]`)?.click(), 30); }

    searchInput.addEventListener('input', (e) => {
        const q = e.target.value.trim();
        const found = SENSOR_DB.filter(s => matches(s, q));
        renderList(found);
        // 가이드에 없거나 결과가 없으면 AI 도우미로 물어보기 안내
        const n = norm(q);
        if (q && (!found.length || NOT_IN_GUIDE.some(k => n.includes(norm(k))))) {
            listContainer.insertAdjacentHTML('beforeend', `<div class="sensor-ask-ai"><p>${found.length ? '' : '센서 가이드에 없는 부품입니다. '}<b>${esc(q)}</b>의 배선·예제 코드를 AI 도우미에게 물어볼 수 있어요.</p>
                <button type="button" class="aa-btn primary" id="sensor-ask-ai-btn"><span class="material-symbols-rounded">smart_toy</span>AI에게 물어보기</button></div>`);
            document.getElementById('sensor-ask-ai-btn').onclick = () => {
                document.getElementById('sensor-guide-modal').classList.remove('active');
                import('./assistant.js?v=sinabro52').then(m => m.ask(`Raspberry Pi Pico 2 W에 ${q} 센서(모듈)를 연결하는 방법을 알려 주세요. 전원 전압(3.3V/5V), 배선(Pico 핀 번호), 필요한 라이브러리, 간단한 MicroPython 예제 코드 하나. 전압이나 핀 배치가 다른 모듈이 있으면 구분해 주세요. 안전한 연결에 꼭 필요한 모델 정보만 한 가지 확인하고, 나머지는 짧게 설명해 주세요.`, `센서 질문: ${q}`));
            };
        }
    });

    // 모달을 닫으면 그래프 타이머 정리
    document.getElementById('close-sensor-guide')?.addEventListener('click', destroyADCLive);
    document.getElementById('sensor-guide-modal')?.addEventListener('click', e => { if(e.target.id==='sensor-guide-modal') destroyADCLive(); });

    function renderList(data) {
        listContainer.innerHTML = `
            <div class="sensor-item pinmap-item" data-id="__pinmap">
                <div class="sensor-item-icon"><span class="material-symbols-rounded">developer_board</span></div>
                <div class="sensor-item-info"><div class="sensor-item-name">📌 Pico 2 W 핀맵</div><div class="sensor-item-cat">공식 색상 · 핀별 기능</div></div>
            </div>` + data.map(sensor => `
            <div class="sensor-item" data-id="${sensor.id}">
                <div class="sensor-item-icon">${getCategoryIcon(sensor.category)}</div>
                <div class="sensor-item-info">
                    <div class="sensor-item-name">${esc(sensor.name)}</div>
                    <div class="sensor-item-cat">${esc(sensor.category)}</div>
                </div>
            </div>`).join('');

        listContainer.querySelectorAll('.sensor-item').forEach(item => {
            item.addEventListener('click', () => {
                listContainer.querySelectorAll('.sensor-item').forEach(i => i.classList.remove('active'));
                item.classList.add('active');
                if (item.dataset.id === '__pinmap') return showPinmap();
                showDetail(SENSOR_DB.find(s => s.id === item.dataset.id));
            });
        });
    }

    function showPinmap() {
        destroyADCLive();
        detailView.innerHTML = `
            <div class="sensor-detail-header"><h2>Raspberry Pi Pico 2 W 핀맵</h2></div>
            <div class="sensor-section">${pinmapHTML()}</div>`;
    }

    function showDetail(sensor) {
        destroyADCLive();
        const libs = sensor.library_required ? sensor.library_required.split(',').map(l => l.trim()) : [];
        const wiring = WIRING[sensor.id];
        const lesson = sensorLesson(sensor);
        detailView.scrollTop = 0;
        let diagram = '', table = '', warns = '';
        if (wiring) {
            if (wiring.wires.length) {
                const nm = sensor.name.split('(')[0].trim();
                const { svg, wires } = wiringSVG(nm, wiring);
                diagram = `<div class="view-toggle">
                        <button class="ai-tab active" data-view="sch">🗺 회로도</button>
                        <button class="ai-tab" data-view="bb">🔌 브레드보드</button>
                    </div>
                    <div class="wiring-wrap" data-pane="sch">${svg}</div>
                    <div class="wiring-wrap" data-pane="bb" style="display:none">${breadboardSVG(nm, wiring, sensor.id)}
                        <p class="pm-note">Pico를 브레드보드 가운데 홈에 걸쳐 꽂고, 3V3→윗 + 레일, GND→− 레일을 먼저 연결한 뒤 그림처럼 점퍼선을 꽂습니다.</p></div>`;
                table = wiringTable(wires);
            } else if (wiring.note) {
                diagram = `<div class="circuit-tip"><span class="material-symbols-rounded">info</span><p>${esc(wiring.note)}</p></div>`;
            }
            if (wiring.warn?.length) warns = `<ul class="wiring-warn">${wiring.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`;
        }
        const src = wiring?.src?.length ? `<p class="pm-note">참고 자료: ${wiring.src.map(esc).join(' · ')}</p>` : '';

        detailView.innerHTML = `
            <div class="sensor-detail-header">
                <h2>${esc(sensor.name)}</h2>
                <div class="badge-group">
                    <span class="badge ${sensor.category.toLowerCase().trim()}">${esc(sensor.category)}</span>
                    ${sensor.difficulty ? `<span class="badge ${sensor.difficulty}">${sensor.difficulty.toUpperCase()}</span>` : ''}
                </div>
            </div>
            <div class="sensor-use-note"><span>${libs.length ? '추가 라이브러리 필요' : '별도 파일 설치 없음'}</span><span>예제는 실제 Pico 기준 · 가상 실행은 일부 동작만 지원</span></div>
            <section class="sensor-experiment"><h3>작게 시작하는 탐구</h3><p>${esc(lesson.goal)}</p><dl><dt>하나만 바꾸기</dt><dd>${esc(lesson.change)}</dd><dt>관찰할 점</dt><dd>${esc(lesson.observe)}</dd></dl></section>
            ${topicsHTML(sensor)}
            ${libs.length ? `
                <div class="library-warning" style="background:#fffbeb;border:1px solid #fef3c7;padding:15px;border-radius:12px;margin-bottom:20px;display:flex;gap:12px;">
                    <span class="material-symbols-rounded" style="color:#d97706;">folder_zip</span>
                    <div class="warning-text">
                        <strong style="color:#92400e;">라이브러리 파일 설치 필요</strong>
                        <p style="margin:4px 0 10px 0;font-size:0.9em;color:#b45309;">이 부품은 동작을 위해 아래 파일을 피코에 업로드해야 합니다.</p>
                        <div class="lib-download-zone" style="display:flex;flex-wrap:wrap;gap:8px;">
                            ${libs.map(lib => `<a href="lib/${lib.includes('.py') ? lib : lib + '.py'}" download class="download-lib-btn"><span class="material-symbols-rounded">download</span> ${esc(lib)}</a>`).join('')}
                        </div>
                    </div>
                </div>` : ''}
            <div class="sensor-section">
                <h3 class="section-title"><span class="material-symbols-rounded">description</span> 센서 설명</h3>
                <p>${esc(sensor.description)}</p>
                ${sensor.specs ? `<ul>${sensor.specs.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
            </div>
            <div class="sensor-section">
                <h3 class="section-title"><span class="material-symbols-rounded">account_tree</span> 회로도 (배선 그림)</h3>
                <p class="pm-note">핀 위에 마우스를 올리면 그 핀의 기능이 보입니다. 색은 Raspberry Pi 공식 핀맵과 같습니다. ⚠ 배선 전에 USB를 뽑아 전원을 끄세요.</p>
                ${diagram}
                ${table}
                ${warns}
                ${src}
                ${sensor.references?.length ? `<p class="sensor-references">더 읽기: ${sensor.references.map(ref=>`<a href="${esc(ref.url)}" target="_blank" rel="noopener">${esc(ref.title)}</a>`).join(' · ')}</p>` : ''}
            </div>
            ${wiring?.adc ? adcLiveHTML(wiring.adc) : ''}
            <div class="sensor-section">
                <div class="code-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:15px;gap:8px;flex-wrap:wrap;">
                    <h3 class="section-title" style="margin:0;"><span class="material-symbols-rounded">terminal</span> MicroPython 예제 코드</h3>
                    <div style="display:flex;gap:6px;">
                        <button class="copy-code-btn" data-code="${encodeURIComponent(sensor.example_code)}"><span class="material-symbols-rounded">content_copy</span> 복사</button>
                        <button class="copy-code-btn" data-load-code="${encodeURIComponent(sensor.example_code)}"><span class="material-symbols-rounded">edit_note</span> 예제를 에디터로</button>
                        ${WIRING[sensor.id] && !['led_onboard', 'safe_servo', 'i2c_scanner'].includes(sensor.id) ? `<button class="copy-code-btn" data-bench-add="${esc(sensor.id)}" title="브레드보드 작업대에 이 부품을 꽂고 따라 꽂기 순서 보기"><span class="material-symbols-rounded">cable</span> 작업대에 꽂기</button>` : ''}
                    </div>
                </div>
                <pre class="sensor-code" style="background:#1e293b;color:#e2e8f0;padding:20px;border-radius:12px;overflow-x:auto;font-family:'JetBrains Mono',monospace;font-size:0.9em;line-height:1.6;"><code>${esc(sensor.example_code)}</code></pre>
            </div>`;
        detailView.querySelectorAll('[data-view]').forEach(btn => btn.addEventListener('click', () => {
            detailView.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('active', x === btn));
            detailView.querySelectorAll('[data-pane]').forEach(p => p.style.display = p.dataset.pane === btn.dataset.view ? 'block' : 'none');
        }));
        if (wiring?.adc) mountADCLive(wiring.adc);
    }

    function getCategoryIcon(cat) {
        const icons = { 'Sensor': 'sensors', 'Motion': 'running_with_errors', 'Display': 'screenshot_monitor', 'Basic': 'category' };
        return `<span class="material-symbols-rounded">${icons[cat.trim()] || 'settings'}</span>`;
    }
}

document.addEventListener('click', (e) => {
    const load = e.target.closest('[data-load-code]');
    if (load) {
        destroyADCLive();
        setCode(decodeURIComponent(load.dataset.loadCode));
        load.innerHTML = '<span class="material-symbols-rounded">check</span> 에디터에 넣음';
        // 예전엔 가이드 창이 그대로 열려 있어 코드가 들어간 걸 볼 수 없었다 → 닫고 배선 그림을 펼쳐 보여 준다
        setTimeout(() => {
            document.getElementById('sensor-guide-modal')?.classList.remove('active');
            window.picoSimDock?.open();
            import('./ui.js?v=sinabro52').then(m => m.showToast('예제 코드를 편집기에 넣었습니다. 오른쪽에서 배선을 확인하세요.', 'success'));
        }, 250);
        return;
    }
    const btn = e.target.closest('.copy-code-btn');
    if (btn && btn.dataset.code) {
        navigator.clipboard.writeText(decodeURIComponent(btn.dataset.code)).then(() => {
            const orig = btn.innerHTML;
            btn.innerHTML = '<span class="material-symbols-rounded">check</span> 복사됨';
            setTimeout(() => { btn.innerHTML = orig; }, 2000);
        }).catch(() => import('./ui.js?v=sinabro52').then(m=>m.showToast('복사를 허용하지 않는 브라우저예요. 예제를 에디터로 가져와 주세요.', 'info')));
    }
});
