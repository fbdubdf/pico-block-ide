// menus.js — 버튼 정리.
//  2026-10-27: 비슷한 버튼을 드롭다운 4개(파일·수업·보기·도구)로 묶음(보이는 조작 38→23).
//  2026-10-29 sinabro40: 그래도 "뭘 눌러야 할지 모르겠다" → 처음 화면엔 할 일 버튼만 남긴다.
//   · 편집기 줄: [이름] [저장] [파일 ▾]   [코드|블록]   [▶ 실행] ([멈춤]은 실행 중·보드 연결 때만) [전체 화면]
//   · 머리글:   [AI 스튜디오] [데이터 분석] [센서 가이드]  …  [보드 연결] [더보기 ▾] [로그인]
//   · [더보기]: 수업 활동 · 화면 · 도움말 · 시나브로 다른 도구 (휴대폰에서는 작업 공간 3개도 여기에)
//   · 원래 버튼을 그대로 옮긴다(id·이벤트·상태 표시 유지). 다시 그려지는 버튼은 '대신 누르기'로 연결한다.
const $ = id => document.getElementById(id);
let openMenu = null;

function closeAll(except) {
    document.querySelectorAll('.dd.open').forEach(d => { if (d !== except) { d.classList.remove('open'); d.querySelector('.dd-trigger')?.setAttribute('aria-expanded', 'false'); } });
    if (!except) openMenu = null;
}
function place(dd) {
    const p = dd.querySelector('.dd-panel'); p.classList.remove('right');
    const r = p.getBoundingClientRect(); if (r.right > innerWidth - 8) p.classList.add('right');
}
const focusables = panel => [...panel.querySelectorAll('button, select, input, a[href]')].filter(e => !e.disabled && e.getClientRects().length);
function makeMenu({ id, icon, label, title }) {
    const dd = document.createElement('div'); dd.className = 'dd'; dd.id = id;
    dd.innerHTML = `<button type="button" class="dd-trigger" aria-haspopup="true" aria-expanded="false" aria-controls="${id}-panel" aria-label="${label} 메뉴" title="${title || label}">
        <span class="material-symbols-rounded" aria-hidden="true">${icon}</span><span class="dd-label">${label}</span><span class="material-symbols-rounded dd-caret" aria-hidden="true">expand_more</span></button>
      <div class="dd-panel" id="${id}-panel" role="group" aria-label="${label}"></div>`;
    const trig = dd.querySelector('.dd-trigger'), panel = dd.querySelector('.dd-panel');
    trig.addEventListener('click', e => { e.stopPropagation(); const on = !dd.classList.contains('open'); closeAll(); if (on) { dd.classList.add('open'); trig.setAttribute('aria-expanded', 'true'); openMenu = dd; place(dd); focusables(panel)[0]?.focus({ preventScroll: true }); } });
    // 메뉴 안 버튼·링크를 누르면 닫는다(설정을 바꾸는 칸은 열어 둔다)
    panel.addEventListener('click', e => { const b = e.target.closest('button, a, label.dd-item'); if (b && !b.closest('[data-keep]') && !b.matches('[data-keep]')) setTimeout(() => closeAll(), 0); });
    // 화살표 키로 메뉴 안을 움직인다
    panel.addEventListener('keydown', e => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.target.matches('select, input[type=text]')) return;
        const list = focusables(panel), i = list.indexOf(document.activeElement); if (!list.length) return;
        e.preventDefault();
        const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
        list[n].focus();
    });
    return dd;
}
const section = (panel, title, cls = '') => { const g = document.createElement('div'); g.className = 'dd-group ' + cls; g.setAttribute('role', 'group'); g.setAttribute('aria-label', title); const h = document.createElement('div'); h.className = 'dd-sec'; h.textContent = title; g.append(h); panel.append(g); return g; };
function moveIn(panel, el, label) {
    if (!el) return;
    el.classList.add('dd-item'); if (label) el.dataset.label = label;
    el.removeAttribute('style');
    panel.append(el);
}
// 다시 그려지는 버튼(파일 탭의 [올리기] 등)은 대신 눌러 준다
function proxy(panel, targetId, icon, label, hint) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dd-item labeled'; b.dataset.label = label; b.title = hint || label; b.dataset.proxy = targetId;
    b.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${icon}</span>`;
    b.addEventListener('click', () => $(targetId)?.click());
    panel.append(b); return b;
}
function action(panel, id, icon, label, fn, hint) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'dd-item labeled'; b.dataset.label = label; b.title = hint || label;
    b.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${icon}</span>`;
    b.addEventListener('click', fn); panel.append(b); return b;
}
function row(panel, title, nodes, tip) {
    const r = document.createElement('div'); r.className = 'dd-row'; r.dataset.keep = '';
    const s = document.createElement('span'); s.textContent = title; if (tip) s.title = tip;
    const list = nodes.filter(Boolean);
    if (list.length > 1) { const box = document.createElement('span'); box.className = 'dd-row-ctl'; box.append(...list); r.append(s, box); } else r.append(s, ...list);
    panel.append(r); return r;
}
// 다른 도구 링크(js/config.js의 OTHER_TOOLS). 새 탭으로 연다.
import { OTHER_TOOLS } from './config.js';
const LINKS = OTHER_TOOLS;

export function initMenus() {
    if ($('dd-more')) return;
    // ── 편집기 줄: [저장]은 바깥에, 나머지 파일 일은 [파일 ▾] ──
    const info = document.querySelector('.editor-header-row .file-info');
    const name = $('project-name');
    if (info && name) {
        const file = makeMenu({ id: 'dd-file', icon: 'folder', label: '파일', title: '열기·기록·새 파일·보드 파일' }), fp = file.querySelector('.dd-panel');
        const g1 = section(fp, '불러오기 · 기록');
        ['load-cloud-btn', 'view-history-btn', 'drive-sync-btn'].forEach(id => moveIn(g1, $(id)));
        const g2 = section(fp, '프로젝트 파일');
        proxy(g2, 'ft-new', 'note_add', '새 파일 (내 모듈)', 'main.py에서 import 해서 쓸 파일 만들기');
        proxy(g2, 'ft-up', 'upload_file', '내 컴퓨터 파일 올리기', '받은 .py 라이브러리 등을 프로젝트에 넣기');
        const g3 = section(fp, 'Pico 보드');
        proxy(g3, 'board-files-btn', 'developer_board', 'Pico 보드 파일 · 라이브러리', '보드 안 파일 보기·저장, 라이브러리 설치, 펌웨어 안내');
        proxy(g3, 'ft-help', 'help', '파일 · 라이브러리 쓰는 법');
        const save = $('save-cloud-btn');
        if (save) { save.classList.add('save-main'); save.dataset.label = '저장'; save.setAttribute('aria-label', '내 계정에 저장 (Ctrl+S)'); }
        name.after(...[save, file].filter(Boolean));
    }

    // ── 머리글 [더보기 ▾] ──
    const right = document.querySelector('header .header-right');
    const more = makeMenu({ id: 'dd-more', icon: 'menu', label: '더보기', title: '수업 활동·화면 설정·도움말·다른 시나브로 도구' }), mp = more.querySelector('.dd-panel');
    mp.classList.add('dd-wide');
    const ws = section(mp, '작업 공간', 'dd-mobile-only');
    proxy(ws, 'open-ai-studio-btn', 'smart_toy', 'AI 스튜디오', '카메라·마이크·문장으로 나만의 분류 모델 만들기');
    proxy(ws, 'open-data-studio-header-btn', 'insights', '데이터 분석', '센서·예시 데이터로 기계학습');
    proxy(ws, 'open-sensor-guide-btn', 'menu_book', '센서 가이드', '배선·예제 코드');
    proxy(ws, 'open-bench-btn', 'cable', '브레드보드 작업대', '부품 꽂기·따라 꽂기·코드와 맞춰 보기');
    const cls = section(mp, '수업 활동');
    moveIn(cls, $('guide-btn'), '프로젝트 길잡이 (5단계)'); moveIn(cls, $('challenge-btn'), '도전 과제');
    moveIn(cls, $('record-btn'), '모둠 프로젝트 기록장'); moveIn(cls, $('datalog-btn'), '센서 장기 기록');
    moveIn(cls, $('share-btn'), '선생님께 제출 · 친구에게 공유'); moveIn(cls, $('class-btn'), '실시간 수업');
    const refl = $('learning-reflect');
    if (refl) { refl.innerHTML = '<span class="material-symbols-rounded" aria-hidden="true">psychology_alt</span>'; refl.classList.add('labeled'); moveIn(cls, refl, '내 탐구 돌아보기'); }
    const view = section(mp, '화면');
    const ctr = document.querySelector('.editor-header-row .editor-controls');
    const font = ctr?.querySelector('.font-controls-group'), season = ctr?.querySelector('.season-control'), web = ctr?.querySelector('.web-mode-control');
    if (font) { font.querySelector('.font-label')?.remove(); row(view, '코드 글자 크기', [font]); }
    const zoomBtns = [$('edu-zoom-out'), $('edu-zoom-in')].filter(Boolean); zoomBtns.forEach(b => b.classList.add('dd-mini'));
    if (zoomBtns.length) row(view, '화면 크기', zoomBtns);
    if (season) row(view, '계절 테마', [season]);
    if (web) { web.querySelector('.ctrl-label')?.remove(); row(view, '웹 모드', [web], '코드 대신 HTML 미리보기(Pico 웹 서버 실습)'); }
    moveIn(view, $('edu-pen'), '화면 판서'); moveIn(view, $('edu-memo-btn'), '메모');
    const help = section(mp, '도움말');
    action(help, 'more-hint', 'tips_and_updates', '처음 안내 다시 보기', () => window.picoUX?.showHint(true));
    action(help, 'more-keys', 'keyboard', '단축키', () => window.picoUX?.showKeys());
    // 2026-10-29 sinabro49: 개인정보 처리방침(같은 사이트 /privacy.html, 새 탭)
    { const a = document.createElement('a'); a.className = 'dd-item dd-link'; a.id = 'more-privacy'; a.href = '/privacy.html'; a.target = '_blank'; a.rel = 'noopener';
      a.innerHTML = '<span class="material-symbols-rounded" aria-hidden="true">privacy_tip</span><span class="dd-link-t">개인정보 처리방침<small>모으는 정보와 보관 기간</small></span>';
      a.setAttribute('aria-label', '개인정보 처리방침 (새 탭)'); help.append(a); }
    const links = LINKS.length ? section(mp, '다른 도구', 'dd-links') : null;
    for (const [href, icon, title, sub] of LINKS) {
        const a = document.createElement('a'); a.className = 'dd-item dd-link'; a.href = href; a.target = '_blank'; a.rel = 'noopener';
        a.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${icon}</span><span class="dd-link-t">${title}<small>${sub}</small></span>`;
        a.setAttribute('aria-label', `${title} (${sub}, 새 탭)`); links.append(a);
    }
    if (right) right.insertBefore(more, $('user-info') || right.firstChild);

    // ── 머리글의 수업 도구 묶음(판서·메모·확대)은 비었으니 지우고, 'AI 의존도' 게이지는 AI 질문 칸 옆으로 ──
    const bar = document.querySelector('.edu-toolbar');
    const cog = bar?.querySelector('.cog-summary'), status = document.querySelector('.workspace-status');
    if (cog && status) { cog.classList.add('cog-inline'); status.insertBefore(cog, $('ai-question-count') || null); }
    if (bar && !bar.querySelector('button, .cog-summary')) bar.remove();
    info?.querySelectorAll('.ib-group').forEach(g => { if (!g.children.length) g.remove(); });   // 버튼을 다 옮긴 빈 묶음 상자

    document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target)) closeAll(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && openMenu) { const t = openMenu.querySelector('.dd-trigger'); closeAll(); t?.focus(); } });
    addEventListener('resize', () => openMenu && place(openMenu));
    document.body.classList.add('menus-ready');
}
