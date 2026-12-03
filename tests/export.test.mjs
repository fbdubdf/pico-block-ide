import fs0 from 'fs';
const load = f => import('data:text/javascript,' + encodeURIComponent(fs0.readFileSync(new URL('../pico-public/js/' + f, import.meta.url), 'utf8')));
const M = await load('ml-core.js');
const { exportModelToMicroPython } = await load('model-export.js');
// PY=micropython TOL=1e-3 node tests/export.test.mjs 로 단정밀도 MicroPython 확인
import { execFileSync } from 'child_process';
import fs from 'fs';
const r = M.rng(3), rows = [];
for (let i = 0; i < 120; i++) { const t = 15 + r() * 20, h = 20 + r() * 70, l = r() * 1000; rows.push([t, h, l].map(v => v.toFixed(2)).concat([t > 28 || (t > 25 && h > 70) ? '덥다' : t < 19 ? '춥다' : '쾌적'])); }
const ds = M.toDataset(['temp', 'hum', 'light', 'label'], rows);
const C = M.buildMatrix(ds, [0, 1, 2], 3), R = M.buildMatrix(ds, [1, 2], 0);
let pass = 0, fail = 0;
for (const [key, A] of Object.entries(M.ALGORITHMS)) for (const Mx of [C, R]) {
    if (!A.tasks.includes(Mx.task)) continue;
    const m = A.make(A.params).fit(Mx.X, Mx.y, Mx.task, Mx.labels);
    const code = exportModelToMicroPython(m, Mx);
    fs.writeFileSync('/tmp/exp_model.py', code);
    const probe = Mx.X.slice(0, 40);
    const out = (fs.writeFileSync('/tmp/probe.json', JSON.stringify(probe)), execFileSync(process.env.PY || 'python3', ['-c', `import sys,json\nsys.path.insert(0,'/tmp')\nimport exp_model as m\nprint(json.dumps([m.predict(list(v))[0] for v in json.load(open('/tmp/probe.json'))]))`])).toString();
    const py = JSON.parse(out), js = probe.map(v => m.predict(v));
    const agree = py.filter((v, i) => Mx.task === 'cls' ? v === js[i] : Math.abs(v - js[i]) < (process.env.TOL ? +process.env.TOL : 1e-4) * Math.max(1, Math.abs(js[i]))).length; const same = py.every((v, i) => Mx.task === 'cls' ? v === js[i] : Math.abs(v - js[i]) < (process.env.TOL ? +process.env.TOL : 1e-4) * Math.max(1, Math.abs(js[i])));
    same ? pass++ : fail++;
    console.log((same ? 'PASS ' : 'FAIL ') + `${A.name} ${Mx.task === 'cls' ? '분류' : '회귀'}: 피코 코드와 브라우저 예측 일치 (${agree}/40)  코드 ${code.length}자`);
}
const cat = M.buildMatrix(M.toDataset(['c', 'v', 'y'], [['a', '1', 'A'], ['b', '2', 'B'], ['a', '1', 'A'], ['b', '3', 'B']]), [0, 1], 2);
let threw = false; try { exportModelToMicroPython(new M.KNN().fit(cat.X, cat.y, 'cls', cat.labels), cat); } catch { threw = true; }
threw ? pass++ : fail++; console.log((threw ? 'PASS' : 'FAIL') + ' 범주 특성은 내보내기 안내 오류');
console.log(`${pass}/${pass + fail} 통과`); process.exit(fail ? 1 : 0);
