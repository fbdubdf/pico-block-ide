// 가상 실행기(sim-interp.js) 시험: node tests/sim-interp.test.mjs
//  1) 센서 가이드 예제 전부: 오류·계산 못 한 값({…}) 없이 돌아가는지, 부품이 실제로 움직였는지
//  2) 문법·부품별 정확한 동작
import { createInterpreter } from '../pico-public/js/sim-interp.js';
import { SENSOR_DB } from '../pico-public/js/sensor-data.js';
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).replace(/\n/g, ' ⏎ ').slice(0, 260) + ')' : '')); };
const S = ms => new Promise(r => setTimeout(r, ms));
function rig(extra = {}) {
    const st = { out: [], notes: [], pins: {}, modes: {}, pwm: {}, px: {}, screens: {}, input: {}, done: false, writes: [] };
    const hw = {
        write: (p, v) => { st.pins[p] = v; st.writes.push([p, v]); }, read: p => st.modes[p] === 'IN' ? (st.input[p] ?? 1) : (st.pins[p] ?? 0),
        pinMode: (p, m) => { st.modes[p] = m; }, pwm: (p, s) => { (st.pwm[p] ||= []).push(s); }, pixels: (p, l) => { st.px[p] = l; (st.pxlog ||= []).push(l); },
        screen: (k, rows) => { st.screens[k] = rows; }, print: t => st.out.push(t), note: t => st.notes.push(t), done: () => { st.done = true; },
        sensor: (n, a) => ({ temp: 24, hum: 55, dist: 20, lux: 300, mpu: { AcX: 100, AcY: -200, AcZ: 16384, Tmp: 24.5, GyX: 1, GyY: 2, GyZ: 3 }, i2c_scan: [60, 118], co2: 650 })[n] ?? (n === 'adc' ? 32768 : undefined),
        ...extra,
    };
    return { st, hw };
}
async function run(code, ms = 300, opts = {}) { const { st, hw } = rig(opts.hw); const it = createInterpreter(code, hw, { timeScale: opts.scale ?? 0.01 }).start(); st.it = it; await S(ms); if (!opts.keep) it.stop(); return st; }

// 1) 센서 가이드 예제
const NET = /network|socket|urequests|WLAN|rp2\.|bluetooth/;
for (const s of SENSOR_DB) {
    const st = await run(s.example_code, 400);
    const unresolved = st.out.filter(l => /\{[^}]*\}/.test(l) && !/^\{.*\}$/.test(l.trim()));
    const moved = st.out.length + st.writes.length + Object.keys(st.pwm).length + Object.keys(st.px).length + Object.keys(st.screens).length;
    const fine = !st.notes.some(n => /오류/.test(n)) && !unresolved.length && (moved > 0 || NET.test(s.example_code));
    ok(`센서 가이드 ${s.id}`, fine, `출력 ${st.out.length} 핀 ${st.writes.length} PWM ${Object.keys(st.pwm).length} 픽셀 ${Object.keys(st.px).length} 화면 ${Object.keys(st.screens).length}` + (st.notes.length ? ' | 안내: ' + st.notes.join(' / ') : '') + (unresolved.length ? ' | 못 푼 값: ' + unresolved[0] : '') + ' | 첫 출력: ' + (st.out[0] || ''));
}

// 1-1) 새 센서 값이 그럴듯한지(2026-10-27)
{ const ex = id => SENSOR_DB.find(s => s.id === id).example_code;
  let st = await run(ex('sen0322'), 200); ok('SEN0322 산소 20.90%', st.out.some(l => /o2=20\.90/.test(l)), st.out.slice(-1)[0]);
  st = await run(ex('mlx90614'), 200); ok('MLX90614 물체 36.5℃·주변 24℃', st.out.some(l => /object=36\.5, ambient=24\.0/.test(l)), st.out.slice(-1)[0]);
  st = await run(ex('max30102'), 1500); const b = +(st.out.slice(-1)[0] || '').match(/bpm=(\d+)/)?.[1]; ok('MAX30102 가상 심박 75 근처', b > 60 && b < 90, st.out.slice(-1)[0]);
  st = await run(ex('hx711'), 300); ok('HX711 빈 저울 0g 근처', st.out.filter(l => /weight=/.test(l)).every(l => Math.abs(+l.match(/weight=(-?\d+)/)[1]) < 3), st.out.slice(-1)[0]);
  st = await run(ex('mq2'), 300); ok('MQ-2 기준값·상승률 출력', st.out.some(l => /^기준값: 32768/.test(l)) && st.out.some(l => /DATA: gas=32768, volt=2\.48, rise=0/.test(l)), st.out.slice(0, 3).join(' / ')); }

// 1-2) Tessel Ambient(Attx4) 가상 장치(2026-11-01): 빛·소리 0.0~1.0(10비트 ÷ 1024), 트리거 이상이면 IRQ HIGH
{ const ex = SENSOR_DB.find(s => s.id === 'ambient_attx4').example_code;
  const env = { amb_light: 0.42, amb_sound: 0.05 };
  let st = await run(ex, 250, { hw: { sensor: n => env[n] }, keep: true });
  ok('Attx4 예제: 펌웨어 3·모듈 ID 8, 빛 0.42·소리 0.05 → 0.420·0.050', st.out[0] === '펌웨어 버전 3 / 모듈 ID 8' && st.out.includes('DATA: light=0.420, sound=0.050'), st.out.slice(0, 2).join(' / '));
  const a = st.it.ambientState()[0];
  ok('Attx4 소리 트리거 0.3 → 올림(0.3×1024)=308, IRQ 핀 GP21', a && Math.abs(a.st - 308 / 1024) < 1e-12 && a.lt === 0 && a.irqPin === 21, JSON.stringify(st.it.ambientState()));
  ok('Attx4 조용할 때(0.05)는 트리거 없음', !st.out.some(l => /트리거!/.test(l)));
  env.amb_sound = 0.8; await S(250); st.it.stop();
  ok('Attx4 소리 0.8 → "소리 트리거! 0.7998"', st.out.some(l => /^소리 트리거! 0\.7998/.test(l)), st.out.slice(-2).join(' / '));
  const env2 = { amb_light: 0.2, amb_sound: 0.05 };
  const code = `from machine import Pin, SoftSPI\nimport time\nfrom ambient_attx4 import AmbientAttx4\nspi = SoftSPI(baudrate=1000, polarity=0, phase=0, sck=Pin(18), mosi=Pin(19), miso=Pin(16))\nirq = Pin(21, Pin.IN)\namb = AmbientAttx4(spi, Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1), irq)\namb.set_light_trigger(0.5)\ndef on_trig(p):\n    l, s = amb.fetch_trigger()\n    print("빛 트리거", l, p.value())\nirq.irq(trigger=Pin.IRQ_RISING, handler=on_trig)\nwhile True:\n    print("irq", irq.value())\n    time.sleep(5)\n`;
  const r2 = rig({ sensor: n => env2[n] }); const it2 = createInterpreter(code, r2.hw, { timeScale: 1 }).start();
  await S(120); const before = r2.st.out.join(); env2.amb_light = 0.75; await S(250); it2.stop();
  ok('Attx4 IRQ 핀 irq(handler): sleep(5) 중에도 빛이 0.5를 넘는 순간 한 번 부름', before === 'irq 0' && r2.st.out.filter(l => /^빛 트리거 0\.75 1$/.test(l)).length === 1 && !r2.st.notes.some(n => /오류/.test(n)), r2.st.out.join(' / ') + ' | ' + r2.st.notes.join(' / ')); }

// 2) 부품·문법
let st = await run(`from machine import Pin, PWM\nimport time\nservo = PWM(Pin(19))\nservo.freq(50)\ndef set_angle(angle):\n    duty = int(1638 + (angle/180) * (8192 - 1638))\n    servo.duty_u16(duty)\nwhile True:\n    set_angle(0); time.sleep(1)\n    set_angle(90); time.sleep(1)\n    set_angle(180); time.sleep(1)\n`, 400);
const duties = [...new Set((st.pwm[19] || []).map(x => x.duty))];
ok('서보: 0·90·180도 duty 1638·4915·8192, freq 50', [1638, 4915, 8192].every(d => duties.includes(d)) && st.pwm[19].at(-1).freq === 50, duties.join(','));

st = await run(`import machine, neopixel, time\npin = machine.Pin(15, machine.Pin.OUT)\nnp = neopixel.NeoPixel(pin, 8)\nwhile True:\n    for i in range(8):\n        np[i] = (255, 0, 0) # 빨강\n        np.write(); time.sleep(0.1)\n    for i in range(8):\n        np[i] = (0, 0, 255)\n        np.write(); time.sleep(0.1)\n`, 120);
ok('네오픽셀: for 반복으로 8개가 차례로 빨강', st.px[15]?.length === 8 && st.pxlog.some(l => l.filter(p => p[0] === 255).length >= 3), JSON.stringify(st.px[15]));
st = await run(`import neopixel\nfrom machine import Pin\nnp = neopixel.NeoPixel(Pin(15), 4)\nnp.fill((0, 50, 0))\nnp.write()\n`, 50);
ok('네오픽셀 fill', JSON.stringify(st.px[15]) === '[[0,50,0],[0,50,0],[0,50,0],[0,50,0]]', JSON.stringify(st.px[15]));

st = await run(`from machine import Pin, I2C\nfrom ssd1306 import SSD1306_I2C\ni2c = I2C(0, sda=Pin(0), scl=Pin(1), freq=400000)\noled = SSD1306_I2C(128, 64, i2c)\noled.fill(0)\noled.text("Hello Pico!", 0, 0)\noled.text("T:" + str(24), 0, 16)\noled.text("R", 64, 16)\noled.show()\n`, 50);
ok('OLED: 줄·위치대로 화면에', JSON.stringify(st.screens.oled) === JSON.stringify(['Hello Pico!', '', 'T:24    R']), JSON.stringify(st.screens.oled));

st = await run(`from machine import Pin, PWM\nimport time\nbuzzer = PWM(Pin(15))\ntones = { "do": 262, "re": 294, "mi": 330 }\nfor note in ["do", "re", "mi"]:\n    print(f"Play: {note}")\n    buzzer.freq(tones[note])\n    buzzer.duty_u16(1000)\n    time.sleep(0.3)\nbuzzer.duty_u16(0)\n`, 200);
ok('부저: 사전·목록 for → 262·294·330Hz, 끝나면 소리 끔, 실행 끝', st.pwm[15].some(x => x.freq === 330 && x.duty === 1000) && st.pwm[15].at(-1).duty === 0 && st.out.join() === 'Play: do,Play: re,Play: mi' && st.done, st.out.join());

st = await run(`from machine import Pin, PWM\nimport time\nled = PWM(Pin(15))\nled.freq(1000)\nfor d in range(0, 65536, 8192):\n    led.duty_u16(d)\n    time.sleep_ms(10)\n`, 200);
ok('PWM 밝기: 0→57344 단계', (st.pwm[15] || []).map(x => x.duty).filter((v, i, a) => a.indexOf(v) === i).length >= 8, (st.pwm[15] || []).map(x => x.duty).join(','));

st = await run(`count = 0\nfor i in range(10):\n    if i % 2 == 0:\n        continue\n    if i > 7:\n        break\n    count += i\nprint("합", count)\nn = 0\nwhile n < 3:\n    n += 1\nprint("n", n)\nfor k, v in enumerate(["a", "b"]):\n    print(k, v)\n`, 100);
ok('for·continue·break·while·enumerate', st.out.join('|') === '합 16|n 3|0 a|1 b', st.out.join('|'));

st = await run(`def area(w, h=2):\n    return w * h\nx = area(3)\ny = area(3, h=5)\nangle = 7\ndef f(angle):\n    angle = angle + 1\n    return angle\nz = f(1)\nprint(x, y, z, angle)\n`, 100);
ok('함수 return 값·기본값·이름 인자·지역 변수', st.out[0] === '6 15 2 7', st.out[0]);

st = await run(`def add(a, b):\n    return a + b\ndef sq(x):\n    return x * x\nprint(add(1, 2), sq(add(1, 2)) + 1, "n=" + str(add(20, 22)))\nif sq(3) > 5:\n    print("큼")\n`, 80);
ok('식 안의 내 함수 호출(중첩·조건)', st.out.join('|') === '3 10 n=42|큼', st.out.join('|'));

st = await run(`counter = 0\ndef inc():\n    global counter\n    counter += 1\ninc(); inc()\nprint(counter)\n`, 80);
ok('global', st.out[0] === '2', st.out[0]);

st = await run(`from machine import I2C, Pin\nimport mpu6050, time\ni2c = I2C(0, sda=Pin(4), scl=Pin(5))\nmpu = mpu6050.accel(i2c)\nv = mpu.get_values()\nprint(f"X:{v['AcX']} Y:{v['AcY']}")\nif abs(v["AcY"]) > 150:\n    print("기울어짐")\n`, 80);
ok('MPU6050 get_values 사전·조건', st.out.join('|') === 'X:100 Y:-200|기울어짐', st.out.join('|'));

st = await run(`import machine, time\ntrig = machine.Pin(17, machine.Pin.OUT)\necho = machine.Pin(16, machine.Pin.IN)\ntrig.value(1)\nt = machine.time_pulse_us(echo, 1, 30000)\nprint("dist", round(t / 58.3, 1))\n`, 80);
ok('초음파 time_pulse_us → 20cm', st.out[0] === 'dist 20', st.out[0]);

st = await run(`x = [1, 2]\nx.append(3)\nd = {"a": 1}\nd["b"] = 2\nprint(len(x), x, d["b"], "%d개 %.1f" % (3, 2.25), "{:>3}".format(5), f"{3.14159:.2f}", 0x27)\n`, 80);
ok('목록·사전 넣기, % 와 format 형식, 16진수', st.out[0] === "3 [1, 2, 3] 2 3개 2.2 " + '  5 3.14 39' || st.out[0] === "3 [1, 2, 3] 2 3개 2.3   5 3.14 39", st.out[0]);

// irq와 Timer
{ const { st, hw } = rig(); const it = createInterpreter(`from machine import Pin\nled = Pin(15, Pin.OUT)\nbtn = Pin(14, Pin.IN, Pin.PULL_UP)\ndef on_press(p):\n    led.toggle()\n    print("눌림", p.value())\nbtn.irq(trigger=Pin.IRQ_FALLING, handler=on_press)\nimport time\nwhile True:\n    time.sleep(5)\n`, hw, { timeScale: 1 }).start();
  await S(50); st.input[14] = 0; it.edge(14, 1, 0); await S(50); const a = st.pins[15]; st.input[14] = 1; it.edge(14, 0, 1); await S(50); const b = st.pins[15]; it.stop();
  ok('irq: 5초 sleep 중에도 바로, 떼는 것(RISING)은 무시', a === 1 && b === 1 && st.out.join() === '눌림 0', [a, b, st.out.join()].join(' / ')); }
{ const { st, hw } = rig(); const it = createInterpreter(`from machine import Pin, Timer\nled = Pin(15, Pin.OUT)\ndef blink(t):\n    led.toggle()\ntim = Timer()\ntim.init(period=50, mode=Timer.PERIODIC, callback=blink)\n`, hw, { timeScale: 1 }).start();
  await S(290); it.stop(); ok('Timer.init(period=50) 콜백, 본 코드가 끝나도 계속', st.writes.length >= 4 && !st.done, st.writes.length); }

// 안내: 흉내 못 내는 줄은 조용히 넘기지 않고 알려 준다
st = await run(`f = lambda a: a + 1\n`, 50);
ok('흉내 못 하는 문법은 안내', st.notes.length === 1, st.notes.join());

// 무한 반복(쉬지 않음)도 화면을 멈추지 않는다
{ const { st, hw } = rig(); const it = createInterpreter(`n = 0\nwhile True:\n    n += 1\n`, hw).start(); const t0 = Date.now(); await S(10); const lag = Date.now() - t0; it.stop(); ok('sleep 없는 무한 반복도 브라우저를 막지 않음', lag < 60 && it.globals.n.v > 100, `${lag}ms, n=${it.globals.n.v}`); }

const pass = R.filter(Boolean).length; console.log(`\n${pass}/${R.length} 통과`); process.exit(pass === R.length ? 0 : 1);
