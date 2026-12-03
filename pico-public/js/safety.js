// 실행 전 배선 안전 점검 (2026-10-19)
// 코드에서 찾은 부품·핀(circuit.js analyzeCode)과 코드 자체를 보고, 보드를 망가뜨리거나 헷갈리게 하는 배선을 실행 전에 알려 준다.
// 위험(danger): 실제 보드에 연결돼 있으면 한 번 멈추고 확인을 받는다. 주의(warn): 실행은 하되 알려 준다.
import { analyzeCode } from './circuit.js?v=sinabro52';
import { isSerialConnected } from './serial.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const strip = code => code.split('\n').map(l => { let q = null; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#') return l.slice(0, i); } return l; }).join('\n');

export function checkSafety(code) {
    const src = strip(String(code || '')), out = [];
    const add = (level, msg, fix) => { if (!out.some(x => x.msg === msg)) out.push({ level, msg, fix }); };
    // 1) 핀 번호 자체
    const pinCalls = [...src.matchAll(/Pin\(\s*(\d+)\s*(?:,\s*([^)]*))?\)/g)].map(m => ({ n: +m[1], args: m[2] || '' }));
    for (const p of pinCalls) {
        if (p.n > 28) add('danger', `GP${p.n}은 없는 핀이에요(GP0~GP28).`, '보드 그림에서 핀 번호를 다시 확인하세요.');
        else if ([23, 24, 25, 29].includes(p.n)) add('warn', `GP${p.n}은 Pico W/2 W의 무선 칩이 쓰는 핀이에요.`, `내장 LED는 Pin("LED")로 쓰고, 부품은 다른 GP 핀에 연결하세요.`);
    }
    for (const m of src.matchAll(/Pin\(\s*(\d+)\s*,\s*(?:machine\.)?Pin\.PULL_(?:UP|DOWN)\s*\)/g)) add('danger', `GP${m[1]}에 입력 모드(Pin.IN)가 빠졌어요. 지금은 출력 핀이 돼요.`, `Pin(${m[1]}, Pin.IN, Pin.PULL_UP)처럼 Pin.IN을 넣으세요. 버튼이 달린 핀이 출력이 되면 누를 때 단락될 수 있어요.`);
    const modes = {};
    for (const p of pinCalls) { const m = /Pin\.OUT/.test(p.args) ? 'OUT' : /Pin\.IN/.test(p.args) ? 'IN' : null; if (m) (modes[p.n] ||= new Set()).add(m); }
    for (const [n, s] of Object.entries(modes)) if (s.size > 1) add('danger', `GP${n}을 출력(OUT)과 입력(IN)으로 함께 쓰고 있어요.`, '버튼처럼 입력 부품이 달린 핀에 출력을 내보내면 버튼을 누를 때 단락될 수 있어요. 핀을 하나씩 따로 쓰세요.');
    for (const m of src.matchAll(/ADC\(\s*(?:Pin\(\s*)?(\d+)/g)) { const n = +m[1]; if (!([0, 1, 2, 3, 4, 26, 27, 28].includes(n))) add('danger', `ADC는 GP26·27·28(ADC0~2)에서만 읽을 수 있어요. 지금은 ${n}번이에요.`, '아날로그 센서는 GP26, GP27, GP28 중 하나에 연결하세요.'); }
    // 2) 부품끼리 같은 핀
    let comps = []; try { comps = analyzeCode(code); } catch { /* 분석 실패는 무시 */ }
    const owner = {};
    for (const c of comps) for (const w of c.wires || []) {
        if (!/^GP\d+$/.test(w.p) || !['sig', 'adc', 'pwm'].includes(w.k)) continue;
        if (owner[w.p] && owner[w.p] !== c.id) add('danger', `${w.p}에 부품 두 개가 연결돼 있어요.`, '한 GP 핀에는 신호 부품 하나만 연결하세요(I2C 화면·센서는 SDA/SCL을 함께 써도 돼요).');
        owner[w.p] = c.id;
    }
    const kinds = new Set(comps.map(c => c.kind));
    // 버튼 입력에 풀업/풀다운이 없으면 값이 떠 있다(센서가 신호를 직접 주는 ECHO·PIR 등은 괜찮다)
    const buttonPins = new Set(comps.filter(c => c.kind === 'push_button').flatMap(c => Object.values(c.pins).map(v => +String(v).replace('GP', ''))));
    for (const p of pinCalls) if (/Pin\.IN/.test(p.args) && !/PULL_UP|PULL_DOWN/.test(p.args) && buttonPins.has(p.n)) add('warn', `GP${p.n} 버튼 입력에 풀업/풀다운이 없어요.`, 'Pin(…, Pin.IN, Pin.PULL_UP)로 쓰고 버튼 다른 쪽을 GND에 연결하세요. 안 그러면 값이 제멋대로 바뀌어요.');
    // 3) 5V 부품
    if (kinds.has('ultrasonic')) add('warn', '초음파 센서(HC-SR04)를 5V로 쓰면 ECHO 신호도 5V예요.', 'ECHO와 GPIO 사이에 저항 분압(1kΩ·2kΩ)을 넣거나 3.3V용 HC-SR04P를 쓰세요. GPIO는 3.3V까지만 견뎌요.');
    if (kinds.has('relay')) {
        // 2026-10-31: 220V 경고를 구체적으로(허용 부하·대안·3.3V 트리거 문제), 너무 빠른 켜고 끄기도 알린다
        add('warn', '릴레이 부하는 12V 이하 직류(모터·LED 스트립·작은 펌프)만 이어요. 220V(콘센트) 가전은 학생이 배선하지 않아요.', '220V가 꼭 필요하면 선생님과 함께 인증받은 IoT 릴레이 콘센트를 써요(피코는 낮은 전압 제어선만). 5V Low 트리거 모듈은 피코 3.3V 신호로 꺼지지 않을 수 있어요 → 3.3V용·High 트리거 모듈을 써요.');
        const fast = [...src.matchAll(/\bsleep(_ms)?\(\s*([\d.]+)\s*\)/g)].some(m => (m[1] ? +m[2] / 1000 : +m[2]) < 0.5);
        if (fast && /\.(on|off|toggle|value)\(/.test(src)) add('warn', '릴레이를 0.5초보다 짧은 간격으로 켜고 끄고 있을 수 있어요. 접점이 빨리 닳고 큰 부하에서는 불꽃이 튀어요.', '켜고 끄는 사이를 1초 이상 두어요. 빠르게 켜고 끄거나 밝기를 바꾸려면 MOSFET·모터 드라이버를 써요.');
    }
    if (/\b(motor|모터)\w*\s*=\s*(?:machine\.)?Pin\(/i.test(src) && !kinds.has('servo')) add('danger', 'DC 모터를 GPIO에 바로 연결하면 보드가 망가질 수 있어요.', '모터 드라이버(L298N·L9110 등)나 트랜지스터를 거쳐 연결하세요.');
    if (kinds.has('neopixel') && /range\(\s*(\d{2,})/.test(src) && +src.match(/range\(\s*(\d{2,})/)[1] > 30) add('warn', '네오픽셀을 많이 켜면 USB 전류가 모자랄 수 있어요.', '30개가 넘으면 밝기를 낮추거나 따로 5V 전원을 쓰세요.');
    return out;
}

let approved = '';
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };

function show(items, onRun) {
    let b = $('safety-box');
    if (!b) { b = document.createElement('section'); b.id = 'safety-box'; b.className = 'think-box safety-box'; b.setAttribute('role', 'alert');
        const host = document.querySelector('.console-box'); host?.parentElement.insertBefore(b, host); }
    const danger = items.filter(x => x.level === 'danger');
    b.hidden = false;
    b.innerHTML = `<b>${danger.length ? '⛔ 실행 전에 배선을 확인하세요' : '⚠️ 배선 주의'}</b><ul class="safety-list">${items.map(x => `<li class="${x.level}"><b>${esc(x.msg)}</b><span>${esc(x.fix)}</span></li>`).join('')}</ul>
      <div class="think-row">${onRun ? '<button type="button" class="aa-btn" id="safety-run">확인했어요, 실행</button>' : ''}<button type="button" class="aa-btn" id="safety-close">닫기</button></div>`;
    $('safety-close').onclick = () => { b.hidden = true; };
    if (onRun) $('safety-run').onclick = () => { b.hidden = true; onRun(); };
}

export function initSafety() {
    document.addEventListener('click', e => {
        const run = e.target.closest?.('#sim-run-btn'); if (!run) return;
        const code = document.querySelector('.CodeMirror')?.CodeMirror?.getValue() || '', h = hash(code);
        const items = checkSafety(code); if (!items.length) { $('safety-box') && ($('safety-box').hidden = true); return; }
        const danger = items.some(x => x.level === 'danger');
        if (danger && isSerialConnected() && approved !== h) {
            // 실제 보드: 위험하면 한 번 멈춘다
            e.preventDefault(); e.stopImmediatePropagation();
            show(items, () => { approved = h; run.click(); });
        } else show(items, null);   // 시뮬레이터이거나 주의만 있으면 실행은 그대로, 알림만
    }, true);
}
