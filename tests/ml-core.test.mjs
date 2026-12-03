// node tests/ml-core.test.mjs — 데이터 분석 엔진 단위 테스트 (정답을 아는 데이터로 확인)
import fs from 'fs';
const load = f => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../pico-public/js/' + f, import.meta.url), 'utf8')));
const M = await load('ml-core.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== '' ? `  (${extra})` : '')); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// CSV 읽기
let p = M.parseCSVText('\uFEFFa;b;"c, d"\n1;"x""y";\n\n2;z;5\n');
ok('CSV: BOM·세미콜론·따옴표·빈 줄', p.headers.join('|') === 'a|b|c, d' && p.rows.length === 2 && p.rows[0][1] === 'x"y' && p.rows[0][2] === '');
let ds = M.toDataset(['t', 'h', 'lab'], [['1', '10', 'A'], ['2', 'NA', 'B'], ['', '30', 'A'], ['4', '40', '?']]);
ok('형식 판정·결측 표기(NA, 빈칸, ?)', ds.cols.map(c => c.type).join() === 'num,num,cat' && ds.rows[1][1] === null && ds.rows[2][0] === null && ds.rows[3][2] === null);
ok('결측 요약', JSON.stringify(M.missingSummary(ds)) === JSON.stringify({ perCol: [1, 1, 1], rows: 3, total: 3 }));

// 통계(손으로 계산한 값)
const s = M.toDataset(['v'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 100].map(v => [String(v)]));
const d = M.describe(s, 0);
ok('평균·중앙값·사분위', near(d.mean, 14.5) && near(d.median, 5.5) && near(d.q1, 3.25) && near(d.q3, 7.75));
ok('IQR 이상치 = 100 하나', JSON.stringify(M.outlierRows(s, 0).rows) === '[9]');
ok('이상치 잘라내기(상한으로)', near(M.fixOutliers(s, 0, 'clip').rows[9][0], 7.75 + 1.5 * 4.5));
ok('이상치 행 삭제', M.fixOutliers(s, 0, 'remove').rows.length === 9);
const z = M.toDataset(['v'], [...Array(30).fill('10'), '200'].map(v => [v]));
ok('Z점수 이상치', M.outlierRows(z, 0, { method: 'z', z: 3 }).rows.join() === '30');

// 결측 고치기
const m = M.toDataset(['v', 'c'], [['1', 'a'], ['', 'a'], ['3', ''], ['5', 'b'], ['', 'a']]);
ok('평균으로 채우기', near(M.fillMissing(m, 0, 'mean').rows[1][0], 3));
ok('최빈값으로 채우기(범주)', M.fillMissing(m, 1, 'mode').rows[2][1] === 'a');
ok('선형 보간', near(M.fillMissing(m, 0, 'interp').rows[1][0], 2) && near(M.fillMissing(m, 0, 'interp').rows[4][0], 5));
ok('결측 행 삭제', M.dropMissingRows(m).rows.length === 2);
ok('원본은 바뀌지 않음', m.rows[1][0] === null);
ok('상관계수', near(M.pearson(M.toDataset(['a', 'b'], [[1, 2], [2, 4], [3, 6], [4, 8]].map(r => r.map(String))), 0, 1), 1));

// 학습 데이터: 두 덩어리(분류), 직선 관계(회귀), XOR(비선형)
const r = M.rng(1), blobs = [];
for (let i = 0; i < 80; i++) { const c = i % 2; blobs.push([String(c * 4 + r() * 2), String(c * 4 + r() * 2), c ? '덥다' : '춥다']); }
const B = M.buildMatrix(M.toDataset(['x', 'y', 'lab'], blobs), [0, 1], 2);
const lin = []; for (let i = 0; i < 60; i++) { const x = r() * 10; lin.push([String(x), String(3 * x + 2 + (r() - .5) * .2)]); }
const L = M.buildMatrix(M.toDataset(['x', 'y'], lin), [0], 1);
const xor = []; for (let i = 0; i < 200; i++) { const a = r() * 2 - 1, b = r() * 2 - 1; xor.push([String(a), String(b), a * b > 0 ? 'same' : 'diff']); }
const X = M.buildMatrix(M.toDataset(['a', 'b', 'lab'], xor), [0, 1], 2);

for (const [key, A] of Object.entries(M.ALGORITHMS)) {
    const ev = M.evaluate(() => A.make(A.params), B, { k: 5 });
    ok(`${A.name}: 분리된 두 덩어리 정확도 ≥ 95%`, ev.metrics.accuracy >= 0.95, (ev.metrics.accuracy * 100).toFixed(1));
    if (A.tasks.includes('reg')) {
        const er = M.evaluate(() => A.make(A.params), L, { k: 5 });
        ok(`${A.name}: y=3x+2 회귀 R² ≥ ${key === 'tree' ? 0.95 : 0.98}`, er.metrics.r2 >= (key === 'tree' ? 0.95 : 0.98), er.metrics.r2.toFixed(4));
    }
}
const lr = new M.Linear().fit(L.X, L.y, 'reg');
const co = lr.coefficients(['x']);
ok('선형 회귀 계수(기울기 3, 절편 2)', near(co.terms[0][1], 3, 0.02) && near(co.intercept, 2, 0.1), `${co.terms[0][1].toFixed(3)}, ${co.intercept.toFixed(3)}`);
const lx = M.evaluate(() => new M.Linear(), X).metrics.accuracy, nx = M.evaluate(() => new M.MLP({ hidden: [8], epochs: 150, lr: 0.02 }), X).metrics.accuracy;
ok('XOR: 선형 모델은 못 풀고(<70%) 신경망은 푼다(≥90%)', lx < 0.7 && nx >= 0.9, `선형 ${(lx * 100).toFixed(0)}%, 신경망 ${(nx * 100).toFixed(0)}%`);
const mlp = new M.MLP({ hidden: [8], epochs: 60 }).fit(X.X, X.y, 'cls', X.labels);
ok('신경망 손실이 줄어든다', mlp.loss[mlp.loss.length - 1] < mlp.loss[0] * 0.5, `${mlp.loss[0].toFixed(3)} → ${mlp.loss.at(-1).toFixed(3)}`);
const pr = mlp.proba([0.5, 0.5]);
ok('확률 합 = 1', near(Object.values(pr).reduce((a, b) => a + b, 0), 1, 1e-9));
const tr = new M.DecisionTree({ maxDepth: 3 }).fit(X.X, X.y, 'cls', X.labels);
ok('결정 트리 규칙 문장', /a ≤|b ≤/.test(tr.rules(['a', 'b'])) && tr.depth() <= 3, tr.leaves() + '개 잎');
ok('같은 시드면 결과 같음', M.evaluate(() => new M.MLP({ epochs: 20 }), B).metrics.accuracy === M.evaluate(() => new M.MLP({ epochs: 20 }), B).metrics.accuracy);

// 범주형 특성 원-핫, 결측 행 제외
const cat = M.buildMatrix(M.toDataset(['색', 'v', 'lab'], [['빨강', '1', 'A'], ['파랑', '2', 'B'], ['빨강', '', 'A'], ['초록', '3', 'B']]), [0, 1], 2);
ok('원-핫 인코딩·결측 행 제외', cat.names.join() === '색=빨강,색=초록,색=파랑,v' && cat.X.length === 3 && cat.dropped === 1, cat.names.join());
const mt = M.metrics(['a', 'a', 'b', 'b'], ['a', 'b', 'b', 'b'], 'cls', ['a', 'b']);
ok('정밀도·재현율·F1', near(mt.accuracy, .75) && near(mt.per[0].precision, 1) && near(mt.per[0].recall, .5) && near(mt.per[1].f1, 0.8));
ok('혼동행렬', JSON.stringify(mt.cm) === '[[1,1],[0,2]]');
ok('CSV 내보내기 왕복', M.toCSV(M.toDataset(['a', 'b'], [['1', 'x,y']])) === 'a,b\n1,"x,y"');
let threw = false; try { new M.NaiveBayes().fit(L.X, L.y, 'reg'); } catch { threw = true; }
ok('나이브 베이즈 회귀 요청은 안내 오류', threw);

console.log(`\n${pass}/${pass + fail} 통과`);
process.exit(fail ? 1 : 0);
