// Reflection support, not a diagnosis or a score of a student's ability.
export class ReflectionPacing {
    constructor(){this.reset();}
    reset(){this.questions=0;this.nextAt=0;this.muted=false;}
    record(kind,question,now=Date.now()){
        if(kind==='self'){this.questions=0;return false;}
        if(question)this.questions++;
        return question&&this.questions>=5&&!this.muted&&now>=this.nextAt;
    }
    shown(now=Date.now()){this.questions=0;this.nextAt=now+20*60*1000;}
}
export function initReflection(){
    const pacing=new ReflectionPacing();
    const button=document.getElementById('learning-reflect');
    if(!button)return;
    let dialog,lastFocus,timer,nudge,note='';
    const clearNudge = () => { nudge?.remove(); nudge = null; };
    function suggest() {
        if (nudge) return;
        pacing.shown();
        nudge = document.createElement('aside'); nudge.className = 'reflection-nudge'; nudge.setAttribute('role','status');
        nudge.innerHTML = '<span>필요하면 코드 한 곳을 바꿔, 설명이 맞는지 확인해 보세요.</span><button type="button" data-nudge="open">내 생각 정리</button><button type="button" data-nudge="later">지금은 계속하기</button>';
        document.querySelector('.workspace-status')?.after(nudge);   // 버튼은 [더보기] 메뉴로 옮겨졌다(2026-10-29)
        nudge.addEventListener('click', e => { const action=e.target.closest('[data-nudge]')?.dataset.nudge; if (!action) return; clearNudge(); if(action==='open') open(); });
    }
    const close=()=>{dialog?.close();lastFocus?.focus?.();};
    function open(automatic=false){
        if([...document.querySelectorAll('dialog[open],.modal,.modal-overlay.active')].some(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'))return;
        if(!dialog){
            dialog=document.createElement('dialog');dialog.className='reflection-dialog';
            dialog.setAttribute('aria-labelledby','reflection-title');document.body.append(dialog);
            dialog.addEventListener('close',()=>lastFocus?.focus?.());
            dialog.addEventListener('click',e=>{
                const action=e.target.closest('[data-reflect]')?.dataset.reflect;if(!action)return;
                const thought=dialog.querySelector('textarea').value.trim();
                if(action==='save'&&!thought){dialog.querySelector('textarea').focus();return;}
                if(action==='save'||action==='hint'){
                    note=thought;
                    if(thought)window.SinabroCognitive?.record('self');
                }
                if(action==='mute')pacing.muted=true;
                close();
                if(action==='hint'){
                    const input=document.getElementById('ai-prompt-input');
                    if(input&&!input.value.trim())input.value=(thought?`내 예상은 ${thought}\n`:'')+'정답 코드 대신, 내가 직접 확인할 수 있는 힌트 한 가지와 질문을 주세요.';
                    input?.dispatchEvent(new Event('input',{bubbles:true}));input?.focus();
                }
            });
        }
        const stats=window.SinabroCognitive?.get()||{questions:0,self:0};
        dialog.innerHTML=`<div class="reflection-head"><span>내 탐구 돌아보기</span><button type="button" data-reflect="close" aria-label="되돌아보기 닫기">×</button></div>
          <h2 id="reflection-title">${automatic?'잠깐, 내 생각도 확인해 볼까요?':'지금은 무엇을 직접 확인해 볼까요?'}</h2>
          <p>${automatic?'AI 질문이 이어지고 있어요. 작은 실험 하나로 내 생각을 확인해 봐요.':'AI의 설명을 내 말로 바꾸고, 실제 결과와 비교해 보세요.'}</p>
          <div class="reflection-counts"><span>답변받은 질문 <b>${stats.questions}회</b></span><span>직접 기록된 활동 <b>${stats.self}회</b></span></div>
          <p class="reflection-caption">이 브라우저의 계정별 활동 기록이에요. 사고력·이해도나 의존도를 진단하는 점수가 아닙니다.</p>
          <ol><li><b>예상하기</b> 센서값을 키우면 무엇이 달라질까요?</li><li><b>하나만 바꾸기</b> 회로 그림의 슬라이더나 코드 한 곳만 바꿔 보세요.</li><li><b>비교하기</b> 콘솔에서 예상과 다른 점을 찾아보세요.</li></ol>
          <label for="reflection-note">내 예상 또는 발견한 점<textarea id="reflection-note" rows="2" maxlength="300" placeholder="예: 밝기를 높이면 값이 작아질 것 같다. 센서 구조 때문에…"></textarea></label>
          <div class="reflection-actions"><button type="button" data-reflect="save">내 생각 남기고 돌아가기</button><button type="button" data-reflect="hint">AI에게 힌트로 묻기</button></div>
          <div class="reflection-foot"><button type="button" data-reflect="close">계속 탐구하기</button><button type="button" data-reflect="mute">이 탭에서는 자동 알림 쉬기</button></div>`;
        dialog.querySelector('textarea').value=note;
        lastFocus=document.activeElement;pacing.shown();dialog.showModal();
    }
    button.addEventListener('click',()=>{clearNudge();open();});
    window.addEventListener('pico-learning-activity',e=>{
        if(e.detail.kind==='self'){clearNudge();clearTimeout(timer);}
        if(!pacing.record(e.detail.kind,e.detail.question))return;
        clearTimeout(timer);
        timer=setTimeout(()=>{
            const input=document.getElementById('ai-prompt-input');
            if(pacing.questions>=5&&!document.hidden&&!input?.value.trim())suggest();
        },700);
    });
    window.addEventListener('pico-learning-account',()=>{clearTimeout(timer);clearNudge();pacing.reset();note='';dialog?.close();});
}
