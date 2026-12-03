// 라이브러리 알아보기·검사 시험: node tests/libs.test.mjs  (인터넷 필요: 공식 mip 목록·GitHub 파일)
globalThis.localStorage = { getItem: () => null, setItem() {} };
const L = await import('../pico-public/js/libs.js');
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).slice(0, 260) + ')' : '')); };
await L.loadIndex();
const kinds = m => L.classify(m, new Set(['mylib'])).kind;
ok('펌웨어 기본: machine·time·dht·neopixel·requests·aioble', ['machine', 'time', 'dht', 'neopixel', 'requests', 'aioble', 'network'].every(m => kinds(m) === 'firmware'));
ok('사이트 드라이버: ssd1306·mpu6050·pico_i2c_lcd', ['ssd1306', 'mpu6050', 'pico_i2c_lcd'].every(m => kinds(m) === 'site'));
ok('사이트 드라이버: ambient_attx4(Tessel Ambient → /lib/ambient_attx4.py), ambient·attx4는 고칠 이름으로', kinds('ambient_attx4') === 'site' && L.classify('ambient_attx4').file === 'ambient_attx4.py' && L.classify('ambient').fix === 'ambient_attx4' && L.classify('attx4').fix === 'ambient_attx4');
ok('이름난 드라이버: tm1637·sh1106·hcsr04·bmp280·vl53l0x·max30102·hx711_gpio', ['tm1637', 'sh1106', 'hcsr04', 'bmp280', 'vl53l0x', 'max30102', 'hx711_gpio'].every(m => kinds(m) === 'curated'));
ok('공식 저장소(micropython-lib): umqtt.simple·umqtt.robust·nrf24l01·sdcard·logging', ['umqtt.simple', 'umqtt.robust', 'nrf24l01', 'sdcard', 'logging'].every(m => kinds(m) === 'mip'), ['umqtt.simple', 'nrf24l01', 'sdcard', 'logging'].map(kinds).join());
ok('다른 환경: RPi.GPIO·board·adafruit_ssd1306·numpy·serial', ['RPi.GPIO', 'board', 'adafruit_ssd1306', 'numpy', 'serial'].every(m => kinds(m) === 'wrong'));
ok('대소문자·다른 이름 고치기: SSD1306→ssd1306, Machine→machine, umqtt→umqtt.simple, bme280→bme280_float', L.classify('SSD1306').fix === 'ssd1306' && L.classify('Machine').fix === 'machine' && L.classify('umqtt').fix === 'umqtt.simple' && L.classify('bme280').fix === 'bme280_float');
ok('내 파일', kinds('mylib') === 'project');
ok('모르는 이름', kinds('zzqq_sensor') === 'unknown');

const files = [
    { name: 'main.py', code: 'from machine import Pin, I2C\nimport time\nimport tm1637\nfrom umqtt.simple import MQTTClient, MQTClient\nfrom mylib import helper, helpr\nimport RPi.GPIO as GPIO\nimport SSD1306\nd = tm1637.TM1637(clk=Pin(16), dio=Pin(17))\nd.number(42)\ntime.delay(1)\ntime.sleep_ms(5)\n' },
    { name: 'mylib.py', code: 'import time\n\ndef helper():\n    return 1\n\nVALUE = 3\n' },
];
const r = await L.checkProject(files);
const has = re => r.problems.some(p => re.test(p.text));
ok('검사: umqtt.simple에 MQTClient 없음 → MQTTClient 제안(실제 파일을 받아 확인)', has(/umqtt\.simple'에는 'MQTClient'.*MQTTClient/), r.problems.map(p => p.text).join(' / '));
ok('검사: 내 파일 mylib에 helpr 없음 → helper 제안, helper는 통과', has(/mylib'에는 'helpr'.*helper/) && !has(/'helper'이/));
ok('검사: time.delay 없음 → 비슷한 이름 없음/제안, time.sleep_ms는 통과', has(/'time\.delay'/) && !has(/sleep_ms/));
ok('검사: RPi.GPIO는 이유와 대신 쓸 것', has(/RPi'.*라즈베리파이.*machine/));
ok('검사: SSD1306 → ssd1306 고치기 제공', r.problems.some(p => /SSD1306/.test(p.text) && p.fix?.to === 'ssd1306'));
ok('검사: 문제 줄 번호', r.problems.find(p => /RPi/.test(p.text))?.n === 6);
const tm = r.items.find(i => i.mod === 'tm1637');
ok('tm1637 검사 통과(TM1637 클래스 있음) · 출처·라이선스 표시', tm?.kind === 'curated' && tm.license === 'MIT' && !has(/tm1637'에는/));
// 파일 받기 + 해시 확인
const f1 = await L.filesFor(L.classify('umqtt.robust'));
ok('umqtt.robust 설치 목록에 umqtt/robust.py + 안에서 쓰는 umqtt/simple.py', f1.some(f => f.path === '/lib/umqtt/robust.py') && f1.some(f => f.path === '/lib/umqtt/simple.py'), f1.map(f => f.path).join());
const bytes = await f1.find(f => f.path === '/lib/umqtt/robust.py').get();
ok('받은 파일 해시 확인 통과', /class MQTTClient/.test(new TextDecoder().decode(bytes)));
for (const name of Object.keys(L.CURATED)) { try { const fs = await L.filesFor(L.classify(name)); const t = (await Promise.all(fs.map(f => f.get()))).map(b => new TextDecoder().decode(b)).join(''); ok(`${name}: 고정 커밋 파일·SHA-256 일치`, t.length > 1000, fs.map(f => f.path).join()); } catch (e) { ok(`${name}: 고정 커밋 파일·SHA-256 일치`, false, e.message); } }
const orig = L.CURATED.tm1637.sha; L.CURATED.tm1637.sha = '00' + orig.slice(2);
let blocked = false; try { const [f] = await L.filesFor(L.classify('tm1637')); await f.get(); } catch (e) { blocked = /해시 불일치/.test(e.message); }
L.CURATED.tm1637.sha = orig;
ok('내용이 바뀐 파일은 쓰지 않음(해시 불일치)', blocked);
const ex = L.exportedNames('import time\nfrom x import a as b\nclass K:\n    def m(self): pass\ndef f(): pass\nX, Y = 1, 2\nZ: int = 3\n');
ok('밖으로 보이는 이름 읽기', ['time', 'b', 'K', 'f', 'X', 'Y', 'Z'].every(n => ex.names.has(n)) && !ex.names.has('m'), [...ex.names].join());
const n = R.filter(Boolean).length; console.log(`\n${n}/${R.length} 통과`); process.exit(n === R.length ? 0 : 1);
