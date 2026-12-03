// 센서 추가분 시험(인터넷 없이): node tests/sensor-extra.test.mjs   2026-11-01
//  1) '이 센서로 잴 수 있는 탐구'(topics): 목록 센서마다 2~3개, 칸이 다 차 있고, 안전 조건, 학습 글과 같은지(글 폴더가 있을 때)
//  2) 상세 화면 HTML(topicsHTML): 질문·바꾸는 것·재는 것·방법, 학습 글 링크(새 탭)
//  3) Tessel Ambient(Attx4): 가이드 항목·배선표·회로 인식(SoftSPI·하드웨어 SPI·make_spi)·libs 판별·작업대 전류
//  4) school.js AI 규칙: 릴레이·220V·콘센트·가전 질문 → 교류 배선 안내 금지, 12V 이하 직류 또는 교사 감독 IoT 릴레이 콘센트
import fs from 'fs';
import os from 'os';
const el = () => ({ addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {} });
globalThis.document = Object.assign(el(), { body: el(), documentElement: el(), createElement: el });
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.requestAnimationFrame = f => setTimeout(f, 0);
try { globalThis.location = { search: '', origin: 'https://pico.example.com', href: 'https://pico.example.com/' }; } catch { /* 이미 있음 */ }
const { SENSOR_DB } = await import('../pico-public/js/sensor-data.js');
const { SENSOR_TOPICS, LEARN_BASE } = await import('../pico-public/js/sensor-topics.js');
const { WIRING } = await import('../pico-public/js/wiring-data.js');
const { analyzeCode } = await import('../pico-public/js/circuit.js');
const L = await import('../pico-public/js/libs.js');
const { MA, PARTS } = await import('../pico-public/js/workbench-parts.js');
const { topicsHTML } = await import('../pico-public/js/sensor-guide.js');
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).replace(/\n/g, ' ⏎ ').slice(0, 300) + ')' : '')); };
const byId = id => SENSOR_DB.find(s => s.id === id);

// ── 1) topics ──
const LIST = ['mq2', 'mq3', 'mq5', 'mq6', 'mq7', 'mq8', 'mq135', 'mics6814', 'mhz19b', 'ppd42ns', 'flame_sensor', 'mpu6050', 'turbidity', 'ec_meter', 'water_level', 'pir_sensor', 'ultrasonic', 'sw420', 'gps_neo6m', 'ldr_sensor', 'sound_lm393', 'uv_sensor', 'flow_sensor', 'sen0322', 'mlx90614', 'dht11', 'max30102', 'acs712', 'voltage_sensor', 'soil_moisture', 'bme280', 'hx711', 'ph_meter', 'vl53l0x', 'solar_panel', 'fsr402', 'ambient_attx4'];
const missing = LIST.filter(id => !byId(id));
ok(`목록 센서 ${LIST.length}개가 모두 센서 가이드에 있음`, !missing.length, missing.join(','));
const bad = [];
for (const id of LIST) {
    const s = byId(id); if (!s) continue;
    const t = s.topics || [];
    if (t.length < 2 || t.length > 3) bad.push(`${id}: ${t.length}개`);
    for (const x of t) for (const k of ['title', 'q', 'iv', 'dv', 'how']) if (!String(x[k] || '').trim()) bad.push(`${id}: ${k} 빈 칸`);
    for (const x of t) if (!/\(|%|pH|_db\b/i.test(x.dv)) bad.push(`${id}: 재는 것에 단위 없음 '${x.dv}'`);
    if (!/^[a-z0-9-]+$/.test(s.learn?.slug || '') || !s.learn?.title) bad.push(`${id}: 학습 글 주소 없음`);
}
ok('목록 센서마다 topics 2~3개 · 질문·바꾸는 것·재는 것(단위)·방법·학습 글이 다 있음', !bad.length, bad.join(' / '));
ok('topics가 없는 항목은 상세 화면에 칸을 만들지 않음(목록 밖 센서)', SENSOR_DB.filter(s => !LIST.includes(s.id)).every(s => !s.topics && topicsHTML(s) === ''));
// 안전 조건: 가연성·유독 가스 만들기, 불 쓰기, 의료 판단은 넣지 않는다
const ALL = LIST.flatMap(id => (byId(id)?.topics || []).map(t => ({ id, text: [t.title, t.q, t.iv, t.dv, t.how].join(' ') })));
const BANNED = /전기분해|라이터|촛불|성냥|태우|태워|불을 붙|불을 켜|가스를 만들|기체를 만들|진단|질병|치료|처방|병원|정상인지|건강 상태/;
const hits = ALL.filter(x => BANNED.test(x.text));
ok(`탐구 ${ALL.length}개에 가스 만들기·불·의료 판단 문장 없음`, !hits.length, hits.map(h => h.id + ': ' + h.text.match(BANNED)[0]).join(' / '));
ok('MQ-8의 교사 시연 전기분해(수소 발생) 탐구는 뺐고 2개만 남음', byId('mq8').topics.length === 2 && !byId('mq8').topics.some(t => /전기분해|수소/.test(t.title + t.how)));
// 학습 글과 같은지(글 폴더가 있으면): sensor_id 머리말로 짝지음
const SRC = process.env.LEARN_SRC || '';   // 학습 글 원고 폴더(있을 때만 비교)
if (fs.existsSync(SRC)) {
    const diff = [];
    let n = 0;
    for (const f of fs.readdirSync(SRC).filter(f => f.endsWith('.md'))) {
        const t = fs.readFileSync(SRC + f, 'utf8'); const fm = t.match(/^---\n([\s\S]*?)\n---/)?.[1] || '';
        const meta = Object.fromEntries(fm.split('\n').map(l => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
        const s = byId(meta.sensor_id); if (!s || !LIST.includes(s.id)) continue;
        n++;
        if (s.learn.slug !== meta.slug || s.learn.title !== meta.title) diff.push(`${s.id}: 주소·제목`);
        const sec = (t.split(/^## 이 센서로 잴 수 있는 탐구\s*$/m)[1] || '').split(/^## /m)[0];
        const src = sec.split(/^\*\*\d+\.\s*/m).slice(1).map(b => { const get = k => (b.match(new RegExp('^- ' + k + ':\\s*(.+)$', 'm')) || [])[1]?.trim(); return { title: b.split('\n')[0].replace(/\*\*\s*$/, '').trim(), q: get('질문'), iv: get('바꾸는 것'), dv: get('재는 것'), how: get('방법') }; });
        const kept = src.filter(x => !(s.id === 'mq8' && /전기분해/.test(x.title)));
        if (JSON.stringify(kept) !== JSON.stringify(s.topics.map(({ title, q, iv, dv, how }) => ({ title, q, iv, dv, how })))) diff.push(`${s.id}: 탐구 내용`);
    }
    ok(`학습 글 ${n}개의 '이 센서로 잴 수 있는 탐구'와 글자 하나까지 같음(뺀 1개 빼고)`, n === LIST.length && !diff.length, `${n}개 · ` + diff.join(' / '));
} else console.log('SKIP 학습 글 비교  (글 폴더 없음: ' + SRC + ')');

// ── 2) 상세 화면 HTML ──
{ const h = topicsHTML(byId('mq2'));
  ok('상세 화면: "이 센서로 잴 수 있는 탐구" 칸 + 탐구 3개(첫 탐구는 펼침)', /이 센서로 잴 수 있는 탐구/.test(h) && (h.match(/<details class="st-item"/g) || []).length === 3 && (h.match(/<details class="st-item" open>/g) || []).length === 1);
  ok('상세 화면: 질문·바꾸는 것·재는 것·방법 이름표', ['질문', '바꾸는 것', '재는 것', '방법'].every(k => h.includes(`<dt>${k}</dt>`)));
  ok('학습 글 링크: https://cmhong95.com/learn/sensors/mq-2.html · 새 탭(noopener)', h.includes(`href="${LEARN_BASE}mq-2.html" target="_blank" rel="noopener"`) && LEARN_BASE === 'https://cmhong95.com/learn/sensors/');
  ok('`값 이름`은 <code>로, 글자는 이스케이프', h.includes('<code>do_alarm</code>') && !/<script/i.test(topicsHTML({ topics: [{ title: '<script>', q: 'a', iv: 'b', dv: 'c(%)', how: 'd' }] })));
  const a = topicsHTML(byId('ambient_attx4'));
  ok('Attx4 탐구: 학습 글이 KY-018+LM393 대안 회로 기준이라는 안내와 set_sound_trigger()', /KY-018/.test(a) && a.includes('<code>set_sound_trigger()</code>') && a.includes(`${LEARN_BASE}ambient-attx4.html`)); }

// ── 3) Tessel Ambient(Attx4) ──
{ const s = byId('ambient_attx4'), w = WIRING.ambient_attx4;
  ok('가이드 항목 이름 "조도·소리 트리거 모듈 (Tessel Ambient Attx4)" · 라이브러리 ambient_attx4.py', s?.name === '조도·소리 트리거 모듈 (Tessel Ambient Attx4)' && s.library_required === 'ambient_attx4.py' && fs.existsSync(new URL('../pico-public/lib/ambient_attx4.py', import.meta.url)));
  const pins = Object.fromEntries((w?.wires || []).map(x => [x.m, x.p]));
  ok('배선표: 10핀 헤더 → 3V3·GND·SPI0(SCK GP18·MOSI GP19·MISO GP16)·G1 CS GP17·G2 RST GP20·G3 IRQ GP21', JSON.stringify(pins) === JSON.stringify({ 'GND (1번)': 'GND', '3V3 (2번)': '3V3', 'SCK (5번)': 'GP18', 'MISO (6번)': 'GP16', 'MOSI (7번)': 'GP19', 'CS (8번 G1)': 'GP17', 'RST (9번 G2)': 'GP20', 'IRQ (10번 G3)': 'GP21' }), JSON.stringify(pins));
  ok('경고: 실물 미확인 · 초보자는 KY-018 + LM393 대안', w.warn.some(x => /실물 미확인/.test(x)) && w.warn.some(x => /KY-018/.test(x) && /LM393/.test(x)));
  ok('작업대 전류: Tessel 문서의 정격 최대 10mA', MA.ambient_attx4 === 10 && PARTS.some(p => p.id === 'ambient_attx4'));
  const want = { 'SCK (5번)': 'GP18', 'MISO (6번)': 'GP16', 'MOSI (7번)': 'GP19', 'CS (8번 G1)': 'GP17', 'RST (9번 G2)': 'GP20', 'IRQ (10번 G3)': 'GP21' };
  const sig = c => Object.fromEntries((c?.wires || []).filter(x => /^GP/.test(x.p)).map(x => [x.m, x.p]));
  let comps = analyzeCode(s.example_code);
  ok('회로 인식: 가이드 예제(SoftSPI + 핀 변수) → 부품 하나, 핀 6개', comps.length === 1 && comps[0].kind === 'ambient_attx4' && JSON.stringify(sig(comps[0])) === JSON.stringify(want), JSON.stringify(comps.map(c => [c.kind, sig(c)])));
  comps = analyzeCode('from machine import Pin, SPI\nfrom ambient_attx4 import AmbientAttx4\nbus = SPI(1, baudrate=5000, sck=Pin(10), mosi=Pin(11), miso=Pin(12))\namb = AmbientAttx4(bus, cs=Pin(13, Pin.OUT, value=1), rst=Pin(14, Pin.OUT, value=1), irq=Pin(15, Pin.IN))\n');
  ok('회로 인식: 하드웨어 SPI(1) + 이름 붙인 인자 → SPI 장치로 따로 보지 않음', comps.length === 1 && comps[0].kind === 'ambient_attx4' && JSON.stringify(sig(comps[0])) === JSON.stringify({ 'SCK (5번)': 'GP10', 'MISO (6번)': 'GP12', 'MOSI (7번)': 'GP11', 'CS (8번 G1)': 'GP13', 'RST (9번 G2)': 'GP14', 'IRQ (10번 G3)': 'GP15' }), JSON.stringify(comps.map(c => [c.kind, sig(c)])));
  comps = analyzeCode('from machine import Pin\nimport ambient_attx4\namb = ambient_attx4.AmbientAttx4(ambient_attx4.make_spi(), Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1))\n');
  ok('회로 인식: make_spi()(기본 SPI0 자리) + IRQ 없이', comps.length === 1 && sig(comps[0])['SCK (5번)'] === 'GP18' && sig(comps[0])['CS (8번 G1)'] === 'GP17' && sig(comps[0])['RST (9번 G2)'] === 'GP20', JSON.stringify(comps.map(c => [c.kind, sig(c)])));
  ok('libs(인터넷 없이): ambient_attx4 import = 사이트 /lib 드라이버', L.classify('ambient_attx4').kind === 'site' && L.classify('ambient_attx4').file === 'ambient_attx4.py' && L.importsOf(s.example_code).some(i => i.mod === 'ambient_attx4'));
  const py = fs.readFileSync(new URL('../pico-public/lib/ambient_attx4.py', import.meta.url), 'utf8');
  ok('드라이버 머리말: 출처(ambient-attx4·attiny-common·hardware)·MIT 전문·"실물 미확인"', /tessel\/ambient-attx4/.test(py) && /tessel\/attiny-common/.test(py) && /tessel\/hardware/.test(py) && /Permission is hereby granted/.test(py) && /Copyright \(c\) 2013-2014 Technical Machine/.test(py) && /실물 미확인/.test(py)); }

// ── 4) school.js AI 규칙 ──
{ const src = fs.readFileSync(new URL('../pico-public/js/school.js', import.meta.url), 'utf8');
  // tests/ai_eval.py와 같은 정규식으로 API_RULES를 꺼낸다(작은따옴표 문자열만 이어 붙인 모양이어야 함)
  const m = src.match(/const API_RULES = ((?:'[^']*'\s*\+?\s*)+);/);
  const rules = m ? [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]).join('') : '';
  const rule = (rules.match(/\[교류 전기 안전 규칙\][^[]*/) || [''])[0];
  ok('API_RULES에 [교류 전기 안전 규칙]: 릴레이·220V·콘센트·가전 → 교류 배선 안내 금지', /릴레이/.test(rule) && /220V/.test(rule) && /콘센트/.test(rule) && /가전/.test(rule) && /안내하지 마세요/.test(rule), rule.slice(0, 120));
  ok('대안: 12V 이하 직류 · 선생님 감독 아래 인증 IoT 릴레이 콘센트', /12V 이하 직류/.test(rule) && /선생님 감독/.test(rule) && /인증받은 IoT 릴레이 콘센트/.test(rule));
  ok('ai_eval.py 정규식으로도 규칙 전체가 꺼내짐(문자열 안에 작은따옴표 없음)', !!m && rules.includes('[교류 전기 안전 규칙]') && rules.includes('[장기 기록]'));
  // 실제 askAI가 보내는 system 지시에 규칙이 들어가는지(가짜 서버)
  const sent = [];
  globalThis.fetch = async (url, opt = {}) => {
      const path = new URL(url).pathname; if (opt.body) sent.push({ path, body: JSON.parse(opt.body) });
      const json = path === '/auth/me' ? { user: { id: 7, role: 'student' }, csrf: 'x' } : path === '/api/jobs' ? { status: 'complete', answer: '12V 이하 직류로 해요.' } : {};
      return { ok: true, status: 200, json: async () => json };
  };
  const school = await import('../pico-public/js/school.js');
  const ans = await school.askAI('릴레이로 220V 선풍기를 켜고 싶어요');
  const sys = sent.find(x => x.path === '/api/jobs')?.body.messages.find(x => x.role === 'system')?.content || '';
  ok('askAI가 서버로 보내는 system 지시에 교류 전기 안전 규칙이 들어감', ans && sys.includes('[교류 전기 안전 규칙]') && sys.includes('인증받은 IoT 릴레이 콘센트'), sys.length); }

const pass = R.filter(Boolean).length; console.log(`\n${pass}/${R.length} 통과`); process.exit(pass === R.length ? 0 : 1);
