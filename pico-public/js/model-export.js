// model-export.js — 데이터 분석(ML)에서 학습한 KNN 모델을 피코 단독 실행용 MicroPython 코드로 변환
// 브라우저 예측(csv-ml.js SimpleKNN)과 같은 규칙을 그대로 옮긴다:
//   min-max 정규화 → 유클리드 거리 → 가까운 k개 → 다수결(동률이면 더 가까운 라벨) / 회귀는 평균
const MAX_ROWS = 400;   // Pico 2 W RAM(520KB) 여유를 고려한 학습 데이터 상한

const pyStr = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const num = v => (Number.isInteger(v) ? String(v) : String(+v.toFixed(6)));

export function exportKNNToMicroPython(knn, featureNames, { targetName = '결과' } = {}) {
    let Xn = knn.Xn, y = knn.y, sampled = false;
    if (Xn.length > MAX_ROWS) {           // 고르게 추출(순서 유지)
        const step = Xn.length / MAX_ROWS;
        const idx = Array.from({ length: MAX_ROWS }, (_, i) => Math.floor(i * step));
        Xn = idx.map(i => knn.Xn[i]); y = idx.map(i => knn.y[i]); sampled = true;
    }
    const rows = Xn.map(r => '    (' + r.map(v => num(+v.toFixed(5))).join(', ') + (r.length === 1 ? ',' : '') + ')').join(',\n');
    const labels = knn.isRegression ? y.map(v => num(Number(v))).join(', ') : y.map(pyStr).join(', ');
    const names = featureNames.map(pyStr).join(', ');
    const example = featureNames.map((n, i) => `${n}=${num(knn.min[i])}`).join(', ');
    const predictBody = knn.isRegression
        ? `    return sum(Y[i] for _, i in top) / len(top)`
        : `    votes = {}
    order = []
    for _, i in top:
        lab = Y[i]
        if lab not in votes:
            votes[lab] = 0
            order.append(lab)
        votes[lab] += 1
    best = order[0]
    for lab in order:
        if votes[lab] > votes[best]:
            best = lab
    return best, round(votes[best] * 100 / len(top))`;

    return `# ───────────────────────────────────────────────
# 시나브로 Pico IDE에서 학습한 KNN 모델 (자동 생성 코드)
# 학습 데이터 ${Xn.length}개${sampled ? ` (원본 ${knn.Xn.length}개에서 고르게 추출)` : ''} · 특성 ${featureNames.length}개 · k=${knn.k}
# ${knn.isRegression ? '회귀: 숫자값을 예측합니다' : '분류: ' + targetName + '을(를) 예측합니다'}
# 컴퓨터 없이 피코 혼자서 판단합니다. 그대로 Run 하면 됩니다.
# ───────────────────────────────────────────────
import time

FEATURES = (${names}${featureNames.length === 1 ? ',' : ''})
K = ${knn.k}
MIN = (${knn.min.map(num).join(', ')}${knn.min.length === 1 ? ',' : ''})
MAX = (${knn.max.map(num).join(', ')}${knn.max.length === 1 ? ',' : ''})

# 정규화된 학습 데이터 (0~1)
X = (
${rows}
)
Y = (${labels}${y.length === 1 ? ',' : ''})


def normalize(values):
    out = []
    for i in range(len(values)):
        r = MAX[i] - MIN[i]
        out.append(0 if r == 0 else (values[i] - MIN[i]) / r)
    return out


def predict(values):
    """values: [${featureNames.join(', ')}] 순서의 숫자 목록"""
    q = normalize(values)
    dists = []
    for i in range(len(X)):
        s = 0
        for j in range(len(q)):
            d = q[j] - X[i][j]
            s += d * d
        dists.append((s, i))
    dists.sort(key=lambda t: t[0])
    top = dists[:K]
${predictBody}


# ── 센서값 읽기: 실제 센서에 맞게 이 함수를 고치세요 ──
def read_features():
    # 예) from machine import ADC
    #     return [ADC(26).read_u16(), ADC(27).read_u16()]
    return [${featureNames.map((_, i) => num(knn.min[i])).join(', ')}]   # (예시: ${example})


if __name__ == '__main__':
    while True:
        vals = read_features()
${knn.isRegression
        ? `        print('입력', vals, '→ 예측값', round(predict(vals), 2))`
        : `        label, conf = predict(vals)
        print('입력', vals, '→ 예측', label, '(신뢰도', conf, '%)')`}
        time.sleep(1)
`;
}

// ════════════════════════════════════════════════════════════════════
// 데이터 분석 스튜디오(ml-core.js) 모델 → 피코 단독 실행 MicroPython
// 지원: KNN · 결정 트리 · 로지스틱/선형 회귀 · 나이브 베이즈 · 인공신경망(MLP)
// 브라우저 예측과 같은 계산을 그대로 옮긴다(표준화 → 모델 계산).
// ════════════════════════════════════════════════════════════════════
const f6 = v => { const x = +Number(v).toPrecision(9); return Number.isInteger(x) ? x.toFixed(1) : String(x); };
const tup = a => '(' + a.map(f6).join(', ') + (a.length === 1 ? ',)' : ')');
const mat = (m, ind = '    ') => '(\n' + m.map(r => ind + tup(r)).join(',\n') + (m.length === 1 ? ',' : '') + '\n' + ind.slice(4) + ')';

// 선택: setup(부품 준비 코드) · readBody(read_features 몸통, 4칸 들여쓰기) · onResult(판단 뒤 동작, 8칸 들여쓰기) — 센서값 학습(sensor-train.js)이 채운다
export function exportModelToMicroPython(model, M, { title = '', setup = '', readBody = '', onResult = '', interval = 1 } = {}) {
    if (M.specs.some(s => s.type !== 'num')) throw new Error('피코로 내보내려면 특성(입력)이 모두 숫자 열이어야 합니다. 범주 열을 특성에서 빼 주세요.');
    const names = M.names.map(n => n.replace(/[^0-9A-Za-z_가-힣]/g, '_'));
    const means = names.map((_, j) => M.X.reduce((s, r) => s + r[j], 0) / M.X.length);
    const cls = M.task === 'cls', labels = M.labels || [];
    const L = 'LABELS = (' + labels.map(pyStr).join(', ') + (labels.length === 1 ? ',' : '') + ')\n';
    const SC = s => `MEAN = ${tup(s.mean)}\nSTD = ${tup(s.std)}\n\n\ndef scale(v):\n    return [(v[j] - MEAN[j]) / STD[j] for j in range(len(v))]\n`;
    const SOFT = `\n\ndef softmax(z):\n    m = max(z)\n    e = [math.exp(v - m) for v in z]\n    s = sum(e)\n    return [v / s for v in e]\n`;
    let body = '', kind = '';
    if (model.kind === 'knn') {
        kind = `KNN (k=${model.kEff})`;
        let Xs = model.Xs, y = model.y;
        if (Xs.length > MAX_ROWS) { const st = Xs.length / MAX_ROWS, id = Array.from({ length: MAX_ROWS }, (_, i) => Math.floor(i * st)); Xs = id.map(i => model.Xs[i]); y = id.map(i => model.y[i]); kind += ` · 학습 데이터 ${model.Xs.length}개 중 ${MAX_ROWS}개를 고르게 추출`; }
        body = SC(model.sc) + `K = ${model.kEff}\nX = ${mat(Xs)}\nY = (${y.map(v => cls ? pyStr(v) : f6(v)).join(', ')}${y.length === 1 ? ',' : ''})\n\n\ndef predict(values):
    q = scale(values)
    d = []
    for i in range(len(X)):
        s = 0.0
        for j in range(len(q)):
            s += (q[j] - X[i][j]) ** 2
        d.append((s, i))
    d.sort()
    top = d[:K]
` + (cls ? `    votes = {}
    order = []
    for _, i in top:
        if Y[i] not in votes:
            votes[Y[i]] = 0
            order.append(Y[i])
        votes[Y[i]] += 1
    best = order[0]
    for lab in order:
        if votes[lab] > votes[best]:
            best = lab
    return best, votes[best] / len(top)
` : `    return sum(Y[i] for _, i in top) / len(top), None
`);
    } else if (model.kind === 'tree') {
        kind = `결정 트리 (깊이 ${model.depth()}, 잎 ${model.leaves()}개)`;
        const walk = (n, pad) => n.leaf
            ? `${pad}return ${cls ? pyStr(n.value) + ', ' + f6(n.counts[n.value] / n.n) : f6(n.value) + ', None'}\n`
            : `${pad}if v[${n.f}] <= ${f6(n.t)}:   # ${names[n.f]}\n${walk(n.left, pad + '    ')}${pad}else:\n${walk(n.right, pad + '    ')}`;
        body = `\ndef predict(v):\n${walk(model.root, '    ')}`;
    } else if (model.kind === 'linear') {
        kind = cls ? '로지스틱 회귀' : '선형 회귀';
        body = SC(model.sc) + (cls
            ? `W = ${mat(model.W)}\n${SOFT}\n\ndef predict(values):\n    z = [1.0] + scale(values)\n    p = softmax([sum(w[j] * z[j] for j in range(len(z))) for w in W])\n    k = p.index(max(p))\n    return LABELS[k], p[k]\n`
            : `W = ${tup(model.w)}\n\n\ndef predict(values):\n    z = [1.0] + scale(values)\n    return sum(W[j] * z[j] for j in range(len(z))), None\n`);
    } else if (model.kind === 'nb') {
        kind = '나이브 베이즈';
        body = `PRIOR = ${tup(model.stats.map(s => s.prior))}\nMU = ${mat(model.stats.map(s => s.mean))}\nVAR = ${mat(model.stats.map(s => s.v))}\n${SOFT}\n\ndef predict(v):
    z = []
    for k in range(len(PRIOR)):
        s = math.log(PRIOR[k])
        for j in range(len(v)):
            s -= 0.5 * math.log(2 * math.pi * VAR[k][j]) + (v[j] - MU[k][j]) ** 2 / (2 * VAR[k][j])
        z.append(s)
    p = softmax(z)
    k = p.index(max(p))
    return LABELS[k], p[k]
`;
    } else if (model.kind === 'mlp') {
        kind = `인공신경망 (은닉층 ${model.hidden.join('-')}, ${model.activation})`;
        const layers = model.W.map((w, l) => `    (${mat(w, '        ')}, ${tup(model.b[l])})`).join(',\n');
        body = SC(model.sc) + `LAYERS = (\n${layers},\n)\n${cls ? '' : `Y_MEAN = ${f6(model.ym)}\nY_STD = ${f6(model.ys)}\n`}${SOFT}\n\ndef act(x):\n    return ${model.activation === 'relu' ? 'x if x > 0 else 0.0' : 'math.tanh(x)'}\n\n\ndef predict(values):
    a = scale(values)
    for n in range(len(LAYERS)):
        W, B = LAYERS[n]
        z = [B[i] + sum(W[i][j] * a[j] for j in range(len(a))) for i in range(len(W))]
        a = z if n == len(LAYERS) - 1 else [act(v) for v in z]
` + (cls ? `    p = softmax(a)\n    k = p.index(max(p))\n    return LABELS[k], p[k]\n` : `    return a[0] * Y_STD + Y_MEAN, None\n`);
    } else throw new Error('이 모델은 아직 피코로 내보낼 수 없습니다.');

    return `# ───────────────────────────────────────────────
# 시나브로 데이터 분석 스튜디오에서 학습한 모델 (자동 생성 코드)
# 모델: ${kind}
# ${cls ? `분류: ${M.target} → ${labels.join(' / ')}` : `회귀: ${M.target} 값을 예측`}
# 입력 순서: ${names.join(', ')}
# 컴퓨터 없이 피코 혼자 판단합니다. read_features()를 센서에 맞게 고친 뒤 Run 하세요.
# ───────────────────────────────────────────────
import math
import time
${setup ? setup.trim() + '\n' : ''}
${cls ? L : ''}${body}

# ── 센서값 읽기${readBody ? ' (학습할 때와 같은 순서)' : ': 실제 센서에 맞게 이 함수를 고치세요'} ──
def read_features():
${readBody ? readBody.replace(/\s+$/, '') : `    # 예) from machine import ADC
    #     return [ADC(26).read_u16(), ADC(27).read_u16()]
    return ${'[' + means.map(f6).join(', ') + ']'}   # 지금은 학습 데이터 평균값(예시)`}


if __name__ == '__main__':
    while True:
        vals = read_features()
        result, conf = predict(vals)
${cls ? `        print('입력', vals, '→ 예측', result, '(확률', round(conf * 100), '%)')` : `        print('입력', vals, '→ 예측값', round(result, 3))`}
${onResult ? onResult.replace(/\s+$/, '') + '\n' : ''}        time.sleep(${interval})
`;
}
