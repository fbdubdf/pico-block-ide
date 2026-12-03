// train-code.js — 센서값 학습 결과 → Pico 혼자 판단하는 MicroPython (화면과 무관, node 시험 가능)
import { exportModelToMicroPython } from './model-export.js?v=sinabro52';

// ── Pico 혼자 판단하는 코드: 받은 값 이름을 실제 센서 읽기로 바꾼다 ──
const gpNum = p => p ? +String(p).replace(/^GP/, '') : null;
export function readerCode(featNames, comps = [], varPins = {}) {
    const setup = new Set(['from machine import Pin']), pre = [], expr = [], todo = [];
    const comp = kind => comps.find(c => c.kind === kind);
    const add = line => setup.add(line);
    let mpu = false, dhtOn = false, distOn = false;
    for (const raw of featNames) {
        const k = String(raw).toLowerCase(); let m;
        if ((m = /^(ac|gy)([xyz])$/.exec(k)) || /^(acc?el|gyro)_?[xyz]$/.test(k)) {
            const key = m ? (m[1] === 'ac' ? 'Ac' : 'Gy') + m[2].toUpperCase() : (/gyro/.test(k) ? 'Gy' : 'Ac') + k.slice(-1).toUpperCase();
            if (!mpu) { const c = comp('mpu6050'), sda = gpNum(c?.pins?.SDA) ?? 4, scl = gpNum(c?.pins?.SCL) ?? 5; add('from machine import I2C'); add('import mpu6050'); add(`mpu = mpu6050.accel(I2C(0, sda=Pin(${sda}), scl=Pin(${scl})))`); pre.push('    v = mpu.get_values()'); mpu = true; }
            expr.push(`v['${key}']`); continue;
        }
        if ((m = /^adc(\d+)$/.exec(k)) || (varPins[k] >= 26 && varPins[k] <= 28)) { const n = m ? +m[1] : varPins[k]; add('from machine import ADC'); add(`adc${n} = ADC(Pin(${n}))`); expr.push(`adc${n}.read_u16()`); continue; }
        if (k === 'temp' || k === 'hum' || k === '온도' || k === '습도') {
            if (!dhtOn) { const c = comp('dht11'), p = gpNum(Object.values(c?.pins || {})[0]) ?? 15; add('import dht'); add(`dht_sensor = dht.${/DHT22/.test(c?.label || '') ? 'DHT22' : 'DHT11'}(Pin(${p}))`); pre.push('    dht_sensor.measure()'); dhtOn = true; }
            expr.push(k === 'temp' || k === '온도' ? 'dht_sensor.temperature()' : 'dht_sensor.humidity()'); continue;
        }
        if (k === 'dist' || k === '거리') {
            if (!distOn) { const c = comp('ultrasonic'), tr = gpNum(c?.pins?.Trig) ?? 17, ec = gpNum(c?.pins?.Echo) ?? 16; add('import machine'); add(`trig = Pin(${tr}, Pin.OUT)`); add(`echo = Pin(${ec}, Pin.IN)`); add('\n\ndef get_dist():\n    trig.value(0)\n    time.sleep_us(2)\n    trig.value(1)\n    time.sleep_us(10)\n    trig.value(0)\n    t = machine.time_pulse_us(echo, 1, 30000)\n    return t / 58.3 if t > 0 else 400\n'); distOn = true; }
            expr.push('get_dist()'); continue;
        }
        const pin = (m = /^gp(\d+)$/.exec(k)) ? +m[1] : varPins[k];
        if (pin !== undefined && pin !== null) { const pir = comps.some(c => c.kind === 'pir_sensor' && gpNum(Object.values(c.pins || {})[0]) === pin); add(`in${pin} = Pin(${pin}, Pin.IN${pir ? '' : ', Pin.PULL_UP'})`); expr.push(`in${pin}.value()`); continue; }
        todo.push(raw); expr.push(`0  # TODO '${raw}'`);
    }
    const body = [...pre, `    return [${expr.map(e => e.replace(/\s+#.*/, '')).join(', ')}]`];
    if (todo.length) body.unshift(`    # TODO: ${todo.join(', ')} 값을 읽는 코드를 직접 넣어 주세요(지금은 0)`);
    return { setup: [...setup].join('\n'), readBody: body.join('\n'), todo };
}
// 판단에 따라 움직이기: 회로에 있는 출력 부품 하나를 골라 첫 번째 이름표일 때 동작
export function actionCode(labels, comps = []) {
    const first = labels[0], pinOf = c => gpNum(Object.values(c.pins || {}).find(p => /^GP/.test(p)));
    const led = comps.find(c => c.kind === 'led_external' || c.kind === 'relay'), servo = comps.find(c => c.kind === 'servo'), np = comps.find(c => c.kind === 'neopixel');
    const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    if (servo) return { setup: `from machine import PWM\nservo = PWM(Pin(${pinOf(servo)}))\nservo.freq(50)\nSERVO_MIN, SERVO_MAX = 10, 170   # 안전: 기구가 부딪히지 않는 범위로만\n\n\ndef set_angle(a):\n    a = max(SERVO_MIN, min(SERVO_MAX, a))\n    servo.duty_u16(int(1638 + a / 180 * 6554))\n`, act: `        set_angle(150 if result == ${q(first)} else 30)` };
    if (np) return { setup: `import neopixel\nnp = neopixel.NeoPixel(Pin(${pinOf(np)}), 8)\n`, act: `        np.fill((0, 80, 0) if result == ${q(first)} else (0, 0, 0))\n        np.write()` };
    if (led) return { setup: `out = Pin(${pinOf(led)}, Pin.OUT)\n`, act: `        out.value(1 if result == ${q(first)} else 0)` };
    return { setup: '', act: `        # 예) if result == ${q(first)}: led.on()` };
}
export function buildPicoCode(model, M, featKeys, { comps = [], varPins = {} } = {}) {
    const r = readerCode(featKeys, comps, varPins), a = actionCode(M.labels, comps);
    const onResult = `        print(f"DATA: 확신={round(conf * 100)}")\n` + (comps.length ? `        # 판단에 따라 움직이기(필요하면 고치세요). 확신이 낮으면 움직이지 않게 해도 좋아요.\n` : '') + a.act;
    return exportModelToMicroPython(model, M, { setup: r.setup + (a.setup ? '\n' + a.setup : ''), readBody: r.readBody, onResult, interval: 0.2 });
}

