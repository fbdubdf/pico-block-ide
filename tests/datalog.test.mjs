// 장기 기록 코드 만들기 시험: node tests/datalog.test.mjs → 파이썬 문법·엄격한 가짜 Pico(picosim)에서 실행
import { execFileSync } from 'child_process'; import fs from 'fs';
const el = () => ({ addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {} });
globalThis.document = Object.assign(el(), { body: el(), createElement: el }); globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.addEventListener = () => {}; globalThis.navigator ??= {};
const { loggerCode } = await import('../pico-public/js/data-log.js');
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  (' + String(x).slice(0, 200) + ')' : '')); };
// 가짜 Pico(picosim)에 와이파이 모듈이 없어 흉내 모듈을 둔다: 연결 성공, 서버는 'ok'
fs.mkdirSync('/tmp/dlstub', { recursive: true });
fs.writeFileSync('/tmp/dlstub/network.py', 'STA_IF = 0\nclass WLAN:\n    def __init__(self, i): self.c = False\n    def active(self, v=None): return True\n    def connect(self, s, p): self.c = True\n    def isconnected(self): return self.c\n');
fs.writeFileSync('/tmp/dlstub/urequests.py', 'SENT = []\nclass R:\n    text = "ok"\n    def close(self): pass\ndef post(url, data=None, headers=None):\n    assert url.endswith("/api/pico/log") and headers["Authorization"].startswith("Bearer ")\n    import json; d = json.loads(data); assert d["channel"] and d["data"]\n    print("POST", json.dumps(d))\n    return R()\n');
const cases = [
  ['DHT11 온습도', { channel: '화분1', every: 60, names: ['temp', 'hum'], comps: [{ kind: 'dht11', pins: { 'DATA (OUT)': 'GP15' } }] }, /dht_sensor\.temperature\(\), dht_sensor\.humidity\(\)/],
  ['조도 ADC', { channel: '교실 빛', every: 30, names: ['adc27'] }, /adc27 = ADC\(Pin\(27\)\)/],
  ['받은 값 없음(기본 ADC26)', { channel: 'test', every: 5 }, /EVERY = 10/],
];
for (const [name, o, re] of cases) {
  const code = loggerCode(o); fs.writeFileSync('/tmp/dl.py', code);
  let ast = 'ok'; try { execFileSync('python3', ['-c', 'import ast,sys;ast.parse(open("/tmp/dl.py").read())']); } catch (e) { ast = String(e.stderr).slice(-200); }
  const sim = JSON.parse(execFileSync('python3', ['tests/picosim.py', '/tmp/dl.py', '2'], { encoding: 'utf8', timeout: 30000, env: { ...process.env, PYTHONPATH: '/tmp/dlstub' } }).trim().split('\n').pop());
  ok(`${name}: 문법·가짜 Pico 실행`, ast === 'ok' && !sim.error && /DATA:/.test(sim.out) && /POST \{"channel"/.test(sim.out) && re.test(code), (sim.error || '') + ' ' + sim.out.split('\n').slice(0, 2).join(' / '));
}
fs.rmSync('/tmp/dl.py', { force: true }); fs.rmSync('/tmp/dlstub', { recursive: true, force: true });
const n = R.filter(Boolean).length; console.log(`\n${n}/${R.length} 통과`); process.exit(n === R.length ? 0 : 1);
