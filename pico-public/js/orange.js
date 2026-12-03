// orange.js — 오렌지(Orange)처럼 위젯을 따라가며 하는 데이터 분석 스튜디오
//  데이터 → 표·통계 / 결측치 / 이상치 → 산점도 / 박스플롯 / 분포 → 모델 학습 → 평가·비교 / 예측 / 피코로
//  계산은 ml-core.js, 피코 코드는 model-export.js. 학생 데이터는 브라우저 밖으로 나가지 않는다.
import { WIDGETS, createGraph, addNode, connect, disconnect, removeNode, incoming, connectionProblem } from './workflow-graph.js?v=sinabro52';
import { WorkflowState } from './workflow-state.js?v=sinabro52';
import { mountWorkflow } from './workflow-canvas.js?v=sinabro52';
import * as ML from './ml-core.js?v=sinabro52';
import { exportModelToMicroPython } from './model-export.js?v=sinabro52';
import { getSensorLog, buildCSV } from './serial.js?v=sinabro52';
import { setCode } from './editor.js?v=sinabro52';
import { composeDocument, isReady, openLogin } from './school.js?v=sinabro52';

const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 3) => (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) ? '–' : typeof v === 'number' ? String(+v.toFixed(d)) : esc(v);
const pct = v => (v * 100).toFixed(1) + '%';
const PALETTE = ['#D95F00', '#1A4D8C', '#1E6B3A', '#A32E70', '#5B4394', '#B8860B', '#00838F', '#6D4C41'];
const isTimeCol = h => /^(time(_s|stamp)?|t|시간|시각|date|일시|no|번호|index|idx)$/i.test(String(h).trim());

// ── 예시 데이터 ─────────────────────────────────────────────────
function sample(n, gen, header, seed = 7) { const r = ML.rng(seed); const rows = []; for (let i = 0; i < n; i++) rows.push(gen(r, i).join(',')); return header + '\n' + rows.join('\n'); }
export const SAMPLES = {
    comfort: { label: '🌡️ 온도·습도 → 쾌적함', csv: () => sample(80, r => { const t = +(16 + r() * 18).toFixed(1), h = Math.round(25 + r() * 60); return [t, h, t > 28 || (t > 26 && h > 70) ? '덥다' : t < 19 ? '춥다' : '쾌적']; }, 'temp,humidity,label') },
    plant: { label: '🌱 토양 수분·빛 → 물 주기', csv: () => sample(60, r => { const m = Math.round(8000 + r() * 50000), l = Math.round(r() * 1000); return [m, l, m < 25000 ? '물주기' : '그대로']; }, 'moisture,light,action') },
    light: { label: '💡 빛 센서 → 밝기(회귀)', csv: () => sample(50, r => { const raw = Math.round(2000 + r() * 60000); return [raw, Math.round(raw / 65535 * 1000 + (r() - 0.5) * 40)]; }, 'adc_raw,lux') },
    noisy: { label: '🧪 실습: 결측·이상치 섞인 센서 기록', csv: () => sample(90, (r, i) => {
        let t = +(18 + 8 * Math.sin(i / 9) + (r() - .5) * 2).toFixed(1), h = Math.round(55 - (t - 22) * 2 + (r() - .5) * 8), l = Math.round(300 + 400 * Math.max(0, Math.sin(i / 14)) + r() * 50);
        const label = t > 25 ? '덥다' : t < 16 ? '춥다' : '쾌적';
        if (i % 17 === 5) t = ''; if (i % 13 === 7) h = ''; if (i % 23 === 11) l = 'NA';
        if (i === 30) t = 85.0; if (i === 61) h = 240; if (i === 75) l = 9000;                         // 센서 튐(이상치)
        return [i, t, h, l, label]; }, 'time_s,temp,humidity,light,label', 11) },
    xor: { label: '🧠 실습: 신경망이 필요한 데이터(XOR)', csv: () => sample(160, r => { const a = +(r() * 2 - 1).toFixed(3), b = +(r() * 2 - 1).toFixed(3); return [a, b, a * b > 0 ? '같은부호' : '다른부호']; }, 'a,b,label', 5) },
};

// ── 상태 ────────────────────────────────────────────────────────
const freshState = () => ({ ds: null, original: null, history: [], view: 'data', page: 0, target: null, features: null, task: null,
            algo: 'knn', params: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(ML.ALGORITHMS).map(([k, a]) => [k, a.params])))),
            model: null, M: null, cv: null, evalOpt: { method: 'cv', k: 5 }, compare: null, outlier: { method: 'iqr', z: 3 } });
const S = freshState();
export const _state = S;      // 테스트용
let charts = [];
const killCharts = () => { charts.forEach(c => { try { c.destroy(); } catch { } }); charts = []; };

const NODES = [
    [{ id: 'data', icon: 'folder_open', name: '데이터' }],
    [{ id: 'table', icon: 'table_view', name: '표·통계' }, { id: 'missing', icon: 'healing', name: '결측치' }, { id: 'outlier', icon: 'report', name: '이상치' }],
    [{ id: 'scatter', icon: 'scatter_plot', name: '산점도' }, { id: 'box', icon: 'candlestick_chart', name: '박스플롯' }, { id: 'hist', icon: 'bar_chart', name: '분포' }],
    [{ id: 'model', icon: 'psychology', name: '모델 학습' }],
    [{ id: 'eval', icon: 'fact_check', name: '평가·비교' }, { id: 'predict', icon: 'online_prediction', name: '예측' }, { id: 'pico', icon: 'memory', name: '피코로' }, { id: 'poster', icon: 'image', name: '포스터로' }],
];

function badge(id) {
    const ds = S.ds;
    if (!ds) return id === 'data' ? '시작' : '';
    if (id === 'data') return `${ds.rows.length}행`;
    if (id === 'table') return `${ds.cols.length}열`;
    if (id === 'missing') { const t = ML.missingSummary(ds).total; return t ? `${t}개` : '0'; }
    if (id === 'outlier') { const n = ds.cols.reduce((s, c, i) => s + (c.type === 'num' ? ML.outlierRows(ds, i, S.outlier).rows.length : 0), 0); return n ? `${n}개` : '0'; }
    if (id === 'model') return S.model ? ML.ALGORITHMS[S.algo].name.split(' ')[0] : '';
    if (id === 'eval') return S.cv ? (S.task === 'cls' ? pct(S.cv.metrics.accuracy) : 'R² ' + S.cv.metrics.r2.toFixed(2)) : '';
    return '';
}
const needs = id => (id === 'data' ? '' : !S.ds ? '먼저 데이터를 불러오세요.' : ['predict', 'pico'].includes(id) && !S.model ? '먼저 모델을 학습하세요.' : '');

const STAGES = ['질문과 데이터', '자료 살펴보기', '관계 발견하기', '모델 만들기', '검증하고 활용하기'];
const NOTES = {};
const GUIDES = {
 data: ['궁금한 문제에 맞는 자료가 있어야 의미 있는 답을 찾을 수 있어요.', '처음이라면 온도·습도 예시를 선택하세요. 익숙해지면 내 센서 기록이나 CSV를 불러오세요.', '무엇을 알아보고 싶나요? 어떤 값을 모으면 좋을까요?', 'table'],
 table: ['한 행이 무엇을 뜻하는지 알아야 숫자를 잘못 해석하지 않아요.', '열 이름과 단위를 확인하고, 빈칸이나 유난히 큰 값이 있는지 살펴보세요.', '한 행은 무엇을 측정한 기록인가요?', 'missing'],
 missing: ['빈 값을 처리하는 방법에 따라 분석 결과가 달라질 수 있어요.', '빈 값의 이유를 생각한 뒤 채우거나 제외하세요. 빈 값이 없다면 다음으로 가세요.', '값을 채우는 것과 행을 빼는 것 중 어느 쪽이 더 타당할까요?', 'outlier'],
 outlier: ['특이한 값이 오류일 수도, 중요한 발견일 수도 있어요.', '튀는 값의 원인을 확인하세요. 근거가 없다면 그대로 두고 비교해도 좋아요.', '이 값이 실제 측정이라면 어떤 상황이었을까요?', 'scatter'],
 scatter: ['그래프는 표에서 잘 보이지 않던 관계를 드러내요.', '가로축과 세로축을 바꿔 보고, 점들이 모이거나 갈라지는 모습을 찾으세요.', '함께 변한다는 것만으로 원인이라고 말할 수 있을까요?', 'model'],
 box: ['평균이 비슷해도 값이 퍼져 있는 모습은 다를 수 있어요.', '중앙값과 상자의 폭을 비교하세요.', '어떤 집단의 값이 더 고르게 모여 있나요?', 'model'],
 hist: ['많이 나타나는 값과 드문 값을 보면 자료의 특징을 알 수 있어요.', '구간 수를 바꾸며 분포가 어떻게 달라지는지 관찰하세요.', '대표값 하나만으로 설명하기 어려운 특징은 무엇인가요?', 'model'],
 smooth: ['센서 값은 조금씩 흔들려요. 흔들림을 줄이면 추세가 잘 보여요.', '열과 창 크기를 고르고 미리 보기로 원래 값과 비교한 뒤 적용하세요.', '창을 크게 하면 무엇을 얻고 무엇을 잃나요?', 'line'],
 filter: ['필요한 부분만 남기면 질문에 맞는 분석을 할 수 있어요.', '조건을 고르고 남는 행 수를 확인한 뒤 적용하세요. 예열 구간은 "처음 N행 빼기"로.', '어떤 행을 빼면 결론이 달라질까요?', 'table'],
 scale: ['단위가 다른 값을 같은 크기로 맞추면 비교하고 학습하기 쉬워요.', '0~1(최소·최대) 또는 표준화(평균 0)를 고르고 열을 체크하세요.', '정규화하면 원래 값의 어떤 정보가 사라질까요?', 'model'],
 line: ['시간에 따라 값이 어떻게 변하는지 보면 패턴과 이상한 순간이 보여요.', '보고 싶은 열을 최대 4개 고르고, 이동 평균을 켜서 추세를 비교하세요.', '값이 갑자기 바뀐 때 무슨 일이 있었을까요?', 'smooth'],
 bar: ['그룹마다 평균이나 개수를 막대로 비교해요.', '그룹 열과 값 열, 계산 방법(평균·합·개수)을 고르세요.', '평균 차이가 우연인지 어떻게 확인할 수 있을까요?', 'box'],
 heatmap: ['여러 열의 관계를 한눈에 보면 함께 변하는 값을 찾을 수 있어요.', '진한 색 칸(1이나 −1에 가까움)을 찾고 눌러서 산점도로 확인하세요.', '상관이 높다는 것이 원인이라는 뜻일까요?', 'scatter'],
 missmap: ['빈 값이 어디에 몰려 있는지 보면 이유를 짐작할 수 있어요.', '빨간 칸이 특정 열·특정 시간에 몰려 있는지 보세요.', '센서가 언제, 왜 값을 못 보냈을까요?', 'missing'],
 model: ['모델은 입력과 정답 사이의 규칙을 예시에서 배워요.', '맞힐 목표와 입력 열을 고르세요. 결과를 예상한 뒤 학습하기를 누르세요.', '어떤 입력이 예측에 도움이 될까요? 정답을 그대로 알려 주는 열은 없나요?', 'eval'],
 eval: ['외운 자료가 아닌 새로운 자료에서도 잘 맞혀야 쓸 수 있어요.', '검증 점수와 틀린 사례를 보세요. 알고리즘 비교로 단순한 기준선보다 나은지 확인하세요.', '어떤 경우에 틀리나요? 점수만 높으면 충분할까요?', 'predict'],
 predict: ['배운 범위를 벗어난 입력에서는 틀릴 수 있어요.', '익숙한 값과 극단적인 값을 각각 넣어 예측을 비교하세요.', '이 예측을 실제로 써도 될까요? 무엇을 더 확인해야 할까요?', 'pico'],
 pico: ['분석한 규칙을 실제 센서 동작과 연결해 보는 단계예요.', '센서 읽기 함수를 확인하고, 먼저 가상 실행으로 동작을 살펴보세요.', '예측이 틀릴 때 장치가 어떻게 동작해야 안전할까요?', 'poster'],
 poster: ['주장·근거·한계를 함께 설명하면 다른 사람도 결과를 판단할 수 있어요.', '내가 발견한 점과 아직 확실하지 않은 점을 직접 쓰세요.', '친구가 반론을 제기한다면 어떤 근거를 보여 줄 수 있나요?', 'data']
};
// Code-native SVGs stay sharp without waiting for an icon font.
const ICON_PATHS = {
 data:'M3 7h7l2 2h9v11H3z M3 7V4h7l2 3', table:'M3 4h18v16H3z M3 9h18 M9 4v16 M15 9v11 M3 14h18',
 missing:'M5 4h14v16H5z M9 8h6 M12 11v6 M9 14h6', outlier:'M12 3 2 21h20z M12 9v5 M12 17v1',
 scatter:'M4 3v17h17 M8 14h.1 M12 10h.1 M16 13h.1 M18 6h.1', box:'M12 3v4 M8 3h8 M8 7h8v10H8z M8 12h8 M12 17v4 M8 21h8',
 hist:'M3 21V3 M3 21h18 M7 21V12h4v9 M11 21V6h4v15 M15 21V9h4v12', model:'M4 5h4v4H4z M16 15h4v4h-4z M4 15h4v4H4z M16 5h4v4h-4z M8 7l8 10 M8 17l8-10',
smooth:'M3 15c3-8 5 6 9-2s5 4 9-3', filter:'M3 5h18l-7 8v6l-4 2v-8z', scale:'M4 20h16 M7 20V10 M12 20V4 M17 20v-6 M4 8h16', line:'M3 3v18h18 M6 15l4-5 4 3 5-7', bar:'M3 21h18 M6 21v-8h3v8 M11 21V7h3v14 M16 21v-11h3v11', heatmap:'M3 3h6v6H3z M9 3h6v6H9z M15 3h6v6h-6z M3 9h6v6H3z M9 9h6v6H9z M15 9h6v6h-6z M3 15h6v6H3z M9 15h6v6H9z M15 15h6v6h-6z', missmap:'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18 M10 10l4 4 M14 10l-4 4',
 eval:'M4 4h16v17H4z M8 10l2 2 5-5 M8 17h8', predict:'M4 18 9 12l4 3 7-10 M15 5h5v5', pico:'M6 5h12v14H6z M9 9h6v6H9z M3 8h3 M3 12h3 M3 16h3 M18 8h3 M18 12h3 M18 16h3', poster:'M4 3h16v18H4z M8 7h8 M8 11h5 M8 17l3-3 5 3'
};
function icon(id) { return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[id]}"></path></svg>`; }

let workflow, canvasUI, activeId, workspaceRoot;
const undoGraph = [];
function saveActive() { if (workflow && activeId) workflow.commit(activeId, S); }
function restoreState(state) {
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, state);
}
function snapshotGraph() {
    saveActive(); undoGraph.push(JSON.parse(JSON.stringify(workflow.graph)));
    if (undoGraph.length > 25) undoGraph.shift();
}
function widgetInfo(id) {
    const n=workflow.graph.nodes.find(n=>n.id===id), r=workflow.resolve(id), state=r.state;
    const ready=!r.problem && !!state.ds;
    return { ready, algo:state.algo, outputReady:WIDGETS[n.type].output==='model'?!!state.model:ready,
        label:r.problem?'입력 대기':n.type==='data'?(state.ds?`${state.ds.rows.length}행`:'여기서 시작'):
            n.type==='model'?(state.model?'학습 완료':ready?'학습 준비':'데이터 필요'):
            n.type==='eval'&&state.cv?(state.task==='cls'?pct(state.cv.metrics.accuracy):`R² ${fmt(state.cv.metrics.r2)}`):
            ready?`${state.ds.rows.length}행 연결됨`:'입력 대기'};
}
function selectedNode() { return workflow.graph.nodes.find(n=>n.id===activeId); }
function syncAfterGraphChange() {
    if (activeId && selectedNode()) restoreState(workflow.resolve(activeId).state);
    render();
}
function selectWidget(id) {
    saveActive(); activeId=id; const rec=workflow.resolve(id);
    restoreState(rec.state); rec.visited=true; render();
}
function navigateType(type) {
    saveActive();
    let node=workflow.graph.nodes.find(n=>n.type===type && incoming(workflow.graph,n.id)?.from===activeId) ||
        workflow.graph.nodes.find(n=>n.type===type);
    if(!node) {
        snapshotGraph();
        const origin=selectedNode();
        node=addNode(workflow.graph,type,(origin?.x||60)+210,origin?.y||210);
        const candidates=[origin,...workflow.graph.nodes].filter(Boolean);
        const from=candidates.find(n=>!connectionProblem(workflow.graph,n.id,node.id));
        if(from)connect(workflow.graph,from.id,node.id);
    }
    canvasUI.open(node.id);
}
function nextStep() {
    const nodes=workflow.graph.nodes;
    const source=nodes.find(n=>n.type==='data'&&workflow.resolve(n.id).state.ds) || nodes.find(n=>n.type==='data');
    if(!source || !workflow.resolve(source.id).state.ds) return {title:'① 데이터부터 시작해 보세요',description:'처음이라면 예시로 시작하세요. 내 자료는 데이터 위젯에서 불러올 수 있어요.',button:'온도·습도 예시로 시작',action:'sample',id:source?.id};
    for(const [type,title,description,button] of [
        ['table','② 원본 자료를 살펴보세요','한 행과 각 열이 무엇을 뜻하는지 먼저 확인해요.','표·통계 열기'],
        ['missing','빈칸을 어떻게 다룰지 정해 보세요','빈 값의 이유를 살핀 뒤 채우거나 제외할 수 있어요.','결측치 열기'],
        ['outlier','유난히 큰 값이나 작은 값을 살펴보세요','측정 오류인지 의미 있는 기록인지 생각한 뒤 처리해요.','이상치 열기'],
        ['scatter','③ 그래프에서 관계를 찾아보세요','가로축과 세로축을 바꾸며 점의 모양을 관찰해요.','산점도 열기'],
        ['model','④ 규칙을 학습해 보세요','목표 열과 입력 열을 고른 뒤 학습하기를 눌러요.','모델 설정 열기'],
        ['eval','⑤ 새 자료에서도 맞히는지 확인하세요','학습 완료 후 연결된 평가 위젯에서 점수와 틀린 사례를 봐요.','평가·비교 열기'],
    ]) {
        const n=nodes.find(n=>n.type===type && !workflow.resolve(n.id).problem);
        if(n && (type==='model'?!workflow.resolve(n.id).state.model:!workflow.resolve(n.id).visited))return {
            title,description,button:type==='model'&&canvasUI?.selected()===n.id?'이 설정으로 학습하기':button,
            ...(type==='model'&&canvasUI?.selected()===n.id?{action:'train'}:{}),id:n.id};
    }
    return {title:'다른 질문도 탐구해 보세요',description:'왼쪽에서 위젯을 추가하거나 모델을 하나 더 놓고 다른 알고리즘을 시험해 보세요.',button:'예측 위젯 열기',action:'predict'};
}
function advanceStep() {
    const step=nextStep();
    if(step.action==='train') {selectWidget(step.id);train();render();return step.id;}
    if(step.action==='sample') {
        if(!step.id) {snapshotGraph();step.id=addNode(workflow.graph,'data',70,210).id;}
        selectWidget(step.id); load(SAMPLES.comfort.csv(),'온도·습도 예시'); render();
        return step.id;
    }
    if(step.action==='predict') {navigateType('predict');return activeId;}
    return step.id;
}
function renderFlow() {
    canvasUI?.render();
    const n=selectedNode(); if(!n)return;
    const [why,task,question]=GUIDES[n.type];
    $('#ow-guide').innerHTML=`<p class="wf-current-task"><b>지금 할 일</b> ${task}</p>
      <details class="wf-thinking"><summary>왜 할까요? · 생각해 보기</summary><p>${why}</p><label for="ow-note">${question}<input id="ow-note" maxlength="240" value="${esc(NOTES[activeId]||'')}" placeholder="내 생각 한 줄 (선택 · 이 창에서만 보관)"></label></details>`;
}

function setDS(ds, { record = true, keepModel = false } = {}) {
    if (record && S.ds) { S.history.push(S.ds); if (S.history.length > 30) S.history.shift(); }
    S.ds = ds;
    if (!keepModel) { S.model = null; S.M = null; S.cv = null; S.compare = null; }
    if (S.target !== null && (S.target >= ds.cols.length)) S.target = null;
}
function load(text, name) {
    const p = ML.parseCSVText(text);
    if (!p.headers.length || !p.rows.length) throw new Error('읽을 수 있는 행이 없습니다. 첫 줄이 열 이름인 CSV인지 확인하세요.');
    if (p.rows.length > 20000) throw new Error('20,000행까지 불러올 수 있습니다.');
    const ds = ML.toDataset(p.headers, p.rows, name);
    const m = document.getElementById('ow-msg'); if (m) m.hidden = true;
    S.sx = S.sy = S.scolor = S.bcol = S.bgroup = S.hcol = undefined;
    delete NOTES[activeId];
    S.history = []; S.original = ds; S.ds = ds; S.target = null; S.features = null; S.task = null; S.model = null; S.M = null; S.cv = null; S.compare = null; S.page = 0;
}
export function loadCSVText(text, name) {
    if (workflow && selectedNode()?.type !== 'data') {
        const source=workflow.graph.nodes.find(n=>n.type==='data') || addNode(workflow.graph,'data');
        selectWidget(source.id);
    }
    load(text, name); render();
}

function msg(text, kind = 'ok') { const m = $('#ow-msg'); if (!m) return; m.className = 'ow-msg ' + kind; m.textContent = text; m.hidden = !text; clearTimeout(msg.t); msg.t = setTimeout(() => { m.hidden = true; }, 6000); }
const numCols = () => S.ds.cols.map((c, i) => [c, i]).filter(([c]) => c.type === 'num');
// 그래프 기본값은 시간·번호 열을 피한다
const plotCols = () => { const n = numCols(), f = n.filter(([c]) => !isTimeCol(c.name)); return f.length ? [...f, ...n.filter(x => !f.includes(x))] : n; };
const catCols = () => S.ds.cols.map((c, i) => [c, i]).filter(([c]) => c.type === 'cat');
const opts = (list, sel, none) => (none ? `<option value="">${none}</option>` : '') + list.map(([c, i]) => `<option value="${i}"${+sel === i && sel !== '' && sel !== null ? ' selected' : ''}>${esc(c.name)}</option>`).join('');

// ── 패널 ────────────────────────────────────────────────────────
const P = {};

P.data = () => {
    const n = getSensorLog().length;
    const cur = S.ds ? `<div class="ow-card ow-cur"><b>지금 데이터: ${esc(S.ds.name)}</b> · ${S.ds.rows.length}행 × ${S.ds.cols.length}열 · 결측 ${ML.missingSummary(S.ds).total}개
        <div class="ow-row"><button class="aa-btn" data-act="undo" ${S.history.length ? '' : 'disabled'}><span class="material-symbols-rounded">undo</span>되돌리기 (${S.history.length})</button>
        <button class="aa-btn" data-act="reset" ${S.history.length ? '' : 'disabled'}><span class="material-symbols-rounded">restart_alt</span>처음 데이터로</button>
        <button class="aa-btn" data-act="download"><span class="material-symbols-rounded">download</span>고친 데이터 CSV 저장</button></div></div>` : '';
    return `<h3>데이터 불러오기</h3><p class="ow-help">센서 기록, CSV 파일, 예시 데이터 중 하나로 시작합니다. 데이터는 이 브라우저 안에서만 처리됩니다.</p>${cur}
    <div class="ow-grid2">
      <div class="ow-card"><h4>내 데이터</h4>
        <button class="aa-btn primary" data-act="logged" ${n ? '' : 'disabled'}><span class="material-symbols-rounded">sensors</span>수집된 센서 데이터 (${n}행)</button>
        <label class="aa-btn"><span class="material-symbols-rounded">upload_file</span>CSV 파일 올리기<input type="file" id="ow-file" accept=".csv,.txt,text/csv" hidden></label>
        ${n ? '' : '<p class="ow-help">Run으로 코드를 실행하며 <code>print("DATA:", 값)</code>처럼 출력하면 자동으로 모입니다.</p>'}
        <details><summary>표를 직접 붙여넣기</summary><textarea id="ow-paste" rows="5" placeholder="temp,humidity,label&#10;24.5,40,쾌적&#10;31,72,덥다"></textarea><button class="aa-btn" data-act="paste">불러오기</button></details></div>
      <div class="ow-card"><h4>예시 데이터</h4><div class="ow-samples">${Object.entries(SAMPLES).map(([k, s]) => `<button class="aa-btn" data-sample="${k}">${s.label}</button>`).join('')}</div></div>
    </div>`;
};

// ── 측정 결과 → 한 장 포스터 (2026-10-19) ──
// 숫자·그래프는 학생 데이터에서만 만든다. AI는 학생이 쓴 생각을 정리하고 반론 질문을 붙인다.
const r2 = v => (typeof v === 'number' && isFinite(v)) ? +v.toFixed(Math.abs(v) >= 100 ? 0 : 2) : v;
function dataFacts(ds, numCol, groupCol) {
    const lines = [`[측정 데이터: ${ds.name || '데이터'} · ${ds.rows.length}행 · 열 ${ds.cols.map(c => c.name).join(', ')}]`];
    ds.cols.forEach((c, i) => { const d = ML.describe(ds, i);
        lines.push(d.type === 'num' ? `- ${c.name}: 평균 ${r2(d.mean)}, 중앙값 ${r2(d.median)}, 최소 ${r2(d.min)}, 최대 ${r2(d.max)}, 표준편차 ${r2(d.std)}, 값 ${d.n}개, 결측 ${d.missing}개`
            : `- ${c.name}: ${d.unique}종류 (${d.counts.slice(0, 6).map(([k, v]) => `${k} ${v}개`).join(', ')})`); });
    let figure = null;
    if (numCol !== '' && numCol !== undefined && ds.cols[numCol]?.type === 'num') {
        if (groupCol !== '' && groupCol !== undefined && ds.cols[groupCol]) {
            const g = {}; ds.rows.forEach(r => { if (r[numCol] === null || r[groupCol] === null) return; (g[r[groupCol]] ||= []).push(r[numCol]); });
            const keys = Object.keys(g).slice(0, 12);
            if (keys.length >= 2) { const vals = keys.map(k => r2(g[k].reduce((a, b) => a + b, 0) / g[k].length));
                figure = { type: 'bar', title: `${ds.cols[groupCol].name}별 평균 ${ds.cols[numCol].name}`, labels: keys.map(k => String(k).slice(0, 30)), values: vals.map(v => Math.max(0, v)), unit: '' };
                lines.push(`- ${ds.cols[groupCol].name}별 ${ds.cols[numCol].name} 평균: ${keys.map((k, i) => `${k} ${vals[i]} (${g[k].length}개)`).join(', ')}`); }
        } else {
            const d = ML.describe(ds, numCol);
            figure = { type: 'bar', title: `${ds.cols[numCol].name} 요약`, labels: ['최소', '평균', '최대'], values: [d.min, d.mean, d.max].map(v => Math.max(0, r2(v))), unit: '' };
        }
        if (figure && figure.values.some(v => v < 0 || !isFinite(v))) figure = null;
    }
    return { text: lines.join('\n'), figure };
}
P.poster = () => {
    const ds = S.ds, nums = ds.cols.map((c, i) => [c, i]).filter(([c]) => c.type === 'num'), cats = ds.cols.map((c, i) => [c, i]).filter(([c]) => c.type === 'cat');
    const opt = (list, sel) => list.map(([c, i]) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    return `<h3>측정 결과로 한 장 포스터 만들기</h3>
    <p class="ow-help">포스터의 숫자와 그래프는 <b>지금 이 데이터에서만</b> 가져와요. AI는 여러분이 쓴 생각을 정리하고, 친구가 던질 법한 반론 질문을 붙여 줍니다. 시나브로 AI 계정으로 로그인해야 해요.</p>
    <form id="ow-poster" class="ow-poster">
      <label>탐구 질문 (무엇이 궁금했나요?)<input id="ow-pq" maxlength="160" placeholder="예: 쉬는 시간에 환기하면 교실 CO2가 1000ppm 아래로 유지될까?" required></label>
      <label>① 이 결과로 말하고 싶은 핵심 한 문장 (필수)<textarea id="ow-pm" rows="2" maxlength="300" required placeholder="예: 환기한 날의 평균 CO2가 확실히 낮았다"></textarea></label>
      <label>② 아직 확실하지 않은 점<textarea id="ow-pd" rows="2" maxlength="300" placeholder="예: 날씨·인원 차이도 영향을 줬을 수 있다"></textarea></label>
      <div class="ow-row"><label>그래프로 볼 값<select id="ow-pnum"><option value="">그래프 없음</option>${opt(nums, nums[0]?.[1])}</select></label>
        <label>무엇끼리 비교?<select id="ow-pgrp"><option value="">비교 없이 요약</option>${opt(cats, cats[0]?.[1])}</select></label>
        <label>디자인<select id="ow-ptheme">${[['autumn', '가을'], ['ocean', '바다'], ['forest', '숲'], ['lavender', '라벤더'], ['pop', '팝'], ['mono', '모노']].map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
        <label>모둠·이름(선택)<input id="ow-pteam" maxlength="60" placeholder="예: 1학년 3반 4모둠"></label></div>
      <button type="submit" class="aa-btn primary" id="ow-pgo"><span class="material-symbols-rounded">image</span>포스터 PDF 만들기</button>
      <p id="ow-pstat" class="ow-help" role="status"></p>
    </form>`;
};
function drawPoster() {
    const f = $('#ow-poster'); if (!f) return;
    f.onsubmit = async e => {
        e.preventDefault();
        const st = $('#ow-pstat'), go = $('#ow-pgo'), msgText = $('#ow-pm').value.trim();
        if (msgText.length < 8) { st.textContent = '핵심 문장을 8자 이상 직접 써 주세요. 내 생각이 들어가야 내 포스터가 돼요.'; $('#ow-pm').focus(); return; }
        if (!isReady()) { st.textContent = '시나브로 AI 로그인이 필요해요. 로그인 창을 열었어요.'; openLogin(); return; }
        const facts = dataFacts(S.ds, $('#ow-pnum').value === '' ? '' : +$('#ow-pnum').value, $('#ow-pgrp').value === '' ? '' : +$('#ow-pgrp').value);
        const team = $('#ow-pteam').value.trim(), q = $('#ow-pq').value.trim();
        go.disabled = true; st.textContent = '포스터를 만드는 중이에요… (30초쯤)';
        try {
            const r = await composeDocument({ kind: 'poster', format: 'pdf', theme: $('#ow-ptheme').value,
                text: `탐구 질문: ${q}\n${team ? '모둠: ' + team + '\n' : ''}${facts.text}`,
                prompt: `Pico 센서로 측정한 데이터로 탐구 포스터를 만들어 주세요. 숫자는 위 측정 데이터에 있는 것만 쓰세요.${team ? ' team 칸에는 "' + team + '"을 쓰세요.' : ''}`,
                thinking: { message: msgText, evidence: `측정 데이터 ${S.ds.rows.length}행`, ...($('#ow-pd').value.trim() ? { doubt: $('#ow-pd').value.trim() } : {}) },
                ...(facts.figure ? { data_figure: facts.figure } : {}) }, p => { st.textContent = p; });
            const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = r.filename || 'poster.pdf'; document.body.append(a); a.click(); a.remove();
            st.textContent = `✅ ${r.filename} 저장 · ${r.summary || ''} · 발표 전에 숫자가 내 데이터와 같은지, 반론 질문에 답할 수 있는지 확인하세요.`;
        } catch (err) { st.textContent = '❌ ' + err.message; }
        finally { go.disabled = false; }
    };
};
export const _dataFacts = dataFacts;   // 테스트용

P.table = () => {
    const ds = S.ds, per = 25, pages = Math.max(1, Math.ceil(ds.rows.length / per)); S.page = Math.min(S.page, pages - 1);
    const out = ds.cols.map((c, i) => c.type === 'num' ? new Set(ML.outlierRows(ds, i, S.outlier).rows) : new Set());
    const rows = ds.rows.slice(S.page * per, S.page * per + per).map((r, k) => { const ri = S.page * per + k; return `<tr><th>${ri + 1}</th>${r.map((v, ci) => v === null ? '<td class="ow-miss">결측</td>' : `<td class="${out[ci].has(ri) ? 'ow-out' : ''}">${fmt(v, 4)}</td>`).join('')}</tr>`; }).join('');
    const stats = ds.cols.map((c, i) => { const d = ML.describe(ds, i);
        return d.type === 'num' ? `<tr><th>${esc(c.name)}</th><td>숫자</td><td>${d.n}</td><td class="${d.missing ? 'ow-bad' : ''}">${d.missing}</td><td>${fmt(d.mean)}</td><td>${fmt(d.std)}</td><td>${fmt(d.min)}</td><td>${fmt(d.q1)}</td><td>${fmt(d.median)}</td><td>${fmt(d.q3)}</td><td>${fmt(d.max)}</td><td class="${out[i].size ? 'ow-warn' : ''}">${out[i].size}</td></tr>`
            : `<tr><th>${esc(c.name)}</th><td>범주</td><td>${d.n}</td><td class="${d.missing ? 'ow-bad' : ''}">${d.missing}</td><td colspan="7">${d.unique}종류 · ${d.counts.slice(0, 6).map(([k, v]) => `${esc(k)} ${v}`).join(', ')}${d.unique > 6 ? ' …' : ''}</td><td>–</td></tr>`; }).join('');
    return `<h3>표·통계</h3><p class="ow-help"><span class="ow-chip ow-miss">결측</span> 빈 값, <span class="ow-chip ow-out">이상치</span> 상자 수염(IQR 1.5배) 밖의 값입니다. 열 이름 옆 버튼으로 숫자/범주를 바꿀 수 있습니다.</p>
    <div class="ow-tablewrap"><table class="ow-table"><thead><tr><th>#</th>${ds.cols.map((c, i) => `<th>${esc(c.name)} <button class="ow-type" data-type="${i}" title="숫자↔범주 바꾸기">${c.type === 'num' ? '숫자' : '범주'}</button></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="ow-pager"><button class="aa-btn" data-page="-1" ${S.page ? '' : 'disabled'}>이전</button><span>${S.page + 1} / ${pages} 쪽 (${ds.rows.length}행)</span><button class="aa-btn" data-page="1" ${S.page < pages - 1 ? '' : 'disabled'}>다음</button></div>
    <h4>열별 요약 통계</h4><div class="ow-tablewrap"><table class="ow-table ow-stats"><thead><tr><th>열</th><th>형식</th><th>개수</th><th>결측</th><th>평균</th><th>표준편차</th><th>최소</th><th>Q1</th><th>중앙값</th><th>Q3</th><th>최대</th><th>이상치</th></tr></thead><tbody>${stats}</tbody></table></div>`;
};

P.missing = () => {
    const ds = S.ds, ms = ML.missingSummary(ds);
    if (!ms.total) return `<h3>결측치</h3><div class="ow-card ow-good">빈 값이 없습니다. 다음 단계로 가도 됩니다.${S.history.length ? ' <button class="aa-btn" data-act="undo">되돌리기</button>' : ''}</div>`;
    const rows = ds.cols.map((c, i) => { const n = ms.perCol[i]; if (!n) return '';
        const where = ds.rows.map((r, k) => r[i] === null ? k + 1 : 0).filter(Boolean);
        return `<tr><th>${esc(c.name)}</th><td>${c.type === 'num' ? '숫자' : '범주'}</td><td><div class="ow-bar"><span style="width:${Math.max(3, n / ds.rows.length * 100)}%"></span></div>${n}개 (${pct(n / ds.rows.length)})</td><td class="ow-small">${where.slice(0, 8).join(', ')}${where.length > 8 ? ' …' : ''}행</td>
        <td><select data-fill="${i}">${c.type === 'num' ? '<option value="mean">평균값으로</option><option value="median">중앙값으로</option><option value="interp">앞뒤 값 사이(보간)</option><option value="ffill">바로 앞 값으로</option><option value="bfill">바로 뒤 값으로</option><option value="mode">최빈값으로</option><option value="value">직접 입력한 값</option>' : '<option value="mode">최빈값으로</option><option value="value">직접 입력한 값</option>'}<option value="drop">이 열이 빈 행 삭제</option></select>
        <input class="ow-in" data-fillv="${i}" placeholder="값" hidden><button class="aa-btn" data-act="fill" data-col="${i}">적용</button></td></tr>`; }).join('');
    return `<h3>결측치 확인·수정</h3><p class="ow-help">빈 값이 있는 행은 모델 학습에서 빠집니다. 열마다 채울 방법을 고르세요. 센서 시계열은 "보간", 값이 한쪽으로 치우친 열은 "중앙값"이 안전합니다. 바꾼 뒤에도 되돌릴 수 있습니다.</p>
    <div class="ow-card">결측 ${ms.total}개 · 결측이 있는 행 ${ms.rows}개 / ${ds.rows.length}행
      <div class="ow-row"><button class="aa-btn primary" data-act="fillall">숫자 열은 중앙값, 범주 열은 최빈값으로 한 번에</button><button class="aa-btn" data-act="dropall">결측 있는 행 모두 삭제 (${ms.rows}행)</button><button class="aa-btn" data-act="undo" ${S.history.length ? '' : 'disabled'}>되돌리기</button></div></div>
    <div class="ow-tablewrap"><table class="ow-table"><thead><tr><th>열</th><th>형식</th><th>결측</th><th>위치</th><th>고치기</th></tr></thead><tbody>${rows}</tbody></table></div>`;
};

P.outlier = () => {
    const ds = S.ds, o = S.outlier;
    const list = numCols().map(([c, i]) => { const r = ML.outlierRows(ds, i, o); return { c, i, ...r }; });
    const rows = list.map(x => `<tr class="${x.rows.length ? '' : 'ow-dim'}"><th>${esc(x.c.name)}</th><td>${fmt(x.lo)}</td><td>${fmt(x.hi)}</td><td class="${x.rows.length ? 'ow-warn' : ''}">${x.rows.length}</td><td class="ow-small">${x.rows.slice(0, 6).map(k => `${k + 1}행: ${fmt(ds.rows[k][x.i])}`).join(', ')}${x.rows.length > 6 ? ' …' : ''}</td>
        <td>${x.rows.length ? `<select data-oact="${x.i}"><option value="remove">행 삭제</option><option value="clip">경계값으로 자르기</option><option value="missing">결측으로 바꾸기</option></select><button class="aa-btn" data-act="oapply" data-col="${x.i}">적용</button>` : '–'}</td></tr>`).join('');
    const sel = list.find(x => x.rows.length) || list[0];
    return `<h3>이상치 확인·수정</h3><p class="ow-help">센서가 순간적으로 튀거나 잘못 적힌 값을 찾습니다. 진짜로 특이한 값일 수도 있으니, 표에서 확인한 뒤 고치세요.</p>
    <div class="ow-row"><label>찾는 방법 <select id="ow-omethod"><option value="iqr"${o.method === 'iqr' ? ' selected' : ''}>상자 수염 (IQR 1.5배)</option><option value="z3"${o.method === 'z' && o.z === 3 ? ' selected' : ''}>Z점수 3 넘음</option><option value="z2"${o.method === 'z' && o.z === 2 ? ' selected' : ''}>Z점수 2 넘음(더 엄격)</option><option value="mad"${o.method === 'mad' ? ' selected' : ''}>중앙값 기준(MAD, 튀는 값에 덜 흔들림)</option><option value="roll"${o.method === 'roll' ? ' selected' : ''}>이웃 값과 비교(센서 순간 튐)</option></select></label></div>
    ${o.method === 'roll' ? '<p class="ow-help">앞뒤 3개씩(7개) 값의 중앙값에서 크게 벗어난 값을 찾습니다. "경계값으로 자르기"는 그 자리를 이웃 중앙값으로 바꿉니다.</p>' : o.method === 'mad' ? '<p class="ow-help">중앙값에서 MAD(중앙 절대 편차)의 3.5배보다 먼 값입니다. 평균·표준편차를 쓰는 Z점수보다 이상치 자체에 덜 흔들립니다.</p>' : ''}
    <div class="ow-tablewrap"><table class="ow-table"><thead><tr><th>열</th><th>하한</th><th>상한</th><th>이상치</th><th>값</th><th>고치기</th></tr></thead><tbody>${rows || '<tr><td colspan="6">숫자 열이 없습니다.</td></tr>'}</tbody></table></div>
    ${sel ? `<div class="ow-card"><h4>${esc(sel.c.name)} 박스플롯</h4><canvas id="ow-obox" height="150"></canvas></div>` : ''}`;
};

// ── 2026-10-28 추가 위젯 ──
const timeCol = () => S.ds.cols.findIndex(c => isTimeCol(c.name));
P.line = () => {
    const nc = numCols(); if (!nc.length) return `<h3>꺾은선</h3><div class="ow-card">숫자 열이 없습니다.</div>`;
    const pc = plotCols(); S.lcols = (S.lcols || pc.slice(0, 2).map(x => x[1])).filter(i => S.ds.cols[i]?.type === 'num').slice(0, 4);
    const tc = timeCol();
    return `<h3>꺾은선 (시간 흐름)</h3><p class="ow-help">가로축은 ${tc >= 0 ? `'${esc(S.ds.cols[tc].name)}' 열` : '행 번호(측정 순서)'}입니다. 열을 최대 4개 골라 함께 봐요. 단위가 다르면 오른쪽 축을 씁니다.</p>
    <div class="ow-row ow-wrap">${pc.map(([c, i]) => `<label class="ow-chk"><input type="checkbox" data-lcol="${i}" ${S.lcols.includes(i) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}
      <label>이동 평균 <select id="ow-lma"><option value="0">끄기</option>${[3, 5, 10, 20].map(w => `<option value="${w}" ${S.lma === w ? 'selected' : ''}>${w}개</option>`).join('')}</select></label></div>
    <div class="ow-card"><div class="ow-chartbox"><canvas id="ow-line"></canvas></div><div id="ow-lstat" class="ow-small"></div></div>`;
};
P.bar = () => {
    const cc = catCols(), nc = numCols();
    if (!cc.length) return `<h3>막대</h3><div class="ow-card">그룹으로 나눌 범주 열이 없습니다. 표·통계에서 열 형식을 '범주'로 바꾸거나 라벨이 있는 자료를 쓰세요.</div>`;
    const g = S.bgcol ?? cc[0][1], v = S.bvcol ?? (nc[0]?.[1] ?? ''), how = S.bhow || (nc.length ? 'mean' : 'count');
    return `<h3>막대 (그룹 비교)</h3><p class="ow-help">그룹마다 값의 평균·합·개수를 막대로 비교합니다. 막대 위의 가는 선은 표준편차(흩어진 정도)입니다.</p>
    <div class="ow-row"><label>그룹 <select id="ow-bgcol">${opts(cc, g)}</select></label><label>값 <select id="ow-bvcol">${opts(nc, v, '(없음)')}</select></label>
      <label>계산 <select id="ow-bhow"><option value="mean" ${how === 'mean' ? 'selected' : ''}>평균</option><option value="sum" ${how === 'sum' ? 'selected' : ''}>합</option><option value="count" ${how === 'count' ? 'selected' : ''}>개수</option></select></label></div>
    <div class="ow-card"><div class="ow-chartbox"><canvas id="ow-bar"></canvas></div></div>`;
};
P.heatmap = () => {
    const nc = numCols(); if (nc.length < 2) return `<h3>상관 히트맵</h3><div class="ow-card">숫자 열이 2개 이상 있어야 합니다.</div>`;
    const cell = r => { const a = isFinite(r) ? Math.abs(r) : 0, c = r >= 0 ? `rgba(217,95,0,${a})` : `rgba(26,77,140,${a})`; return `background:${c};color:${a > .55 ? '#fff' : '#1e1a14'}`; };
    let best = null;
    nc.forEach(([, i], a) => nc.forEach(([, j], b) => { if (b > a) { const r = ML.pearson(S.ds, i, j); if (isFinite(r) && (!best || Math.abs(r) > Math.abs(best.r))) best = { i, j, r }; } }));
    return `<h3>상관 히트맵</h3><p class="ow-help">칸 색이 진할수록 두 열이 함께 변합니다. <span style="color:#D95F00">주황</span>은 같이 커짐(+), <span style="color:#1A4D8C">파랑</span>은 하나가 크면 다른 하나가 작아짐(−). 칸을 누르면 산점도로 봐요.</p>
    ${best ? `<div class="ow-card ow-stat">가장 관계가 강한 짝: <b>${esc(S.ds.cols[best.i].name)} ↔ ${esc(S.ds.cols[best.j].name)}</b> (r = ${fmt(best.r, 2)})</div>` : ''}
    <div class="ow-tablewrap"><table class="ow-table ow-heat"><thead><tr><th></th>${nc.map(([c]) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${nc.map(([c, i]) => `<tr><th>${esc(c.name)}</th>${nc.map(([, j]) => { const r = i === j ? 1 : ML.pearson(S.ds, i, j); return `<td style="${cell(r)}"><button type="button" class="ow-heatcell" data-act="heatpick" data-x="${i}" data-y="${j}" title="${esc(c.name)} ↔ ${esc(S.ds.cols[j].name)} 산점도">${isFinite(r) ? r.toFixed(2) : '–'}</button></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
};
P.missmap = () => {
    const ds = S.ds, ms = ML.missingSummary(ds);
    const pat = {}; ds.rows.forEach(r => { const k = r.map(v => v === null ? 1 : 0).join(''); if (k.includes('1')) pat[k] = (pat[k] || 0) + 1; });
    const top = Object.entries(pat).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<h3>결측 지도</h3><p class="ow-help">한 줄이 한 행, 한 칸이 한 열입니다. <span class="ow-chip ow-miss">빨간 칸</span>이 빈 값이에요. 빈 값이 특정 열이나 특정 시간에 몰려 있으면 센서 연결이 끊겼던 때일 수 있어요.</p>
    <div class="ow-card">결측 ${ms.total}개 · 결측이 있는 행 ${ms.rows}개 / ${ds.rows.length}행 ${ms.total ? '<button class="aa-btn" data-view="missing">결측치 고치러 가기</button>' : ''}</div>
    <div class="ow-card"><canvas id="ow-missmap" height="220"></canvas><div class="ow-missleg">${ds.cols.map((c, i) => `<span>${esc(c.name)} <b class="${ms.perCol[i] ? 'ow-bad' : ''}">${ms.perCol[i]}</b></span>`).join('')}</div></div>
    ${top.length ? `<h4>자주 함께 비는 열</h4><ul class="ow-small">${top.map(([k, n]) => `<li>${k.split('').map((b, i) => b === '1' ? esc(ds.cols[i].name) : '').filter(Boolean).join(' + ')} : ${n}행</li>`).join('')}</ul>` : ''}`;
};
P.smooth = () => {
    const nc = numCols(); if (!nc.length) return `<h3>노이즈 줄이기</h3><div class="ow-card">숫자 열이 없습니다.</div>`;
    const col = S.smcol ?? plotCols()[0][1], win = S.smwin ?? 5, kind = S.smkind || 'mean';
    return `<h3>노이즈 줄이기 (이동 평균)</h3><p class="ow-help">앞뒤 값 몇 개의 평균(또는 중앙값)으로 바꿔 흔들림을 줄입니다. 순간적으로 튀는 값이 많으면 <b>중앙값</b>이 더 좋아요. 원래 열은 그대로 두고 새 열로 붙일 수도 있어요.</p>
    <div class="ow-row"><label>열 <select id="ow-smcol">${opts(nc, col)}</select></label><label>방법 <select id="ow-smkind"><option value="mean" ${kind === 'mean' ? 'selected' : ''}>이동 평균</option><option value="median" ${kind === 'median' ? 'selected' : ''}>이동 중앙값</option></select></label>
      <label>창 크기 <input type="range" id="ow-smwin" min="3" max="31" step="2" value="${win}"> <b>${win}</b></label></div>
    <div class="ow-card"><div class="ow-chartbox"><canvas id="ow-smooth"></canvas></div></div>
    <div class="ow-row"><button class="aa-btn primary" data-act="smooth" data-mode="new">새 열로 붙이기</button><button class="aa-btn" data-act="smooth" data-mode="replace">원래 열 바꾸기</button><button class="aa-btn" data-act="undo" ${S.history.length ? '' : 'disabled'}>되돌리기 (${S.history.length})</button></div>`;
};
P.filter = () => {
    const all = S.ds.cols.map((c, i) => [c, i]), col = S.fcol ?? (plotCols()[0]?.[1] ?? 0), op = S.fop || 'gt', c = S.ds.cols[col];
    let keep = '–'; try { keep = ML.filterRows(S.ds, col, op, S.fa ?? '', S.fb ?? '').rows.length; } catch { /* 값 입력 전 */ }
    const ops = [['gt', '보다 큼 (>)'], ['ge', '이상 (≥)'], ['lt', '보다 작음 (<)'], ['le', '이하 (≤)'], ['eq', '같음 (=)'], ['ne', '다름 (≠)'], ['between', '사이 (a~b)'], ['skip', '처음 N행 빼기(예열 구간)']];
    return `<h3>행 고르기</h3><p class="ow-help">조건에 맞는 행만 남깁니다. 센서를 켠 직후 값이 불안정하면 "처음 N행 빼기"를 쓰세요.</p>
    <div class="ow-row"><label>열 <select id="ow-fcol" ${op === 'skip' ? 'disabled' : ''}>${opts(all, col)}</select></label><label>조건 <select id="ow-fop">${ops.map(([k, t]) => `<option value="${k}" ${op === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>${op === 'skip' ? 'N' : 'a'} <input class="ow-in" id="ow-fa" value="${esc(S.fa ?? '')}" placeholder="${op === 'skip' ? '예: 10' : c?.type === 'num' ? '숫자' : '값'}"></label>${op === 'between' ? `<label>b <input class="ow-in" id="ow-fb" value="${esc(S.fb ?? '')}" placeholder="숫자"></label>` : ''}</div>
    <div class="ow-card">남는 행: <b id="ow-fkeep">${keep}</b> / ${S.ds.rows.length}행</div>
    <div class="ow-row"><button class="aa-btn primary" data-act="filter">적용</button><button class="aa-btn" data-act="undo" ${S.history.length ? '' : 'disabled'}>되돌리기 (${S.history.length})</button></div>`;
};
P.scale = () => {
    const nc = numCols(); if (!nc.length) return `<h3>정규화</h3><div class="ow-card">숫자 열이 없습니다.</div>`;
    S.scols = (S.scols || nc.filter(([c]) => !isTimeCol(c.name)).map(x => x[1])).filter(i => S.ds.cols[i]?.type === 'num');
    const kind = S.skind || 'minmax';
    return `<h3>정규화</h3><p class="ow-help">값의 크기를 맞춥니다. <b>0~1</b>은 가장 작은 값을 0, 가장 큰 값을 1로. <b>표준화</b>는 평균 0, 표준편차 1로. 단위가 다른 열(온도 25 vs 조도 30000)을 함께 그리거나 학습할 때 써요.</p>
    <div class="ow-row ow-wrap">${nc.map(([c, i]) => `<label class="ow-chk"><input type="checkbox" data-scol="${i}" ${S.scols.includes(i) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
    <div class="ow-row"><label>방법 <select id="ow-skind"><option value="minmax" ${kind === 'minmax' ? 'selected' : ''}>0~1 (최소·최대)</option><option value="z" ${kind === 'z' ? 'selected' : ''}>표준화 (평균 0)</option></select></label>
      <button class="aa-btn primary" data-act="scale" data-mode="new">새 열로 붙이기</button><button class="aa-btn" data-act="scale" data-mode="replace">원래 열 바꾸기</button><button class="aa-btn" data-act="undo" ${S.history.length ? '' : 'disabled'}>되돌리기 (${S.history.length})</button></div>`;
};

P.scatter = () => {
    const nc = numCols(); if (nc.length < 2) return `<h3>산점도</h3><div class="ow-card">숫자 열이 2개 이상 있어야 합니다.</div>`;
    const pc = plotCols(), x = S.sx ?? pc[0][1], y = S.sy ?? pc[1][1], color = S.scolor ?? (catCols()[0]?.[1] ?? '');
    return `<h3>산점도</h3><p class="ow-help">두 값의 관계를 점으로 봅니다. 상관계수 r이 1이나 -1에 가까울수록 직선 관계가 강합니다.</p>
    <div class="ow-row"><label>가로(x) <select id="ow-sx">${opts(nc, x)}</select></label><label>세로(y) <select id="ow-sy">${opts(nc, y)}</select></label><label>색 <select id="ow-sc">${opts(S.ds.cols.map((c, i) => [c, i]), color, '없음')}</select></label><label class="ow-chk"><input type="checkbox" id="ow-trend" ${S.strend ? 'checked' : ''}> 추세선</label></div>
    <div class="ow-card"><div id="ow-r" class="ow-stat"></div><div class="ow-chartbox"><canvas id="ow-scatter"></canvas></div></div>
    <h4>상관 행렬 (숫자 열끼리)</h4><div class="ow-tablewrap">${corrHTML()}</div>`;
};
function corrHTML() {
    const nc = numCols();
    return `<table class="ow-table ow-corr"><thead><tr><th></th>${nc.map(([c]) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${nc.map(([c, i]) => `<tr><th>${esc(c.name)}</th>${nc.map(([, j]) => { const r = ML.pearson(S.ds, i, j); const a = isFinite(r) ? Math.abs(r) : 0; return `<td style="background:${r >= 0 ? `rgba(217,95,0,${a * .75})` : `rgba(26,77,140,${a * .75})`};color:${a > .55 ? '#fff' : 'inherit'}">${fmt(r, 2)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}

P.box = () => {
    const nc = numCols(); if (!nc.length) return `<h3>박스플롯</h3><div class="ow-card">숫자 열이 없습니다.</div>`;
    const col = S.bcol ?? plotCols()[0][1], g = S.bgroup ?? (catCols()[0]?.[1] ?? '');
    return `<h3>박스플롯</h3><p class="ow-help">상자는 가운데 50%(Q1~Q3), 굵은 선은 중앙값, 수염 밖의 점은 이상치입니다. 그룹별로 나누면 라벨마다 값이 어떻게 다른지 비교할 수 있습니다.</p>
    <div class="ow-row"><label>값 <select id="ow-bcol">${opts(nc, col)}</select></label><label>그룹 <select id="ow-bg">${opts(catCols(), g, '나누지 않음')}</select></label></div>
    <div class="ow-card"><canvas id="ow-box" height="300"></canvas><div id="ow-boxstat" class="ow-small"></div></div>`;
};

P.hist = () => {
    const col = S.hcol ?? (plotCols()[0]?.[1] ?? 0), bins = S.hbins ?? 10;
    return `<h3>분포</h3><p class="ow-help">값이 어느 구간에 많이 모여 있는지 막대로 봅니다. 범주 열은 종류별 개수를 셉니다.</p>
    <div class="ow-row"><label>열 <select id="ow-hcol">${opts(S.ds.cols.map((c, i) => [c, i]), col)}</select></label>${S.ds.cols[col]?.type === 'num' ? `<label>구간 수 <input type="range" id="ow-hbins" min="4" max="30" value="${bins}"> <b>${bins}</b></label>` : ''}</div>
    <div class="ow-card"><div class="ow-chartbox"><canvas id="ow-hist"></canvas></div></div>`;
};

function defaults() {
    const ds = S.ds;
    if (S.target === null || S.target >= ds.cols.length) { const c = ds.cols.map((c, i) => [c, i]).reverse().find(([c]) => c.type === 'cat'); S.target = c ? c[1] : ds.cols.length - 1; }
    if (!S.features || S.features.some(i => i >= ds.cols.length)) S.features = ds.cols.map((_, i) => i).filter(i => i !== S.target && !isTimeCol(ds.cols[i].name));
    S.features = S.features.filter(i => i !== S.target);
    const auto = ds.cols[S.target].type === 'num' ? 'reg' : 'cls';
    if (!S.task || (S.task === 'reg' && ds.cols[S.target].type !== 'num')) S.task = auto;
}
const ALGO_HELP = {
    knn: '새 값과 가장 가까운 학습 데이터 k개를 보고 다수결(회귀는 평균)로 정합니다. 직관적이지만 데이터가 많으면 느립니다.',
    tree: '"온도 ≤ 26이면…"처럼 질문을 이어 가며 나눕니다. 규칙을 사람이 읽을 수 있고, 깊이를 키우면 외워 버리기(과적합) 쉽습니다.',
    linear: '입력에 가중치를 곱해 더하는 가장 단순한 모델입니다. 분류는 로지스틱 회귀, 회귀는 선형 회귀가 됩니다. 곧은 선으로 나눌 수 없는 문제는 못 풉니다.',
    nb: '라벨마다 값의 분포(평균·흩어짐)를 따로 배워 확률로 고릅니다. 데이터가 적어도 잘 되는 편입니다. 분류 전용.',
    mlp: '뉴런 층을 쌓은 인공신경망입니다. 곧은 선으로 나눌 수 없는 문제도 풀 수 있고, 학습하며 손실(틀린 정도)이 줄어드는 모습을 볼 수 있습니다.',
};
function paramsHTML(a) {
    const p = S.params[a];
    if (a === 'knn') return `<label>이웃 수 k <input class="ow-in" type="number" min="1" max="50" data-param="k" value="${p.k}"></label>`;
    if (a === 'tree') return `<label>최대 깊이 <input class="ow-in" type="number" min="1" max="12" data-param="maxDepth" value="${p.maxDepth}"></label><label>잎 최소 데이터 <input class="ow-in" type="number" min="1" max="50" data-param="minLeaf" value="${p.minLeaf}"></label>`;
    if (a === 'linear') return `<label>규제(L2) <input class="ow-in" type="number" min="0" max="10" step="0.001" data-param="l2" value="${p.l2}"></label>`;
    if (a === 'mlp') return `<label>은닉층 뉴런 <input class="ow-in" data-param="hidden" value="${p.hidden.join(',')}" title="쉼표로 층을 늘립니다. 예: 8,4"></label><label>반복(에포크) <input class="ow-in" type="number" min="10" max="2000" data-param="epochs" value="${p.epochs}"></label><label>학습률 <input class="ow-in" type="number" min="0.0001" max="1" step="0.001" data-param="lr" value="${p.lr}"></label><label>활성화 <select data-param="activation"><option value="relu"${p.activation === 'relu' ? ' selected' : ''}>ReLU</option><option value="tanh"${p.activation === 'tanh' ? ' selected' : ''}>tanh</option></select></label>`;
    return '<span class="ow-help">설정할 값이 없습니다.</span>';
}
P.model = () => {
    defaults();
    const ds = S.ds, tcol = ds.cols[S.target];
    const algos = `<label class="wf-algo-label">이 위젯에서 사용할 알고리즘<select name="ow-algo" aria-label="학습 알고리즘">${Object.entries(ML.ALGORITHMS).map(([k,a])=>`<option value="${k}" ${S.algo===k?'selected':''} ${a.tasks.includes(S.task)?'':'disabled'}>${a.name}</option>`).join('')}</select></label><p class="ow-help">${ALGO_HELP[S.algo]}</p>`;
    return `<h3>모델 학습</h3><p class="ow-help">무엇을 맞힐지(목표)와 무엇을 보고 맞힐지(입력)를 고른 뒤 알고리즘을 정합니다.</p>
    <div class="ow-grid2">
      <div class="ow-card"><h4>목표(정답) 열</h4><select id="ow-target">${opts(ds.cols.map((c, i) => [c, i]), S.target)}</select>
        <div class="ow-row"><label class="ow-chk"><input type="radio" name="ow-task" value="cls" ${S.task === 'cls' ? 'checked' : ''}> 분류 (라벨 맞히기)</label><label class="ow-chk"><input type="radio" name="ow-task" value="reg" ${S.task === 'reg' ? 'checked' : ''} ${tcol.type === 'num' ? '' : 'disabled'}> 회귀 (숫자 맞히기)</label></div>
        <h4>입력(특성) 열</h4><div class="ow-feats">${ds.cols.map((c, i) => i === S.target ? '' : `<label class="ow-chk"><input type="checkbox" data-feat="${i}" ${S.features.includes(i) ? 'checked' : ''}> ${esc(c.name)} <small>${c.type === 'num' ? '숫자' : '범주'}</small></label>`).join('')}</div></div>
      <div class="ow-card"><h4>알고리즘</h4><div class="ow-algos">${algos}</div><div class="ow-row ow-params">${paramsHTML(S.algo)}</div>
        <button class="aa-btn primary" data-act="train"><span class="material-symbols-rounded">model_training</span>학습하기</button></div>
    </div><div id="ow-result">${S.model ? resultHTML() : ''}</div>`;
};
function resultHTML() {
    const M = S.M, m = S.model, cv = S.cv;
    const score = cv ? (S.task === 'cls'
        ? `정확도 <b>${pct(cv.metrics.accuracy)}</b> · F1 ${cv.metrics.f1.toFixed(3)}`
        : `R² <b>${cv.metrics.r2.toFixed(3)}</b> · MAE ${fmt(cv.metrics.mae)} · RMSE ${fmt(cv.metrics.rmse)}`) : '';
    let extra = '';
    if (m.kind === 'tree') extra = `<h4>트리 규칙 (깊이 ${m.depth()}, 잎 ${m.leaves()}개)</h4><pre class="ow-pre">${esc(m.rules(M.names))}</pre>`;
    if (m.kind === 'linear' && S.task === 'reg') { const c = m.coefficients(M.names); extra = `<h4>식</h4><pre class="ow-pre">${esc(M.target)} = ${fmt(c.intercept)} ${c.terms.map(([n, b]) => `${b < 0 ? '−' : '+'} ${fmt(Math.abs(b))} × ${n}`).join(' ')}</pre>`; }
    if (m.kind === 'mlp') extra = `<h4>학습 손실 (내려갈수록 잘 배운 것)</h4><div class="ow-chartbox sm"><canvas id="ow-loss"></canvas></div>`;
    const region = S.task === 'cls' && M.names.length === 2 && M.specs.every(s => s.type === 'num') ? `<h4>판단 영역 (배경색 = 모델이 고르는 라벨)</h4><canvas id="ow-region" height="320"></canvas>` : '';
    return `<div class="ow-card ow-good"><b>학습 완료</b> · ${ML.ALGORITHMS[S.algo].name} · ${M.X.length}행으로 학습${M.dropped ? ` (결측 때문에 ${M.dropped}행 제외 — 결측치 위젯에서 고칠 수 있습니다)` : ''}
      <div>${S.evalOpt.method === 'cv' ? S.evalOpt.k + '겹 교차검증' : '학습 70% · 시험 30%'}: ${score}</div><div class="ow-row"><button class="aa-btn" data-view="eval">평가·비교 보기</button><button class="aa-btn" data-view="predict">예측해 보기</button><button class="aa-btn" data-view="pico">피코로 내보내기</button></div></div>${extra}${region}`;
}

P.eval = () => {
    if (!S.model) defaults();
    const o = S.evalOpt;
    return `<h3>평가·비교</h3><p class="ow-help">학습에 쓰지 않은 데이터로 얼마나 맞히는지 봅니다. 교차검증은 데이터를 ${o.k}조각으로 나눠 돌아가며 시험 봅니다.</p>
    <div class="ow-row"><label>방법 <select id="ow-emethod"><option value="cv"${o.method === 'cv' ? ' selected' : ''}>교차검증 (${o.k}겹)</option><option value="holdout"${o.method === 'holdout' ? ' selected' : ''}>나누기 (학습 70% : 시험 30%)</option></select></label>
      <button class="aa-btn primary" data-act="compare"><span class="material-symbols-rounded">leaderboard</span>모든 알고리즘 비교</button></div>
    <div id="ow-compare">${S.compare ? compareHTML() : '<div class="ow-card ow-help">같은 데이터·같은 나누기로 다섯 알고리즘을 공정하게 비교합니다. 기준선(가장 흔한 라벨/평균만 말하기)보다 나아야 의미가 있습니다.</div>'}</div>
    <div id="ow-detail">${S.cv ? detailHTML() : ''}</div>`;
};
function baseline(M) {
    const ev = ML.evaluate(() => ({ fit(X, y, task, labels) { this.v = task === 'reg' ? y.reduce((a, b) => a + b, 0) / y.length : labels.reduce((b, l) => (y.filter(v => v === l).length > y.filter(v => v === b).length ? l : b), labels[0]); return this; }, predict() { return this.v; } }), M, S.evalOpt);
    return ev.metrics;
}
function compareHTML() {
    const c = S.compare, cls = c.task === 'cls';
    const best = c.rows.filter(r => r.m).reduce((b, r) => (!b || (cls ? r.m.accuracy > b.m.accuracy : r.m.r2 > b.m.r2) ? r : b), null);
    const row = r => r.err ? `<tr class="ow-dim"><th>${esc(r.name)}</th><td colspan="4">${esc(r.err)}</td><td></td></tr>`
        : `<tr class="${best === r ? 'ow-best' : ''}${r.base ? ' ow-dim' : ''}"><th>${esc(r.name)}${best === r ? ' 🏆' : ''}</th>${cls ? `<td>${pct(r.m.accuracy)}</td><td>${r.m.precision.toFixed(3)}</td><td>${r.m.recall.toFixed(3)}</td><td>${r.m.f1.toFixed(3)}</td>` : `<td>${r.m.r2.toFixed(3)}</td><td>${fmt(r.m.mae)}</td><td>${fmt(r.m.rmse)}</td><td></td>`}<td>${r.ms ?? ''}</td></tr>`;
    return `<div class="ow-tablewrap"><table class="ow-table ow-cmp"><thead><tr><th>알고리즘</th>${cls ? '<th>정확도</th><th>정밀도</th><th>재현율</th><th>F1</th>' : '<th>R²</th><th>MAE</th><th>RMSE</th><th></th>'}<th>시간(ms)</th></tr></thead><tbody>${c.rows.map(row).join('')}</tbody></table></div><p class="ow-help">${esc(c.note)}</p>`;
}
function detailHTML() {
    const cv = S.cv, M = S.M;
    if (S.task === 'cls') {
        const cm = cv.metrics.cm, mx = Math.max(1, ...cm.flat());
        return `<h4>혼동행렬 — ${ML.ALGORITHMS[S.algo].name} (세로: 실제, 가로: 예측)</h4><div class="ow-tablewrap"><table class="ow-table ow-cm"><thead><tr><th>실제 \\ 예측</th>${M.labels.map(l => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${cm.map((r, i) => `<tr><th>${esc(M.labels[i])}</th>${r.map((v, j) => `<td style="background:rgba(${i === j ? '30,107,58' : '197,48,48'},${v / mx * .8});color:${v / mx > .5 ? '#fff' : 'inherit'}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="ow-tablewrap"><table class="ow-table"><thead><tr><th>라벨</th><th>정밀도</th><th>재현율</th><th>F1</th><th>개수</th></tr></thead><tbody>${cv.metrics.per.map(p => `<tr><th>${esc(p.label)}</th><td>${p.precision.toFixed(3)}</td><td>${p.recall.toFixed(3)}</td><td>${p.f1.toFixed(3)}</td><td>${p.support}</td></tr>`).join('')}</tbody></table></div>
        <p class="ow-help">정밀도: "덥다"라고 한 것 중 진짜 덥다의 비율. 재현율: 진짜 덥다 중 맞힌 비율.</p>`;
    }
    return `<h4>실제값 vs 예측값 — ${ML.ALGORITHMS[S.algo].name}</h4><p class="ow-help">점이 대각선에 가까울수록 정확합니다.</p><div class="ow-chartbox"><canvas id="ow-avp"></canvas></div>`;
}

P.predict = () => {
    const M = S.M;
    const inputs = M.specs.map((s, k) => s.type === 'num'
        ? `<label>${esc(s.name)} <input class="ow-in" type="number" step="any" data-pin="${k}" value="${fmt(M.X.reduce((a, r) => a + r[M.names.indexOf(s.name)], 0) / M.X.length, 2)}"></label>`
        : `<label>${esc(s.name)} <select data-pin="${k}">${s.cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>`).join('');
    return `<h3>예측</h3><p class="ow-help">값을 바꿔 넣고 모델이 무엇이라고 하는지 확인합니다. 처음 값은 학습 데이터의 평균입니다.</p>
    <div class="ow-card"><div class="ow-row ow-params">${inputs}</div><button class="aa-btn primary" data-act="predict"><span class="material-symbols-rounded">bolt</span>예측</button><div id="ow-pout" class="ow-pout"></div></div>`;
};
P.pico = () => {
    let note = '';
    try { exportModelToMicroPython(S.model, S.M); } catch (e) { note = e.message; }
    return `<h3>피코로 내보내기</h3><p class="ow-help">학습한 ${ML.ALGORITHMS[S.algo].name} 모델을 MicroPython 코드로 바꿉니다. 피코가 컴퓨터 없이 혼자 판단합니다. <code>read_features()</code>만 센서에 맞게 고치면 됩니다.</p>
    ${note ? `<div class="ow-card ow-badc">${esc(note)}</div>` : `<div class="ow-row"><button class="aa-btn primary" data-act="toeditor"><span class="material-symbols-rounded">input</span>코드를 편집기로</button><button class="aa-btn" data-act="todownload"><span class="material-symbols-rounded">download</span>main.py 다운로드</button></div><pre class="ow-pre ow-code">${esc(exportModelToMicroPython(S.model, S.M).slice(0, 2500))}${exportModelToMicroPython(S.model, S.M).length > 2500 ? '\n…' : ''}</pre>`}`;
};

// ── 그리기 ──────────────────────────────────────────────────────
function chart(id, cfg) { const el = document.getElementById(id); if (!el || !window.Chart) return null; const c = new window.Chart(el, cfg); charts.push(c); return c; }
function groupsOf(colorIdx, idxs) {
    if (colorIdx === '' || colorIdx === null || colorIdx === undefined) return [['전체', idxs]];
    const g = new Map(); idxs.forEach(i => { const k = S.ds.rows[i][colorIdx]; const key = k === null ? '결측' : String(k); (g.get(key) || g.set(key, []).get(key)).push(i); });
    return [...g.entries()].slice(0, 12);
}
const D = {};
D.poster = drawPoster;
D.scatter = () => {
    const x = +$('#ow-sx').value, y = +$('#ow-sy').value, c = $('#ow-sc').value === '' ? '' : +$('#ow-sc').value;
    const idx = S.ds.rows.map((r, i) => i).filter(i => S.ds.rows[i][x] !== null && S.ds.rows[i][y] !== null);
    const datasets = groupsOf(c, idx).map(([name, ids], k) => ({ label: name, data: ids.map(i => ({ x: S.ds.rows[i][x], y: S.ds.rows[i][y] })), backgroundColor: PALETTE[k % PALETTE.length] + 'CC', pointRadius: 4 }));
    const r = ML.pearson(S.ds, x, y);
    if (S.strend && idx.length > 2) {
        const mx = idx.reduce((s, i) => s + S.ds.rows[i][x], 0) / idx.length, my = idx.reduce((s, i) => s + S.ds.rows[i][y], 0) / idx.length;
        const b = idx.reduce((s, i) => s + (S.ds.rows[i][x] - mx) * (S.ds.rows[i][y] - my), 0) / (idx.reduce((s, i) => s + (S.ds.rows[i][x] - mx) ** 2, 0) || 1);
        const xs = idx.map(i => S.ds.rows[i][x]), lo = Math.min(...xs), hi = Math.max(...xs);
        datasets.push({ type: 'line', label: `추세선 y = ${fmt(b)}x ${my - b * mx < 0 ? '−' : '+'} ${fmt(Math.abs(my - b * mx))}`, data: [{ x: lo, y: my + b * (lo - mx) }, { x: hi, y: my + b * (hi - mx) }], borderColor: '#1E1A14', borderWidth: 2, pointRadius: 0 });
    }
    $('#ow-r').innerHTML = `점 ${idx.length}개 · 상관계수 r = <b>${fmt(r, 3)}</b> (${!isFinite(r) ? '계산 불가' : Math.abs(r) > .7 ? '강한' : Math.abs(r) > .4 ? '중간' : '약한'} ${r >= 0 ? '양' : '음'}의 관계)`;
    chart('ow-scatter', { type: 'scatter', data: { datasets }, options: { animation: false, maintainAspectRatio: false, scales: { x: { title: { display: true, text: S.ds.cols[x].name } }, y: { title: { display: true, text: S.ds.cols[y].name } } } } });
};
function drawBoxes(canvas, groups, title) {
    if (!canvas) return [];
    const w = canvas.width = canvas.parentElement.clientWidth - 24, h = canvas.height;
    const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, w, h);
    const stats = groups.map(([name, vals]) => { const s = vals.slice().sort((a, b) => a - b); const q1 = ML.quantile(s, .25), q3 = ML.quantile(s, .75), iqr = q3 - q1, lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
        const inside = s.filter(v => v >= lo && v <= hi); return { name, n: s.length, q1, med: ML.quantile(s, .5), q3, wl: inside[0] ?? q1, wh: inside[inside.length - 1] ?? q3, out: s.filter(v => v < lo || v > hi) }; }).filter(s => s.n);
    if (!stats.length) return [];
    const all = stats.flatMap(s => [s.wl, s.wh, ...s.out]), min = Math.min(...all), max = Math.max(...all), pad = (max - min) * .06 || 1;
    const L = 60, T = 14, B = 34, Y = v => T + (h - T - B) * (1 - (v - (min - pad)) / (max - min + 2 * pad));
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#6E5F49'; ctx.strokeStyle = '#E8DFD0';
    for (let k = 0; k <= 4; k++) { const v = min - pad + (max - min + 2 * pad) * k / 4, yy = Y(v); ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(w, yy); ctx.stroke(); ctx.fillText(String(+v.toPrecision(4)), 4, yy + 4); }
    const bw = Math.min(90, (w - L) / stats.length * .5);
    stats.forEach((s, k) => {
        const cx = L + (w - L) * (k + .5) / stats.length, col = PALETTE[k % PALETTE.length];
        ctx.strokeStyle = '#1E1A14'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx, Y(s.wl)); ctx.lineTo(cx, Y(s.q1)); ctx.moveTo(cx, Y(s.q3)); ctx.lineTo(cx, Y(s.wh)); ctx.moveTo(cx - bw / 4, Y(s.wl)); ctx.lineTo(cx + bw / 4, Y(s.wl)); ctx.moveTo(cx - bw / 4, Y(s.wh)); ctx.lineTo(cx + bw / 4, Y(s.wh)); ctx.stroke();
        ctx.fillStyle = col + '55'; ctx.fillRect(cx - bw / 2, Y(s.q3), bw, Y(s.q1) - Y(s.q3)); ctx.strokeRect(cx - bw / 2, Y(s.q3), bw, Y(s.q1) - Y(s.q3));
        ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(cx - bw / 2, Y(s.med)); ctx.lineTo(cx + bw / 2, Y(s.med)); ctx.stroke();
        ctx.fillStyle = '#C53030'; s.out.forEach(v => { ctx.beginPath(); ctx.arc(cx, Y(v), 4, 0, 7); ctx.fill(); });
        ctx.fillStyle = '#1E1A14'; ctx.textAlign = 'center'; ctx.fillText(`${s.name} (${s.n})`, cx, h - 12); ctx.textAlign = 'left';
    });
    if (title) { ctx.fillStyle = '#6E5F49'; ctx.fillText(title, L, 11); }
    return stats;
}
D.box = () => {
    const col = +$('#ow-bcol').value, g = $('#ow-bg').value === '' ? '' : +$('#ow-bg').value;
    const idx = S.ds.rows.map((_, i) => i).filter(i => S.ds.rows[i][col] !== null);
    const stats = drawBoxes($('#ow-box'), groupsOf(g, idx).map(([n, ids]) => [n, ids.map(i => S.ds.rows[i][col])]), S.ds.cols[col].name);
    $('#ow-boxstat').innerHTML = stats.map(s => `<b>${esc(s.name)}</b>: Q1 ${fmt(s.q1)} · 중앙값 ${fmt(s.med)} · Q3 ${fmt(s.q3)} · 이상치 ${s.out.length}개`).join('<br>');
};
D.outlier = () => {
    const c = $('#ow-obox'); if (!c) return;
    const list = numCols().map(([cc, i]) => [i, ML.outlierRows(S.ds, i, S.outlier).rows.length]);
    const pick = (list.find(([, n]) => n) || list[0])[0];
    drawBoxes(c, [[S.ds.cols[pick].name, S.ds.rows.map(r => r[pick]).filter(v => v !== null)]]);
};
D.hist = () => {
    const col = +$('#ow-hcol').value, c = S.ds.cols[col], vals = S.ds.rows.map(r => r[col]).filter(v => v !== null);
    let labels, counts;
    if (c.type === 'num' && vals.length) {
        const bins = S.hbins ?? 10, lo = Math.min(...vals), hi = Math.max(...vals), w = (hi - lo) / bins || 1;
        counts = Array(bins).fill(0); vals.forEach(v => counts[Math.min(bins - 1, Math.floor((v - lo) / w))]++);
        labels = counts.map((_, k) => `${+(lo + k * w).toPrecision(3)}~${+(lo + (k + 1) * w).toPrecision(3)}`);
    } else { const d = ML.describe(S.ds, col); labels = d.counts.map(x => x[0]); counts = d.counts.map(x => x[1]); }
    chart('ow-hist', { type: 'bar', data: { labels, datasets: [{ label: c.name, data: counts, backgroundColor: '#D95F00AA' }] }, options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { title: { display: true, text: '개수' } } } } });
};
const xAxis = () => { const tc = timeCol(); return S.ds.rows.map((r, k) => tc >= 0 && r[tc] !== null ? r[tc] : k + 1); };
const ma = (v, w) => v.map((_, i) => { const s = v.slice(Math.max(0, i - w + 1), i + 1).filter(x => x !== null); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; });
D.line = () => {
    const xs = xAxis(), cols = S.lcols || [], w = S.lma || 0;
    const ranges = cols.map(i => { const d = ML.describe(S.ds, i); return d.max - d.min; }), big = Math.max(...ranges, 0);
    const ds = []; cols.forEach((ci, k) => { const v = S.ds.rows.map(r => r[ci]), axis = big && ranges[k] < big / 20 ? 'y1' : 'y', col = PALETTE[k % PALETTE.length];
        ds.push({ label: S.ds.cols[ci].name, data: v, borderColor: col + (w ? '66' : ''), backgroundColor: col + '22', borderWidth: w ? 1 : 1.8, pointRadius: v.length > 120 ? 0 : 2, spanGaps: false, yAxisID: axis });
        if (w) ds.push({ label: `${S.ds.cols[ci].name} 이동평균(${w})`, data: ma(v, w), borderColor: col, borderWidth: 2.4, pointRadius: 0, spanGaps: true, yAxisID: axis }); });
    const right = ds.some(d => d.yAxisID === 'y1');
    chart('ow-line', { type: 'line', data: { labels: xs, datasets: ds }, options: { animation: false, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { position: 'left' }, ...(right ? { y1: { position: 'right', grid: { drawOnChartArea: false } } } : {}) } } });
    const miss = cols.reduce((s, i) => s + ML.missingSummary(S.ds).perCol[i], 0);
    $('#ow-lstat').textContent = `${S.ds.rows.length}개 시점${miss ? ` · 빈 값 ${miss}개는 선이 끊겨 보여요` : ''}${right ? ' · 값의 범위가 작은 열은 오른쪽 축' : ''}`;
};
D.bar = () => {
    const g = +$('#ow-bgcol').value, vs = $('#ow-bvcol').value, v = vs === '' ? null : +vs, how = $('#ow-bhow').value;
    const groups = {}; S.ds.rows.forEach(r => { if (r[g] === null) return; (groups[r[g]] ||= []).push(v === null ? 1 : r[v]); });
    const labels = Object.keys(groups).sort(), stat = labels.map(k => { const a = groups[k].filter(x => x !== null && x !== undefined); const n = a.length, m = n ? a.reduce((p, q) => p + q, 0) / n : 0; const sd = n > 1 ? Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / (n - 1)) : 0; return { n: groups[k].length, m, sum: a.reduce((p, q) => p + q, 0), sd }; });
    const val = s => how === 'count' || v === null ? s.n : how === 'sum' ? s.sum : s.m;
    const errBars = { id: 'err', afterDatasetsDraw(c) { if (how !== 'mean' || v === null) return; const { ctx, scales: { y } } = c, meta = c.getDatasetMeta(0); ctx.save(); ctx.strokeStyle = '#1e1a14'; ctx.lineWidth = 1.5;
        meta.data.forEach((b, k) => { const s = stat[k], t = y.getPixelForValue(s.m + s.sd), u = y.getPixelForValue(s.m - s.sd); ctx.beginPath(); ctx.moveTo(b.x, t); ctx.lineTo(b.x, u); ctx.moveTo(b.x - 6, t); ctx.lineTo(b.x + 6, t); ctx.moveTo(b.x - 6, u); ctx.lineTo(b.x + 6, u); ctx.stroke(); }); ctx.restore(); } };
    chart('ow-bar', { type: 'bar', data: { labels: labels.map((l, k) => `${l} (${stat[k].n})`), datasets: [{ label: v === null ? '개수' : `${S.ds.cols[v].name} ${{ mean: '평균', sum: '합', count: '개수' }[how]}`, data: stat.map(val), backgroundColor: labels.map((_, k) => PALETTE[k % PALETTE.length] + 'BB') }] },
        options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: true } } }, plugins: [errBars] });
};
D.missmap = () => {
    const cv = $('#ow-missmap'); if (!cv) return; const ds = S.ds, W = cv.parentElement.clientWidth - 4, rows = ds.rows.length, cols = ds.cols.length;
    cv.width = Math.max(200, W); cv.height = Math.min(320, Math.max(120, rows)); const ctx = cv.getContext('2d'), cw = cv.width / cols, rh = cv.height / rows;
    ctx.fillStyle = '#e8f3e8'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#d64545';
    ds.rows.forEach((r, k) => r.forEach((v, i) => { if (v === null) ctx.fillRect(i * cw, k * rh, Math.max(1, cw - 1), Math.max(1, rh)); }));
    ctx.strokeStyle = '#ffffff'; for (let i = 1; i < cols; i++) { ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, cv.height); ctx.stroke(); }
};
D.smooth = () => {
    const ci = +$('#ow-smcol').value, w = +$('#ow-smwin').value, kind = $('#ow-smkind').value, xs = xAxis();
    const sm = ML.smoothCol(S.ds, ci, w, kind, true).rows.map(r => r[ci]);
    chart('ow-smooth', { type: 'line', data: { labels: xs, datasets: [{ label: '원래 값', data: S.ds.rows.map(r => r[ci]), borderColor: '#9a8a75', borderWidth: 1, pointRadius: 0 }, { label: `${kind === 'median' ? '이동 중앙값' : '이동 평균'}(${w})`, data: sm, borderColor: '#D95F00', borderWidth: 2.4, pointRadius: 0, spanGaps: true }] },
        options: { animation: false, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 10 } } } } });
};
D.model = () => {
    if (!S.model) return;
    if (S.model.kind === 'mlp') chart('ow-loss', { type: 'line', data: { labels: S.model.loss.map((_, i) => i + 1), datasets: [{ label: '손실', data: S.model.loss, borderColor: '#D95F00', pointRadius: 0 }] }, options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: '에포크' }, ticks: { maxTicksLimit: 8 } } } } });
    const cv = $('#ow-region'); if (!cv) return;
    const M = S.M, W = cv.width = cv.parentElement.clientWidth - 24, H = cv.height, ctx = cv.getContext('2d');
    const xs = M.X.map(r => r[0]), ys = M.X.map(r => r[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], px = (x1 - x0) * .05 || 1, py = (y1 - y0) * .05 || 1;
    const X = v => 40 + (W - 50) * (v - x0 + px) / (x1 - x0 + 2 * px), Y = v => 10 + (H - 40) * (1 - (v - y0 + py) / (y1 - y0 + 2 * py));
    const G = 70, cw = (W - 50) / G, ch = (H - 40) / G;
    for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
        const vx = x0 - px + (x1 - x0 + 2 * px) * (a + .5) / G, vy = y1 + py - (y1 - y0 + 2 * py) * (b + .5) / G;
        ctx.fillStyle = PALETTE[M.labels.indexOf(String(S.model.predict([vx, vy]))) % PALETTE.length] + '33'; ctx.fillRect(40 + a * cw, 10 + b * ch, cw + 1, ch + 1);
    }
    M.X.forEach((r, i) => { ctx.fillStyle = PALETTE[M.labels.indexOf(M.y[i]) % PALETTE.length]; ctx.beginPath(); ctx.arc(X(r[0]), Y(r[1]), 3.5, 0, 7); ctx.fill(); });
    ctx.fillStyle = '#1E1A14'; ctx.font = '12px sans-serif'; ctx.fillText(M.names[0] + ' →', W / 2, H - 8); ctx.save(); ctx.translate(12, H / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(M.names[1] + ' →', 0, 0); ctx.restore();
    M.labels.forEach((l, k) => { ctx.fillStyle = PALETTE[k % PALETTE.length]; ctx.fillRect(48 + k * 90, 14, 10, 10); ctx.fillStyle = '#1E1A14'; ctx.fillText(l, 62 + k * 90, 23); });
};
D.eval = () => {
    if (!S.cv || S.task !== 'reg') return;
    const a = S.cv.actual, p = S.cv.pred, lo = Math.min(...a, ...p), hi = Math.max(...a, ...p);
    chart('ow-avp', { type: 'scatter', data: { datasets: [{ label: '시험 데이터', data: a.map((v, i) => ({ x: v, y: p[i] })), backgroundColor: '#1A4D8CAA' }, { type: 'line', label: '완벽한 예측', data: [{ x: lo, y: lo }, { x: hi, y: hi }], borderColor: '#D95F00', pointRadius: 0 }] }, options: { animation: false, maintainAspectRatio: false, scales: { x: { title: { display: true, text: '실제값' } }, y: { title: { display: true, text: '예측값' } } } } });
};

// ── 동작 ────────────────────────────────────────────────────────
function train() {
    defaults();
    if (!S.features.length) throw new Error('입력(특성) 열을 하나 이상 고르세요.');
    const M = ML.buildMatrix(S.ds, S.features, S.target, { task: S.task });
    if (M.X.length < 4) throw new Error(`학습할 수 있는 행이 ${M.X.length}개뿐입니다. 결측치를 먼저 고치세요.`);
    if (M.task === 'cls' && M.labels.length < 2) throw new Error('목표 열에 라벨이 2종류 이상 있어야 합니다.');
    if (M.task === 'cls' && M.labels.length > 20) throw new Error(`목표 열의 종류가 ${M.labels.length}개입니다. 숫자라면 "회귀"를 고르세요.`);
    const A = ML.ALGORITHMS[S.algo]; if (!A.tasks.includes(M.task)) throw new Error(`${A.name}은(는) 회귀에 쓸 수 없습니다.`);
    S.M = M; S.model = A.make(S.params[S.algo]).fit(M.X, M.y, M.task, M.labels);
    S.cv = ML.evaluate(() => A.make(S.params[S.algo]), M, S.evalOpt); S.compare = null;
}
function compare() {
    if (!S.M) train();
    const M = S.M, rows = [];
    for (const [k, A] of Object.entries(ML.ALGORITHMS)) {
        if (!A.tasks.includes(M.task)) { rows.push({ name: A.name, err: '분류 전용' }); continue; }
        const t = performance.now();
        try { rows.push({ key: k, name: A.name, m: ML.evaluate(() => A.make(S.params[k]), M, S.evalOpt).metrics, ms: Math.round(performance.now() - t) }); } catch (e) { rows.push({ name: A.name, err: e.message }); }
    }
    rows.push({ name: M.task === 'cls' ? '기준선: 가장 흔한 라벨' : '기준선: 평균값', m: baseline(M), base: true });
    S.compare = { task: M.task, rows, note: `${M.X.length}행 · ${S.evalOpt.method === 'cv' ? S.evalOpt.k + '겹 교차검증' : '70:30 나누기'} · 같은 나누기(시드 42) · 각 알고리즘의 지금 설정값 사용` };
}
function act(a, el) {
    const ds = S.ds;
    if (a === 'logged') { const csv = buildCSV(); if (!csv) throw new Error('수집된 센서 데이터가 없습니다.'); load(csv, '수집된 센서 데이터'); S.view = 'table'; }
    else if (a === 'paste') { load($('#ow-paste').value, '붙여넣은 표'); S.view = 'table'; }
    else if (a === 'undo') { if (S.history.length) { S.ds = S.history.pop(); S.model = null; S.M = null; S.cv = null; S.compare = null; msg('되돌렸습니다.'); } }
    else if (a === 'reset') { S.history = []; S.ds = S.original; S.model = null; S.M = null; S.cv = null; S.compare = null; msg('처음 데이터로 돌아갔습니다.'); }
    else if (a === 'download') { const b = new Blob(['\uFEFF' + ML.toCSV(ds)], { type: 'text/csv;charset=utf-8' }); const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = 'data_cleaned.csv'; document.body.append(l); l.click(); l.remove(); }
    else if (a === 'fill') {
        const ci = +el.dataset.col, m = $(`[data-fill="${ci}"]`).value, before = ML.missingSummary(ds).perCol[ci];
        if (m === 'drop') setDS(ML.dropMissingRows(ds, [ci]));
        else { const v = $(`[data-fillv="${ci}"]`).value; if (m === 'value' && v.trim() === '') throw new Error('채울 값을 입력하세요.'); setDS(ML.fillMissing(ds, ci, m, v)); }
        msg(`${ds.cols[ci].name}: 결측 ${before}개를 고쳤습니다.`);
    } else if (a === 'fillall') {
        let d = ds; d.cols.forEach((c, i) => { d = ML.fillMissing(d, i, c.type === 'num' ? 'median' : 'mode'); }); setDS(d); msg('모든 결측을 채웠습니다.');
    } else if (a === 'dropall') { const n = ds.rows.length; setDS(ML.dropMissingRows(ds)); msg(`${n - S.ds.rows.length}행을 삭제했습니다.`); }
    else if (a === 'oapply') { const ci = +el.dataset.col, how = $(`[data-oact="${ci}"]`).value, n = ML.outlierRows(ds, ci, S.outlier).rows.length; setDS(ML.fixOutliers(ds, ci, how, S.outlier)); msg(`${ds.cols[ci].name}: 이상치 ${n}개를 ${how === 'remove' ? '행째 삭제' : how === 'clip' ? '경계값으로 잘랐' : '결측으로 바꿨'}습니다.`); }
    else if (a === 'smooth') { const ci = +$('#ow-smcol').value, w = +$('#ow-smwin').value, kind = $('#ow-smkind').value, rep = el.dataset.mode === 'replace'; setDS(ML.smoothCol(ds, ci, w, kind, rep)); msg(rep ? `${ds.cols[ci].name}을(를) 부드럽게 바꿨습니다.` : `새 열 '${S.ds.cols.at(-1).name}'을(를) 붙였습니다.`); }
    else if (a === 'filter') { const ci = +$('#ow-fcol').value, op = $('#ow-fop').value, n = ds.rows.length; S.fa = $('#ow-fa')?.value ?? ''; S.fb = $('#ow-fb')?.value ?? ''; if (op !== 'skip' && S.fa.trim() === '') throw new Error('비교할 값을 넣으세요.'); const out = ML.filterRows(ds, ci, op, S.fa, S.fb); if (!out.rows.length) throw new Error('조건에 맞는 행이 없어요. 조건을 바꿔 보세요.'); setDS(out); msg(`${n - out.rows.length}행을 빼고 ${out.rows.length}행을 남겼습니다.`); }
    else if (a === 'scale') { const cis = (S.scols || []).filter(i => ds.cols[i]?.type === 'num'); if (!cis.length) throw new Error('정규화할 열을 하나 이상 체크하세요.'); setDS(ML.scaleCols(ds, cis, $('#ow-skind').value, el.dataset.mode === 'replace')); msg(`${cis.length}개 열을 정규화했습니다.`); }
    else if (a === 'heatpick') { const x = +el.dataset.x, y = +el.dataset.y; if (x === y) return; navigateType('scatter'); S.sx = x; S.sy = y; render(); return; }
    else if (a === 'train') { train(); msg('학습했습니다.'); }
    else if (a === 'compare') { compare(); msg('비교를 마쳤습니다.'); }
    else if (a === 'predict') {
        const vals = S.M.specs.map((s, k) => { const e = $(`[data-pin="${k}"]`); if (s.type === 'num') { const v = parseFloat(e.value); if (!isFinite(v)) throw new Error(`${s.name} 값을 숫자로 넣으세요.`); return v; } return e.value; });
        const row = S.M.encode(vals), out = $('#ow-pout');
        if (S.task === 'cls') {
            const label = S.model.predict(row), pr = S.model.proba ? S.model.proba(row) : null;
            out.innerHTML = `<div class="ow-pred">예측: <b>${esc(label)}</b></div>` + (pr ? S.M.labels.map((l, k) => `<div class="ow-prob"><span>${esc(l)}</span><div class="ow-bar"><span style="width:${(pr[l] * 100).toFixed(1)}%;background:${PALETTE[k % PALETTE.length]}"></span></div><b>${(pr[l] * 100).toFixed(0)}%</b></div>`).join('') : '');
        } else out.innerHTML = `<div class="ow-pred">예측값: <b>${fmt(S.model.predict(row))}</b></div>`;
        return;
    } else if (a === 'toeditor') { setCode(exportModelToMicroPython(S.model, S.M)); msg('코드를 편집기에 넣었습니다. read_features()를 센서에 맞게 고친 뒤 Run 하세요.'); return; }
    else if (a === 'todownload') { const b = new Blob([exportModelToMicroPython(S.model, S.M)], { type: 'text/x-python;charset=utf-8' }); const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = 'main.py'; document.body.append(l); l.click(); l.remove(); msg('main.py를 저장했습니다.'); return; }
    render();
}


export function render() {
    if (!canvasUI) return;
    saveActive(); killCharts();
    if (!activeId || !selectedNode()) { canvasUI.render(); return; }
    const rec=workflow.resolve(activeId);
    restoreState(rec.state); S.view=selectedNode().type;
    renderFlow();
    const blocked=rec.problem || needs(S.view);
    if(blocked) {
        const edge=incoming(workflow.graph,activeId);
        $('#ow-panel').innerHTML=`<div class="wf-empty"><b>${esc(blocked)}</b><p>왼쪽 점에 들어오는 연결을 확인하세요. 위쪽 ‘입력 연결’ 메뉴로도 연결할 수 있어요.</p>${edge?`<button type="button" class="aa-btn primary" data-upstream="${edge.from}">앞 위젯 열기 →</button>`:''}</div>`;
        return;
    }
    $('#ow-panel').innerHTML=P[S.view]();
    const changed=$('#ow-panel').dataset.node!==activeId;
    $('#ow-panel').dataset.node=activeId;
    if(changed&&!matchMedia('(prefers-reduced-motion: reduce)').matches)$('#ow-panel').animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:160,easing:'ease-out'});
    try {D[S.view]?.();} catch(e){console.error('draw',e);}
    // defaults() may initialize model parameters while rendering.
    saveActive();
}

export function initOrange(root) {
    workspaceRoot=root;root.classList.add('wf-root');
    workflow=new WorkflowState(createGraph(),freshState);
    activeId=workflow.graph.nodes[0].id;restoreState(workflow.resolve(activeId).state);
    canvasUI=mountWorkflow(root,{
        graph:()=>workflow.graph,icon,info:widgetInfo,select:selectWidget,next:nextStep,advance:advanceStep,
        canUndo:()=>undoGraph.length>0,
        connect(from,to) {snapshotGraph();try{connect(workflow.graph,from,to);syncAfterGraphChange();}catch(e){undoGraph.pop();throw e;}},
        disconnect(to) {snapshotGraph();disconnect(workflow.graph,to);syncAfterGraphChange();},
        add(type,x,y,algo,from,addedAtPoint) {
            snapshotGraph();
            try{
                const node=addNode(workflow.graph,type,Math.max(16,Math.min(2200,x)),Math.max(16,Math.min(1400,y)),algo);
                // 연결할 앞 위젯을 정하지 않았으면: 지금 열린 위젯 → 그 앞 위젯 → 데이터 위젯 순으로 이을 수 있는 것에 자동 연결
                const pick=from||[activeId,incoming(workflow.graph,activeId||'')?.from,...workflow.graph.nodes.filter(n=>n.type==='data').map(n=>n.id)].find(id=>id&&id!==node.id&&!connectionProblem(workflow.graph,id,node.id));
                if(pick && !connectionProblem(workflow.graph,pick,node.id))connect(workflow.graph,pick,node.id);
                // 빈 자리 찾기: 이어진 위젯 오른쪽부터, 겹치면 아래로(위젯 약 150×150)
                const src=workflow.graph.nodes.find(n=>n.id===pick), busy=(x,y)=>y<16||workflow.graph.nodes.some(n=>n!==node&&Math.abs(n.x-x)<170&&Math.abs(n.y-y)<150);
                if(src&&!addedAtPoint){let x=src.x+210,y=src.y,k=0;while(busy(x,y)&&k<40){k++;if(k%7===0){x+=210;y=src.y;continue;}y=src.y+Math.ceil((k%7)/2)*160*((k%7)%2?1:-1);}node.x=Math.max(16,x);node.y=Math.max(16,y);}
                canvasUI.announce(pick?'위젯을 추가하고 앞 위젯과 이었습니다. 다른 위젯과 이으려면 왼쪽 입력 점을 바꾸세요.':'위젯을 추가했습니다. 왼쪽 입력 점에 앞 위젯을 연결하세요.');
                return node.id;
            }catch(e){undoGraph.pop();throw e;}
        },
        remove(id) {snapshotGraph();removeNode(workflow.graph,id);if(activeId===id)activeId=null;syncAfterGraphChange();},
        undo() {
            if(!undoGraph.length)return;saveActive();workflow.graph=undoGraph.pop();
            if(!selectedNode())activeId=workflow.graph.nodes[0]?.id;
            syncAfterGraphChange();canvasUI.announce('위젯과 연결 구성을 되돌렸습니다.');
        },
        arrange() {
            snapshotGraph();
            const depth=id=>{const e=incoming(workflow.graph,id);return e?depth(e.from)+1:0;},used={};
            workflow.graph.nodes.forEach(n=>{const d=depth(n.id);n.x=60+d*210;n.y=60+(used[d]||0)*190;used[d]=(used[d]||0)+1;});
        },
        template(kind) {
            snapshotGraph();
            const source=workflow.graph.nodes.find(n=>n.type==='data'&&workflow.resolve(n.id).state.ds);
            const data=source?workflow.resolve(source.id).state.ds:null;
            workflow.graph=createGraph(kind);activeId=workflow.graph.nodes[0].id;
            restoreState(workflow.resolve(activeId).state);
            if(data){S.ds=data;S.original=data;}
            render();canvasUI.announce('예시 흐름을 바꿨습니다. 불러온 원본 자료는 유지됩니다.');
        },
    });
    root.addEventListener('click', e => {
        const t = e.target.closest('button,[data-view]'); if (!t || t.disabled) return;
        try {
            if (t.dataset.upstream) { canvasUI.open(t.dataset.upstream); return; }
            if (t.dataset.view) { navigateType(t.dataset.view); return; }
            if (t.dataset.sample) { load(SAMPLES[t.dataset.sample].csv(), SAMPLES[t.dataset.sample].label.replace(/^\S+\s/, '')); S.view = 'table'; render(); return; }
            if (t.dataset.page) { S.page += +t.dataset.page; render(); return; }
            if (t.dataset.type) { const ci = +t.dataset.type, ds = ML.cloneDS(S.ds), c = ds.cols[ci];
                if (c.type === 'cat') { const bad = ds.rows.filter(r => r[ci] !== null && !isFinite(Number(r[ci]))).length; if (bad) throw new Error(`숫자로 바꿀 수 없는 값이 ${bad}개 있습니다.`); ds.rows.forEach(r => { if (r[ci] !== null) r[ci] = Number(r[ci]); }); c.type = 'num'; }
                else { ds.rows.forEach(r => { if (r[ci] !== null) r[ci] = String(r[ci]); }); c.type = 'cat'; }
                setDS(ds); render(); return; }
            if (t.dataset.act) act(t.dataset.act, t);
        } catch (err) { msg(err.message, 'bad'); }
    });
    root.addEventListener('change', e => {
        const t = e.target;
        try {
            if (t.id === 'ow-file') {
                const f=t.files[0], owner=activeId; if(!f)return;
                const r=new FileReader();
                r.onload=()=>{try{
                    if(!workflow.graph.nodes.some(n=>n.id===owner))return;
                    canvasUI.open(owner);
                    load(r.result,f.name);render();
                }catch(err){msg(err.message,'bad');}};
                r.onerror=()=>canvasUI.announce('파일을 읽지 못했습니다. CSV 파일을 다시 선택해 주세요.');
                r.readAsText(f);return;
            }
            if (t.dataset.fill !== undefined) { $(`[data-fillv="${t.dataset.fill}"]`).hidden = t.value !== 'value'; return; }
            if (t.id === 'ow-omethod') { S.outlier = ['iqr', 'mad', 'roll'].includes(t.value) ? { method: t.value, z: 3 } : { method: 'z', z: t.value === 'z2' ? 2 : 3 }; render(); return; }
            if (['ow-sx', 'ow-sy', 'ow-sc', 'ow-trend'].includes(t.id)) { S.sx = +$('#ow-sx').value; S.sy = +$('#ow-sy').value; S.scolor = $('#ow-sc').value === '' ? '' : +$('#ow-sc').value; S.strend = $('#ow-trend').checked; render(); return; }
            if (['ow-bcol', 'ow-bg'].includes(t.id)) { S.bcol = +$('#ow-bcol').value; S.bgroup = $('#ow-bg').value === '' ? '' : +$('#ow-bg').value; render(); return; }
            if (t.id === 'ow-hcol') { S.hcol = +t.value; render(); return; }
            if (t.dataset.lcol !== undefined) { const i = +t.dataset.lcol; S.lcols = t.checked ? [...new Set([...(S.lcols || []), i])].slice(-4) : (S.lcols || []).filter(x => x !== i); render(); return; }
            if (t.id === 'ow-lma') { S.lma = +t.value; render(); return; }
            if (['ow-bgcol', 'ow-bvcol', 'ow-bhow'].includes(t.id)) { S.bgcol = +$('#ow-bgcol').value; S.bvcol = $('#ow-bvcol').value === '' ? '' : +$('#ow-bvcol').value; S.bhow = $('#ow-bhow').value; render(); return; }
            if (['ow-smcol', 'ow-smkind'].includes(t.id)) { S.smcol = +$('#ow-smcol').value; S.smkind = $('#ow-smkind').value; render(); return; }
            if (['ow-fcol', 'ow-fop'].includes(t.id)) { S.fcol = +$('#ow-fcol').value; S.fop = $('#ow-fop').value; render(); return; }
            if (t.dataset.scol !== undefined) { const i = +t.dataset.scol; S.scols = t.checked ? [...new Set([...(S.scols || []), i])] : (S.scols || []).filter(x => x !== i); saveActive(); return; }
            if (t.id === 'ow-skind') { S.skind = t.value; saveActive(); return; }
            if (t.id === 'ow-target') { S.target = +t.value; S.features = null; S.task = null; S.model = null; S.M = null; S.cv = null; S.compare = null; render(); return; }
            if (t.name === 'ow-task') { S.task = t.value; S.model = null; S.M = null; S.cv = null; S.compare = null; if (!ML.ALGORITHMS[S.algo].tasks.includes(S.task)) S.algo = 'knn'; render(); return; }
            if (t.dataset.feat !== undefined) { const i = +t.dataset.feat; S.features = t.checked ? [...new Set([...S.features, i])] : S.features.filter(x => x !== i); S.model = null; S.M = null; S.cv = null; S.compare = null; saveActive(); canvasUI.render(); $('#ow-result')?.replaceChildren(); return; }
            if (t.name === 'ow-algo') { S.algo = t.value; S.model = null; S.M = null; S.cv = null; S.compare = null; render(); return; }
            if (t.dataset.param) { const p = S.params[S.algo], k = t.dataset.param;
                p[k] = k === 'hidden' ? (t.value.split(',').map(v => parseInt(v)).filter(v => v > 0 && v <= 64).slice(0, 3).length ? t.value.split(',').map(v => parseInt(v)).filter(v => v > 0 && v <= 64).slice(0, 3) : [8]) : k === 'activation' ? t.value : Math.max(+t.min || 0, Math.min(+t.max || 1e9, +t.value));
                S.model = null; S.M = null; S.cv = null; S.compare = null; saveActive(); canvasUI.render(); $('#ow-result')?.replaceChildren();
                return; }
            if (t.id === 'ow-emethod') { S.evalOpt.method = t.value; S.compare = null; if (S.model) S.cv = ML.evaluate(() => ML.ALGORITHMS[S.algo].make(S.params[S.algo]), S.M, S.evalOpt); render(); }
        } catch (err) { msg(err.message, 'bad'); }
    });
    root.addEventListener('input', e => { if(e.target.id === 'ow-note') NOTES[activeId]=e.target.value;  if (e.target.id === 'ow-hbins') { S.hbins = +e.target.value; render(); }
        if (e.target.id === 'ow-smwin') { S.smwin = +e.target.value; render(); }
        if (e.target.id === 'ow-fa' || e.target.id === 'ow-fb') { S[e.target.id === 'ow-fa' ? 'fa' : 'fb'] = e.target.value; let k = '–'; try { k = ML.filterRows(S.ds, +$('#ow-fcol').value, $('#ow-fop').value, S.fa ?? '', S.fb ?? '').rows.length; } catch { } const el = $('#ow-fkeep'); if (el) el.textContent = k; saveActive(); } });
    render();
}
