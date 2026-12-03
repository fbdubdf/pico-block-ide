// labels.js — 아이콘만 있던 버튼에 짧은 글자를 붙이고, 비슷한 것끼리 묶는다 (2026-10-20 "아이콘이 많아 한눈에 안 들어온다")
//  · 글자는 CSS ::after { content: attr(data-label) } 로 그린다. 버튼 안 내용을 바꾸는 모듈(드라이브 상태 등)이 있어도 지워지지 않는다.
//  · 화면 읽기 프로그램용 이름(aria-label)이 없으면 title에서 채운다.
const LABELS = {
    // 파일
    'save-cloud-btn': '저장', 'load-cloud-btn': '열기', 'view-history-btn': '기록', 'drive-sync-btn': '드라이브',
    // 수업
    'guide-btn': '길잡이', 'challenge-btn': '도전', 'record-btn': '기록장', 'datalog-btn': '장기 기록', 'share-btn': '제출', 'class-btn': '수업',
    // 상단 수업 도구
    'edu-pen': '판서', 'edu-memo-btn': '메모', 'edu-zoom-in': '확대', 'edu-zoom-out': '축소',
    // 편집기
    'fullscreen-btn': '전체',
};
const TITLES = { 'font-size-dec': '글자 작게', 'font-size-inc': '글자 크게', 'fullscreen-btn': '편집기 전체 화면' };
const GROUPS = [['파일', ['save-cloud-btn', 'load-cloud-btn', 'view-history-btn', 'drive-sync-btn']], ['수업', ['guide-btn', 'challenge-btn', 'record-btn', 'share-btn', 'class-btn']]];

export function applyLabels() {
    for (const [id, t] of Object.entries(TITLES)) { const b = document.getElementById(id); if (b && !b.title) b.title = t; }
    for (const [id, label] of Object.entries(LABELS)) {
        const b = document.getElementById(id); if (!b) continue;
        b.dataset.label = label; b.classList.add('labeled');
        if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title || label);
    }
    for (const id of Object.keys(TITLES)) { const b = document.getElementById(id); if (b && !b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title); }
    // 파일 / 수업 묶음: 같은 줄 안에서 얇은 상자로 감싼다(버튼은 옮기기만 하므로 이벤트는 그대로)
    const host = document.querySelector('.editor-header-row .file-info');
    if (!host || host.querySelector('.ib-group')) return;
    for (const [name, ids] of GROUPS) {
        const btns = ids.map(id => document.getElementById(id)).filter(b => b && host.contains(b));
        if (!btns.length) continue;
        const g = document.createElement('div'); g.className = 'ib-group'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', name);
        g.dataset.group = name;
        btns[0].before(g); btns.forEach(b => g.appendChild(b));
    }
}
