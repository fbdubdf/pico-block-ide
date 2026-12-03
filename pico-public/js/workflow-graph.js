// Small, typed DAG for the browser's data-analysis workspace.
// A connection carries data or a trained model; it is not decorative navigation.
export const WIDGETS = {
    data: { name: '데이터', en: 'File', group: 'data', output: 'data' },
    table: { name: '표·통계', en: 'Data Table', group: 'data', input: 'data', output: 'data' },
    missing: { name: '결측치', en: 'Impute', group: 'data', input: 'data', output: 'data' },
    outlier: { name: '이상치', en: 'Outliers', group: 'data', input: 'data', output: 'data' },
    smooth: { name: '노이즈 줄이기', en: 'Smooth', group: 'data', input: 'data', output: 'data' },
    filter: { name: '행 고르기', en: 'Select Rows', group: 'data', input: 'data', output: 'data' },
    scale: { name: '정규화', en: 'Normalize', group: 'data', input: 'data', output: 'data' },
    scatter: { name: '산점도', en: 'Scatter Plot', group: 'visual', input: 'data' },
    box: { name: '박스플롯', en: 'Box Plot', group: 'visual', input: 'data' },
    hist: { name: '분포', en: 'Distributions', group: 'visual', input: 'data' },
    line: { name: '꺾은선(시간 흐름)', en: 'Line Plot', group: 'visual', input: 'data' },
    bar: { name: '막대(그룹 비교)', en: 'Bar Plot', group: 'visual', input: 'data' },
    heatmap: { name: '상관 히트맵', en: 'Correlations', group: 'visual', input: 'data' },
    missmap: { name: '결측 지도', en: 'Missing Map', group: 'visual', input: 'data' },
    model: { name: '모델 학습', en: 'Learner', group: 'model', input: 'data', output: 'model' },
    eval: { name: '평가·비교', en: 'Test & Score', group: 'eval', input: 'model' },
    predict: { name: '예측', en: 'Predictions', group: 'eval', input: 'model' },
    pico: { name: '피코로', en: 'Pico Export', group: 'export', input: 'model' },
    poster: { name: '포스터로', en: 'Report', group: 'export', input: 'data' },
};
export const GROUPS = [
    ['data', '데이터', '#e8b754'], ['visual', '시각화', '#92b8e0'],
    ['model', '모델', '#dfaa83'], ['eval', '평가', '#aecb97'], ['export', '활용', '#c7b2dc'],
];
let sequence = 0;
export function addNode(graph, type, x = 80, y = 180, algo) {
    if (!WIDGETS[type]) throw new Error('지원하지 않는 위젯입니다.');
    if (graph.nodes.length >= 30) throw new Error('한 작업 공간에는 위젯을 30개까지 둘 수 있어요.');
    const node = { id: `w${++sequence}`, type, x, y, ...(algo ? { algo } : {}) };
    graph.nodes.push(node); return node;
}
export const incoming = (graph, id) => graph.edges.find(e => e.to === id);
export function descendants(graph, id, seen = new Set()) {
    for (const e of graph.edges.filter(e => e.from === id)) if (!seen.has(e.to)) {
        seen.add(e.to); descendants(graph, e.to, seen);
    }
    return seen;
}
export function connectionProblem(graph, from, to) {
    const a = graph.nodes.find(n => n.id === from), b = graph.nodes.find(n => n.id === to);
    if (!a || !b) return '연결할 위젯을 찾을 수 없어요.';
    if (from === to) return '자기 자신에게 연결할 수 없어요.';
    const out = WIDGETS[a.type].output, input = WIDGETS[b.type].input;
    if (!out || !input || out !== input) return input === 'model'
        ? '학습한 모델을 받는 위젯이에요. 모델 위젯의 오른쪽 점과 연결하세요.'
        : '데이터를 받는 위젯이에요. 데이터가 나오는 오른쪽 점과 연결하세요.';
    if (descendants(graph, to).has(from)) return '데이터가 되돌아가는 순환 연결은 만들 수 없어요.';
    return '';
}
export function connect(graph, from, to) {
    const problem = connectionProblem(graph, from, to);
    if (problem) throw new Error(problem);
    if (graph.edges.some(e => e.from === from && e.to === to)) return false;
    // Each widget has one typed input. Reconnecting replaces that input explicitly.
    graph.edges = graph.edges.filter(e => e.to !== to);
    graph.edges.push({ from, to }); return true;
}
export function disconnect(graph, to) {
    graph.edges = graph.edges.filter(e => e.to !== to);
}
export function removeNode(graph, id) {
    graph.nodes = graph.nodes.filter(n => n.id !== id);
    graph.edges = graph.edges.filter(e => e.from !== id && e.to !== id);
}
export function createGraph(template = 'explore') {
    const graph = { nodes: [], edges: [] };
    const data = addNode(graph, 'data', 60, 170);
    if (template === 'blank') return graph;
    if (template === 'clean') {
        const missing = addNode(graph, 'missing', 270, 210);
        const outlier = addNode(graph, 'outlier', 470, 210);
        const scatter = addNode(graph, 'scatter', 680, 80);
        const model = addNode(graph, 'model', 680, 330, 'tree');
        const score = addNode(graph, 'eval', 880, 330);
        connect(graph, data.id, missing.id); connect(graph, missing.id, outlier.id);
        connect(graph, outlier.id, scatter.id); connect(graph, outlier.id, model.id); connect(graph, model.id, score.id);
    } else {
        const table = addNode(graph, 'table', 245, 50);
        const scatter = addNode(graph, 'scatter', 245, 275);
        const model = addNode(graph, 'model', 430, 170, 'tree');
        const score = addNode(graph, 'eval', 620, 170);
        [table, scatter, model].forEach(n => connect(graph, data.id, n.id)); connect(graph, model.id, score.id);
    }
    return graph;
}
