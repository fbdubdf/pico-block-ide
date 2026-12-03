// 프로젝트 길잡이 채점 시험: node tests/guide.test.mjs
//  · 단계마다 '정답 예시'는 통과, '시작 코드 그대로'는 통과하면 안 됨, 흔한 실수도 잡아야 함
// 화면 모듈(editor.js 등)이 불러올 때 document를 만지므로 빈 흉내를 둔다
const el = () => ({ addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {} });
globalThis.document = Object.assign(el(), { body: el(), documentElement: el(), createElement: el });
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.requestAnimationFrame = f => setTimeout(f, 0);
const { STEPS } = await import('../pico-public/js/project-guide.js');
const { KNN } = await import('../pico-public/js/ml-core.js');
const { buildPicoCode } = await import('../pico-public/js/train-code.js');
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).slice(0, 240) + ')' : '')); };
const step = id => STEPS.find(s => s.id === id);
const pass = r => r.every(x => x[1]);
const show = r => r.map(x => (x[1] ? '✔' : '✘') + x[0] + (x[2] ? ' ' + x[2] : '')).join(' / ');

// 4단계용: 센서값 학습 화면이 만드는 것과 같은 코드(가만히=작은 자이로, 흔들기=큰 자이로)
const X = [], y = [];
for (let i = 0; i < 30; i++) { const r = s => Math.round((Math.random() * 2 - 1) * s); X.push([r(100), r(100)]); y.push('가만히'); X.push([r(18000), r(18000)]); y.push('흔들기'); }
const M = { X, y, task: 'cls', labels: ['가만히', '흔들기'], names: ['gyx', 'gyy'], specs: [{ type: 'num' }, { type: 'num' }], target: '판단' };
const model = new KNN({ k: 5 }).fit(X, y, 'cls', M.labels);
const g4 = buildPicoCode(model, M, ['gyx', 'gyy'], { comps: [{ kind: 'mpu6050', pins: { SDA: 'GP4', SCL: 'GP5' } }, { kind: 'servo', pins: { 'Signal (주황)': 'GP19' } }] });

const SOL = {
    g1: [`from machine import Pin\nimport time\nbtn = Pin(14, Pin.IN, Pin.PULL_UP)\nled = Pin(15, Pin.OUT)\nwhile True:\n    if btn.value() == 0:\n        led.on()\n    else:\n        led.off()\n    time.sleep(0.05)\n`,
         `from machine import Pin\nimport time\nbtn = Pin(14, Pin.IN, Pin.PULL_UP)\nled = Pin(15, Pin.OUT)\nwhile True:\n    led.value(not btn.value())\n    time.sleep_ms(20)\n`],
    g2: [`from machine import Pin, ADC\nimport time\npot = ADC(Pin(26))\nwhile True:\n    v = pot.read_u16()\n    print(f"DATA: pot={v}")\n    time.sleep(0.2)\n`],
    g3: [`from machine import Pin, ADC\nimport time\nlight = ADC(Pin(27))\nled = Pin(15, Pin.OUT)\nDARK = 20000\nwhile True:\n    v = light.read_u16()\n    print(f"DATA: light={v}")\n    if v < DARK:\n        led.on()\n    else:\n        led.off()\n    time.sleep(0.2)\n`],
    g4: [g4],
    g5: [`from machine import Pin, PWM\nimport time\nservo = PWM(Pin(19))\nservo.freq(50)\nstop_btn = Pin(14, Pin.IN, Pin.PULL_UP)\nSERVO_MIN, SERVO_MAX = 10, 170\nMAX_RUN_MS = 60000\nstart = time.ticks_ms()\ndef set_angle(a):\n    a = max(SERVO_MIN, min(SERVO_MAX, a))\n    servo.duty_u16(int(1638 + a / 180 * 6554))\nangle = 0\nstep = 30\nwhile True:\n    if stop_btn.value() == 0:\n        servo.duty_u16(0)\n        print("비상 정지")\n        break\n    if time.ticks_diff(time.ticks_ms(), start) > MAX_RUN_MS:\n        servo.duty_u16(0)\n        break\n    angle += step\n    if angle >= 180 or angle <= 0:\n        step = -step\n    set_angle(angle)\n    time.sleep(0.2)\n`],
};
const MISTAKES = {
    g1: [['풀업인데 1을 눌림으로 봄', `from machine import Pin\nimport time\nbtn = Pin(14, Pin.IN, Pin.PULL_UP)\nled = Pin(15, Pin.OUT)\nwhile True:\n    if btn.value() == 1:\n        led.on()\n    else:\n        led.off()\n    time.sleep(0.05)\n`]],
    g2: [['DATA 없이 숫자만', `from machine import Pin, ADC\nimport time\npot = ADC(Pin(26))\nwhile True:\n    print(pot.read_u16())\n    time.sleep(0.2)\n`]],
    g3: [['조건이 반대', `from machine import Pin, ADC\nimport time\nlight = ADC(Pin(27))\nled = Pin(15, Pin.OUT)\nwhile True:\n    v = light.read_u16()\n    print(f"DATA: light={v}")\n    led.value(1 if v > 20000 else 0)\n    time.sleep(0.2)\n`]],
    g4: [['모델 없이 서보만', step('g4').starter + `    servo.duty_u16(4915)\n`]],
    g5: [['각도 제한 없음', SOL.g5[0].replace('    a = max(SERVO_MIN, min(SERVO_MAX, a))\n', '')], ['멈춤 버튼 뒤 다시 움직임(break 없음)', SOL.g5[0].replace('        print("비상 정지")\n        break\n', '        print("비상 정지")\n')]],
};
for (const s of STEPS) {
    for (const [i, code] of SOL[s.id].entries()) { const r = await s.check(code); ok(`${s.title} 정답 예시${i + 1} 통과`, pass(r), show(r)); }
    const r0 = await s.check(s.starter); ok(`${s.title} 시작 코드 그대로는 통과 못 함`, !pass(r0), show(r0));
    for (const [name, code] of MISTAKES[s.id]) { const r = await s.check(code); ok(`${s.title} 실수 잡기: ${name}`, !pass(r), show(r)); }
}
const n = R.filter(Boolean).length; console.log(`\n${n}/${R.length} 통과`); process.exit(n === R.length ? 0 : 1);
