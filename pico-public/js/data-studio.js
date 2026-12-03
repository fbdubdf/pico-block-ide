// data-studio.js — CSV 저장 + CSV 기반 ML + 텍스트 ML 을 묶는 '데이터 분석' 모달 로직
import { getSensorLog, buildCSV, downloadCSV } from './serial.js?v=sinabro52';
import { SimpleTextClassifier } from './text-ml.js?v=sinabro52';
import { initOrange, render as renderOrange } from './orange.js?v=sinabro52';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let textClf = null;

export function initDataStudio() {
    // 콘솔 영역: CSV 저장 버튼
    const saveBtn = document.getElementById('save-csv-btn');
    if (saveBtn) saveBtn.addEventListener('click', () => {
        const log = getSensorLog();
        if (!log.length) { alert('저장할 센서 데이터가 없습니다.\n코드를 실행(Run)해서 print로 값을 출력하면 자동으로 수집됩니다.\n예: print("DATA:", temp)'); return; }
        downloadCSV();
    });

    // 모달 열기/닫기
    const modal = document.getElementById('data-studio-modal');
    const openBtn = document.getElementById('open-data-studio-btn');
    let started = false;
    const open = () => { modal.classList.add('active'); if (!started) { initOrange(document.getElementById('ow-root')); started = true; } else renderOrange(); };
    if (openBtn) openBtn.addEventListener('click', open);
    document.getElementById('open-data-studio-header-btn')?.addEventListener('click', open);
    document.getElementById('close-data-studio')?.addEventListener('click', () => modal.classList.remove('active'));
    modal?.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('active'); });

    // 탭 전환
    document.querySelectorAll('#ds-tabs .ai-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('#ds-tabs .ai-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById('ds-csv').style.display = tab.dataset.ds === 'csv' ? 'block' : 'none';
            document.getElementById('ds-text').style.display = tab.dataset.ds === 'text' ? 'block' : 'none';
        });
    });

    // ── 텍스트 학습 ──
    document.getElementById('ds-add-text-class')?.addEventListener('click', () => addTextClass());
    document.getElementById('ds-train-text')?.addEventListener('click', trainText);
    document.getElementById('ds-text-predict-btn')?.addEventListener('click', predictText);
    // 기본 분류 2개
    addTextClass('긍정'); addTextClass('부정');
}

// ── 텍스트 ML ──
let textClassCount = 0;
function addTextClass(name) {
    const box = document.getElementById('ds-text-classes');
    const idx = textClassCount++;
    box.insertAdjacentHTML('beforeend', `
        <div class="ds-text-class" style="margin-bottom:8px;">
            <input type="text" class="ds-input ds-tc-name" value="${name || '분류' + (idx + 1)}" style="max-width:120px;">
            <textarea class="ds-input ds-tc-examples" placeholder="예문을 줄바꿈으로 여러 개" style="width:100%; height:52px; margin-top:4px;"></textarea>
        </div>`);
}

function trainText() {
    textClf = new SimpleTextClassifier();
    const classes = document.querySelectorAll('#ds-text-classes .ds-text-class');
    let total = 0;
    classes.forEach(c => {
        const label = c.querySelector('.ds-tc-name').value.trim() || '분류';
        const examples = c.querySelector('.ds-tc-examples').value.split('\n').map(s => s.trim()).filter(Boolean);
        examples.forEach(ex => { textClf.addExample(label, ex); total++; });
    });
    if (!textClf.ready) { document.getElementById('ds-text-result').textContent = '⚠️ 분류 2개 이상, 예문을 더 넣으세요.'; return; }
    document.getElementById('ds-text-result').textContent = `✅ 학습 완료 (${textClf.labels.length}개 분류, 예문 ${total}개)`;
    document.getElementById('ds-text-predict').style.display = 'block';
}

function predictText() {
    if (!textClf || !textClf.ready) { alert('먼저 학습하세요.'); return; }
    const txt = document.getElementById('ds-text-input').value.trim();
    if (!txt) return;
    const r = textClf.predict(txt);
    document.getElementById('ds-text-out').textContent = `예측: ${r.label} (${r.confidence}%)`;
}

