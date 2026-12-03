import { WIDGETS, GROUPS, incoming, connectionProblem } from './workflow-graph.js?v=sinabro52';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MODELS = [['knn','최근접 이웃','kNN'],['tree','의사결정나무','Tree'],['linear','선형 모델','Linear'],['nb','나이브 베이즈','Naive Bayes'],['mlp','신경망','Neural Network']];
const WIDTH = 132, PORT_Y = 51;

export function mountWorkflow(root, hooks) {
    let selected = null, pending = null, zoom = 1, pan = {x:0,y:0}, drag = null, moved = false, suppressClick = false, addPoint = null;
    const $ = s => root.querySelector(s);
    root.innerHTML = `
      <div class="wf-top"><div><b>데이터 작업 공간</b><span>위젯을 놓고 연결하며 분석해요</span></div>
        <div class="wf-top-actions"><button type="button" data-wf="palette" aria-expanded="false">＋ 위젯 추가</button>
        <label class="wf-template-label">예시 흐름<select id="wf-template"><option value="explore">센서 탐구</option><option value="clean">자료 다듬기</option><option value="blank">직접 만들기</option></select></label>
        <button type="button" data-wf="undo" id="wf-undo" disabled>되돌리기</button></div></div>
      <div class="wf-start" id="wf-start"></div>
      <div class="wf-workbench">
        <aside class="wf-palette" aria-label="분석 위젯 목록"><label class="wf-search-label" for="wf-search">위젯 찾기</label><input id="wf-search" type="search" placeholder="이름으로 찾기"><p class="wf-drag-help">위젯을 잡고 오른쪽으로 끌어 놓으세요.<span>휴대폰에서는 ⋮⋮ 손잡이를 끌어요.</span></p><div id="wf-library"></div><p>클릭으로도 추가할 수 있어요.</p></aside>
        <section class="wf-canvas-area" aria-label="위젯 연결 작업 공간">
          <div class="wf-canvas" id="wf-canvas" tabindex="0" aria-label="분석 캔버스. 빈 곳을 끌면 이동합니다.">
            <div class="wf-world"><svg class="wf-wires" width="2400" height="1600" aria-label="데이터 연결선"></svg><div class="wf-nodes"></div></div>
          </div>
          <div class="wf-canvas-note" id="wf-canvas-note">위젯을 누르면 설정이 열려요 · 오른쪽 점 → 다음 위젯의 왼쪽 점</div>
          <div class="wf-zoom" aria-label="캔버스 배율"><button type="button" data-wf="zoom-out" aria-label="캔버스 축소">−</button><output id="wf-zoom-value">100%</output><button type="button" data-wf="zoom-in" aria-label="캔버스 확대">＋</button><button type="button" data-wf="fit">전체 보기</button><button type="button" data-wf="arrange">정돈</button></div>
        </section>
        <section class="wf-inspector" aria-label="선택한 위젯 설정" hidden>
          <div class="wf-inspector-title"><span id="wf-selected-icon"></span><div><b id="wf-selected-title"></b><small id="wf-selected-en"></small></div><button type="button" data-wf="expand" aria-label="위젯 설정 크게 보기" title="크게 보기">↗</button><button type="button" data-wf="close" aria-label="위젯 설정 닫기">×</button></div>
          <div class="wf-inspector-scroll"><div id="wf-input"></div><div id="ow-msg" class="ow-msg" role="status" hidden></div><section id="ow-guide" class="ow-guide"></section><div id="ow-panel" class="ow-panel"></div>
          <details class="wf-widget-manage"><summary>위젯 관리</summary><p>위젯과 연결선만 지워요. 되돌리기로 복구할 수 있어요.</p><button type="button" data-wf="delete">이 위젯 삭제</button></details></div>
        </section>
      </div><div id="wf-status" class="wf-status" role="status"></div>`;
    const point = e => { const r=$('#wf-canvas').getBoundingClientRect(); return {x:(e.clientX-r.left-pan.x)/zoom,y:(e.clientY-r.top-pan.y)/zoom}; };
    const transform = () => {
        $('.wf-world').style.transform=`translate(${pan.x}px,${pan.y}px) scale(${zoom})`;
        $('#wf-zoom-value').value=Math.round(zoom*100)+'%';
    };
    const title = n => n.type==='model' ? MODELS.find(m=>m[0]===hooks.info(n.id).algo)?.[1] || WIDGETS[n.type].name : WIDGETS[n.type].name;
    function announce(text) { $('#wf-status').textContent=text; }
    function library() {
        const q=$('#wf-search').value.trim().toLowerCase();
        $('#wf-library').innerHTML=GROUPS.map(([group,name,color])=>{
            const entries=Object.entries(WIDGETS).filter(([,w])=>w.group===group).flatMap(([type,w])=>type==='model'
                ? MODELS.map(([algo,name,en])=>({type,algo,name,en})) : [{type,name:w.name,en:w.en}]).filter(w=>(w.name+' '+w.en).toLowerCase().includes(q));
            return entries.length?`<section class="wf-category" style="--widget-color:${color}"><h4>${name}</h4>${entries.map(w=>`<button type="button" draggable="false" data-add="${w.type}" ${w.algo?`data-algo="${w.algo}"`:''} aria-label="${esc(w.name)} 위젯 추가" title="캔버스로 끌어 놓기 · 클릭으로도 추가"><span>${hooks.icon(w.type)}</span><div><b>${w.name}</b><small>${w.en}</small></div><i class="wf-drag-handle" aria-hidden="true">⋮⋮</i></button>`).join('')}</section>`:'';
        }).join('') || '<p class="ow-help">찾는 위젯이 없어요.</p>';
    }
    function path(a,b) {
        const dx=Math.max(70,Math.abs(b.x-a.x)*.5);
        return `M ${a.x} ${a.y} C ${a.x+dx} ${a.y}, ${b.x-dx} ${b.y}, ${b.x} ${b.y}`;
    }
    function wires(ghost) {
        const graph=hooks.graph();
        $('.wf-wires').innerHTML=graph.edges.map(e=>{
            const a=graph.nodes.find(n=>n.id===e.from),b=graph.nodes.find(n=>n.id===e.to);
            const ready=hooks.info(a.id).outputReady, d=path({x:a.x+WIDTH,y:a.y+PORT_Y},{x:b.x,y:b.y+PORT_Y});
            const label=WIDGETS[a.type].output==='model'?'모델':'데이터', active=selected===a.id||selected===b.id;
            return `<g class="wf-wire ${ready?'is-ready':''} ${active?'is-active':''}"><path d="${d}"></path><path class="wf-wire-hit" d="${d}" data-edge="${b.id}" tabindex="0" role="button" aria-label="${esc(title(a))}에서 ${esc(title(b))}로 가는 ${label} 연결. 누르면 연결 설정"></path><text x="${(a.x+WIDTH+b.x)/2}" y="${(a.y+b.y)/2+PORT_Y-9}">${label}</text></g>`;
        }).join('');
        if(pending&&ghost) {
            const n=graph.nodes.find(n=>n.id===pending);
            if(n) $('.wf-wires').insertAdjacentHTML('beforeend',`<path class="wf-wire-draft" d="${path({x:n.x+WIDTH,y:n.y+PORT_Y},ghost)}"></path>`);
        }
    }
    function render() {
        const graph=hooks.graph();
        $('.wf-nodes').innerHTML=graph.nodes.map(n=>{
            const w=WIDGETS[n.type], info=hooks.info(n.id), color=GROUPS.find(g=>g[0]===w.group)[2];
            const canConnect=pending&&!connectionProblem(graph,pending,n.id);
            return `<div class="wf-widget ${selected===n.id?'is-selected':''} ${info.ready?'is-ready':'is-waiting'} ${canConnect?'can-connect':''}" data-node="${n.id}" style="left:${n.x}px;top:${n.y}px;--widget-color:${color}">
              ${w.input?`<button type="button" class="wf-port wf-in" data-in="${n.id}" aria-label="${esc(title(n))} 입력 연결" title="${w.input==='model'?'모델':'데이터'} 입력"></button>`:''}
              <button type="button" class="wf-node-open" data-open="${n.id}" aria-label="${esc(title(n))} 위젯 열기" aria-pressed="${selected===n.id}">
                <span class="wf-node-symbol">${hooks.icon(n.type)}</span><b>${esc(title(n))}</b><small>${esc(n.type==='model'?MODELS.find(m=>m[0]===info.algo)?.[2]||w.en:w.en)}</small><span class="wf-node-state">${esc(info.label)}</span></button>
              ${w.output?`<button type="button" class="wf-port wf-out ${pending===n.id?'is-pending':''}" data-out="${n.id}" aria-label="${esc(title(n))} 출력 연결" title="${w.output==='model'?'모델':'데이터'} 출력"></button>`:''}</div>`;
        }).join('');
        wires(); transform();
        $('#wf-undo').disabled=!hooks.canUndo();
        const step=hooks.next();
        $('#wf-start').innerHTML=`<div><span class="wf-start-dot"></span><div><b>${esc(step.title)}</b><p>${esc(step.description)}</p></div></div><button type="button" data-wf="next">${esc(step.button)} →</button>`;
        $('#wf-canvas-note').textContent=pending?'연결할 위젯의 왼쪽 점을 누르세요 · Esc로 취소':'위젯을 누르면 설정이 열려요 · 오른쪽 점 → 다음 위젯의 왼쪽 점';
        if(selected) inspectorHead();
    }
    function inspectorHead() {
        const n=hooks.graph().nodes.find(n=>n.id===selected); if(!n)return close();
        const w=WIDGETS[n.type]; $('#wf-selected-title').textContent=title(n); $('#wf-selected-en').textContent=w.en;
        $('#wf-selected-icon').innerHTML=hooks.icon(n.type);
        const edge=incoming(hooks.graph(),selected);
        const possible=hooks.graph().nodes.filter(a=>!connectionProblem(hooks.graph(),a.id,selected));
        $('#wf-input').innerHTML=w.input?`<label>입력 연결 <select id="wf-input-source" aria-label="이 위젯의 입력 연결"><option value="">연결 안 됨</option>${possible.map(a=>`<option value="${a.id}" ${edge?.from===a.id?'selected':''}>${esc(title(a))} · ${a.id}</option>`).join('')}</select></label><span>${w.input==='model'?'학습한 모델을 받아요':'연결된 위젯의 데이터를 받아요'}</span>`:'<p>여기서 불러온 자료가 연결선을 따라 전달돼요.</p>';
    }
    function open(id) {
        selected=id; root.classList.add('wf-has-inspector'); $('.wf-inspector').hidden=false;
        root.classList.remove('wf-palette-open');
        $('[data-wf="palette"]').setAttribute('aria-expanded','false');
        hooks.select(id); render();
    }
    function close() {
        selected=null; root.classList.remove('wf-has-inspector','wf-inspector-expanded'); $('.wf-inspector').hidden=true; render();
    }
    function fit() {
        const nodes=hooks.graph().nodes; if(!nodes.length)return;
        const r=$('#wf-canvas').getBoundingClientRect();
        if(!r.width||!r.height)return;
        const minX=Math.min(...nodes.map(n=>n.x)),minY=Math.min(...nodes.map(n=>n.y));
        const maxX=Math.max(...nodes.map(n=>n.x+WIDTH)),maxY=Math.max(...nodes.map(n=>n.y+155));
        zoom=Math.max(.4,Math.min(1.15,(r.width-72)/(maxX-minX),(r.height-100)/(maxY-minY)));
        pan={x:(r.width-(maxX-minX)*zoom)/2-minX*zoom,y:(r.height-60-(maxY-minY)*zoom)/2-minY*zoom};
        transform();
    }
    function scale(factor) {
        const r=$('#wf-canvas').getBoundingClientRect(), next=Math.max(.4,Math.min(1.8,zoom*factor));
        pan={x:r.width/2-(r.width/2-pan.x)*next/zoom,y:r.height/2-(r.height/2-pan.y)*next/zoom};zoom=next;transform();
    }
    function finishConnection(to) {
        try { hooks.connect(pending,to); pending=null; render(); announce('연결했습니다. 오른쪽 위젯에 입력이 전달됩니다.'); }
        catch(e) { announce(e.message); }
    }
    root.addEventListener('click',e=>{
        const b=e.target.closest('button,[data-edge]');if(!b)return;
        if(suppressClick)return;
        if(b.dataset.open){open(b.dataset.open);return;}
        if(b.dataset.out){pending=pending===b.dataset.out?null:b.dataset.out;render();return;}
        if(b.dataset.in){if(pending)finishConnection(b.dataset.in);else {open(b.dataset.in);$('#wf-input-source')?.focus();}return;}
        if(b.dataset.edge){open(b.dataset.edge);$('#wf-input-source')?.focus();return;}
        if(b.dataset.add){
            const rect=$('#wf-canvas').getBoundingClientRect();
            const atPoint=!!addPoint,pos=addPoint||{x:(rect.width/2-pan.x)/zoom,y:(rect.height/2-pan.y)/zoom};addPoint=null;
            try {const id=hooks.add(b.dataset.add,pos.x,pos.y,b.dataset.algo,pending,atPoint);pending=null;open(id);}
            catch(err){announce(err.message);}return;
        }
        const a=b.dataset.wf;if(!a)return;
        if(a==='palette'){root.classList.toggle('wf-palette-open');b.setAttribute('aria-expanded',String(root.classList.contains('wf-palette-open')));$('#wf-search').focus();}
        if(a==='close')close();
        if(a==='expand'){root.classList.toggle('wf-inspector-expanded');b.setAttribute('aria-label',root.classList.contains('wf-inspector-expanded')?'위젯 설정 크기 되돌리기':'위젯 설정 크게 보기');}
        if(a==='zoom-in')scale(1.15);if(a==='zoom-out')scale(1/1.15);if(a==='fit')fit();
        if(a==='arrange'){hooks.arrange();render();fit();}
        if(a==='undo'){hooks.undo();render();if(selected&&!hooks.graph().nodes.some(n=>n.id===selected))close();}
        if(a==='delete'&&selected){hooks.remove(selected);close();}
        if(a==='next'){try{const id=hooks.advance();if(id)open(id);requestAnimationFrame(fit);}catch(err){announce(err.message);}}
    });
    root.addEventListener('change',e=>{
        if(e.target.id==='wf-template'){pending=null;hooks.template(e.target.value);close();requestAnimationFrame(fit);}
        if(e.target.id==='wf-input-source') {
            try { if(e.target.value)hooks.connect(e.target.value,selected);else hooks.disconnect(selected);render(); }
            catch(err){announce(err.message);inspectorHead();}
        }
    });
    $('#wf-search').addEventListener('input',library);
    // Pointer gestures work with a mouse, pen and touch; native HTML drag is unreliable on phones.
    let paletteDrag=null;
    const suppressNextClick=()=>{suppressClick=true;setTimeout(()=>{suppressClick=false;},0);};
    function dropPosition(e) {
        const p=point(e);
        return {x:Math.max(16,Math.min(2200,Math.round((p.x-WIDTH/2)/8)*8)),
            y:Math.max(16,Math.min(1400,Math.round((p.y-PORT_Y)/8)*8))};
    }
    function updatePaletteDrag(e) {
        const d=paletteDrag;if(!d?.active)return;
        const hit=document.elementFromPoint(e.clientX,e.clientY);
        d.valid=!!hit&&$('#wf-canvas').contains(hit);
        d.pos=dropPosition(e);
        d.preview.hidden=d.valid;
        d.preview.style.transform=`translate(${e.clientX+16}px,${e.clientY+16}px)`;
        d.ghost.hidden=!d.valid;
        d.ghost.style.left=d.pos.x+'px';d.ghost.style.top=d.pos.y+'px';
        root.classList.toggle('wf-drop-ready',d.valid);
        $('#wf-canvas-note').textContent=d.valid?'손을 놓으면 이 위치에 추가돼요':'점선 작업 공간으로 끌어 놓으세요 · Esc로 취소';
    }
    function stopPaletteDrag(cancelled=false) {
        const d=paletteDrag;if(!d)return;
        paletteDrag=null;
        if(root.hasPointerCapture(d.pointerId))root.releasePointerCapture(d.pointerId);
        d.preview?.remove();d.ghost?.remove();d.button.classList.remove('is-dragging');
        root.classList.remove('wf-dragging-widget','wf-drop-ready');
        if(d.active){
            suppressNextClick();
            if(cancelled){
                if(d.wasExpanded)root.classList.add('wf-inspector-expanded');
                if(d.wasMobileInspector)root.classList.add('wf-has-inspector');
                render();announce('배치를 취소했습니다. 작업 공간에 놓으면 추가돼요.');
            }
        }
        return d;
    }
    root.addEventListener('pointerdown',e=>{
        const b=e.target.closest('[data-add]');
        if(!b||e.button!==0||!e.isPrimary||paletteDrag)return;
        // The card still scrolls the list on touch screens; its grip is a dedicated drag target.
        if(e.pointerType==='touch'&&!e.target.closest('.wf-drag-handle'))return;
        paletteDrag={button:b,type:b.dataset.add,algo:b.dataset.algo,
            pointerId:e.pointerId,x:e.clientX,y:e.clientY,active:false,from:pending};
    });
    root.addEventListener('dragstart',e=>{if(e.target.closest('[data-add]'))e.preventDefault();});
    document.addEventListener('pointermove',e=>{
        const d=paletteDrag;if(!d||e.pointerId!==d.pointerId)return;
        if(!d.active){
            if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return;
            d.active=true;addPoint=null;root.setPointerCapture(e.pointerId);
            d.wasExpanded=root.classList.contains('wf-inspector-expanded');
            d.wasMobileInspector=matchMedia('(max-width:760px)').matches&&root.classList.contains('wf-has-inspector');
            root.classList.remove('wf-inspector-expanded');
            if(d.wasMobileInspector)root.classList.remove('wf-has-inspector');
            root.classList.add('wf-dragging-widget');d.button.classList.add('is-dragging');
            const w=WIDGETS[d.type],color=GROUPS.find(g=>g[0]===w.group)[2];
            const name=d.algo?MODELS.find(m=>m[0]===d.algo)[1]:w.name;
            d.preview=document.createElement('div');d.preview.className='wf-drag-preview';d.preview.setAttribute('aria-hidden','true');
            d.preview.style.setProperty('--widget-color',color);
            d.preview.innerHTML=`${hooks.icon(d.type)}<b>${esc(name)}</b><span>끌어서 놓기</span>`;
            document.body.append(d.preview);
            d.ghost=document.createElement('div');d.ghost.className='wf-drop-ghost';d.ghost.setAttribute('aria-hidden','true');
            d.ghost.style.setProperty('--widget-color',color);
            d.ghost.innerHTML=`<span class="wf-node-symbol">${hooks.icon(d.type)}</span><b>${esc(name)}</b><small>여기에 놓기</small>`;
            $('.wf-world').append(d.ghost);
        }
        e.preventDefault();updatePaletteDrag(e);
    },{passive:false});
    document.addEventListener('pointerup',e=>{
        if(!paletteDrag||paletteDrag.pointerId!==e.pointerId)return;
        if(!paletteDrag.active){paletteDrag=null;return;} // Ordinary click keeps its accessible fallback.
        updatePaletteDrag(e);
        const d=stopPaletteDrag(!paletteDrag.valid);
        if(!d.valid)return;
        try{
            const id=hooks.add(d.type,d.pos.x,d.pos.y,d.algo,d.from,true);   // 끌어 놓은 자리 그대로
            if(!id)return;
            pending=null;selected=id;
            // Placement must not resize the canvas or immediately cover it with a settings panel.
            root.classList.remove('wf-has-inspector','wf-inspector-expanded','wf-palette-open');
            $('.wf-inspector').hidden=true;
            $('[data-wf="palette"]').setAttribute('aria-expanded','false');
            hooks.select(id);render();
            $(`[data-open="${id}"]`)?.focus({preventScroll:true});
            announce('위젯을 배치했습니다. 계속 끌어 놓거나, 배치한 위젯을 눌러 설정하세요.');
        }catch(err){announce(err.message);}
    });
    document.addEventListener('pointercancel',e=>{if(e.pointerId===paletteDrag?.pointerId)stopPaletteDrag(true);});
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&paletteDrag){stopPaletteDrag(true);e.preventDefault();e.stopImmediatePropagation();}
    },true);
    window.addEventListener('blur',()=>stopPaletteDrag(true));
    const canvas=$('#wf-canvas');
    canvas.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        const out=e.target.closest('[data-out]'),node=e.target.closest('[data-open]');
        if(e.target.closest('[data-in],[data-edge]'))return;
        moved=false;
        if(out){pending=out.dataset.out;drag={kind:'wire',startX:e.clientX,startY:e.clientY};}
        else if(node){const n=hooks.graph().nodes.find(n=>n.id===node.dataset.open);drag={kind:'node',id:n.id,x:n.x,y:n.y,startX:e.clientX,startY:e.clientY};}
        else drag={kind:'pan',x:pan.x,y:pan.y,startX:e.clientX,startY:e.clientY};
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
        if(!drag)return;
        const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
        if(Math.abs(dx)+Math.abs(dy)>5)moved=true;
        if(drag.kind==='pan'){pan={x:drag.x+dx,y:drag.y+dy};transform();}
        if(drag.kind==='node'&&moved){
            const n=hooks.graph().nodes.find(n=>n.id===drag.id);
            n.x=Math.max(12,Math.min(2200,Math.round((drag.x+dx/zoom)/8)*8));n.y=Math.max(12,Math.min(1400,Math.round((drag.y+dy/zoom)/8)*8));
            const el=$(`[data-node="${n.id}"]`);el.style.left=n.x+'px';el.style.top=n.y+'px';wires();
        }
        if(drag.kind==='wire')wires(point(e));
    });
    canvas.addEventListener('pointerup',e=>{
        if(!drag)return;
        suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
        if(drag.kind==='wire') {
            const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-in]');
            if(target&&moved)finishConnection(target.dataset.in);
            else if(!moved){render();moved=true;} // keep pending on a simple output click
            else render();
        }
        if(drag.kind==='node'&&!moved){open(drag.id);moved=true;}
        drag=null;
        if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointercancel',()=>{drag=null;pending=null;render();});
    canvas.addEventListener('wheel',e=>{
        e.preventDefault();
        if(e.ctrlKey||e.metaKey)scale(Math.exp(-Math.max(-80,Math.min(80,e.deltaY))*.002));
        else {pan.x-=e.deltaX;pan.y-=e.deltaY;transform();}
    },{passive:false});
    canvas.addEventListener('contextmenu',e=>{e.preventDefault();addPoint=point(e);root.classList.add('wf-palette-open');$('[data-wf="palette"]').setAttribute('aria-expanded','true');$('#wf-search').focus();});
    root.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&pending){pending=null;render();announce('연결을 취소했습니다.');e.stopPropagation();}
        const n=e.target.closest('[data-open]');
        if(n&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
            e.preventDefault();const node=hooks.graph().nodes.find(x=>x.id===n.dataset.open),d=e.shiftKey?48:16;
            node.x=Math.max(12,Math.min(2200,node.x+(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0)));
            node.y=Math.max(12,Math.min(1400,node.y+(e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0)));
            render();$(`[data-open="${node.id}"]`)?.focus();
        }
    });
    const observer=new ResizeObserver(()=>{transform();});observer.observe(canvas);
    library();render();requestAnimationFrame(fit);
    return {render,open,close,fit,announce,selected:()=>selected,refresh:()=>requestAnimationFrame(fit)};
}
