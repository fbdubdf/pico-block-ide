// text-ml.js — 모델 다운로드가 필요 없는 '간단한' 텍스트 기계학습(경량)
// 교육용: 학생이 예문 몇 개로 즉석 학습 → 바로 예측. (Multinomial Naive Bayes + Bag-of-Words)
// 한국어/영어 모두 간단 토크나이즈. TensorFlow/USE 불필요 → 즉시 동작.

export class SimpleTextClassifier {
    constructor() {
        this.classes = {};        // label -> {docCount, wordCounts:{}, totalWords}
        this.vocab = new Set();
        this.totalDocs = 0;
    }

    // 간단 토크나이저: 소문자화 + 한글/영문/숫자 토큰, 2자 이상 n-gram 겸용
    _tokenize(text) {
        const base = String(text || "")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s]/gu, " ")
            .split(/\s+/)
            .filter(w => w.length > 0);
        // 한국어는 공백 토큰 + 글자 bigram을 함께 사용(짧은 예문에서 변별력↑)
        const grams = [];
        for (const w of base) {
            grams.push(w);
            if (/[\uAC00-\uD7A3]/.test(w) && w.length >= 2) {
                for (let i = 0; i < w.length - 1; i++) grams.push(w.slice(i, i + 2));
            }
        }
        return grams;
    }

    // 예문 학습: label 클래스에 text 1건 추가
    addExample(label, text) {
        if (!this.classes[label]) this.classes[label] = { docCount: 0, wordCounts: {}, totalWords: 0 };
        const c = this.classes[label];
        c.docCount++; this.totalDocs++;
        for (const tok of this._tokenize(text)) {
            c.wordCounts[tok] = (c.wordCounts[tok] || 0) + 1;
            c.totalWords++;
            this.vocab.add(tok);
        }
    }

    get labels() { return Object.keys(this.classes); }
    get ready() { return this.labels.length >= 2 && this.totalDocs >= this.labels.length; }

    // 예측: {label, confidence(0~100), scores:{label:prob}}
    predict(text) {
        const labels = this.labels;
        if (labels.length === 0) return { label: "", confidence: 0, scores: {} };
        const tokens = this._tokenize(text);
        const V = this.vocab.size || 1;
        // 로그확률(언더플로 방지) + 라플라스 스무딩
        const logp = {};
        for (const label of labels) {
            const c = this.classes[label];
            let lp = Math.log(c.docCount / this.totalDocs); // 사전확률
            for (const tok of tokens) {
                const count = c.wordCounts[tok] || 0;
                lp += Math.log((count + 1) / (c.totalWords + V)); // 우도
            }
            logp[label] = lp;
        }
        // softmax로 신뢰도 환산
        const max = Math.max(...labels.map(l => logp[l]));
        let sum = 0; const exp = {};
        for (const l of labels) { exp[l] = Math.exp(logp[l] - max); sum += exp[l]; }
        const scores = {}; let best = labels[0];
        for (const l of labels) { scores[l] = exp[l] / sum; if (scores[l] > scores[best]) best = l; }
        return { label: best, confidence: Math.round(scores[best] * 100), scores };
    }

    reset() { this.classes = {}; this.vocab = new Set(); this.totalDocs = 0; }
}

// 전역 노출: AI 블록(ai_result 등)과 동일한 window.SinabroAI 경로로 결과를 흘려보낸다.
export function attachSimpleTextML() {
    const clf = new SimpleTextClassifier();
    window.SinabroTextML = {
        classifier: clf,
        train(label, text) { clf.addExample(label, text); return clf.labels; },
        predict(text) {
            const r = clf.predict(text);
            // AI 블록이 읽는 전역 상태도 함께 갱신(텍스트 모드)
            window.SinabroAI = window.SinabroAI || {};
            Object.assign(window.SinabroAI, {
                ready: true, lastLabel: r.label, lastConfidence: r.confidence,
                labels: clf.labels, type: "text"
            });
            window.dispatchEvent(new CustomEvent('sinabro-ai-prediction',
                { detail: { label: r.label, confidence: r.confidence, type: "text" } }));
            return r;
        },
        reset() { clf.reset(); },
        get ready() { return clf.ready; }
    };
    return window.SinabroTextML;
}
