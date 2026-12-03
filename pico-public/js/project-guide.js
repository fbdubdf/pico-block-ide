// project-guide.js — 단계별 프로젝트 길잡이 (2026-10-27)
// 버튼·LED → 센서값 보기 → 조건으로 판단 → 학습한 모델로 판단 → 안전하게 움직이기.
// '확인하기'는 서버 없이 이 브라우저의 가상 실행기(sim-interp.js)로 버튼을 누르고 센서값을 바꿔 보며 채점한다.
import { createInterpreter } from './sim-interp.js?v=sinabro52';
import { getCode, setCode } from './editor.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'sinabro_guide_progress';
const S = ms => new Promise(r => setTimeout(r, ms));
const angleOf = d => (d * 20 / 65535 - 0.5) / 2 * 180;   // 50Hz 서보 duty_u16 → 각도

// ── 가상 실험: 코드를 돌리며 버튼·센서를 바꾸고 결과를 모은다 ──
export async function scenario(code, plan, { scale = 0.1 } = {}) {
    const st = { pins: {}, modes: {}, pulls: {}, pressed: {}, adc: {}, shake: false, out: [], pwm: {}, notes: [], done: false };
    const level = p => { const pr = !!st.pressed[p], up = st.pulls[p] === 'up'; return pr ? (up ? 0 : 1) : (up ? 1 : 0); };
    const hw = {
        write: (p, v) => { st.pins[p] = v; }, read: p => st.modes[p] === 'IN' ? level(p) : (st.pins[p] ?? 0),
        pinMode: (p, m, pull) => { st.modes[p] = m; if (m === 'IN') st.pulls[p] = pull; },
        pwm: (p, s) => { (st.pwm[p] ||= []).push({ ...s, t: Date.now() }); },
        print: t => { st.out.push(t); if (st.out.length > 3000) st.out.splice(0, 1000); }, note: t => st.notes.push(t), done: () => { st.done = true; },
        sensor: (n, a) => n === 'adc' ? (st.adc[a] ?? 32768) : n === 'mpu' ? (() => { const r = () => Math.round((Math.random() * 2 - 1) * (st.shake ? 18000 : 100)); return { AcX: r(), AcY: r(), AcZ: 16384 + r(), Tmp: 24, GyX: r(), GyY: r(), GyZ: r() }; })()
            : ({ temp: 24, hum: 55, dist: 20 })[n],
    };
    const it = createInterpreter(code, hw, { timeScale: scale });
    const ctl = {
        st, wait: S,
        press: async (pin, on) => { const b = level(pin); st.pressed[pin] = on; it.edge(pin, b, level(pin)); },
        adc: (pin, v) => { st.adc[pin] = v; }, shake: on => { st.shake = on; },
        servo: pin => { const l = st.pwm[pin]; return l?.length ? angleOf(l.at(-1).duty) : null; },
        duty: pin => st.pwm[pin]?.at(-1)?.duty ?? null,
        mark: () => ({ out: st.out.length, pwm: Object.fromEntries(Object.entries(st.pwm).map(([k, v]) => [k, v.length])) }),
    };
    it.start();
    try { return await plan(ctl); } finally { it.stop(); }
}
const servoPin = code => { const m = /(\w+)\s*=\s*(?:machine\.)?PWM\(\s*(?:machine\.)?Pin\(\s*(\d+)/.exec(code); return m ? +m[2] : null; };

export const STEPS = [
    {
        id: 'g1', title: '1. 버튼으로 LED 켜기', icon: 'touch_app',
        goal: '버튼을 누르고 있는 동안만 LED가 켜지게 해요. 입력 → 출력의 가장 작은 피지컬 컴퓨팅이에요.',
        wiring: ['버튼: 한쪽 GP14, 다른 쪽 GND (Pin.PULL_UP, 누르면 0)', 'LED: GP15 → 220Ω → LED 긴 다리, 짧은 다리 → GND'],
        starter: `from machine import Pin\nimport time\n\nbtn = Pin(14, Pin.IN, Pin.PULL_UP)   # 누르면 0\nled = Pin(15, Pin.OUT)\n\nwhile True:\n    # 여기에: 버튼이 눌렸으면 LED 켜기, 아니면 끄기\n    time.sleep(0.05)\n`,
        hints: ['btn.value()가 0이면 눌린 거예요.', 'if 문으로 led.on() / led.off()를 나눠 보세요.'],
        think: ['풀업 버튼은 왜 누르면 0일까요?', 'sleep을 아주 길게(2초) 바꾸면 버튼 반응이 어떻게 달라질까요?'],
        async check(code) {
            return scenario(code, async c => {
                await c.wait(150); const before = c.st.pins[15] ?? 0;
                await c.press(14, true); await c.wait(200); const on = c.st.pins[15];
                await c.press(14, false); await c.wait(200); const off = c.st.pins[15];
                return [['떼고 있을 때 LED 꺼짐', !before], ['누르는 동안 LED 켜짐', on === 1], ['다시 떼면 LED 꺼짐', off === 0]];
            });
        },
    },
    {
        id: 'g2', title: '2. 센서값 보기', icon: 'monitoring',
        goal: '가변저항(GP26)을 돌린 값을 읽어 DATA 줄로 출력해요. 시뮬레이터의 받은 값·그래프에 바로 나타나요.',
        wiring: ['가변저항: 가운데 다리 GP26, 양쪽 다리 3V3(OUT)·GND'],
        starter: `from machine import Pin, ADC\nimport time\n\npot = ADC(Pin(26))\n\nwhile True:\n    v = pot.read_u16()   # 0~65535\n    # 여기에: print(f"DATA: pot={v}") 처럼 출력하기\n    time.sleep(0.2)\n`,
        hints: ['print(f"DATA: pot={v}")', '회로 그림의 가변저항 슬라이더를 움직여 보세요.'],
        think: ['값이 65535까지인 이유는 무엇일까요?', '전압(V)으로 바꾸려면 어떤 계산이 필요할까요?'],
        async check(code) {
            return scenario(code, async c => {
                c.adc(26, 1200); await c.wait(250); const a = c.st.out.join('\n');
                c.adc(26, 61000); await c.wait(250); const b = c.st.out.join('\n');
                const data = /DATA:\s*[A-Za-z_]\w*\s*=/.test(b);
                return [['DATA: 이름=값 형식으로 출력', data], ['가변저항 1200일 때 1200이 나옴', /\b1200\b/.test(a)], ['돌리면(61000) 바뀐 값이 나옴', /\b61000\b/.test(b)]];
            });
        },
    },
    {
        id: 'g3', title: '3. 조건으로 판단하기 (자동 조명)', icon: 'rule',
        goal: '조도 센서(GP27) 값이 20000보다 작으면 어둡다고 보고 LED(GP15)를 켜요. 사람이 정한 규칙으로 판단하는 단계예요.',
        wiring: ['조도 센서(LDR 모듈): AO → GP27, VCC → 3V3(OUT), GND → GND', 'LED: GP15 → 220Ω → LED → GND'],
        starter: `from machine import Pin, ADC\nimport time\n\nlight = ADC(Pin(27))\nled = Pin(15, Pin.OUT)\nDARK = 20000   # 이 값보다 작으면 어두움\n\nwhile True:\n    v = light.read_u16()\n    print(f"DATA: light={v}")\n    # 여기에: v가 DARK보다 작으면 LED 켜기, 아니면 끄기\n    time.sleep(0.2)\n`,
        hints: ['if v < DARK: led.on()', '기준값 DARK를 바꾸면 언제 켜지는지가 달라져요.'],
        think: ['교실마다 밝기가 다르면 기준값 20000은 늘 맞을까요?', '규칙을 사람이 정하는 것과 데이터로 배우는 것은 무엇이 다를까요?'],
        async check(code) {
            return scenario(code, async c => {
                c.adc(27, 9000); await c.wait(300); const dark = c.st.pins[15];
                c.adc(27, 52000); await c.wait(300); const bright = c.st.pins[15];
                c.adc(27, 15000); await c.wait(300); const dark2 = c.st.pins[15];
                return [['어두울 때(9000) LED 켜짐', dark === 1], ['밝을 때(52000) LED 꺼짐', bright === 0], ['다시 어두워지면(15000) 켜짐', dark2 === 1], ['DATA로 light 값 출력', c.st.out.some(l => /DATA:.*light\s*=/.test(l))]];
            });
        },
    },
    {
        id: 'g4', title: '4. 학습한 모델로 판단하기', icon: 'model_training',
        goal: 'MPU6050을 흔들 때와 가만히 둘 때를 데이터로 학습시키고, 판단 결과에 따라 서보를 움직여요. 규칙 대신 데이터로 배우는 피지컬 AI예요.',
        wiring: ['MPU6050: SDA → GP4, SCL → GP5, VCC → 3V3(OUT), GND → GND', '서보: 신호(주황) → GP19, 빨강 → VBUS(5V), 갈색 → GND'],
        starter: `from machine import Pin, PWM, I2C\nimport mpu6050, time\n\nmpu = mpu6050.accel(I2C(0, sda=Pin(4), scl=Pin(5)))\nservo = PWM(Pin(19))\nservo.freq(50)\n\nwhile True:\n    v = mpu.get_values()\n    print(f"DATA: gyx={v['GyX']}, gyy={v['GyY']}")\n    time.sleep(0.05)\n`,
        steps: ['이 코드를 Run 해요.', '받은 값 옆 [학습]을 눌러 gyx·gyy를 체크해요.', "이름표 '가만히'로 3초 녹화, 시뮬레이터 MPU6050의 [흔들기]를 켜고 '흔들기'로 3초 녹화해요.", '[학습하기] → 실시간 판단을 확인 → [Pico 코드로 만들기]', '만든 코드를 Run 해서 흔들면 서보가 돌아가는지 확인한 뒤 [확인하기]'],
        hints: ['데이터는 이름표마다 5개 이상 필요해요.', '학습 정확도가 낮으면 더 다양하게(세게·약하게) 녹화해 보세요.'],
        think: ['흔들기 데이터를 한 사람만 모으면 다른 친구가 흔들 때도 잘 맞을까요?', '모델이 틀렸을 때 서보가 움직이면 어떤 문제가 생길까요?'],
        async check(code) {
            const pin = servoPin(code);
            const model = /def predict\(/.test(code);
            if (!pin) return [['학습한 모델(predict)이 코드에 있음', model], ['서보(PWM) 사용', false]];
            return scenario(code, async c => {
                c.shake(false); await c.wait(500); const still = c.servo(pin);
                c.shake(true); await c.wait(600); const moving = c.servo(pin);
                c.shake(false); await c.wait(600); const back = c.servo(pin);
                const ok = still !== null && moving !== null && Math.abs(still - moving) >= 20;
                return [['학습한 모델(predict)이 코드에 있음', model], ['흔들면 서보 각도가 바뀜', ok, `가만히 ${Math.round(still ?? -1)}° → 흔들기 ${Math.round(moving ?? -1)}°`], ['멈추면 다시 돌아옴', back !== null && Math.abs(back - still) < 20]];
            }, { scale: 0.25 });
        },
    },
    {
        id: 'g5', title: '5. 안전하게 움직이기', icon: 'health_and_safety',
        goal: '움직이는 기계에는 안전장치가 먼저예요. 서보 각도 제한, 비상 정지 버튼, 최대 작동 시간을 넣어요.',
        wiring: ['서보: 신호 → GP19, 빨강 → VBUS(5V), 갈색 → GND', '비상 정지 버튼: GP14 ↔ GND (Pin.PULL_UP)'],
        starter: `from machine import Pin, PWM\nimport time\n\nservo = PWM(Pin(19))\nservo.freq(50)\nstop_btn = Pin(14, Pin.IN, Pin.PULL_UP)\n\nSERVO_MIN, SERVO_MAX = 10, 170   # 기구가 부딪히지 않는 범위\nMAX_RUN_MS = 60000               # 최대 작동 시간(1분)\nstart = time.ticks_ms()\n\ndef set_angle(a):\n    # 여기에: a를 SERVO_MIN~SERVO_MAX 안으로 자르기\n    servo.duty_u16(int(1638 + a / 180 * 6554))\n\nangle = 0\nstep = 30\nwhile True:\n    # 여기에: 비상 정지 버튼이 눌렸으면 servo.duty_u16(0) 후 break\n    # 여기에: 작동 시간이 MAX_RUN_MS를 넘으면 멈추기\n    angle += step\n    if angle >= 180 or angle <= 0:\n        step = -step\n    set_angle(angle)\n    time.sleep(0.2)\n`,
        hints: ['a = max(SERVO_MIN, min(SERVO_MAX, a))', 'if stop_btn.value() == 0: servo.duty_u16(0) 다음 줄에 break', 'if time.ticks_diff(time.ticks_ms(), start) > MAX_RUN_MS: …'],
        think: ['비상 정지를 소프트웨어(코드)로만 하면 어떤 한계가 있을까요?', 'AI 판단으로 움직이는 기계에는 어떤 안전장치가 더 필요할까요?'],
        async check(code) {
            const pin = servoPin(code);
            if (!pin) return [['서보(PWM) 사용', false]];
            return scenario(code, async c => {
                await c.wait(900);
                const angles = (c.st.pwm[pin] || []).filter(x => x.duty > 0).map(x => angleOf(x.duty));
                const inRange = angles.length >= 3 && angles.every(a => a >= 9.5 && a <= 170.5);
                const moved = new Set(angles.map(a => Math.round(a))).size >= 3;
                await c.press(14, true); await c.wait(250); await c.press(14, false);
                const n = c.st.pwm[pin]?.length || 0, stopDuty = c.duty(pin); await c.wait(600);
                const stopped = (c.st.pwm[pin]?.length || 0) === n;
                const timeLimit = /ticks_diff\(|>=?\s*MAX_RUN|MAX_RUN\w*\s*<=?/.test(code.replace(/#.*$/gm, ''));
                return [['서보가 움직임', moved], ['각도가 10°~170° 안에서만', inRange, angles.length ? `${Math.round(Math.min(...angles))}°~${Math.round(Math.max(...angles))}°` : ''], ['비상 정지를 누르면 멈추고, 떼도 다시 움직이지 않음', stopped], ['멈출 때 서보 신호를 끔(duty 0)', stopDuty === 0], ['최대 작동 시간 확인 코드', timeLimit]];
            });
        },
    },
];

function progress() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function saveProgress(p) { localStorage.setItem(KEY, JSON.stringify(p)); window.dispatchEvent(new CustomEvent('pico-guide-progress', { detail: p })); }
export const guideProgress = progress;

function modal() {
    let m = $('guide-modal');
    if (!m) {
        m = document.createElement('div'); m.id = 'guide-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'guide-title');
        m.innerHTML = `<div class="modal-content class-modal guide-modal"><div class="modal-header"><h2 id="guide-title"><span class="material-symbols-rounded">route</span> 프로젝트 길잡이</h2>
            <button type="button" class="close-btn" id="close-guide" aria-label="닫기">&times;</button></div><div class="modal-body" id="guide-body"></div></div>`;
        document.body.append(m);
        $('close-guide').onclick = () => m.classList.remove('active');
        m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') m.classList.remove('active'); });
    }
    m.classList.add('active'); return $('guide-body');
}
let current = null;
export function openGuide(stepId) {
    const body = modal(), p = progress();
    current = stepId || current || (STEPS.find(s => !p[s.id]?.passed) || STEPS[0]).id;
    const s = STEPS.find(x => x.id === current);
    body.innerHTML = `<p class="aa-muted">한 단계씩 따라가며 <b>감지 → 판단 → 움직임</b>을 만들어요. [확인하기]는 이 브라우저의 가상 피코로 버튼·센서를 바꿔 보며 채점해요.</p>
      <ol class="guide-steps">${STEPS.map(x => `<li><button type="button" data-g="${x.id}" class="${x.id === current ? 'cur' : ''} ${p[x.id]?.passed ? 'done' : ''}" aria-current="${x.id === current}"><span class="material-symbols-rounded" aria-hidden="true">${p[x.id]?.passed ? 'check_circle' : x.icon}</span>${esc(x.title)}</button></li>`).join('')}</ol>
      <article class="guide-step"><h3>${esc(s.title)}</h3><p>${esc(s.goal)}</p>
        <h4>배선</h4><ul>${s.wiring.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
        ${s.steps ? `<h4>순서</h4><ol>${s.steps.map(w => `<li>${esc(w)}</li>`).join('')}</ol>` : ''}
        <div class="think-row"><button type="button" class="aa-btn" id="guide-start">시작 코드 넣기</button><button type="button" class="aa-btn primary" id="guide-check">지금 코드로 확인하기</button></div>
        <div id="guide-result" role="status"></div>
        <details><summary>막히면 힌트</summary><ul>${s.hints.map(h => `<li><code>${esc(h)}</code></li>`).join('')}</ul></details>
        <details><summary>생각해 보기</summary><ul>${s.think.map(h => `<li>${esc(h)}</li>`).join('')}</ul></details>
        ${current === 'g5' ? `<p class="aa-muted">더 해 보기: Pico 2 W라면 판단 결과를 시나브로 AI에 물어보는 것도 할 수 있어요(AI에게 "피코에서 AI 부르기"라고 질문). 실제로 움직이는 기계는 반드시 전원 스위치(물리적 차단)도 함께 두세요.</p>` : ''}
      </article>`;
    body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => openGuide(b.dataset.g));
    $('guide-start').onclick = () => { if (getCode().trim() && !confirm('편집기의 지금 코드를 이 단계의 시작 코드로 바꿀까요?')) return; setCode(s.starter); };
    $('guide-check').onclick = async () => {
        const out = $('guide-result'), btn = $('guide-check'); btn.disabled = true; out.innerHTML = '<p class="aa-muted">가상 피코에서 돌려 보는 중…</p>';
        let res; try { res = await s.check(getCode()); } catch (e) { res = [['코드를 돌리다 오류', false, e.message]]; }
        btn.disabled = false;
        const passed = res.every(r => r[1]), pp = progress();
        pp[s.id] = { passed: passed || !!pp[s.id]?.passed, at: Date.now(), last: res.filter(r => r[1]).length + '/' + res.length }; saveProgress(pp);
        out.innerHTML = `<p class="chal-score ${passed ? 'ok' : 'no'}">${passed ? '🎉 통과! 다음 단계로 가 볼까요?' : '조금만 더!'} (${res.filter(r => r[1]).length}/${res.length})</p><ul class="chal-checks">${res.map(r => `<li class="${r[1] ? 'ok' : 'no'}">${r[1] ? '✔' : '✘'} ${esc(r[0])}${r[2] ? ` <small>(${esc(r[2])})</small>` : ''}</li>`).join('')}</ul>`
            + (passed && STEPS.at(-1).id !== s.id ? `<button type="button" class="aa-btn primary" id="guide-next">다음 단계</button>` : '');
        $('guide-next')?.addEventListener('click', () => { const i = STEPS.indexOf(s); openGuide(STEPS[i + 1].id); });
        body.querySelector(`[data-g="${s.id}"]`)?.classList.toggle('done', !!pp[s.id].passed);
    };
}
export function initGuide() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (!host || $('guide-btn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'guide-btn'; b.className = 'icon-btn-small'; b.title = '프로젝트 길잡이 (5단계)'; b.setAttribute('aria-label', b.title);
    b.innerHTML = '<span class="material-symbols-rounded">route</span>'; b.onclick = () => openGuide();
    const ch = $('challenge-btn'); ch ? host.insertBefore(b, ch) : host.append(b);
}
