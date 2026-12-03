// AI 스튜디오 자료·코드 시험(2026-10-29): node tests/aistudio.test.mjs
//  1) 문장 특징(textFeatures): 한국어 '켜/꺼' 같은 차이를 KNN(k=3, 코사인)으로 구분
//  2) 모델 파일: 문장은 v2-ngram, 예전 v1 문장 모델은 분명한 안내와 함께 거절
//  3) picoModelCode: 파이썬 문법, 클래스마다 동작, 가상 Pico(sim-interp)에서 브라우저 모델 결과를 바로 받음(예전엔 빈 값·LED 꺼짐)
//  4) AI 블록이 만드는 같은 수신 함수도 가상 실행에서 동작
import { execFileSync } from 'child_process'; import fs from 'fs';
import { textFeatures, STUDIO_EXAMPLES, modelDocument, parseModelDocument, StudioDataset, picoModelCode, TEXT_FEATURE_VERSION } from '../pico-public/js/studio-data.js';
import { createInterpreter } from '../pico-public/js/sim-interp.js';
const R = []; const ok = (n, c, x = '') => { R.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  (' + String(x).replace(/\n/g, ' ⏎ ').slice(0, 220) + ')' : '')); };
const S = ms => new Promise(r => setTimeout(r, ms));

// 1) 문장 특징
const ex = STUDIO_EXAMPLES.text.classes.flatMap(([l, a]) => a.map(t => [l, textFeatures(t)]));
const cos = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const knn = t => { const f = textFeatures(t); const top = ex.map(([l, e]) => [l, cos(f, e)]).sort((a, b) => b[1] - a[1]).slice(0, 3); const v = {}; top.forEach(([l]) => v[l] = (v[l] || 0) + 1); return Object.entries(v).sort((a, b) => b[1] - a[1])[0][0]; };
const cases = [[STUDIO_EXAMPLES.text.test, '켜기'], ['LED 좀 켜 줄래', '켜기'], ['이제 불 꺼도 돼', '끄기'], ['조명 좀 켜 주세요', '켜기'], ['전등 꺼', '끄기'], ['밝게 해주세요', '켜기'], ['LED 끄기', '끄기']];
const right = cases.filter(([t, w]) => knn(t) === w);
ok('예시 모델이 처음 보는 한국어 문장 7개 중 6개 이상 맞힘', right.length >= 6, `${right.length}/7 ` + cases.map(([t]) => t + '→' + knn(t)).join(' / '));
const f = textFeatures('불 켜 줘');
ok('특징 512칸 · 길이 1 · 숫자', f.length === 512 && Math.abs(Math.hypot(...f) - 1) < 1e-9 && f.every(Number.isFinite));
ok('빈 문장·기호만 → null', textFeatures('') === null && textFeatures(' ,,! ') === null);
ok('같은 문장은 같은 특징, 대소문자 무시', JSON.stringify(textFeatures('LED ON')) === JSON.stringify(textFeatures('led on')));
ok('켜/꺼 한 글자 차이도 다른 특징', cos(textFeatures('불 켜 줘'), textFeatures('불 꺼 줘')) < 0.9, cos(textFeatures('불 켜 줘'), textFeatures('불 꺼 줘')).toFixed(3));

// 2) 모델 파일
const d = new StudioDataset(); d.classes[0].name = '켜기'; d.classes[1].name = '끄기';
for (const [i, [, a]] of STUDIO_EXAMPLES.text.classes.entries()) for (const t of a) d.add(d.classes[i].id, { features: textFeatures(t), text: t });
const doc = modelDocument('text', d, '말로 LED');
ok('문장 모델은 ' + TEXT_FEATURE_VERSION + '로 저장 · 원문은 저장 안 함', doc.featureVersion === TEXT_FEATURE_VERSION && !JSON.stringify(doc).includes('불 켜 줘'));
const back = parseModelDocument(JSON.stringify(doc));
ok('저장한 모델 다시 불러오기', back.type === 'text' && back.dataset.classes.map(c => c.name).join() === '켜기,끄기' && back.dataset.classes[0].samples.length === 6);
let msg = ''; try { parseModelDocument(JSON.stringify({ ...doc, featureVersion: 'v1' })); } catch (e) { msg = e.message; }
ok('예전 v1 문장 모델은 다시 만들라는 안내로 거절', /예전 방식/.test(msg), msg);
const img = { ...modelDocument('pose', (() => { const x = new StudioDataset(); for (const c of x.classes) for (let k = 0; k < 3; k++) x.add(c.id, { features: Array(34).fill(c.id + k / 10) }); return x; })(), 'p') };
ok('카메라 모델은 그대로 v1', img.featureVersion === 'v1' && parseModelDocument(JSON.stringify(img)).type === 'pose');

// 3) 코드: 파이썬 문법 + 가상 Pico
const code = picoModelCode(['켜기', '끄기', '셋']);
fs.writeFileSync('/tmp/_ai_model_code.py', code);
let syntax = ''; try { execFileSync('python3', ['-c', 'import ast,sys;ast.parse(open("/tmp/_ai_model_code.py").read())']); } catch (e) { syntax = String(e.stderr || e.message); }
ok('예제 코드 파이썬 문법', !syntax, syntax);
ok('클래스마다 if/elif 동작 · 기준 BASE', /if confidence >= BASE and result == "켜기"/.test(code) && /elif confidence >= BASE and result == "끄기"/.test(code) && /elif confidence >= BASE and result == "셋"/.test(code) && /^BASE = 70/m.test(code));
ok('예전 호출(문자열 하나)도 동작', /result == "클래스 1"/.test(picoModelCode('클래스 1')));
async function sim(src, label, conf) {
  const st = { out: [], pins: {}, notes: [] };
  const hw = { write: (p, v) => { st.pins[p] = v; }, read: p => st.pins[p] ?? 0, pinMode() {}, pwm() {}, pixels() {}, screen() {}, print: t => st.out.push(t), note: t => st.notes.push(t), done() {},
    sensor: n => n === 'ai_label' ? label : n === 'ai_conf' ? conf : undefined };
  const it = createInterpreter(src, hw, { timeScale: 0.02 }).start(); await S(300); it.stop(); return st;
}
let st = await sim(code, '켜기', 92);
ok('가상 Pico: 켜기 92% → 출력 "켜기 92" · LED 켜짐 · 안내 없음', st.out[0] === '켜기 92' && st.pins.LED === 1 && !st.notes.length, JSON.stringify(st));
st = await sim(code, '끄기', 88);
ok('가상 Pico: 끄기 → LED 꺼짐', st.out[0] === '끄기 88' && st.pins.LED === 0, JSON.stringify(st));
st = await sim(code, '켜기', 40);
ok('가상 Pico: 신뢰도 40%면 그대로(기준 70 미만)', st.out[0] === '켜기 40' && st.pins.LED === undefined, JSON.stringify(st));
// 4) AI 블록이 만드는 수신 함수(select.poll + ai_update/ai_confidence)
const blockStyle = 'import sys\nfrom machine import Pin\nimport select\nai_result = ""\nai_score = 0\n_ai_poll = select.poll()\n_ai_poll.register(sys.stdin, select.POLLIN)\ndef ai_update():\n    global ai_result, ai_score\n    if _ai_poll.poll(0):\n        line = sys.stdin.readline()\n        if line:\n            parts = line.strip().rsplit(",", 1)\n            if len(parts) == 2:\n                try:\n                    ai_score = int(parts[1])\n                    ai_result = parts[0]\n                except ValueError:\n                    pass\n    return ai_result\ndef ai_confidence():\n    ai_update()\n    return ai_score\nled = Pin(15, Pin.OUT)\nwhile True:\n    if ai_update() == "고양이":\n        led.on()\n    print(ai_confidence())\n';
st = await sim(blockStyle, '고양이', 77);
ok('AI 블록 코드도 가상 실행에서 결과 받음', st.pins[15] === 1 && st.out[0] === '77' && !st.notes.length, JSON.stringify(st));
console.log(`\n${R.filter(Boolean).length}/${R.length} 통과`);
process.exit(R.every(Boolean) ? 0 : 1);
