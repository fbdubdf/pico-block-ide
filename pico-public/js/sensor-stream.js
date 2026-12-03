// Small, bounded telemetry parser. Never evaluate device output or infer values from prose.
const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const numeric = new RegExp(`^${NUMBER}$`);
const aliases = {
    t:'temp',temperature:'temp',temp:'temp',온도:'temp',
    h:'hum',humidity:'hum',hum:'hum',습도:'hum',
    distance:'dist',dist:'dist',거리:'dist',
    adc:'adc',dial_value:'adc',button:'button',버튼:'button',pir:'pir',
    lux:'lux',brightness:'lux',조도:'lux',co2:'co2',
};
// 이름 없는 값도 '이름=값'/'이름: 값'이면 받는다(영문 식별자 또는 한글 단어). 화면 '받은 값' 목록과 변수 이름 연결에 쓴다.
const genericKey=k=>/^[A-Za-z_][A-Za-z0-9_]{0,31}$|^[가-힣][가-힣0-9_]{0,15}$/.test(k)?k.toLowerCase():null;
function keyName(raw) {
    const k=raw.trim().toLowerCase().replace(/\s+/g,'_');
    return aliases[k] || (/^(?:adc|gp)\d{1,2}$/.test(k)?k:null);
}
export function parseSensorLine(raw) {
    if(typeof raw!=='string'||raw.length>8192)return null;
    let text=raw.trim().replace(/^OK(?=\S)/,'');
    const tagged=/^(?:DATA:|\[SENSOR\])\s*/i.test(text);
    text=text.replace(/^(?:DATA:|\[SENSOR\])\s*/i,'');
    const fields={},names={};
    if(text.startsWith('{')) {
        try {
            const data=JSON.parse(text);
            for(const [k,v] of Object.entries(data).slice(0,32)){
                const key=keyName(k)||genericKey(k);
                if(key&&typeof v==='number'&&Number.isFinite(v)){fields[key]=v;names[key]=k;}
            }
        }catch{return null;}
    } else {
        const re=new RegExp(`(Dial Value|[A-Za-z_가-힣][\\w가-힣]*)\\s*[:=]\\s*(${NUMBER})(?![\\d.eE+-])`,'gi');
        for(const m of text.matchAll(re)){
            const key=keyName(m[1])||genericKey(m[1].trim().replace(/\s+/g,'_')),v=Number(m[2]);
            if(key&&Number.isFinite(v)){fields[key]=v;names[key]=m[1];}
        }
    }
    if(Object.keys(fields).length)return {fields,values:Object.values(fields),keys:Object.keys(fields),names:Object.keys(fields).map(k=>names[k]||k),tagged};
    const parts=text.split(/[,\s]+/).filter(Boolean);
    if(parts.length&&parts.length<=32&&parts.every(p=>numeric.test(p)&&Number.isFinite(Number(p))))
        return {fields:{},values:parts.map(Number),keys:parts.map((_,i)=>`value${i+1}`),names:parts.map((_,i)=>`값${i+1}`),tagged};
    return null;
}
const primaryPin=c=>+(c.wires.find(w=>/^GP\d+$/.test(w.p))?.p.slice(2)??NaN);
const shown=v=>String(+Number(v).toFixed(3));
// 코드의 변수 이름 → 핀 (예: light = ADC(Pin(26)) → light:26). print("DATA: light=", v)처럼 변수 이름을 쓰면 그 부품에 붙인다.
export function variablePins(code) {
    const out={};
    for(const m of String(code||'').matchAll(/^\s*([A-Za-z_]\w*)\s*=\s*(?:[\w.]+\.)?(?:Pin|ADC|PWM|DHT11|DHT22|NeoPixel|Signal)\(\s*(?:(?:machine\.)?Pin\(\s*)?(\d{1,2})\b/gm)){
        let n=+m[2]; if(/ADC\(\s*\d/.test(m[0])&&n<=3)n+=26; out[m[1].toLowerCase()]=n;
    }
    return out;
}
export function matchSensorReadings(frame,components,kinds,varPins={}) {
    const byKind=kind=>components.filter(c=>kinds[c.kind]?.value===kind);
    const inputs=components.filter(c=>['adc','input','dht','dist'].includes(kinds[c.kind]?.value));
    const readings=[];
    for(const c of components){
        const kind=kinds[c.kind]?.value,pin=primaryPin(c),f=frame.fields;
        let text=null;
        if(kind==='dht'&&byKind('dht').length===1&&(f.temp!==undefined||f.hum!==undefined))
            text=`${f.temp===undefined?'—':shown(f.temp)}℃ · ${f.hum===undefined?'—':shown(f.hum)}%`;
        if(kind==='dist'&&byKind('dist').length===1&&f.dist!==undefined)text=shown(f.dist)+' cm';
        if(c.kind==='bh1750'&&f.lux!==undefined)text=shown(f.lux)+' lx';
        if(c.kind==='mhz19b'&&f.co2!==undefined)text=shown(f.co2)+' ppm';
        if(c.kind==='ambient_attx4'&&(f.light!==undefined||f.sound!==undefined))text=`빛 ${f.light===undefined?'—':shown(f.light)} · 소리 ${f.sound===undefined?'—':shown(f.sound)}`;
        if(kind==='adc'){
            const val=f[`adc${pin}`]??(byKind('adc').length===1?f.adc:undefined);
            if(val!==undefined)text=shown(val);
        }
        if(kind==='adc'&&text===null&&byKind('adc').length===1&&f.lux!==undefined&&!components.some(x=>x.kind==='bh1750'))text=shown(f.lux);
        if(text===null){
            const named=Object.keys(f).find(k=>varPins[k]===pin);
            if(named!==undefined){const v=f[named];
                text=kind==='dist'?shown(v)+' cm':kind==='input'&&(v===0||v===1)?shown(v)+(v?' · HIGH':' · LOW'):shown(v);}
        }
        if(['input','state'].includes(kind)&&f[`gp${pin}`]!==undefined)text=shown(f[`gp${pin}`])+(f[`gp${pin}`]===0?' · LOW':f[`gp${pin}`]===1?' · HIGH':'');
        if(kind==='input'&&byKind('input').length===1){
            const v=c.kind==='pir_sensor'?f.pir:f.button;
            if(v!==undefined)text=c.kind==='pir_sensor'?(v?'감지':'없음'):(v?'눌림':'안 눌림');
        }
        // Unlabelled DATA can map only when there is a single sensor and an unambiguous shape.
        if(!Object.keys(f).length&&inputs.length===1&&inputs[0]===c){
            if(kind==='dht'&&frame.values.length===2)text=`${shown(frame.values[0])}℃ · ${shown(frame.values[1])}%`;
            if(frame.values.length===1&&['adc','dist','input'].includes(kind))text=shown(frame.values[0])+(kind==='dist'?' cm':'');
        }
        if(text!==null)readings.push({id:c.id,text});
    }
    return readings;
}
