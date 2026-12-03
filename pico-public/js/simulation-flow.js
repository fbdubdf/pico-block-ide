// The small simulator supports straight-line code and if/elif/else, not general Python.
export function simulationLines(code){
 const out=[];let definition=null;
 for(const raw of code.split('\n')){
  const indent=raw.match(/^\s*/)[0].length,line=raw.trim();
  if(!line||line.startsWith('#')){out.push(raw);continue;}
  if(definition!==null&&indent>definition)continue;
  definition=null;
  if(/^(?:async\s+)?def\s|^class\s/.test(line)){definition=indent;continue;}
  out.push(raw);
 }
 return out;
}
export function branchFlow(){
 const stack=[];
 return (raw,evaluate)=>{
  const indent=raw.match(/^\s*/)[0].length,line=raw.trim();
  if(!line||line.startsWith('#'))return false;
  const alternative=/^(elif\s+(.+)|else)\s*:$/.exec(line);
  while(stack.length&&(stack.at(-1).indent>indent||(!alternative&&stack.at(-1).indent===indent)))stack.pop();
  if(alternative){
   const previous=stack.at(-1);if(!previous||previous.indent!==indent)return false;
   previous.active=previous.parent&&!previous.taken&&(alternative[2]?!!evaluate(alternative[2]):true);
   previous.taken ||= previous.active;return false;
  }
  const parent=stack.every(b=>b.active),condition=/^if\s+(.+):$/.exec(line);
  if(condition){const active=parent&&!!evaluate(condition[1]);stack.push({indent,parent,active,taken:active});return false;}
  return parent;
 };
}
// def 이름(인자): 본문을 모아 둔다. 가상 실행이 `이름(...)` 호출, 버튼 irq handler, Timer callback을 만나면 이 본문을 실행한다.
export function collectDefs(code){
 const defs={};let cur=null;
 for(const raw of code.split('\n')){
  const indent=raw.match(/^\s*/)[0].length,line=raw.trim();
  if(cur&&(line===''||line.startsWith('#')||indent>cur.indent)){if(line)cur.body.push(raw);continue;}
  cur=null;
  const m=/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:\s*(.*)$/.exec(line);
  if(m){const ps=m[2].split(',').map(s=>s.trim()).filter(Boolean).filter(p=>!p.startsWith('*'));cur={indent,params:ps.map(p=>p.split('=')[0].trim()),defaults:Object.fromEntries(ps.filter(p=>p.includes('=')).map(p=>[p.split('=')[0].trim(),p.slice(p.indexOf('=')+1).trim()])),body:[]};defs[m[1]]=cur;if(m[3])cur.body.push(' '.repeat(indent+4)+m[3]);}
 }
 return defs;
}
// 가상 실행 전에 코드를 한 줄 = 한 문장으로 정리한다(2026-10-27).
//  · 주석(#…) 제거 · 괄호가 열린 채 이어지는 줄과 \ 줄잇기를 한 줄로 · 'a; b'를 두 줄로
//  · 'if x: y' / 'for i in r: y' 처럼 머리줄 뒤에 붙은 몸통을 다음 줄(들여쓰기 +4)로
const HEADER=/^(if|elif|else|for|while|def|try|except|finally|with|class)\b/;
const TQ=['"""',"'''"];
function scan(text,onChar){ // 문자열 밖의 글자만 onChar(c,i,depth)로 알려 준다. false를 돌려주면 멈춤
 let q=null,depth=0;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(q){ if(c==='\\'){i++;continue;} if(q.length===3?text.startsWith(q,i):c===q){ if(q.length===3)i+=2; q=null;} continue; }
  const tq=TQ.find(t=>text.startsWith(t,i)); if(tq){q=tq;i+=2;continue;}
  if(c==='"'||c==="'"){q=c;continue;}
  if(onChar(c,i,depth)===false)return {depth,quote:q,stop:i};
  if('([{'.includes(c))depth++; else if(')]}'.includes(c))depth=Math.max(0,depth-1);
 }
 return {depth,quote:q};
}
function splitSemis(text){
 const parts=[];let last=0;
 scan(text,(c,i,d)=>{ if(c===';'&&d===0){parts.push(text.slice(last,i));last=i+1;} });
 parts.push(text.slice(last));
 return parts.map(p=>p.trim()).filter(Boolean);
}
export function normalizeCode(code){
 const raw=String(code).replace(/\r\n?/g,'\n').split('\n'),joined=[];
 let buf=null;
 for(const line of raw){
  const text=buf===null?line:buf+(buf.endsWith('\n')?line:' '+line.trim());
  const cut=scan(text,c=>c!=='#');
  const body=(cut.stop!==undefined?text.slice(0,cut.stop):text).replace(/\s+$/,'');
  if(cut.quote&&cut.quote.length===3){buf=text+'\n';continue;}            // 세 따옴표 문자열이 이어짐
  if(body.endsWith('\\')){buf=body.slice(0,-1);continue;}
  if(cut.depth>0&&cut.stop===undefined){buf=body;continue;}               // 괄호가 아직 열려 있음
  buf=null;joined.push(body.replace(/\n/g,'\\n'));
 }
 if(buf!==null)joined.push(buf.replace(/\n/g,'\\n'));
 const out=[];
 const emit=(indent,stmt)=>{
  stmt=stmt.trim(); if(!stmt)return;
  if(HEADER.test(stmt)){
   let colon=-1;
   scan(stmt,(c,i,d)=>{ if(c===':'&&d===0&&!/\blambda\b[^:]*$/.test(stmt.slice(0,i))){colon=i;return false;} });
   if(colon>=0&&stmt.slice(colon+1).trim()){
    out.push(' '.repeat(indent)+stmt.slice(0,colon+1));
    splitSemis(stmt.slice(colon+1)).forEach(p=>emit(indent+4,p));
    return;
   }
  }
  out.push(' '.repeat(indent)+stmt);
 };
 for(const line of joined){
  if(!line.trim()){out.push('');continue;}
  const indent=line.match(/^\s*/)[0].length;
  if(HEADER.test(line.trim()))emit(indent,line.trim()); else splitSemis(line.trim()).forEach(p=>emit(indent,p));
 }
 return out.join('\n');
}
