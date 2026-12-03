import { ask as askAssistant } from './assistant.js?v=sinabro52';
import { sendData, connectSerial, isSerialConnected } from './serial.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';
import { setCode } from './editor.js?v=sinabro52';
import { StudioDataset, SAMPLE_LIMIT, poseFeatures, averageSpectrum, audioLevel, modelDocument, parseModelDocument, predictionLine, picoModelCode, STUDIO_EXAMPLES, textFeatures } from './studio-data.js?v=sinabro52';
const $=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modes={
 image:{name:'이미지 분류',icon:'videocam',hint:'배경·거리·각도를 바꾸어 서로 다른 사진을 모아 보세요. 거의 같은 사진만 많으면 새로운 장면에 약해질 수 있어요.'},
 pose:{name:'포즈 인식',icon:'accessibility_new',hint:'어깨와 골반이 보이게 서세요. 관절이 확인된 포즈만 저장해요. 위치와 거리를 바꾸며 같은 자세를 모아 보세요.'},
 audio:{name:'소리 감지',icon:'mic',hint:'1초가 끝나면 샘플 1개가 저장돼요. 박수·말소리·주변 소음처럼 소리의 종류를 비교해요. 말을 글자로 바꾸는 음성 인식은 아니에요.'},
 text:{name:'텍스트 분류',icon:'text_fields',hint:'이 모델은 낱말과 글자 조각이 얼마나 겹치는지로 비교해요(뜻을 이해하지는 않아요). 같은 뜻을 여러 말투로 모아 보세요. 예: 켜 줘 / 켜 주세요 / 불 좀 켜. 시험에는 학습에 쓰지 않은 문장을 써요.'}
};
const datasets=new Map();
let currentType='image',dataset,initialized=false,step=1,revision=0,mediaRevision=0,sessionRevision=0;
let net,detector,classifier,modelPromises={},inference=Promise.resolve();
let stream,video,mediaNode,overlay,audioContext,analyser,audioCanvas,visualFrame=0,poseBusy=false,lastPose=null;
let capturing=false,captureClass=null,trained=false,predicting=false,background=false,sendToPico=false,lastSent=0;
let captureToken=0,predictionToken=0,predictTimer,sensorBusy=false,modelName='내 AI 모델';
let undoAction=null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const serialTask=fn=>{const task=inference.then(fn);inference=task.catch(()=>{});return task;};
const active=()=>!!$('ai-studio-modal')?.classList.contains('active');
const status=(text,error=false)=>{const el=$('studio-status');if(el){el.textContent=text;el.dataset.error=String(error);}};
function publishIdle(){if(window.SinabroAI)Object.assign(window.SinabroAI,{ready:false,lastLabel:'',lastConfidence:0});updateRuntime();}
export function initCodingAssistant(){
 window.SinabroAI=window.SinabroAI||{ready:false,lastLabel:'',lastConfidence:0,labels:[],type:'image'};
}
// TF.js·모델 라이브러리는 AI 스튜디오에서 모델이 필요할 때만 불러온다(2026-10-31: 첫 화면 head에서 약 2MB를 막고 있었다). 주소·버전은 예전과 같다.
const ML_URL={tf:'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.18.0/dist/tf.min.js',knn:'https://cdn.jsdelivr.net/npm/@tensorflow-models/knn-classifier@1.2.2',
 mobilenet:'https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.0',pose:'https://cdn.jsdelivr.net/npm/@tensorflow-models/pose-detection@1.0.1/dist/pose-detection.min.js'};
const scriptOnce={};
function loadScript(url){return scriptOnce[url]||=new Promise((res,rej)=>{const s=document.createElement('script');s.src=url;s.async=false;s.onload=res;s.onerror=()=>{delete scriptOnce[url];s.remove();rej(new Error('AI 라이브러리를 받지 못했어요'));};document.head.appendChild(s);});}
async function ensureML(type){
 if(!window.tf)await loadScript(ML_URL.tf);
 await Promise.all([!window.knnClassifier&&loadScript(ML_URL.knn),type==='image'&&!window.mobilenet&&loadScript(ML_URL.mobilenet),type==='pose'&&!window.poseDetection&&loadScript(ML_URL.pose)].filter(Boolean));
}
export async function initAI(){
 if(initialized){updateRuntime();return;}
 initialized=true;initCodingAssistant();
 document.querySelectorAll('#ai-studio-modal .ai-tab[data-type]').forEach(b=>b.addEventListener('click',()=>switchMode(b.dataset.type)));
 $('close-ai-modal').addEventListener('click',()=>{if(!background)stopInput();});
 document.addEventListener('keydown',e=>{
  if(!active())return;
  if(e.key==='Escape'){e.preventDefault();$('close-ai-modal').click();$('open-ai-studio-btn').focus();}
  if(e.key==='Tab'){
   const nodes=[...$('ai-studio-modal').querySelectorAll('button,input,textarea,select,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
   const first=nodes[0],last=nodes.at(-1);
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&currentType!=='text'){background=false;stopInput();}});
 window.addEventListener('pagehide',()=>stopInput());
 window.addEventListener('pico-connection-change',()=>{if(!isSerialConnected()){sendToPico=false;const c=$('studio-send-pico');if(c)c.checked=false;}updateRuntime();});
 window.addEventListener('pico-control-start',()=>{
  if(!sendToPico)return;
  sendToPico=false;const checkbox=$('studio-send-pico');if(checkbox)checkbox.checked=false;
  updateRuntime();
  status('Pico 작업을 위해 결과 전송을 껐어요. 수신 코드를 실행한 뒤 전송을 다시 켜 주세요.');
  showToast('Pico 결과 전송을 껐어요. 코드 실행 후 모델 열기에서 다시 켤 수 있어요.','info');
 });
 const runtime=document.createElement('div');runtime.id='studio-runtime';runtime.hidden=true;
 runtime.innerHTML='<span id="studio-runtime-text"></span><input id="studio-runtime-input" type="text" maxlength="200" aria-label="AI 모델에 보낼 문장" placeholder="문장을 쓰고 Enter → AI가 분류해요" hidden><button type="button" id="studio-runtime-open">모델 열기</button><button type="button" id="studio-runtime-stop">AI 멈추기</button>';
 document.querySelector('.workspace-status').before(runtime);
 $('studio-runtime-open').onclick=()=>$('open-ai-studio-btn').click();
 $('studio-runtime-stop').onclick=()=>{background=false;stopInput();};
 // 문장 분류는 카메라처럼 계속 들어오는 입력이 없다 → 편집기 위 칸에 문장을 쓰면 바로 분류해 가상/실제 Pico로 보낸다
 $('studio-runtime-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();const t=e.target.value.trim();if(t)classifyText(t).then(()=>{e.target.value='';}).catch(err=>showToast('분류하지 못했어요. '+err.message,'error'));}});
 document.querySelectorAll('#ai-studio-modal .step-indicator[data-step]').forEach(b=>b.addEventListener('click',()=>{
  const n=+b.dataset.step;if(!canGo(n))return;
  showStep(n);if(n===2&&!trained)prepareModel();
 }));
 switchMode('image');
}
// 단계 이동: 앞 단계를 마쳐야 다음 단계로 갈 수 있다(돌아가기는 언제나)
function canGo(n){return n===1||(n===2&&!!dataset?.summary().ready)||(n>=3&&trained);}
function refreshStepper(){
 document.querySelectorAll('#ai-studio-modal .step-indicator[data-step]').forEach(b=>{
  const n=+b.dataset.step,ok=canGo(n);b.disabled=!ok&&n!==step;
  b.classList.toggle('done',n<step&&ok);
  b.title=ok?n+'단계로 가기':(n===2?'클래스 2개 이상, 각각 자료 3개 이상을 모으면 열려요':'모델을 만든 뒤에 열려요');
 });
}
// 문장은 내려받는 모델 없이 글자 조각 특징(textFeatures)을 쓴다 → 'text'는 늘 준비됨
const modelLoaded=type=>!!window.tf&&!!window.knnClassifier&&(type==='audio'||type==='text'||(type==='image'&&!!net)||(type==='pose'&&!!detector));   // TF.js도 받아야 준비됨(지연 불러오기)
// 모델 내려받기 상태: 처음 한 번은 수십 MB라 학교망에서 오래 걸릴 수 있다 → 보이게 알리고, 실패하면 다시 시도 버튼
function loadingState(type,state,error){
 if(type!==currentType)return;
 const box=$('studio-loading');if(!box)return;
 box.hidden=state==='done';box.dataset.error=String(state==='error');
 $('studio-loading-text').textContent=state==='error'?'AI 모델을 받지 못했어요. 인터넷 연결을 확인하고 [다시 시도]를 눌러 주세요.'+(error?.message?' ('+String(error.message).slice(0,80)+')':''):
  modes[type].name+'에 쓸 AI 모델을 내려받고 있어요… 처음 한 번만 받고, 학교망에서는 10~30초 걸릴 수 있어요.';
 $('studio-loading-retry').hidden=state!=='error';
}
async function ensureModel(type){
 if(modelPromises[type])return modelPromises[type];
 const slow=!modelLoaded(type);if(slow)loadingState(type,'start');
 modelPromises[type]=(async()=>{
  await ensureML(type);
  await tf.ready();
  const fallback=async(local,remote)=>{try{return await local();}catch{return remote();}};
  if(type==='image'&&!net)net=await fallback(()=>mobilenet.load({version:1,alpha:1,modelUrl:'/models/mobilenet/model.json'}),()=>mobilenet.load({version:1,alpha:1}));
  if(type==='pose'&&!detector)detector=await fallback(()=>poseDetection.createDetector(poseDetection.SupportedModels.MoveNet,{modelType:poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,modelUrl:'/models/movenet/model.json'}),()=>poseDetection.createDetector(poseDetection.SupportedModels.MoveNet));
 })().then(()=>{if(slow)loadingState(type,'done');},e=>{delete modelPromises[type];loadingState(type,'error',e);throw e;});
 return modelPromises[type];
}
function switchMode(type){
 if(!modes[type])return;
 background=false;stopInput();revision++;sessionRevision++;trained=false;undoAction=null;publishIdle();
 currentType=type;
 dataset=datasets.get(type)||new StudioDataset();datasets.set(type,dataset);
 modelName=modes[type].name+' 모델';
 document.querySelectorAll('#ai-studio-modal .ai-tab[data-type]').forEach(b=>{b.classList.toggle('active',b.dataset.type===type);b.setAttribute('aria-pressed',String(b.dataset.type===type));});
 render();showStep(1);
}
function showStep(n){
 stopSampling();background=false;step=n;
 for(let i=1;i<=4;i++){$('studio-step-'+i).hidden=i!==n;}
 document.querySelectorAll('#ai-studio-modal .step-indicator').forEach((el,i)=>{el.classList.toggle('active',i+1===n);el.setAttribute('aria-current',i+1===n?'step':'false');});
 if(mediaNode){const target=$(n===3?'studio-predict-preview':'studio-preview');target.replaceChildren(mediaNode);}
 $('ai-studio-content').scrollTop=0;
 stopPrediction(currentType!=='text');
 if(n===4)renderCodePreview();
 const total=dataset?.summary().total||0;
 status(n===1?(total?'자료를 더 모으거나 [다음 · 모델 만들기]를 누르세요.':'먼저 클래스 이름을 정하고 자료를 모아 보세요. 처음이면 [예시로 시작]도 좋아요.'):
  n===2?'모은 예시로 모델을 만들어요.':
  n===3?(currentType==='text'?'학습에 없던 새 문장을 쓰고 Enter 또는 [이 문장 시험하기]를 누르세요.':'[시험 시작]을 누르고 학습에 없던 새 모습을 보여 주세요.'):
  '예제를 편집기에 넣고 바로 실행하거나, 실제 Pico로 결과를 보내 보세요.');
 updateSummary();
}
function render(){
 const m=modes[currentType],ex=STUDIO_EXAMPLES[currentType]||{};
 const names=ex.classes?ex.classes.map(c=>c[0]):(ex.names||[]);
 $('ai-workflow-container').innerHTML=
 '<details class="studio-intro" id="studio-intro" open><summary>AI 스튜디오는 이렇게 진행돼요</summary>'+
 '<p>'+m.name+' 모델은 보여 준 예시를 기억했다가, 새 입력이 <b>어느 클래스(종류)와 가장 닮았는지</b> 맞혀요. 결과(클래스·신뢰도)로 가상 Pico나 실제 Pico를 움직일 수 있어요.</p>'+
 '<ol class="studio-path"><li><b>자료 모으기</b><span>클래스마다 예시 3개 이상</span></li><li><b>모델 만들기</b><span>버튼 한 번, 몇 초</span></li><li><b>시험하기</b><span>처음 보는 자료로</span></li><li><b>코드에 연결</b><span>LED 예제로 바로 실행</span></li></ol>'+
 '<div class="studio-example"><span>처음이면 예시로 시작해 보세요: <b>'+escapeHTML(ex.title||'')+'</b>'+(names.length?' ('+names.map(escapeHTML).join(' / ')+')':'')+'</span><button id="studio-example" type="button" class="primary-btn">'+(currentType==='text'?'예시 문장으로 시작':'예시 이름으로 시작')+'</button></div></details>'+
 '<div class="studio-toolbar"><p>모델은 이 브라우저에서 실행돼요. 수집 자료는 서버로 보내지 않아요.</p><button id="studio-import" type="button" class="secondary-btn">저장한 모델 불러오기</button><input id="studio-model-file" type="file" accept=".json,application/json" hidden></div>'+
 '<div id="studio-loading" class="studio-loading" role="status" aria-live="polite" hidden><span class="studio-spin" aria-hidden="true"></span><span id="studio-loading-text"></span><button id="studio-loading-retry" type="button" class="secondary-btn" hidden>다시 시도</button></div>'+
 '<p id="studio-status" role="status" aria-live="polite">먼저 클래스 이름을 정하고 자료를 모아 보세요.</p>'+
 '<section id="studio-step-1" class="studio-step"><div class="studio-collection">'+
 '<aside class="studio-sensor"><h3>'+m.name+' 미리보기</h3>'+
 (currentType==='text'?'<label for="studio-text">학습할 문장</label><textarea id="studio-text" rows="6" maxlength="1000" placeholder="문장을 입력한 뒤, 해당 클래스의 [문장 담기]를 누르세요."></textarea>':
 '<div id="studio-preview" class="studio-preview"><span>아직 센서가 꺼져 있어요</span></div><div class="studio-sensor-actions"><button id="enable-sensor-btn" class="primary-btn" type="button">'+(currentType==='audio'?'마이크 켜기':'카메라 켜기')+'</button><button id="studio-sensor-stop" class="secondary-btn" type="button" disabled>센서 끄기</button></div><div class="studio-meter"><meter id="studio-level" min="0" max="100" value="0" aria-label="마이크 입력 크기" '+(currentType==='audio'?'':'hidden')+'></meter><span id="studio-sensor-state" role="status">입력 대기</span></div>')+
 '<p class="studio-hint">'+m.hint+'</p><div id="studio-total" class="studio-total"></div><p class="studio-local-note">탭을 새로고침하면 수집 자료가 사라져요. 모델을 만든 뒤 파일로 저장해 두세요.</p></aside>'+
 '<div class="studio-data"><div class="classes-header-row"><h3>분류할 클래스 <span id="class-count"></span></h3><button id="add-class-btn" type="button" class="secondary-btn">＋ 클래스 추가</button></div><div id="classes-container"></div><button type="button" id="studio-undo" class="secondary-btn" hidden>삭제 되돌리기</button></div></div>'+
 '<div class="studio-next"><span id="studio-next-help"></span><button id="go-train-btn" class="primary-btn" type="button">다음 · 모델 만들기</button></div></section>'+
 '<section id="studio-step-2" class="studio-step" hidden><h3>모은 예시로 모델을 만들어요</h3><p>새 입력의 특징을 저장된 예시와 비교하는 KNN 분류예요. 클래스마다 서로 다른 모습을 고르게 모을수록 잘 맞혀요.</p><div id="studio-review"></div><p id="studio-training-state" role="status"></p><div class="studio-next"><button id="back-data-btn" class="secondary-btn" type="button">자료 더 모으기</button><button id="studio-train" class="secondary-btn" type="button">다시 만들기</button><button id="go-predict-btn" class="primary-btn" type="button" disabled>다음 · 시험하기</button></div></section>'+
 '<section id="studio-step-3" class="studio-step" hidden><div class="studio-test-grid"><div><div id="studio-predict-preview" class="studio-preview"></div><textarea id="studio-test-text" rows="4" maxlength="1000" placeholder="학습에 없던 새 문장으로 시험해 보세요. Enter로 바로 시험해요." '+(currentType==='text'?'':'hidden')+'></textarea><button id="studio-predict" class="primary-btn" type="button">'+(currentType==='text'?'이 문장 시험하기':'시험 시작')+'</button><button id="studio-predict-stop" class="secondary-btn" type="button">시험 멈추기</button></div><div><h3>이 입력은 무엇일까요?</h3><p>모델 결과를 보기 전, 내 예상과 근거를 말해 보세요.</p><strong id="prediction-label" class="studio-result">입력 대기</strong><div id="studio-probabilities"></div><p class="studio-hint">신뢰도는 학습 예시끼리의 비교 결과예요. 실제 정답률과 같지는 않아요.</p></div></div><div class="studio-next"><button id="studio-back-collect" class="secondary-btn" type="button">자료 보완하기</button><button id="studio-to-save" class="primary-btn" type="button">다음 · 코드에 연결</button></div></section>'+
 '<section id="studio-step-4" class="studio-step" hidden><h3>내 모델을 코드에 연결해요</h3><div class="studio-flow"><span>입력<br><b>카메라·마이크·문장</b></span><span aria-hidden="true">→</span><span>브라우저 모델<br><b>클래스·신뢰도</b></span><span aria-hidden="true">→</span><span>내 코드<br><b><code>ai_update()</code> · <code>ai_confidence()</code></b></span><span aria-hidden="true">→</span><span>Pico<br><b>가상 LED / USB Pico</b></span></div>'+
 '<p class="studio-what"><b>무엇이 일어나나요?</b> 모델을 켜 두면 이 창을 닫아도 브라우저가 계속 분류해요. 코드의 <code>ai_update()</code>는 지금 클래스 이름을, <code>ai_confidence()</code>는 신뢰도(%)를 돌려줘요.'+(currentType==='text'?' 문장 분류는 편집기 위에 생기는 칸에 문장을 쓰면 바로 분류돼요.':'')+'</p>'+
 '<div class="studio-use-grid"><div class="studio-use-card studio-use-main"><h4>1. 바로 해 보기 · 가상 Pico</h4><p>클래스마다 LED가 다르게 움직이는 예제예요. 아래 코드를 편집기에 넣고 바로 실행해요.</p><pre id="studio-code-preview" class="studio-code-preview" aria-label="넣을 코드 미리 보기"></pre><button id="studio-try-sim" class="primary-btn" type="button">편집기에 넣고 ▶ 실행</button><button id="studio-insert-code" class="secondary-btn" type="button">편집기에만 넣기</button><button id="studio-use" class="secondary-btn" type="button">모델만 켜 두기</button><p>편집기에서 Ctrl+Z로 되돌릴 수 있어요. AI 블록의 ‘분류 결과’와 ‘신뢰도’로도 쓸 수 있어요.</p></div>'+
 '<div class="studio-use-card"><h4>2. 실제 Pico로 보내기</h4><ol class="studio-steps-mini"><li>보드를 연결해요.</li><li>예제를 편집기에 넣고 ▶ 실행해요.</li><li>아래 “Pico로 결과 보내기”를 켜요.</li></ol><button id="studio-connect" class="secondary-btn" type="button">보드 연결</button><label class="studio-send"><input id="studio-send-pico" type="checkbox"> Pico로 결과 보내기</label><p id="studio-connection"></p></div>'+
 '<div class="studio-use-card"><h4>3. 모델 파일 저장</h4><label for="studio-model-name">모델 이름</label><input id="studio-model-name" maxlength="60"><button id="studio-save" class="secondary-btn" type="button">모델 파일 저장</button><p>사진·음성 원본 대신 특징값과 클래스 이름만 JSON 파일로 저장해요. 다른 기기에서 [저장한 모델 불러오기]로 다시 쓸 수 있어요.</p></div></div><div class="studio-next"><button id="studio-back-test" class="secondary-btn" type="button">시험으로 돌아가기</button></div></section>';
 $('studio-model-name').value=modelName;
 $('add-class-btn').onclick=()=>{stopSampling();if(dataset.addClass()){invalidate();renderClasses();}};
 $('go-train-btn').onclick=()=>{showStep(2);prepareModel();};
 $('back-data-btn').onclick=() =>showStep(1);
 $('studio-back-collect').onclick=()=>showStep(1);
 $('go-predict-btn').onclick=()=>showStep(3);
 $('studio-to-save').onclick=()=>showStep(4);
 $('studio-back-test').onclick=()=>showStep(3);
 $('studio-train').onclick=prepareModel;
 $('studio-predict').onclick=()=>startPrediction();
 $('studio-predict-stop').onclick=()=>stopPrediction();
 $('studio-test-text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();startPrediction();}});
 $('studio-example').onclick=fillExample;
 $('studio-loading-retry').onclick=()=>{ensureModel(currentType).then(()=>status('AI 모델이 준비됐어요. 이어서 해 보세요.')).catch(()=>{});};
 $('enable-sensor-btn')?.addEventListener('click',enableInput);
 $('studio-sensor-stop')?.addEventListener('click',()=>stopInput());
 $('studio-undo').onclick=()=>{if(undoAction){stopSampling();undoAction();undoAction=null;invalidate();renderClasses();}};
 $('studio-import').onclick=()=>$('studio-model-file').click();
 $('studio-model-file').onchange=importModel;
 $('studio-save').onclick=saveModel;
 $('studio-use').onclick=()=>useModel();
 $('studio-try-sim').onclick=tryOnSim;
 $('studio-insert-code').onclick=()=>{if(insertModelCode())showToast('예제를 넣었어요. BASE 숫자(신뢰도 기준)와 동작을 바꿔 보세요.','success');};
 $('studio-connect').onclick=async()=>{await connectSerial();updateRuntime();};
 $('studio-send-pico').onchange=e=>{
  if(e.target.checked&&!isSerialConnected()){e.target.checked=false;status('먼저 Pico를 연결하고 수신 코드를 실행해 주세요.',true);return;}
  if(!e.target.checked&&sendToPico)sendData(',0').catch(()=>{});
  sendToPico=e.target.checked;
  if(sendToPico&&window.SinabroAI?.ready){const line=predictionLine(window.SinabroAI.lastLabel,window.SinabroAI.lastConfidence);if(line)sendData(line).catch(()=>{sendToPico=false;e.target.checked=false;updateRuntime();});}
  updateRuntime();
 };
 if(modelPromises[currentType]&&!modelLoaded(currentType))loadingState(currentType,'start');
 renderClasses();updateRuntime();
}
const modelCode=()=>picoModelCode(dataset.classes.map(c=>c.name));
function renderCodePreview(){
 const el=$('studio-code-preview');if(!el)return;
 const code=modelCode(),i=code.indexOf('BASE =');
 el.textContent=(i>0?'…\n'+code.slice(i):code).trimEnd();
}
// 편집기 코드를 바꾸기 전에 묻는다(이미 AI 예제이거나 처음 코드면 묻지 않음)
function insertModelCode(){
 const cm=document.querySelector('.CodeMirror')?.CodeMirror,cur=cm?.getValue()||'';
 const trivial=!cur.trim()||/ai_update\(\)/.test(cur)||/print\("Hello Pico!"\)/.test(cur)&&cur.split('\n').length<=12;
 if(!trivial&&!confirm('편집기 코드를 AI 모델 예제로 바꿀까요? 편집기에서 Ctrl+Z로 되돌릴 수 있어요.'))return false;
 setCode(modelCode());return true;
}
async function tryOnSim(){
 if(!trained){status('먼저 모델을 만들어 주세요.',true);return;}
 if(!insertModelCode())return;
 if(!(await useModel()))return;
 if(isSerialConnected()){showToast('보드가 연결돼 있어요. ▶ 실행으로 보드에 올린 뒤, AI 스튜디오 4단계에서 “Pico로 결과 보내기”를 켜세요.','info');return;}
 setTimeout(()=>{$('sim-run-btn')?.click();if(currentType==='text')setTimeout(()=>$('studio-runtime-input')?.focus(),400);},150);
}
// 예시로 시작: 문장 분류는 예시 문장까지 담고, 카메라·마이크는 클래스 이름과 모으는 요령만 채운다
async function fillExample(){
 const ex=STUDIO_EXAMPLES[currentType];if(!ex||capturing)return;
 if(dataset.summary().total&&!confirm('지금 모은 자료를 지우고 예시로 바꿀까요?'))return;
 stopSampling();undoAction=null;
 dataset=new StudioDataset();datasets.set(currentType,dataset);invalidate();
 const names=ex.classes?ex.classes.map(c=>c[0]):ex.names;
 names.forEach((n,i)=>{(dataset.classes[i]||dataset.addClass()).name=n;});
 renderClasses();
 if($('studio-intro'))$('studio-intro').open=false;
 if(currentType!=='text'){status(ex.tip+(stream?'':' 먼저 '+(currentType==='audio'?'마이크':'카메라')+'를 켜 주세요.'));return;}
 const token=++captureToken,version=sessionRevision;capturing=true;captureClass=null;updateSummary();
 try{
  await ensureModel('text');
  const total=ex.classes.reduce((a,c)=>a+c[1].length,0);let n=0;
  for(const [i,[,texts]] of ex.classes.entries()){
   const c=dataset.classes[i];
   for(const t of texts){
    if(token!==captureToken||version!==sessionRevision)return;
    const features=textFeatures(t);
    if(dataset.add(c.id,{features,text:t}))n++;
    status('예시 문장을 담고 있어요… '+n+' / '+total);
   }
   renderSamples(c);
  }
  invalidate();
  if($('studio-test-text'))$('studio-test-text').value=ex.test||'';
  status('예시 문장 '+n+'개를 담았어요. 내 문장도 몇 개 더 넣어 본 뒤 [다음 · 모델 만들기]를 누르세요.');
 }catch(e){status('예시를 넣지 못했어요. '+e.message,true);}
 finally{if(token===captureToken){capturing=false;captureClass=null;updateSummary();}}
}
async function classifyText(text){
 if(!trained)throw new Error('먼저 AI 스튜디오에서 모델을 만들어 주세요.');
 await ensureModel('text');
 const values=textFeatures(text);if(!values)return;
 const result=await serialTask(async()=>{const t=tf.tensor1d(values);try{return await classifier.predictClass(t);}finally{t.dispose();}});
 updatePrediction(result);
}
function invalidate(){revision++;trained=false;publishIdle();$('go-predict-btn').disabled=true;refreshStepper();}
function renderClasses(){
 const host=$('classes-container');host.replaceChildren();
 for(const c of dataset.classes){
  const card=document.createElement('article');card.className='studio-class';card.id='class-card-'+c.id;
  card.innerHTML='<div class="studio-class-head"><label>클래스 이름<input class="class-name-input" maxlength="40" id="name-'+c.id+'" aria-label="클래스 '+(c.id+1)+' 이름"></label><strong class="sample-count" id="count-'+c.id+'"></strong><button class="studio-delete" type="button" aria-label="클래스 '+(c.id+1)+' 삭제">삭제</button></div>'+
  '<div class="studio-samples" id="samples-'+c.id+'" aria-label="수집한 샘플"></div><div class="studio-capture-actions"><button id="btn-add-'+c.id+'" class="primary-btn" type="button">'+(currentType==='text'?'문장 담기':currentType==='audio'?'1초 녹음':'1개 담기')+'</button>'+
  (currentType==='text'?'':'<button id="btn-repeat-'+c.id+'" class="secondary-btn" type="button" aria-pressed="false">'+(currentType==='audio'?'연속 녹음':'연속 수집')+'</button>')+
  ((currentType==='image'||currentType==='pose')?'<label class="studio-upload">사진 불러오기<input id="upload-'+c.id+'" type="file" accept="image/*" multiple></label>':'')+
  '</div><p id="capture-state-'+c.id+'" class="studio-capture-state" role="status">아직 수집 전이에요.</p>';
  host.append(card);$('name-'+c.id).value=c.name;
  $('name-'+c.id).onchange=e=>{
   const name=e.target.value.trim();
   if(!name||/[,\r\n\x00-\x1f]/.test(name)||dataset.classes.some(x=>x!==c&&x.name===name)){e.target.value=c.name;status('서로 다른 이름을 사용하고 쉼표·줄바꿈은 빼 주세요.',true);return;}
   c.name=name;invalidate();updateSummary();
  };
  card.querySelector('.studio-delete').onclick=()=>{
   stopSampling();const old=[...dataset.classes];dataset.removeClass(c.id);undoAction=()=>{dataset.classes=old;};invalidate();renderClasses();
  };
  $('btn-add-'+c.id).onclick=()=>collect(c.id,false);
  $('btn-repeat-'+c.id)?.addEventListener('click',()=>{if(capturing&&captureClass===c.id)stopSampling();else collect(c.id,true);});
  $('upload-'+c.id)?.addEventListener('change',e=>uploadImages(e,c.id));
  renderSamples(c);
 }
 $('studio-undo').hidden=!undoAction;updateSummary();
}
function renderSamples(c){
 $('count-'+c.id).textContent=c.samples.length+' / '+SAMPLE_LIMIT+'개';
 const host=$('samples-'+c.id);host.replaceChildren();
 if(!c.samples.length){const empty=document.createElement('p');empty.className='studio-empty';empty.textContent='수집한 자료가 여기에 표시돼요.';host.append(empty);}
 c.samples.forEach((s,i)=>{
  const thumb=document.createElement('button');thumb.type='button';thumb.className='studio-sample';
  thumb.setAttribute('aria-label',c.name+' 샘플 '+(i+1)+' 삭제');thumb.title='누르면 이 샘플만 삭제';
  if(s.preview){const img=new Image();img.src=s.preview;img.alt='수집 샘플 '+(i+1);thumb.append(img);}
  else{const t=document.createElement('span');t.textContent=s.text||'저장된 특징';thumb.append(t);}
  const badge=document.createElement('small');badge.textContent=(i+1)+' · ×';thumb.append(badge);
  thumb.onclick=()=>{stopSampling();dataset.removeSample(c.id,i);undoAction=()=>c.samples.splice(i,0,s);invalidate();renderClasses();};
  host.append(thumb);
 });
}
function updateSummary(){
 if(!dataset||!$('studio-total'))return;
 const s=dataset.summary();
 if($('class-count'))$('class-count').textContent=s.counts.length+'/5';
 if($('add-class-btn'))$('add-class-btn').disabled=s.counts.length>=5||capturing;
 if($('studio-total'))$('studio-total').textContent='전체 '+s.total+'개 · 클래스 '+s.counts.length+'개';
 if($('go-train-btn'))$('go-train-btn').disabled=!s.ready||capturing;
 if($('studio-next-help'))$('studio-next-help').textContent=s.ready?(s.balanced?'모델을 만들 수 있어요. 클래스마다 다양한 모습을 담았나요?':'클래스별 개수 차이가 커요. 적은 쪽을 더 모아 보세요.'):'클래스 2개 이상, 각각 3개 이상 모으면 다음 단계가 열려요. 10~20개를 권장해요.';
 refreshStepper();
 if($('studio-review'))$('studio-review').innerHTML=dataset.classes.map(c=>'<div><b>'+escapeHTML(c.name)+'</b><span>'+c.samples.length+'개</span></div>').join('');
 document.querySelectorAll('.studio-capture-actions button,.studio-upload input,.class-name-input,.studio-delete').forEach(b=>{b.disabled=capturing;});
 if(capturing){const b=$('btn-repeat-'+captureClass);if(b){b.disabled=false;b.textContent='수집 멈추기';b.setAttribute('aria-pressed','true');}}
 else document.querySelectorAll('[id^="btn-repeat-"]').forEach(b=>{b.textContent=currentType==='audio'?'연속 녹음':'연속 수집';b.setAttribute('aria-pressed','false');});
}
function stopSampling(){const id=captureClass;captureToken++;capturing=false;captureClass=null;if(id!==null&&$('capture-state-'+id)&&/녹음 중|자료를 확인/.test($('capture-state-'+id).textContent))$('capture-state-'+id).textContent=(dataset?.classes.find(c=>c.id===id)?.samples.length||0)+'개 저장됨 · 수집 대기';updateSummary();}
async function collect(id,repeat){
 if(capturing)return;const c=dataset.classes.find(c=>c.id===id);if(!c)return;
 if(currentType!=='text'&&!stream){status('먼저 카메라 또는 마이크를 켜 주세요.',true);return;}
 const token=++captureToken,version=sessionRevision;capturing=true;captureClass=id;updateSummary();
 try{
  do{
   if(c.samples.length>=SAMPLE_LIMIT){status('클래스당 최대 100개까지 모을 수 있어요.');break;}
   $('capture-state-'+id).textContent=currentType==='audio'?'녹음 중 · 1초 동안 소리를 내 주세요…':'자료를 확인하고 있어요…';
   const sample=await captureSample(token);
   if(token!==captureToken||version!==sessionRevision)break;
   if(sample&&dataset.add(id,sample)){invalidate();renderSamples(c);$('capture-state-'+id).textContent=c.samples.length+'개 저장됨 · 방금 수집한 자료를 확인해 보세요.';status(c.name+'에 샘플을 저장했어요.');}
   else $('capture-state-'+id).textContent=currentType==='pose'?'어깨와 골반을 포함한 관절이 보여야 저장돼요.':'저장할 입력이 없어요. 입력 상태를 확인해 주세요.';
   updateSummary();
   if(!repeat)break;
   await delay(currentType==='audio'?150:250);
  }while(token===captureToken);
 }catch(e){status('수집하지 못했어요. '+e.message,true);}
 finally{if(token===captureToken)stopSampling();}
}
function previewImage(source,pose=null){
 const cv=document.createElement('canvas');cv.width=128;cv.height=96;const ctx=cv.getContext('2d');
 ctx.drawImage(source,0,0,128,96);
 if(pose)paintPose(ctx,pose,128/(source.videoWidth||source.width),96/(source.videoHeight||source.height));
 return cv.toDataURL('image/jpeg',.75);
}
async function captureSample(token){
 const type=currentType;
 await ensureModel(type);
 if(token!==captureToken)return null;
 if(type==='audio'){
  const a=analyser,frames=[],wave=[];if(!a)return null;
  for(let i=0;i<8;i++){
   if(token!==captureToken||a!==analyser)return null;
   const f=new Uint8Array(a.frequencyBinCount),t=new Uint8Array(a.fftSize);a.getByteFrequencyData(f);a.getByteTimeDomainData(t);
   frames.push(f);wave.push(...Array.from(t).filter((_,i)=>i%32===0));await delay(125);
  }
  return {features:averageSpectrum(frames),preview:wavePreview(wave),duration:1};
 }
 if(type==='text'){
  const text=$('studio-text').value.trim();if(!text)return null;
  const features=textFeatures(text);if(!features)return null;
  return {features,text};
 }
 if(!video||video.readyState<2)return null;
 if(type==='pose'){
  const pose=lastPose?.pose,features=poseFeatures(pose);
  if(!features||Date.now()-lastPose.at>700)return null;
  return {features,preview:previewImage(video,pose)};
 }
 return serialTask(async()=>{const image=video;if(!image)return null;const t=net.infer(image,true);try{return {features:Array.from(await t.data()),preview:previewImage(image)};}finally{t.dispose();}});
}
async function uploadImages(e,id){
 const files=Array.from(e.target.files||[]).slice(0,SAMPLE_LIMIT);e.target.value='';if(capturing||!files.length)return;
 const token=++captureToken,version=sessionRevision,type=currentType,c=dataset.classes.find(c=>c.id===id);
 capturing=true;captureClass=id;updateSummary();let added=0,rejected=0;
 try{
  await ensureModel(type);
  for(const file of files){
   if(token!==captureToken||version!==sessionRevision||c.samples.length>=SAMPLE_LIMIT)break;
   if(!file.type.startsWith('image/')||file.size>12*1024*1024){rejected++;continue;}
   const url=URL.createObjectURL(file),img=new Image();
   try{
    img.src=url;await img.decode();if(img.width*img.height>24000000)throw new Error('이미지 크기 초과');
    const sample=await serialTask(async()=>{
     if(type==='pose'){const poses=await detector.estimatePoses(img),features=poseFeatures(poses[0]);return features?{features,preview:previewImage(img,poses[0])}:null;}
     const t=net.infer(img,true);try{return {features:Array.from(await t.data()),preview:previewImage(img)};}finally{t.dispose();}
    });
    if(token!==captureToken||version!==sessionRevision)break;
    if(sample&&dataset.add(id,sample)){added++;invalidate();renderSamples(c);updateSummary();}else rejected++;
   }catch{rejected++;}finally{URL.revokeObjectURL(url);}
  }
  if(version===sessionRevision)status(added+'개 저장 · '+rejected+'개 제외'+(type==='pose'?' (관절이 충분히 보이는 사진만 사용해요.)':''));
 }catch(e){status('사진을 처리하지 못했어요. '+e.message,true);}
 finally{if(token===captureToken)stopSampling();}
}
function stopPrediction(clear=true){predictionToken++;predicting=false;clearTimeout(predictTimer);if(sendToPico&&isSerialConnected())sendData(',0').catch(()=>{});if(clear)publishIdle();}
function stopInput(){
 background=false;mediaRevision++;stopSampling();stopPrediction();sendToPico=false;sensorBusy=false;lastPose=null;
 cancelAnimationFrame(visualFrame);visualFrame=0;stream?.getTracks().forEach(t=>t.stop());stream=null;video=null;analyser=null;mediaNode=null;overlay=null;audioCanvas=null;
 if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}
 if($('studio-send-pico'))$('studio-send-pico').checked=false;
 for(const id of ['studio-preview','studio-predict-preview']){const el=$(id);if(el)el.innerHTML='<span>입력 꺼짐 · 다시 켜서 이어갈 수 있어요</span>';}
 if($('enable-sensor-btn')){$('enable-sensor-btn').disabled=false;$('enable-sensor-btn').hidden=false;}
 if($('studio-sensor-stop'))$('studio-sensor-stop').disabled=true;
 if($('studio-sensor-state'))$('studio-sensor-state').textContent='입력 꺼짐';
 if($('studio-level'))$('studio-level').value=0;
 updateRuntime();
}
async function enableInput(){
 if(sensorBusy)return false;if(stream)return true;
 const token=++mediaRevision,type=currentType;sensorBusy=true;
 if($('enable-sensor-btn'))$('enable-sensor-btn').disabled=true;
 status('입력 권한과 모델을 준비하고 있어요…');
 let acquired,context;
 try{
  if(type==='audio'){context=new (window.AudioContext||window.webkitAudioContext)();audioContext=context;await context.resume();}
  if(token!==mediaRevision)return false;
  acquired=await navigator.mediaDevices.getUserMedia(type==='audio'?{audio:true}:{video:{width:{ideal:640},height:{ideal:480}},audio:false});
  if(token!==mediaRevision){acquired.getTracks().forEach(t=>t.stop());await context?.close().catch(()=>{});return false;}
  stream=acquired;
  stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(stream===acquired){background=false;stopInput();status('입력 장치 연결이 끊겼어요. 다시 켜 주세요.',true);}}));
  mediaNode=document.createElement('div');mediaNode.className='studio-media';
  if(type==='audio'){
   analyser=context.createAnalyser();analyser.fftSize=1024;context.createMediaStreamSource(stream).connect(analyser);
   audioCanvas=document.createElement('canvas');audioCanvas.width=640;audioCanvas.height=360;audioCanvas.setAttribute('aria-label','실시간 음성 파형');mediaNode.append(audioCanvas);
  }else{
   video=document.createElement('video');video.autoplay=true;video.muted=true;video.playsInline=true;video.srcObject=stream;
   mediaNode.append(video);await video.play();
   overlay=document.createElement('canvas');overlay.className='studio-pose-overlay';overlay.width=video.videoWidth||640;overlay.height=video.videoHeight||480;mediaNode.append(overlay);
  }
  if(token!==mediaRevision)return false;
  for(const id of ['studio-preview','studio-predict-preview'])if($(id))$(id).style.aspectRatio=type==='audio'?'16 / 9':(video.videoWidth||640)+' / '+(video.videoHeight||480);
  $(step===3?'studio-predict-preview':'studio-preview').replaceChildren(mediaNode);
  visualize(token);await ensureModel(type);
  if(token!==mediaRevision)return false;
  $('enable-sensor-btn').hidden=true;$('studio-sensor-stop').disabled=false;
  status(type==='audio'?'마이크가 켜졌어요. 파형을 확인하고 클래스의 녹음 버튼을 누르세요.':'카메라가 켜졌어요. 해당 클래스에 자료를 담아 보세요.');
  return true;
 }catch(e){
  if(token===mediaRevision){stopInput();status((e.name==='NotAllowedError'?'권한이 허용되지 않았어요. 브라우저의 카메라·마이크 설정을 확인해 주세요.':'입력을 준비하지 못했어요. 장치와 인터넷 연결을 확인하고 다시 켜 주세요.'),true);}
  else acquired?.getTracks().forEach(t=>t.stop());
  return false;
 }finally{if(token===mediaRevision){sensorBusy=false;if($('enable-sensor-btn'))$('enable-sensor-btn').disabled=false;}}
}
function wavePreview(bytes){
 const cv=document.createElement('canvas');cv.width=128;cv.height=72;paintWave(cv,bytes);return cv.toDataURL();
}
function paintWave(canvas,bytes){
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 ctx.fillStyle='#162a35';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#355263';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();
 ctx.strokeStyle='#79dec7';ctx.lineWidth=2;ctx.beginPath();
 for(let i=0;i<bytes.length;i++){const x=i*w/bytes.length,y=h/2+(bytes[i]-128)/128*h*.44;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}
 ctx.stroke();
}
function paintPose(ctx,pose,sx=1,sy=1){
 if(!pose)return;const kp=pose.keypoints;
 ctx.save();ctx.scale(sx,sy);ctx.lineWidth=3;ctx.strokeStyle='#7df2d2';ctx.fillStyle='#fff';
 for(const [a,b] of [[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16]]){
  if(kp[a].score<.3||kp[b].score<.3)continue;ctx.beginPath();ctx.moveTo(kp[a].x,kp[a].y);ctx.lineTo(kp[b].x,kp[b].y);ctx.stroke();
 }
 for(const k of kp)if(k.score>=.3){ctx.beginPath();ctx.arc(k.x,k.y,4,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}
function visualize(token){
 if(token!==mediaRevision||!stream)return;
 const label=$('studio-sensor-state');
 if(analyser&&audioCanvas){
  const bytes=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(bytes);paintWave(audioCanvas,bytes);
  const level=audioLevel(bytes);$('studio-level').value=level;
  label.textContent=level>2?'소리 입력 중 · '+level+'%':'마이크 연결됨 · 조용한 상태';
 }else if(currentType==='pose'&&detector&&video?.readyState>=2&&!poseBusy&&(!lastPose||Date.now()-lastPose.at>100)){
  poseBusy=true;const source=video,canvas=overlay;
  serialTask(()=>detector.estimatePoses(source)).then(poses=>{
   if(token!==mediaRevision)return;lastPose={pose:poses[0],at:Date.now()};
   const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);paintPose(ctx,poses[0]);
   label.textContent=poseFeatures(poses[0])?'포즈 확인됨 · 수집할 수 있어요':'어깨와 골반이 보이도록 위치를 조절해 주세요';
  }).catch(()=>{if(token===mediaRevision)label.textContent='포즈를 찾고 있어요…';}).finally(()=>{poseBusy=false;});
 }else if(currentType==='image'&&label)label.textContent='카메라 입력 중';
 visualFrame=requestAnimationFrame(()=>visualize(token));
}
async function prepareModel(){
 const version=revision,session=sessionRevision,target=dataset,type=currentType;if(!target.summary().ready)return;
 $('studio-train').disabled=true;$('studio-training-state').textContent='모은 예시로 모델을 만들고 있어요…';
 try{
  await ensureModel(type);
  const prepared=await serialTask(()=>{
   const c=knnClassifier.create();
   try{for(const cls of target.classes)for(const sample of cls.samples)tf.tidy(()=>c.addExample(tf.tensor1d(sample.features),cls.id));return c;}
   catch(e){c.dispose();throw e;}
  });
  if(version!==revision||session!==sessionRevision){prepared.dispose();return;}
  const installed=await serialTask(()=>{
   if(version!==revision||session!==sessionRevision){prepared.dispose();return false;}
   classifier?.dispose();classifier=prepared;return true;
  });
  if(!installed)return;trained=true;
  $('studio-training-state').textContent='모델을 만들었어요 · 예시 '+target.summary().total+'개 · 클래스 '+target.classes.length+'개. [다음 · 시험하기]에서 처음 보는 자료로 확인해 보세요.';$('go-predict-btn').disabled=false;refreshStepper();$('go-predict-btn').focus({preventScroll:true});
 }catch(e){status('모델을 만들지 못했어요. [다시 만들기]를 눌러 주세요.',true);$('studio-training-state').textContent='';}
 finally{if(session===sessionRevision)$('studio-train').disabled=false;}
}
async function predictionFeatures(token){
 if(currentType==='audio'){const frames=[];const a=analyser;if(!a)return null;for(let i=0;i<8;i++){if(token!==predictionToken||a!==analyser)return null;const f=new Uint8Array(a.frequencyBinCount);a.getByteFrequencyData(f);frames.push(f);await delay(125);}return averageSpectrum(frames);}
 if(currentType==='pose')return lastPose&&Date.now()-lastPose.at<700?poseFeatures(lastPose.pose):null;
 if(currentType==='text'){const text=$('studio-test-text').value.trim();return text?textFeatures(text):null;}
 if(video?.readyState>=2){const t=net.infer(video,true);try{return Array.from(await t.data());}finally{t.dispose();}}
 return null;
}
async function startPrediction(){
 if(!trained){status('먼저 모델을 만들어 주세요.',true);return false;}
 const session=sessionRevision,version=revision;
 if(currentType!=='text'&&!stream&&!(await enableInput()))return false;
 if(session!==sessionRevision||version!==revision||!trained)return false;
 stopPrediction();predicting=true;const token=++predictionToken;
 const tick=async()=>{
  try{
   const values=await serialTask(()=>predictionFeatures(token));
   if(token!==predictionToken)return;
   if(values){const result=await serialTask(async()=>{const t=tf.tensor1d(values);try{return await classifier.predictClass(t);}finally{t.dispose();}});if(token===predictionToken)updatePrediction(result);}
   else {publishIdle();if(sendToPico&&isSerialConnected())sendData(',0').catch(()=>{});if($('prediction-label'))$('prediction-label').textContent='유효한 입력을 기다리고 있어요';}
  }catch(e){if(token===predictionToken)status('예측 입력을 확인해 주세요. 카메라·마이크를 다시 켤 수 있어요.',true);}
  if(token===predictionToken&&predicting&&currentType!=='text')predictTimer=setTimeout(tick,currentType==='audio'?80:180);
 };
 tick();updateRuntime();return true;
}
function updatePrediction(result){
 const c=dataset.classes.find(c=>String(c.id)===String(result.label));if(!c)return;
 const confidence=Math.round((result.confidences[c.id]||0)*100);
 $('prediction-label').textContent=c.name+' · '+confidence+'%';
 $('studio-probabilities').innerHTML=dataset.classes.map(c=>'<div><span>'+escapeHTML(c.name)+'</span><meter min="0" max="1" value="'+(result.confidences[c.id]||0)+'" aria-label="'+escapeHTML(c.name)+' 신뢰도"></meter><b>'+Math.round((result.confidences[c.id]||0)*100)+'%</b></div>').join('');
 Object.assign(window.SinabroAI,{ready:true,lastLabel:c.name,lastConfidence:confidence,labels:dataset.classes.map(c=>c.name),type:currentType,modelName:$('studio-model-name').value||modelName,updatedAt:Date.now()});
 window.dispatchEvent(new CustomEvent('sinabro-ai-prediction',{detail:{label:c.name,confidence,type:currentType}}));
 if(sendToPico&&isSerialConnected()&&Date.now()-lastSent>500){lastSent=Date.now();const line=predictionLine(c.name,confidence);if(line)sendData(line).catch(()=>{sendToPico=false;$('studio-send-pico').checked=false;status('Pico 전송을 멈췄어요. 연결을 확인해 주세요.',true);});}
 updateRuntime();
}
function updateRuntime(){
 const el=$('studio-runtime');if(el){el.hidden=!background;$('studio-runtime-input').hidden=!(background&&currentType==='text');$('studio-runtime-text').textContent='AI 모델 켜짐 · '+($('studio-model-name')?.value||modelName)+' · '+(window.SinabroAI?.ready?'지금 결과: '+window.SinabroAI.lastLabel+' '+window.SinabroAI.lastConfidence+'%':(currentType==='text'?'문장을 기다려요':'입력 대기'));}
 if($('studio-connection'))$('studio-connection').textContent=isSerialConnected()?(sendToPico?'USB 연결됨 · 클래스,신뢰도 전송 켜짐':'USB 연결됨 · 결과 전송 꺼짐'):'Pico 연결 안 됨 · 웹에서 테스트할 수 있어요';
}
async function useModel(){
 if(!trained){status('먼저 모델을 만들어 주세요.',true);return false;}
 if(currentType!=='text'&&!(await startPrediction()))return false;
 background=true;updateRuntime();$('ai-studio-modal').classList.remove('active');
 showToast(currentType==='text'?'모델을 켜 두었어요. 편집기 위 칸에 문장을 쓰고 Enter를 누르면 바로 분류해요.':'모델을 켜 두었어요. 편집기 위에서 결과를 보거나 멈출 수 있어요.','success');
 return true;
}
function saveModel(){
 if(!trained){status('먼저 모델을 만들어 주세요.',true);return;}
 modelName=$('studio-model-name').value.trim()||'내 AI 모델';
 const blob=new Blob([JSON.stringify(modelDocument(currentType,dataset,modelName))],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=modelName.replace(/[\\/:*?"<>|]/g,'_')+'.sinabro.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 status('모델 파일을 저장했어요. 다음에는 ‘저장한 모델 불러오기’를 사용하세요.');
}
async function importModel(e){
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 try{
  if(file.size>12*1024*1024)throw new Error('12MB 이하 파일을 선택해 주세요.');
  const loaded=parseModelDocument(await file.text());
  if(datasets.get(loaded.type)?.summary().total&&!confirm('이 종류의 현재 수집 자료를 불러온 모델로 바꿀까요?'))return;
  switchMode(loaded.type);dataset=loaded.dataset;datasets.set(currentType,dataset);modelName=loaded.name;render();showStep(2);
  await prepareModel();if(trained){showStep(3);status('모델을 불러왔어요. 새 입력으로 테스트해 보세요.');}
 }catch(err){status('불러오지 못했어요. '+err.message,true);}
}
export async function handleSmartAction(action, selection) {
    const instructions={
        explain:['다음 MicroPython 코드를 학생 눈높이로 짧게 설명해 주세요.','선택한 코드 설명'],
        optimize:['다음 MicroPython 코드의 개선점을 설명하고 개선된 코드 하나를 제공해 주세요.','선택한 코드 개선'],
        refactor:['다음 MicroPython 코드의 개선점을 설명하고 개선 코드 하나를 제공해 주세요.','선택한 코드 정리'],
        security:['다음 코드의 오류·배선·무한 반복 위험을 확인해 주세요.','선택한 코드 점검'],
        generate:['다음 요구에 맞는 Pico MicroPython 코드 하나와 조건을 설명해 주세요.','코드 만들기']
    };
    const [inst,label]=instructions[action]||instructions.explain;
    // 팝업 없이 페이지 안 AI 답변 패널에 표시하고, 코드는 버튼으로 편집기에 반영한다.
    await askAssistant(inst+'\n```python\n'+selection+'\n```', label+': '+selection.split('\n')[0].slice(0,60));
}

window.handleSmartAction = handleSmartAction;
