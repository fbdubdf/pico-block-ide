import { WIDGETS, incoming } from './workflow-graph.js?v=sinabro52';

// Each widget owns its state. Cleaning one branch must not alter another branch.
export class WorkflowState {
    constructor(graph, factory) { this.graph = graph; this.factory = factory; this.records = new Map(); }
    record(node) {
        if (!this.records.has(node.id)) {
            const state = this.factory();
            state.view = node.type;
            if (node.algo) state.algo = node.algo;
            this.records.set(node.id, { state, version: 0, input: undefined, problem: '', visited: false });
        }
        return this.records.get(node.id);
    }
    resolve(id) {
        const node = this.graph.nodes.find(n => n.id === id);
        if (!node) return null;
        const rec = this.record(node), input = WIDGETS[node.type].input;
        if (!input) return rec;
        const edge = incoming(this.graph, id), parent = edge && this.resolve(edge.from);
        const token = parent ? `${edge.from}:${parent.version}` : 'disconnected';
        if (rec.input !== token) {
            const settings = { algo: rec.state.algo, params: rec.state.params, outlier: rec.state.outlier };
            rec.state = { ...this.factory(), ...settings, view: node.type };
            if (parent) {
                if (input === 'data') {
                    rec.state.ds = parent.state.ds; rec.state.original = parent.state.ds;
                } else if (parent.state.model) {
                    for (const k of ['ds', 'original', 'model', 'M', 'cv', 'task', 'target', 'features', 'algo']) rec.state[k] = parent.state[k];
                    rec.state.params = JSON.parse(JSON.stringify(parent.state.params));
                    rec.state.evalOpt = { ...parent.state.evalOpt };
                }
            }
            rec.input = token; rec.version++; rec.visited = false;
        }
        rec.problem = !parent ? '입력 연결이 필요해요.' :
            input === 'model' && !parent.state.model ? '앞의 모델 위젯에서 먼저 학습해 주세요.' :
            !rec.state.ds ? '앞의 데이터 위젯에서 자료를 불러와 주세요.' : '';
        return rec;
    }
    commit(id, state) {
        const node = this.graph.nodes.find(n => n.id === id);
        if (!node) return;
        const rec = this.record(node);
        // Only changes to an output invalidate its consumers, never moving/opening a widget.
        const changed = rec.state.ds !== state.ds || rec.state.model !== state.model ||
            rec.state.M !== state.M || rec.state.cv !== state.cv;
        rec.state = { ...state, view: node.type };
        if (changed) rec.version++;
    }
}
