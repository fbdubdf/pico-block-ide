// Browser-only training records. Counts are derived from committed, finite feature vectors.
export const SAMPLE_LIMIT=100;
export class StudioDataset {
    constructor(){this.classes=[];this.nextId=0;this.addClass();this.addClass();}
    addClass(){if(this.classes.length>=5)return null;const c={id:this.nextId++,name:'클래스 '+(this.nextId),samples:[]};this.classes.push(c);return c;}
    add(id,sample){
        const c=this.classes.find(c=>c.id===id);
        if(!c||c.samples.length>=SAMPLE_LIMIT||!sample.features?.length||!sample.features.every(Number.isFinite))return false;
        const dimension=this.classes.flatMap(c=>c.samples)[0]?.features.length;
        if(dimension&&dimension!==sample.features.length)return false;
        c.samples.push(sample);return true;
    }
    removeClass(id){this.classes=this.classes.filter(c=>c.id!==id);}
    removeSample(id,index){this.classes.find(c=>c.id===id)?.samples.splice(index,1);}
    summary(){
        const counts=this.classes.map(c=>c.samples.length),total=counts.reduce((a,b)=>a+b,0);
        return {counts,total,ready:counts.length>=2&&counts.every(n=>n>=3),
            balanced:counts.length>1&&Math.min(...counts)>0&&Math.max(...counts)<=Math.min(...counts)*2};
    }
}
export function poseFeatures(pose){
    const p=pose?.keypoints;
    if(!p||p.length!==17||p.filter(k=>k.score>=.3).length<8||![5,6,11,12].every(i=>p[i].score>=.3))return null;
    const visible=p.filter(k=>k.score>=.3);
    if(!visible.every(k=>Number.isFinite(k.x)&&Number.isFinite(k.y)))return null;
    const cx=(p[11].x+p[12].x)/2,cy=(p[11].y+p[12].y)/2;
    const scale=Math.max(...visible.map(k=>Math.abs(k.x-cx)),...visible.map(k=>Math.abs(k.y-cy)),1);
    return p.flatMap(k=>k.score>=.3?[(k.x-cx)/scale,(k.y-cy)/scale]:[0,0]);
}
export function averageSpectrum(frames){
    if(!frames.length||!frames[0].length)return null;
    const length=frames[0].length;if(frames.some(f=>f.length!==length))return null;
    const values=new Array(length).fill(1/255);
    for(const frame of frames)for(let i=0;i<length;i++)values[i]+=frame[i]/(255*frames.length);
    return values.every(Number.isFinite)?values:null;
}
export function audioLevel(bytes){
    if(!bytes.length)return 0;
    return Math.min(100,Math.round(Math.sqrt(bytes.reduce((s,n)=>s+((n-128)/128)**2,0)/bytes.length)*250));
}
export const FEATURE_SIZES={image:1024,pose:34,audio:512,text:512};
// 문장 특징(2026-10-29): 예전엔 universal-sentence-encoder를 썼는데 어휘 8000개에 한글이 0개라 한국어 문장이 모두 거의 같은 값이 됐다.
// 낱말 + 글자 + 글자 2개 조각을 512칸에 해시해 센다(내려받기 없음, 한국어·영어 모두). 짧은 예문 몇 개로도 '켜/꺼' 같은 차이를 잡는다.
export const TEXT_FEATURE_VERSION='v2-ngram';
export function textFeatures(text,dim=512){
    const clean=String(text??'').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu,' ').trim();
    if(!clean)return null;
    const words=clean.split(/\s+/).filter(Boolean),v=new Float64Array(dim);
    const hash=g=>{let x=2166136261;for(let i=0;i<g.length;i++){x^=g.charCodeAt(i);x=Math.imul(x,16777619);}return x>>>0;};
    const add=(g,w)=>{v[hash(g)%dim]+=w;};
    for(const w of words){
        add('w:'+w,1);const chars=[...w];
        for(const c of chars)add('c:'+c,.6);
        const b=['<',...chars,'>'];for(let i=0;i<b.length-1;i++)add('b:'+b[i]+b[i+1],.8);
    }
    const joined=[...words.join('')];for(let i=0;i<joined.length-1;i++)add('j:'+joined[i]+joined[i+1],.4);
    let n=0;for(let i=0;i<dim;i++){v[i]=v[i]>0?1+Math.log(v[i]):0;n+=v[i]*v[i];}
    n=Math.sqrt(n)||1;return Array.from(v,x=>x/n);
}
const featureVersionOf=type=>type==='text'?TEXT_FEATURE_VERSION:'v1';
export function modelDocument(type,dataset,name){
    return {format:'sinabro-pico-browser-model',version:1,type,name:String(name||'내 AI 모델').slice(0,60),
        featureVersion:featureVersionOf(type),createdAt:new Date().toISOString(),
        classes:dataset.classes.map(c=>({id:c.id,name:c.name,samples:c.samples.map(s=>({features:s.features}))}))};
}
export function parseModelDocument(raw){
    if(typeof raw!=='string'||raw.length>12*1024*1024)throw new Error('모델 파일은 12MB 이하만 열 수 있어요.');
    const m=JSON.parse(raw),dim=FEATURE_SIZES[m.type];
    if(m.format==='sinabro-pico-browser-model'&&m.type==='text'&&m.featureVersion==='v1')throw new Error('예전 방식으로 만든 문장 모델이에요. 이제 한국어 문장을 더 잘 구분하도록 바뀌어서, 문장을 다시 담아 새로 만들어 주세요.');
    if(m.format!=='sinabro-pico-browser-model'||m.version!==1||m.featureVersion!==featureVersionOf(m.type)||!dim||
       !Array.isArray(m.classes)||m.classes.length<2||m.classes.length>5)throw new Error('지원하는 시나브로 모델 파일이 아니에요.');
    const dataset=new StudioDataset();dataset.classes=[];dataset.nextId=0;
    const names=new Set();
    for(const row of m.classes){
        if(typeof row.name!=='string'||!row.name.trim()||row.name.length>40||/[,\r\n\x00-\x1f]/.test(row.name)||names.has(row.name))throw new Error('클래스 이름을 확인해 주세요.');
        if(!Array.isArray(row.samples)||row.samples.length<3||row.samples.length>SAMPLE_LIMIT)throw new Error('클래스마다 3~100개의 샘플이 필요해요.');
        names.add(row.name);const c=dataset.addClass();c.name=row.name;
        for(const sample of row.samples){
            if(!Array.isArray(sample.features)||sample.features.length!==dim||!sample.features.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6))throw new Error('모델의 특징 데이터가 올바르지 않아요.');
            dataset.add(c.id,{features:sample.features,imported:true});
        }
    }
    return {type:m.type,name:String(m.name||'불러온 모델').slice(0,60),dataset};
}
export function predictionLine(label,confidence){
    if(typeof label!=='string'||!label||label.length>40||/[,\r\n\x00-\x1f]/.test(label)||!Number.isFinite(confidence))return null;
    return label+','+Math.max(0,Math.min(100,Math.round(confidence)));
}
// 모델 결과로 Pico를 움직이는 코드(2026-10-29: 클래스마다 동작, 기준 신뢰도 한 곳에서 바꾸기).
//  · 가상 Pico: ai_update()/ai_confidence()가 브라우저 모델 결과를 바로 받는다(sim-interp 내장 함수).
//  · 실제 Pico: 같은 함수가 USB로 받은 "클래스,신뢰도" 한 줄을 읽는다.
const ACTIONS=[['led.on()','LED 켜기'],['led.off()','LED 끄기'],['led.toggle()','LED 깜빡이기'],['led.toggle()','LED 깜빡이기'],['led.toggle()','LED 깜빡이기']];
export function picoModelCode(labels,threshold=70){
    const names=(Array.isArray(labels)?labels:[labels]).filter(n=>typeof n==='string'&&n&&!/[\r\n]/.test(n)).slice(0,5);
    if(!names.length)names.push('클래스 1');
    const base=Math.max(0,Math.min(100,Math.round(Number(threshold)||70)));
    const branches=names.map((n,i)=>'    '+(i?'elif':'if')+' confidence >= BASE and result == '+JSON.stringify(n)+':\n        '+ACTIONS[i][0]+'   # '+ACTIONS[i][1]).join('\n');
    return '# AI 스튜디오 모델 결과로 Pico를 움직여요. 클래스: '+names.join(', ')+'\n'+
    '# 가상 Pico: 스튜디오에서 [이 모델 켜 두기]를 누른 뒤 ▶ 실행하면 브라우저 모델 결과가 바로 들어와요.\n'+
    '# 실제 Pico: 이 코드를 ▶ 실행한 뒤 스튜디오 4단계의 "Pico로 결과 보내기"를 켜세요.\n'+
    'from machine import Pin\nimport sys, select, time\n\n'+
    'led = Pin("LED", Pin.OUT)\nai_result = ""\nai_score = 0\n'+
    '_ai_poll = select.poll()\n_ai_poll.register(sys.stdin, select.POLLIN)\n\n'+
    'def ai_update():\n    global ai_result, ai_score\n    if _ai_poll.poll(0):\n        parts = sys.stdin.readline().strip().rsplit(",", 1)\n        if len(parts) == 2:\n            try:\n                ai_score = int(parts[1])\n                ai_result = parts[0]\n            except ValueError:\n                pass\n    return ai_result\n\n'+
    'def ai_confidence():\n    return ai_score\n\n'+
    'BASE = '+base+'   # 이 신뢰도(%) 이상일 때만 반응해요. 숫자를 바꿔 보세요.\n\n'+
    'while True:\n    result = ai_update()\n    confidence = ai_confidence()\n'+branches+'\n'+
    '    print(result, confidence)\n    time.sleep(0.2)\n';
}
// 카메라·마이크 없이 바로 해 보는 예시(문장 분류) + 종류별 클래스 이름 예시
export const STUDIO_EXAMPLES={
    text:{title:'말로 LED 켜고 끄기',classes:[
        ['켜기',['불 켜 줘','LED 켜','밝게 해 줘','전등을 켜 주세요','불 좀 켜','조명 켜기']],
        ['끄기',['불 꺼 줘','LED 꺼','어둡게 해 줘','전등을 꺼 주세요','불 좀 꺼','조명 끄기']]],
        test:'방이 너무 어두워, 불 켜 줄래?'},
    image:{title:'손 모양으로 LED 켜고 끄기',names:['주먹','보'],tip:'주먹·보를 각각 15장 정도, 손 위치를 바꿔 가며 담아 보세요.'},
    pose:{title:'팔 동작으로 LED 켜고 끄기',names:['팔 올림','팔 내림'],tip:'몸 전체가 보이게 서서 자세마다 10장 이상 담아 보세요.'},
    audio:{title:'박수로 LED 켜기',names:['박수','조용함'],tip:'박수 1초, 조용한 교실 1초를 각각 10번 정도 녹음해 보세요.'}
};
