// serial.js는 브라우저 전용이라 가짜로 바꿔 끼운다
import fs from 'fs';
const dir=new URL('../pico-public/js/', import.meta.url).pathname;
// 버전 표시(?v=sinabroNN)가 바뀌어도 그대로 돌도록 정규식으로 바꿔 끼운다(2026-10-29: sinabro22로 고정돼 있어 늘 실패했다)
let src=fs.readFileSync(dir+'safety.js','utf8').replace(/import \{ isSerialConnected \} from '\.\/serial\.js\?v=sinabro\d+';/,"const isSerialConnected=()=>false;").replace(/\.\/circuit\.js\?v=sinabro\d+/,dir+'circuit.js');
fs.writeFileSync('/tmp/_safety_t.mjs',src);
const { checkSafety } = await import('/tmp/_safety_t.mjs');
const C={
 ok:['from machine import Pin\nimport time\nled=Pin(15,Pin.OUT)\nb=Pin(14,Pin.IN,Pin.PULL_UP)\nwhile True:\n    led.value(not b.value())\n    time.sleep(0.1)\n',[]],
 inout:['from machine import Pin\nled=Pin(15,Pin.OUT)\nb=Pin(15,Pin.IN,Pin.PULL_UP)\n',['danger']],
 nopull:['from machine import Pin\nb=Pin(14,Pin.IN)\n',['warn']],
 bigpin:['from machine import Pin\nx=Pin(30,Pin.OUT)\n',['danger']],
 wifi:['from machine import Pin\nx=Pin(25,Pin.OUT)\n',['warn']],
 adc:['from machine import ADC\na=ADC(15)\n',['danger']],
 motor:['from machine import Pin\nmotor=Pin(16,Pin.OUT)\nmotor.on()\n',['danger']],
 sonar:['from machine import Pin, time_pulse_us\ntrig=Pin(3,Pin.OUT)\necho=Pin(2,Pin.IN)\n',['warn']],
 nomode:['from machine import Pin\nb=Pin(14, Pin.PULL_UP)\n',['danger']],
 comment:['# led=Pin(15,Pin.OUT)\n# b=Pin(15,Pin.IN)\nprint(1)\n',[]],
};
let fail=0;for(const [k,[code,want]] of Object.entries(C)){const r=checkSafety(code);const lv=[...new Set(r.map(x=>x.level))];const ok=want.length?want.every(w=>lv.includes(w))&&(want.includes('danger')||!lv.includes('danger')):r.length===0;if(!ok)fail++;console.log(ok?'PASS':'FAIL',k,JSON.stringify(r.map(x=>x.level+':'+x.msg.slice(0,30))));}
console.log(fail?fail+' FAILED':'ALL PASSED');
const sd = await import(dir + 'sensor-data.js');
let dz = 0; for (const s of sd.SENSOR_DB) { const r = checkSafety(s.example_code || ''); const d = r.filter(x => x.level === 'danger'); if (d.length) dz++; if (r.length) console.log(' ', s.id, r.map(x => x.level + ':' + x.msg.slice(0, 40)).join(' | ')); }
console.log('examples with danger:', dz, '/', sd.SENSOR_DB.length);
