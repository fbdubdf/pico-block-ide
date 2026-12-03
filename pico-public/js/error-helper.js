import { ask as askAssistant } from './assistant.js?v=sinabro52';

export function analyzeError(text) {
    // ... existing analyze logic if needed ...
    if (text.includes("Traceback")) {
        const lines = text.split("\n");
        const errorLine = lines.find(l => l.includes("File"));
        const errorType = lines[lines.length - 2];

        return {
            hasError: true,
            message: `오류가 발생했습니다: ${errorType}`,
            detail: `위치: ${errorLine || '알 수 없음'}\n\n팁: 코드의 들여쓰기나 오타를 확인해보세요.`
        };
    }
    return { hasError: false };
}

export function initGeminiHelper() {
 const button=document.getElementById('gemini-button');const input=document.getElementById('gemini-prompt');const container=document.querySelector('.gemini-ai-inline');
 if(button){button.title='시나브로 AI로 질문';button.addEventListener('click',async()=>{if(!input.value.trim())return;button.disabled=true;try{await askAssistant(input.value);}catch(e){alert(e.message);}finally{button.disabled=false;}});}
}

function displayAIResponse(code, container, canApply=true) {
    let responseBubble = document.getElementById('ai-response-result');
    if (responseBubble) responseBubble.remove();

    responseBubble = document.createElement('div');
    responseBubble.id = 'ai-response-result';
    responseBubble.className = 'ai-response-bubble';

    const header = document.createElement('div');
    header.className = 'ai-response-header';
    header.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px;">
            <span class="material-symbols-rounded" style="font-size:1.2em">smart_toy</span>
            <span>AI Smart Code Recommendation</span>
        </div>
        <span style="cursor:pointer; opacity:0.5;" onclick="this.parentElement.parentElement.remove()">
            <span class="material-symbols-rounded">close</span>
        </span>
    `;
    responseBubble.appendChild(header);

    const pre = document.createElement('pre');
    pre.className = 'ai-code-block';
    pre.innerText = code;
    responseBubble.appendChild(pre);

    const actions = document.createElement('div');
    actions.className = 'ai-actions';

    const applyBtn = document.createElement('button');
    applyBtn.className = 'ai-btn btn-insert';
    applyBtn.innerHTML = '<span class="material-symbols-rounded">auto_fix</span> AI 코드 적용하기 (전체 수정)';
    applyBtn.style.padding = "12px 20px";

    applyBtn.disabled=!canApply;
    applyBtn.onclick = () => {
        if(!canApply||!confirm('편집기의 전체 코드를 바꿀까요?'))return;
        const cmEl = document.querySelector('.CodeMirror');
        const cm = cmEl && cmEl.CodeMirror;
        if (!cm) { alert('편집기가 아직 준비되지 않았습니다.'); return; }
        cm.setValue(code);
        responseBubble.remove();
        // Modern Toast logic if available, else alert
        alert("✅ 코드가 AI 추천 내용으로 변경되었습니다.");
    };

    actions.appendChild(applyBtn);
    responseBubble.appendChild(actions);

    container.appendChild(responseBubble);
}
