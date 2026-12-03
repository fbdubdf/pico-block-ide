import { initSeason } from './season.js?v=sinabro52';
import { initWorkspace } from './workspace.js?v=sinabro52';
import { initReflection } from './reflection.js?v=sinabro52';
import { initEditor } from './editor.js?v=sinabro52';
import { initSerial } from './serial.js?v=sinabro52';
import { initSimulator } from './simulator.js?v=sinabro52';
import { initAI, initCodingAssistant } from './ai.js?v=sinabro52';
import { initBlocks } from './blocks.js?v=sinabro52';
import { initAssistant } from './assistant.js?v=sinabro52';
import { initDrive } from './drive.js?v=sinabro52';
import { initSimDock } from './sim-dock.js?v=sinabro52';
import { initGeminiHelper } from './error-helper.js?v=sinabro52';
import { initUI, showToast } from './ui.js?v=sinabro52';
import { initDataStudio } from './data-studio.js?v=sinabro52';
import { initEduTools } from './edu-tools.js?v=sinabro52';
import { initThinkFirst } from './thinkfirst.js?v=sinabro52';
import { initClassroom } from './classroom.js?v=sinabro52';
import { initBoard } from './board.js?v=sinabro52';
import { initSafety } from './safety.js?v=sinabro52';
import { initLiveClass } from './liveclass.js?v=sinabro52';
import { applyLabels } from './labels.js?v=sinabro52';
import { initGuide } from './project-guide.js?v=sinabro52';
import { initFiles } from './files.js?v=sinabro52';
import { initMenus } from './menus.js?v=sinabro52';
import { initDataLog } from './data-log.js?v=sinabro52';
import { initRecord } from './project-record.js?v=sinabro52';
import { initUX } from './ux.js?v=sinabro52';
import { initWorkbench } from './workbench.js?v=sinabro52';

document.addEventListener('DOMContentLoaded', async () => {
    window.addEventListener('pico:blocks-note', e => import('./ui.js?v=sinabro52').then(m => m.showToast(e.detail, 'info')));
    console.log("Pico Web IDE initializing...");

    initSeason();
    initUI(); // Fix Tabs first
    const unavailable = [];
    const mount = (name, fn) => { try { fn(); } catch(error) { unavailable.push(name); console.error(name, error); } };

    const editor = initEditor();
    mount('파일 탭', () => initFiles());   // main.py + 내 모듈 탭, 자동 저장
    initSimulator(editor);
    initWorkspace();
    initSimDock();     // 오른쪽 시뮬레이터: 실행할 때만 펼침
    initSerial(editor);

    // Init blocks before AI to prevent blocking if AI fails
    mount('블록 편집기', () => initBlocks(editor));

    mount('AI 도우미', () => initAssistant()); // 시나브로 AI 계정(세션 공유) + 페이지 안 AI 답변 + 프로젝트 저장
    mount('오류 도우미', () => initGeminiHelper());

    // Code assistance uses the school server (js/config.js); browser ML is only needed inside AI Studio.
    mount('코드 설명', () => initCodingAssistant());
    mount('데이터 분석', () => initDataStudio());  // CSV 저장 + 간단 ML (CSV/텍스트)
    mount('드라이브', () => initDrive());       // 구글 드라이브 자동 동기화(첫 동의)
    mount('수업 도구', () => initEduTools());    // 판서/메모/줌 + 인지외주 게이지
    mount('탐구 기록', () => initReflection());
    initSafety();      // 실행 전 배선 안전 점검(먼저 등록: 위험하면 예측 묻기보다 먼저)
    mount('작업대', () => initWorkbench());   // 브레드보드 작업대(부품 꽂기·따라 꽂기·코드와 맞춰 보기, 2026-10-31)
    initThinkFirst();  // AI에게 묻기 전 계획, AI 코드 실행 전 예측
    mount('도전 과제', () => initClassroom());   // 도전 과제·제출·공유
    mount('프로젝트 길잡이', () => { initGuide(); initRecord(); });
    mount('센서 장기 기록', () => initDataLog());   // 5단계 길잡이·모둠 기록
    mount('실시간 수업', () => initLiveClass());   // 실시간 수업(여러 기기)
    mount('라이브러리', () => initBoard());       // 보드 파일·라이브러리·펌웨어 안내
    document.getElementById('open-ai-studio-btn')?.addEventListener('click', () => {
        initAI().catch(error => console.error('AI Studio initialization failed', error));
    });
    try { applyLabels(); } catch (e) { console.error('labels', e); }   // 아이콘에 글자·묶음
    try { initMenus(); } catch (e) { console.error('menus', e); }      // 버튼 묶음 → [파일 ▾] · [더보기 ▾]
    try { initUX(); } catch (e) { console.error('ux', e); }            // 첫 방문 안내 · 실행 상태 · 단축키
    if(unavailable.length) showToast(`${unavailable.join(' · ')} 기능을 불러오지 못했어요. 작성 중인 코드를 저장하고 새로고침해 주세요.`, 'error');
    window.__picoReady = true;   // index.html의 로딩 감시가 확인한다
});
