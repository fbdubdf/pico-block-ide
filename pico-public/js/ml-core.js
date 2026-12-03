// ml-core.js — 데이터 분석 스튜디오의 계산 엔진 (순수 JS, 외부 라이브러리 없음, node로 단위 테스트)
//  · CSV 읽기, 열 형식 판정, 기술 통계, 이상치(IQR·Z), 결측치 처리
//  · 기계학습: KNN, 결정 트리, 로지스틱/선형 회귀, 나이브 베이즈, 인공신경망(MLP)
//  · 평가: k-겹 교차검증·홀드아웃, 정확도·정밀도·재현율·F1, R²·MAE·RMSE

// ── 난수(재현 가능) ──────────────────────────────────────────────
export function rng(seed = 42) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffleIdx(n, seed = 42) {
    const r = rng(seed), idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx;
}

// ── CSV ─────────────────────────────────────────────────────────
const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '-', '?', '결측']);
export const isMissing = v => v === null || v === undefined || (typeof v === 'number' && !isFinite(v)) || (typeof v === 'string' && MISSING.has(v.trim().toLowerCase()));

// 따옴표·쉼표·세미콜론·탭·BOM을 처리한다.
export function parseCSVText(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += c;
        } else if (c === '"') q = true;
        else if (c === delim) { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const clean = rows.filter(r => r.some(c => c.trim() !== ''));
    if (!clean.length) return { headers: [], rows: [] };
    const headers = clean[0].map((h, i) => h.trim() || `열${i + 1}`);
    const seen = {};
    headers.forEach((h, i) => { if (seen[h]) headers[i] = `${h}_${++seen[h]}`; else seen[h] = 1; });
    const body = clean.slice(1).map(r => headers.map((_, i) => (r[i] ?? '').trim()));
    return { headers, rows: body };
}

// 문자열 표 → 데이터셋 {cols:[{name,type}], rows:[[number|string|null]]}
export function toDataset(headers, rows, name = '데이터') {
    const cols = headers.map((h, i) => {
        let n = 0, num = 0;
        for (const r of rows) { const v = r[i]; if (isMissing(v)) continue; n++; if (isFinite(Number(v)) && String(v).trim() !== '') num++; }
        return { name: h, type: n > 0 && num / n >= 0.9 ? 'num' : 'cat' };
    });
    const data = rows.map(r => cols.map((c, i) => {
        const v = r[i];
        if (isMissing(v)) return null;
        if (c.type === 'num') { const x = Number(v); return isFinite(x) ? x : null; }
        return String(v).trim();
    }));
    return { name, cols, rows: data };
}
export const cloneDS = ds => ({ name: ds.name, cols: ds.cols.map(c => ({ ...c })), rows: ds.rows.map(r => r.slice()) });
export function toCSV(ds) {
    const q = v => { if (v === null || v === undefined) return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [ds.cols.map(c => q(c.name)).join(','), ...ds.rows.map(r => r.map(q).join(','))].join('\n');
}

// ── 통계 ────────────────────────────────────────────────────────
export function quantile(sorted, p) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
export function describe(ds, ci) {
    const vals = ds.rows.map(r => r[ci]);
    const present = vals.filter(v => v !== null);
    const missing = vals.length - present.length;
    if (ds.cols[ci].type !== 'num') {
        const counts = {};
        present.forEach(v => counts[v] = (counts[v] || 0) + 1);
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        return { type: 'cat', n: present.length, missing, unique: top.length, counts: top, mode: top[0]?.[0] ?? null };
    }
    const s = present.slice().sort((a, b) => a - b), n = s.length;
    const mean = n ? s.reduce((a, b) => a + b, 0) / n : NaN;
    const std = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
    const q1 = quantile(s, .25), med = quantile(s, .5), q3 = quantile(s, .75), iqr = q3 - q1;
    return { type: 'num', n, missing, mean, std, min: s[0], q1, median: med, q3, max: s[n - 1], iqr, lo: q1 - 1.5 * iqr, hi: q3 + 1.5 * iqr };
}
// 이상치 행 번호: IQR(1.5배) 또는 Z점수(|z|>기준)
export function outlierRows(ds, ci, { method = 'iqr', z = 3 } = {}) {
    const d = describe(ds, ci);
    if (d.type !== 'num' || d.n < 4) return { rows: [], lo: NaN, hi: NaN };
    let lo, hi;
    if (method === 'roll') {   // 센서가 순간 튀는 값: 앞뒤 이웃(창 7개)의 중앙값에서 MAD 3배 넘게 벗어남
        const v = ds.rows.map(r => r[ci]), rows = [], w = 3;
        for (let i = 0; i < v.length; i++) {
            if (v[i] === null) continue;
            const win = v.slice(Math.max(0, i - w), i + w + 1).filter(x => x !== null).sort((a, b) => a - b);
            if (win.length < 4) continue;
            const m = quantile(win, .5), mad = quantile(win.map(x => Math.abs(x - m)).sort((a, b) => a - b), .5) * 1.4826;
            if (mad > 0 ? Math.abs(v[i] - m) > 3 * mad : v[i] !== m && Math.abs(v[i] - m) > 1e-9 + Math.abs(m) * 0.05) rows.push(i);
        }
        return { rows, lo: NaN, hi: NaN, rolling: true };
    }
    if (method === 'z') { lo = d.mean - z * d.std; hi = d.mean + z * d.std; }
    else if (method === 'mad') {   // 중앙값 ± 3.5×MAD: 이상치에 덜 흔들리는 기준
        const pres = ds.rows.map(r => r[ci]).filter(x => x !== null), med = d.median;
        const mad = quantile(pres.map(x => Math.abs(x - med)).sort((a, b) => a - b), .5) * 1.4826;
        lo = med - 3.5 * mad; hi = med + 3.5 * mad;
    } else { lo = d.lo; hi = d.hi; }
    const rows = [];
    ds.rows.forEach((r, i) => { const v = r[ci]; if (v !== null && (v < lo || v > hi)) rows.push(i); });
    return { rows, lo, hi };
}
export function pearson(ds, a, b) {
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (const r of ds.rows) { const x = r[a], y = r[b]; if (x === null || y === null) continue; n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
    if (n < 3) return NaN;
    const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
    return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : NaN;
}

// ── 결측치·이상치 고치기 (새 데이터셋을 돌려준다) ─────────────────────
export function missingSummary(ds) {
    const perCol = ds.cols.map((_, ci) => ds.rows.reduce((s, r) => s + (r[ci] === null ? 1 : 0), 0));
    const rows = ds.rows.reduce((s, r) => s + (r.some(v => v === null) ? 1 : 0), 0);
    return { perCol, rows, total: perCol.reduce((a, b) => a + b, 0) };
}
export function dropMissingRows(ds, cols = null) {
    const out = cloneDS(ds), idx = cols ?? ds.cols.map((_, i) => i);
    out.rows = out.rows.filter(r => idx.every(i => r[i] !== null));
    return out;
}
export function fillMissing(ds, ci, method, value) {
    const out = cloneDS(ds), d = describe(ds, ci);
    let fill;
    if (method === 'mean') fill = d.type === 'num' ? +d.mean.toFixed(6) : d.mode;
    else if (method === 'median') fill = d.type === 'num' ? d.median : d.mode;
    else if (method === 'mode') {
        if (d.type === 'cat') fill = d.mode;
        else { const c = {}; ds.rows.forEach(r => { if (r[ci] !== null) c[r[ci]] = (c[r[ci]] || 0) + 1; }); fill = Number(Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]); }
    } else if (method === 'ffill' || method === 'bfill') {   // 앞(또는 뒤)의 가장 가까운 값으로
        const order = method === 'ffill' ? out.rows : out.rows.slice().reverse(); let last = null;
        order.forEach(r => { if (r[ci] === null) { if (last !== null) r[ci] = last; } else last = r[ci]; });
        return out;
    } else if (method === 'interp' && d.type === 'num') {
        // 앞뒤 값 사이를 직선으로 잇는다(센서 시계열용). 끝부분은 가장 가까운 값.
        const v = out.rows.map(r => r[ci]);
        for (let i = 0; i < v.length; i++) if (v[i] === null) {
            let a = i - 1; while (a >= 0 && v[a] === null) a--;
            let b = i + 1; while (b < v.length && out.rows[b][ci] === null) b++;
            const va = a >= 0 ? v[a] : null, vb = b < v.length ? out.rows[b][ci] : null;
            v[i] = va === null ? vb : vb === null ? va : +(va + (vb - va) * (i - a) / (b - a)).toFixed(6);
        }
        out.rows.forEach((r, i) => r[ci] = v[i]);
        return out;
    } else fill = d.type === 'num' ? Number(value) : String(value);
    if (fill === null || fill === undefined || (typeof fill === 'number' && !isFinite(fill))) return out;
    out.rows.forEach(r => { if (r[ci] === null) r[ci] = fill; });
    return out;
}
export function fixOutliers(ds, ci, action, opts) {
    const { rows, lo, hi } = outlierRows(ds, ci, opts), set = new Set(rows), out = cloneDS(ds);
    if (action === 'remove') out.rows = out.rows.filter((_, i) => !set.has(i));
    else if (action === 'clip' && opts?.method === 'roll') { const v = ds.rows.map(r => r[ci]); out.rows.forEach((r, i) => { if (set.has(i)) { const win = v.slice(Math.max(0, i - 3), i + 4).filter((x, k) => x !== null && Math.max(0, i - 3) + k !== i).sort((a, b) => a - b); if (win.length) r[ci] = +quantile(win, .5).toFixed(6); } }); }
    else if (action === 'clip') out.rows.forEach(r => { if (r[ci] !== null) r[ci] = Math.min(hi, Math.max(lo, r[ci])); });
    else if (action === 'missing') out.rows.forEach((r, i) => { if (set.has(i)) r[ci] = null; });
    return out;
}

// ── 학습용 행렬 ─────────────────────────────────────────────────
// 범주형 특성은 원-핫으로 바꾼다. 결측이 있는 행은 뺀다(몇 개 뺐는지 알려 준다).
export function buildMatrix(ds, featureIdx, targetIdx, { task } = {}) {
    const tcol = ds.cols[targetIdx];
    task = task || (tcol.type === 'num' ? 'reg' : 'cls');
    const used = ds.rows.filter(r => r[targetIdx] !== null && featureIdx.every(i => r[i] !== null));
    const specs = featureIdx.map(i => ds.cols[i].type === 'num'
        ? { idx: i, name: ds.cols[i].name, type: 'num' }
        : { idx: i, name: ds.cols[i].name, type: 'cat', cats: [...new Set(used.map(r => r[i]))].sort() });
    const names = specs.flatMap(s => s.type === 'num' ? [s.name] : s.cats.map(c => `${s.name}=${c}`));
    const encode = vals => specs.flatMap((s, k) => s.type === 'num' ? [Number(vals[k])] : s.cats.map(c => (String(vals[k]) === String(c) ? 1 : 0)));
    const X = used.map(r => encode(specs.map(s => r[s.idx])));
    const y = used.map(r => task === 'cls' ? String(r[targetIdx]) : Number(r[targetIdx]));
    const labels = task === 'cls' ? [...new Set(y)].sort() : null;
    return { X, y, task, labels, names, specs, encode, dropped: ds.rows.length - used.length, target: tcol.name };
}

// ── 표준화 ──────────────────────────────────────────────────────
export function scaler(X) {
    const d = X[0]?.length || 0, mean = Array(d).fill(0), std = Array(d).fill(0);
    X.forEach(r => r.forEach((v, j) => mean[j] += v / X.length));
    X.forEach(r => r.forEach((v, j) => std[j] += (v - mean[j]) ** 2 / X.length));
    for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
    return { mean, std, t: r => r.map((v, j) => (v - mean[j]) / std[j]) };
}
const argmax = a => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
const softmax = z => { const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); };

// ── 모델 ────────────────────────────────────────────────────────
// 모든 모델: fit(X, y, task, labels) → this, predict(row) → 라벨|숫자, proba(row) → {라벨: 확률}(분류)
export class KNN {
    constructor({ k = 5 } = {}) { this.k = k; this.kind = 'knn'; }
    fit(X, y, task, labels) { this.sc = scaler(X); this.Xs = X.map(this.sc.t); this.y = y; this.task = task; this.labels = labels; this.kEff = Math.max(1, Math.min(this.k, X.length)); return this; }
    _top(row) {
        const q = this.sc.t(row);
        return this.Xs.map((x, i) => { let s = 0; for (let j = 0; j < q.length; j++) s += (q[j] - x[j]) ** 2; return [s, i]; })
            .sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, this.kEff);
    }
    proba(row) { const p = Object.fromEntries(this.labels.map(l => [l, 0])); for (const [, i] of this._top(row)) p[this.y[i]] += 1 / this.kEff; return p; }
    predict(row) {
        const top = this._top(row);
        if (this.task === 'reg') return top.reduce((s, [, i]) => s + this.y[i], 0) / top.length;
        const v = {}; top.forEach(([, i], r) => { v[this.y[i]] = v[this.y[i]] || [0, r]; v[this.y[i]][0]++; });
        return Object.entries(v).sort((a, b) => b[1][0] - a[1][0] || a[1][1] - b[1][1])[0][0];   // 동률이면 더 가까운 쪽
    }
}

export class DecisionTree {
    constructor({ maxDepth = 4, minLeaf = 2 } = {}) { this.maxDepth = maxDepth; this.minLeaf = minLeaf; this.kind = 'tree'; }
    fit(X, y, task, labels) { this.task = task; this.labels = labels; this.d = X[0]?.length || 0; this.root = this._grow(X.map((_, i) => i), X, y, 0); return this; }
    _leaf(idx, y) {
        if (this.task === 'reg') return { leaf: true, n: idx.length, value: idx.reduce((s, i) => s + y[i], 0) / idx.length };
        const c = Object.fromEntries(this.labels.map(l => [l, 0])); idx.forEach(i => c[y[i]]++);
        const best = this.labels.reduce((b, l) => (c[l] > c[b] ? l : b), this.labels[0]);
        return { leaf: true, n: idx.length, value: best, counts: c };
    }
    _imp(idx, y) {
        if (!idx.length) return 0;
        if (this.task === 'reg') { const m = idx.reduce((s, i) => s + y[i], 0) / idx.length; return idx.reduce((s, i) => s + (y[i] - m) ** 2, 0) / idx.length; }
        const c = {}; idx.forEach(i => c[y[i]] = (c[y[i]] || 0) + 1);
        return 1 - Object.values(c).reduce((s, v) => s + (v / idx.length) ** 2, 0);
    }
    _grow(idx, X, y, depth) {
        const base = this._imp(idx, y);
        if (depth >= this.maxDepth || idx.length < 2 * this.minLeaf || base < 1e-12) return this._leaf(idx, y);
        let best = null;
        for (let f = 0; f < this.d; f++) {
            const vals = [...new Set(idx.map(i => X[i][f]))].sort((a, b) => a - b);
            if (vals.length < 2) continue;
            const step = Math.max(1, Math.floor((vals.length - 1) / 32));          // 후보 기준값 최대 32개
            for (let k = 0; k < vals.length - 1; k += step) {
                const t = (vals[k] + vals[k + 1]) / 2;
                const L = idx.filter(i => X[i][f] <= t), R = idx.filter(i => X[i][f] > t);
                if (L.length < this.minLeaf || R.length < this.minLeaf) continue;
                const g = base - (L.length * this._imp(L, y) + R.length * this._imp(R, y)) / idx.length;
                if (!best || g > best.g + 1e-12) best = { g, f, t, L, R };
            }
        }
        if (!best || best.g <= 1e-12) return this._leaf(idx, y);
        return { leaf: false, f: best.f, t: best.t, n: idx.length, left: this._grow(best.L, X, y, depth + 1), right: this._grow(best.R, X, y, depth + 1) };
    }
    _walk(row) { let n = this.root; while (!n.leaf) n = row[n.f] <= n.t ? n.left : n.right; return n; }
    predict(row) { return this._walk(row).value; }
    proba(row) { const n = this._walk(row); return Object.fromEntries(this.labels.map(l => [l, n.counts[l] / n.n])); }
    rules(names, node = this.root, pad = '') {
        if (node.leaf) return `${pad}→ ${this.task === 'reg' ? (+node.value.toFixed(3)) : node.value} (${node.n}개)\n`;
        const t = +node.t.toFixed(3);
        return `${pad}${names[node.f]} ≤ ${t}\n` + this.rules(names, node.left, pad + '│  ') + `${pad}${names[node.f]} > ${t}\n` + this.rules(names, node.right, pad + '│  ');
    }
    depth(node = this.root) { return node.leaf ? 0 : 1 + Math.max(this.depth(node.left), this.depth(node.right)); }
    leaves(node = this.root) { return node.leaf ? 1 : this.leaves(node.left) + this.leaves(node.right); }
}

// 로지스틱 회귀(분류, 소프트맥스) / 선형 회귀(회귀, 릿지 정규방정식)
export class Linear {
    constructor({ l2 = 1e-3, epochs = 400, lr = 0.3 } = {}) { Object.assign(this, { l2, epochs, lr }); this.kind = 'linear'; }
    fit(X, y, task, labels) {
        this.task = task; this.labels = labels; this.sc = scaler(X);
        const Z = X.map(r => [1, ...this.sc.t(r)]), d = Z[0].length;
        if (task === 'reg') {
            const A = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => Z.reduce((s, z) => s + z[i] * z[j], 0) + (i === j && i > 0 ? this.l2 * Z.length : 0)));
            const b = Array.from({ length: d }, (_, i) => Z.reduce((s, z, k) => s + z[i] * y[k], 0));
            this.w = solve(A, b);
            return this;
        }
        const K = labels.length, Y = y.map(v => labels.indexOf(v));
        this.W = Array.from({ length: K }, () => Array(d).fill(0));
        for (let e = 0; e < this.epochs; e++) {
            const G = Array.from({ length: K }, () => Array(d).fill(0));
            Z.forEach((z, n) => {
                const p = softmax(this.W.map(w => w.reduce((s, v, j) => s + v * z[j], 0)));
                p.forEach((pk, k) => { const g = pk - (Y[n] === k ? 1 : 0); for (let j = 0; j < d; j++) G[k][j] += g * z[j] / Z.length; });
            });
            for (let k = 0; k < K; k++) for (let j = 0; j < d; j++) this.W[k][j] -= this.lr * (G[k][j] + (j ? this.l2 * this.W[k][j] : 0));
        }
        return this;
    }
    _z(row) { return [1, ...this.sc.t(row)]; }
    proba(row) { const z = this._z(row); const p = softmax(this.W.map(w => w.reduce((s, v, j) => s + v * z[j], 0))); return Object.fromEntries(this.labels.map((l, k) => [l, p[k]])); }
    predict(row) {
        const z = this._z(row);
        if (this.task === 'reg') return this.w.reduce((s, v, j) => s + v * z[j], 0);
        const p = this.proba(row); return this.labels[argmax(this.labels.map(l => p[l]))];
    }
    // 원래 단위 계수(회귀): y = b0 + Σ bj xj
    coefficients(names) {
        if (this.task !== 'reg') return null;
        const b = this.w.slice(1).map((v, j) => v / this.sc.std[j]);
        const b0 = this.w[0] - b.reduce((s, v, j) => s + v * this.sc.mean[j], 0);
        return { intercept: b0, terms: names.map((n, j) => [n, b[j]]) };
    }
}
function solve(A, b) {            // 가우스 소거(부분 피벗)
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
        let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]];
        if (Math.abs(M[c][c]) < 1e-12) continue;
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => (Math.abs(r[i]) < 1e-12 ? 0 : r[n] / r[i]));
}

export class NaiveBayes {
    constructor() { this.kind = 'nb'; }
    fit(X, y, task, labels) {
        if (task !== 'cls') throw new Error('나이브 베이즈는 분류(범주 목표)에만 쓸 수 있습니다.');
        this.task = task; this.labels = labels; const d = X[0].length;
        const allVar = Array.from({ length: d }, (_, j) => { const m = X.reduce((s, r) => s + r[j], 0) / X.length; return X.reduce((s, r) => s + (r[j] - m) ** 2, 0) / X.length; });
        const eps = 1e-9 * Math.max(1e-9, ...allVar);
        this.stats = labels.map(l => {
            const R = X.filter((_, i) => y[i] === l), n = R.length;
            const mean = Array.from({ length: d }, (_, j) => R.reduce((s, r) => s + r[j], 0) / n);
            const v = Array.from({ length: d }, (_, j) => R.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / n + eps);
            return { prior: n / X.length, mean, v };
        });
        return this;
    }
    _log(row) { return this.stats.map(s => Math.log(s.prior) + row.reduce((a, x, j) => a - 0.5 * Math.log(2 * Math.PI * s.v[j]) - (x - s.mean[j]) ** 2 / (2 * s.v[j]), 0)); }
    proba(row) { const p = softmax(this._log(row)); return Object.fromEntries(this.labels.map((l, k) => [l, p[k]])); }
    predict(row) { return this.labels[argmax(this._log(row))]; }
}

// 인공신경망(다층 퍼셉트론): 은닉층 ReLU/tanh, 출력 소프트맥스(분류)·선형(회귀), Adam, 미니배치
export class MLP {
    constructor({ hidden = [8], epochs = 200, lr = 0.01, activation = 'relu', batch = 16, seed = 7, l2 = 1e-4 } = {}) {
        Object.assign(this, { hidden, epochs, lr, activation, batch, seed, l2 }); this.kind = 'mlp';
    }
    fit(X, y, task, labels, onEpoch) {
        this.task = task; this.labels = labels; this.sc = scaler(X);
        const Xs = X.map(this.sc.t), out = task === 'cls' ? labels.length : 1;
        if (task === 'reg') { const m = y.reduce((a, b) => a + b, 0) / y.length; const s = Math.sqrt(y.reduce((a, b) => a + (b - m) ** 2, 0) / y.length) || 1; this.ym = m; this.ys = s; }
        const T = y.map(v => task === 'cls' ? labels.map(l => (l === v ? 1 : 0)) : [(v - this.ym) / this.ys]);
        const sizes = [Xs[0].length, ...this.hidden, out], r = rng(this.seed);
        const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
        this.W = []; this.b = [];
        for (let l = 0; l < sizes.length - 1; l++) {
            const sd = Math.sqrt((this.activation === 'relu' ? 2 : 1) / sizes[l]);
            this.W.push(Array.from({ length: sizes[l + 1] }, () => Array.from({ length: sizes[l] }, () => gauss() * sd)));
            this.b.push(Array(sizes[l + 1]).fill(0));
        }
        const mW = this.W.map(L => L.map(rw => rw.map(() => 0))), vW = this.W.map(L => L.map(rw => rw.map(() => 0)));
        const mb = this.b.map(L => L.map(() => 0)), vb = this.b.map(L => L.map(() => 0));
        const b1 = 0.9, b2 = 0.999; let step = 0;
        this.loss = [];
        for (let e = 0; e < this.epochs; e++) {
            const order = shuffleIdx(Xs.length, this.seed + e); let total = 0;
            for (let s = 0; s < order.length; s += this.batch) {
                const B = order.slice(s, s + this.batch);
                const gW = this.W.map(L => L.map(rw => rw.map(() => 0))), gb = this.b.map(L => L.map(() => 0));
                for (const n of B) {
                    const acts = this._forward(Xs[n]), o = acts[acts.length - 1];
                    let delta = o.map((v, k) => v - T[n][k]);           // 소프트맥스+교차엔트로피, 선형+MSE 둘 다 (o - t)
                    total += task === 'cls' ? -Math.log(Math.max(1e-12, o[T[n].indexOf(1)])) : 0.5 * delta[0] ** 2;
                    for (let l = this.W.length - 1; l >= 0; l--) {
                        const a = acts[l];
                        for (let i = 0; i < delta.length; i++) { gb[l][i] += delta[i]; for (let j = 0; j < a.length; j++) gW[l][i][j] += delta[i] * a[j]; }
                        if (l > 0) {
                            const prev = Array(a.length).fill(0);
                            for (let j = 0; j < a.length; j++) { let s2 = 0; for (let i = 0; i < delta.length; i++) s2 += this.W[l][i][j] * delta[i]; prev[j] = s2 * (this.activation === 'relu' ? (a[j] > 0 ? 1 : 0) : 1 - a[j] * a[j]); }
                            delta = prev;
                        }
                    }
                }
                step++;
                for (let l = 0; l < this.W.length; l++) for (let i = 0; i < this.W[l].length; i++) {
                    const gbi = gb[l][i] / B.length;
                    mb[l][i] = b1 * mb[l][i] + (1 - b1) * gbi; vb[l][i] = b2 * vb[l][i] + (1 - b2) * gbi * gbi;
                    this.b[l][i] -= this.lr * (mb[l][i] / (1 - b1 ** step)) / (Math.sqrt(vb[l][i] / (1 - b2 ** step)) + 1e-8);
                    for (let j = 0; j < this.W[l][i].length; j++) {
                        const g = gW[l][i][j] / B.length + this.l2 * this.W[l][i][j];
                        mW[l][i][j] = b1 * mW[l][i][j] + (1 - b1) * g; vW[l][i][j] = b2 * vW[l][i][j] + (1 - b2) * g * g;
                        this.W[l][i][j] -= this.lr * (mW[l][i][j] / (1 - b1 ** step)) / (Math.sqrt(vW[l][i][j] / (1 - b2 ** step)) + 1e-8);
                    }
                }
            }
            this.loss.push(total / Xs.length);
            onEpoch?.(e, this.loss[e]);
        }
        return this;
    }
    _forward(x) {
        const acts = [x];
        for (let l = 0; l < this.W.length; l++) {
            const a = acts[l], z = this.W[l].map((w, i) => w.reduce((s, v, j) => s + v * a[j], this.b[l][i]));
            const last = l === this.W.length - 1;
            acts.push(last ? (this.task === 'cls' ? softmax(z) : z) : z.map(v => (this.activation === 'relu' ? Math.max(0, v) : Math.tanh(v))));
        }
        return acts;
    }
    proba(row) { const o = this._forward(this.sc.t(row)).pop(); return Object.fromEntries(this.labels.map((l, k) => [l, o[k]])); }
    predict(row) { const o = this._forward(this.sc.t(row)).pop(); return this.task === 'cls' ? this.labels[argmax(o)] : o[0] * this.ys + this.ym; }
}

export const ALGORITHMS = {
    knn: { name: 'KNN (가까운 이웃)', make: p => new KNN(p), params: { k: 5 }, tasks: ['cls', 'reg'] },
    tree: { name: '결정 트리', make: p => new DecisionTree(p), params: { maxDepth: 4, minLeaf: 2 }, tasks: ['cls', 'reg'] },
    linear: { name: '로지스틱/선형 회귀', make: p => new Linear(p), params: { l2: 0.001 }, tasks: ['cls', 'reg'] },
    nb: { name: '나이브 베이즈', make: () => new NaiveBayes(), params: {}, tasks: ['cls'] },
    mlp: { name: '인공신경망(MLP)', make: p => new MLP(p), params: { hidden: [8], epochs: 150, lr: 0.01, activation: 'relu' }, tasks: ['cls', 'reg'] },
};

// ── 평가 ────────────────────────────────────────────────────────
// 클래스별로 번갈아 접기를 배정해(층화) 작은 데이터에서도 접기마다 라벨이 고르게 들어가게 한다.
export function folds(y, task, k, seed = 42) {
    const idx = shuffleIdx(y.length, seed), f = Array(y.length);
    if (task === 'cls') { const by = {}; idx.forEach(i => (by[y[i]] = by[y[i]] || []).push(i)); let c = 0; Object.keys(by).sort().forEach(l => by[l].forEach(i => f[i] = c++ % k)); }
    else idx.forEach((i, n) => f[i] = n % k);
    return f;
}
export function evaluate(make, M, { method = 'cv', k = 5, testRatio = 0.3, seed = 42 } = {}) {
    const { X, y, task, labels } = M, n = y.length;
    if (n < 4) throw new Error('평가하려면 4행 이상이 필요합니다.');
    const pred = Array(n).fill(null), isTest = Array(n).fill(false);
    if (method === 'cv') {
        const kk = Math.max(2, Math.min(k, task === 'cls' ? Math.min(n, ...labels.map(l => y.filter(v => v === l).length).filter(c => c > 0).map(c => Math.max(2, c))) : n));
        const f = folds(y, task, kk, seed);
        for (let fold = 0; fold < kk; fold++) {
            const tr = [], te = []; f.forEach((v, i) => (v === fold ? te : tr).push(i));
            if (!te.length || !tr.length) continue;
            const m = make().fit(tr.map(i => X[i]), tr.map(i => y[i]), task, labels);
            te.forEach(i => { pred[i] = m.predict(X[i]); isTest[i] = true; });
        }
    } else {
        const f = folds(y, task, Math.round(1 / testRatio), seed);
        const tr = [], te = []; f.forEach((v, i) => (v === 0 ? te : tr).push(i));
        const m = make().fit(tr.map(i => X[i]), tr.map(i => y[i]), task, labels);
        te.forEach(i => { pred[i] = m.predict(X[i]); isTest[i] = true; });
    }
    const idx = pred.map((_, i) => i).filter(i => isTest[i]);
    return { idx, actual: idx.map(i => y[i]), pred: idx.map(i => pred[i]), metrics: metrics(idx.map(i => y[i]), idx.map(i => pred[i]), task, labels) };
}
export function metrics(actual, pred, task, labels) {
    const n = actual.length;
    if (task === 'reg') {
        const m = actual.reduce((a, b) => a + b, 0) / n;
        const ssr = actual.reduce((s, v, i) => s + (v - pred[i]) ** 2, 0), sst = actual.reduce((s, v) => s + (v - m) ** 2, 0);
        return { r2: sst ? 1 - ssr / sst : 0, mae: actual.reduce((s, v, i) => s + Math.abs(v - pred[i]), 0) / n, rmse: Math.sqrt(ssr / n), n };
    }
    const cm = labels.map(a => labels.map(p => actual.filter((v, i) => v === a && pred[i] === p).length));
    const per = labels.map((l, i) => {
        const tp = cm[i][i], fp = labels.reduce((s, _, r) => s + (r !== i ? cm[r][i] : 0), 0), fn = cm[i].reduce((s, v, c) => s + (c !== i ? v : 0), 0);
        const p = tp + fp ? tp / (tp + fp) : 0, r = tp + fn ? tp / (tp + fn) : 0;
        return { label: l, precision: p, recall: r, f1: p + r ? 2 * p * r / (p + r) : 0, support: tp + fn };
    });
    const avg = key => per.reduce((s, x) => s + x[key], 0) / per.length;
    return { accuracy: labels.reduce((s, _, i) => s + cm[i][i], 0) / n, precision: avg('precision'), recall: avg('recall'), f1: avg('f1'), cm, per, n };
}

// ── 2026-10-28 추가: 노이즈 줄이기 · 행 고르기 · 정규화 ─────────────────
// 이동 평균/이동 중앙값: 창 크기 win(홀수 권장). replace=false면 '열이름_평균5' 같은 새 열을 붙인다.
export function smoothCol(ds, ci, win = 5, kind = 'mean', replace = false) {
    if (ds.cols[ci].type !== 'num') throw new Error('숫자 열만 부드럽게 할 수 있습니다.');
    win = Math.max(2, Math.min(101, Math.round(win)));
    const v = ds.rows.map(r => r[ci]), half = Math.floor(win / 2), outv = v.map((_, i) => {
        const w = v.slice(Math.max(0, i - half), Math.min(v.length, i - half + win)).filter(x => x !== null);
        if (!w.length) return null;
        if (kind === 'median') { const s = w.slice().sort((a, b) => a - b); return +quantile(s, .5).toFixed(6); }
        return +(w.reduce((a, b) => a + b, 0) / w.length).toFixed(6);
    });
    const out = cloneDS(ds);
    if (replace) { out.rows.forEach((r, i) => { r[ci] = outv[i]; }); return out; }
    const name = `${ds.cols[ci].name}_${kind === 'median' ? '중앙' : '평균'}${win}`;
    out.cols.push({ name, type: 'num' }); out.rows.forEach((r, i) => r.push(outv[i]));
    return out;
}
// 조건에 맞는 행만 남긴다: op = gt|lt|ge|le|eq|ne|between|skip(처음 a행 빼기)
export function filterRows(ds, ci, op, a, b) {
    const out = cloneDS(ds);
    if (op === 'skip') { const n = Math.max(0, Math.floor(Number(a) || 0)); out.rows = out.rows.slice(n); return out; }
    const num = ds.cols[ci].type === 'num', A = num ? Number(a) : String(a), B = num ? Number(b) : String(b);
    if (num && (!isFinite(A) || (op === 'between' && !isFinite(B)))) throw new Error('비교할 값을 숫자로 넣으세요.');
    const test = v => v !== null && (op === 'gt' ? v > A : op === 'lt' ? v < A : op === 'ge' ? v >= A : op === 'le' ? v <= A : op === 'eq' ? String(v) === String(A) : op === 'ne' ? String(v) !== String(A) : op === 'between' ? v >= Math.min(A, B) && v <= Math.max(A, B) : true);
    out.rows = out.rows.filter(r => test(r[ci]));
    return out;
}
// 정규화: minmax(0~1) 또는 z(평균 0, 표준편차 1). replace=false면 '열이름_정규' 새 열
export function scaleCols(ds, cis, kind = 'minmax', replace = false) {
    let out = cloneDS(ds);
    for (const ci of cis) {
        const d = describe(ds, ci); if (d.type !== 'num') continue;
        const f = kind === 'z' ? v => d.std ? (v - d.mean) / d.std : 0 : v => (d.max - d.min) ? (v - d.min) / (d.max - d.min) : 0;
        const col = out.rows.map(r => r[ci] === null ? null : +f(r[ci]).toFixed(6));
        if (replace) out.rows.forEach((r, i) => { r[ci] = col[i]; });
        else { out.cols.push({ name: `${ds.cols[ci].name}_${kind === 'z' ? '표준' : '정규'}`, type: 'num' }); out.rows.forEach((r, i) => r.push(col[i])); }
    }
    return out;
}
