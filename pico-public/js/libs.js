// libs.js — 코드의 import를 읽어 라이브러리를 알아보고, 검사하고, Pico에 자동으로 넣는다 (2026-10-27)
//  · 펌웨어 기본 모듈 / 우리 사이트 /lib 드라이버 / 이름난 드라이버(GitHub, 커밋·SHA-256 고정) / micropython-lib(공식 mip 저장소)
//  · 다른 보드용(라즈베리파이 리눅스, CircuitPython, PC 파이썬) 모듈은 왜 안 되는지와 대신 쓸 것을 알려 준다
//  · from X import Y 의 Y가 실제로 X에 있는지, X.이름(...)이 있는지 확인한다(파일을 구할 수 있을 때)
//  · 받은 파일은 해시를 확인한 뒤에만 보드에 올린다
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc as escLib };

// Pico 2 W 공식 펌웨어에 들어 있는 모듈(ports/rp2 manifest: bundle-networking·aioble·dht·onewire·ds18x20·neopixel 포함)
export const FIRMWARE = new Set(('machine time utime os uos sys gc micropython math cmath random urandom struct ustruct binascii ubinascii json ujson re ure hashlib uhashlib io uio errno uerrno '
    + 'select uselect socket usocket ssl ussl network rp2 array uarray collections ucollections heapq uheapq asyncio uasyncio framebuf dht onewire ds18x20 neopixel bluetooth ubluetooth '
    + '_thread cryptolib deflate platform vfs requests urequests ntptime mip webrepl webrepl_setup aioble').split(' '));
// 자주 쓰는 펌웨어 모듈의 이름 목록: 틀린 이름(time.delay 등)을 잡는다
export const FIRMWARE_NAMES = {
    machine: 'Pin PWM ADC I2C SoftI2C SPI SoftSPI UART Timer RTC WDT I2S Signal freq reset soft_reset reset_cause unique_id idle lightsleep deepsleep bootloader time_pulse_us disable_irq enable_irq mem8 mem16 mem32 PWRON_RESET WDT_RESET'.split(' '),
    time: 'sleep sleep_ms sleep_us ticks_ms ticks_us ticks_cpu ticks_diff ticks_add time time_ns localtime gmtime mktime'.split(' '),
};
FIRMWARE_NAMES.utime = FIRMWARE_NAMES.time;
// 우리 사이트 /lib (board.js LIBS와 같은 파일)
export const SITE = { ssd1306: 'ssd1306.py', lcd_api: 'lcd_api.py', pico_i2c_lcd: 'pico_i2c_lcd.py', mpu6050: 'mpu6050.py', BH1750: 'BH1750.py', ds3231: 'ds3231.py', max7219: 'max7219.py', mfrc522: 'mfrc522.py', micropyGPS: 'micropyGPS.py', bme280_float: 'bme280_float.py', ambient_attx4: 'ambient_attx4.py' };
// 이름난 드라이버: 커밋과 SHA-256을 고정해 두어 바뀐 파일은 올리지 않는다
const GH = 'https://raw.githubusercontent.com/';
export const CURATED = {
    tm1637: { what: '4자리 7세그먼트(TM1637)', url: GH + 'mcauser/micropython-tm1637/cc9ecc642787b0c8afcb318a52865b855b4f0e5f/tm1637.py', sha: 'c02419e86e7ba301ac62947ab0b6e8ad1460c267a49ba4215300538a5f233e8c', license: 'MIT', repo: 'mcauser/micropython-tm1637' },
    sh1106: { what: '1.3인치 OLED(SH1106)', url: GH + 'robert-hh/SH1106/fe674238f9e186c4a3801773b2dbd0100a662400/sh1106.py', sha: 'a0b7c0465eb05fb7f1b8008755ea9b28858461f31b4f579ac1462daa21c57a8d', license: 'MIT', repo: 'robert-hh/SH1106' },
    hcsr04: { what: '초음파 거리(HC-SR04)', url: GH + 'rsc1975/micropython-hcsr04/17eafe3730ce27a880ba45f4c4891efeb112bf82/hcsr04.py', sha: '4214d4fbee9aaacd591e7df963c6f011dd76ddd6e5b9339543972cf77f47c117', license: 'Apache-2.0', repo: 'rsc1975/micropython-hcsr04' },
    bmp280: { what: '기압·온도(BMP280)', url: GH + 'dafvid/micropython-bmp280/83dfdd6dff6382c7aff03138d32ae48d00ec729a/bmp280.py', sha: '905e089799732552d15ca60154b3b95c585159282855a36ec950f4d5f16ceda8', license: 'MIT', repo: 'dafvid/micropython-bmp280' },
    max30102: { what: '심박·산소포화도(MAX30102)', files: [['max30102/__init__.py', GH + 'n-elia/MAX30102-MicroPython-driver/facf22299ade83a6bb000feb3ff832b61096e68a/max30102/__init__.py', '5c50fd754bddf9d61f133ff5500146211f457916076002fa9cba65580487e62a'], ['max30102/circular_buffer.py', GH + 'n-elia/MAX30102-MicroPython-driver/facf22299ade83a6bb000feb3ff832b61096e68a/max30102/circular_buffer.py', 'fa694f289c62e832672ea3ceb1200cd4a75e42b971e2b70460fbfc70f43fad2f']], license: 'MIT', repo: 'n-elia/MAX30102-MicroPython-driver' },
    hx711_gpio: { what: '로드셀 증폭기(HX711)', url: GH + 'robert-hh/hx711/a5502c9400b72cc79c4343eb082a153f1ae2f3a5/hx711_gpio.py', sha: '76164835a0840e03c6b7a90d5424495610420fe596ce92d00571baf1b199ed11', license: 'MIT', repo: 'robert-hh/hx711' },
    vl53l0x: { what: '레이저 거리(VL53L0X)', url: GH + 'kevinmcaleer/vl53l0x/d71ce30b0efaa4e45a771049056d8c9fdc2755ac/vl53l0x.py', sha: 'fde3ade866c41051af356310e71ac2012333c327b4371b0ae03e3db712e776ec', license: 'BSD-3-Clause', repo: 'kevinmcaleer/vl53l0x' },
};
// 다른 환경 전용 모듈: 이유와 대신 쓸 것
const WRONG = [
    [/^(RPi|gpiozero|smbus2?|spidev|picamera2?|pigpio)$/, '라즈베리파이(리눅스 컴퓨터)용이에요. Pico에서는 machine 모듈을 써요.', 'from machine import Pin, I2C, PWM'],
    [/^(board|digitalio|analogio|busio|pwmio|adafruit_\w+|neopixel_write|microcontroller|supervisor)$/, 'CircuitPython용이에요. 이 사이트는 MicroPython이라 이름이 달라요.', 'from machine import Pin  (예: board.GP15 → Pin(15))'],
    [/^(serial|pyserial)$/, 'PC에서 Pico와 통신할 때 쓰는 모듈이에요. Pico 안에서는 machine.UART를 써요.', 'from machine import UART'],
    [/^(numpy|pandas|matplotlib|scipy|sklearn|cv2|tensorflow|torch|PIL|tkinter|pygame|flask|openpyxl|seaborn)$/, 'PC용 파이썬 라이브러리라 Pico(메모리 520KB)에서는 쓸 수 없어요. 데이터 분석은 위쪽 [데이터 분석]에서 하세요.', ''],
    [/^(Adafruit_\w+|Arduino|Wire|Servo)$/, '아두이노·다른 보드용 이름이에요.', ''],
    [/^(pyb)$/, 'pyboard(STM32)용 모듈이에요. Pico에서는 machine을 써요.', 'import machine'],
    [/^(urllib3?|httpx|aiohttp|paho)$/, 'PC용 통신 라이브러리예요. Pico 2 W에서는 requests(기본 포함)나 umqtt.simple을 써요.', 'import requests'],
];
// 흔한 다른 이름 → 맞는 이름
const ALIAS = { hx711: 'hx711_gpio', HX711: 'hx711_gpio', max3010x: 'max30102', MAX30102: 'max30102', VL53L0X: 'vl53l0x', servo: null, machine_i2c_lcd: 'pico_i2c_lcd', i2c_lcd: 'pico_i2c_lcd', lcd1602: 'pico_i2c_lcd', ssd1306_i2c: 'ssd1306', mpu6050_i2c: 'mpu6050', bme280: 'bme280_float', ds1302: null, umqtt: 'umqtt.simple', mqtt: 'umqtt.simple', ws2812: 'neopixel', hc_sr04: 'hcsr04', HCSR04: 'hcsr04', mfrc522_i2c: 'mfrc522', ambient: 'ambient_attx4', attx4: 'ambient_attx4' };

// ── micropython-lib 목록(공식 mip 저장소): 하루 한 번만 받는다 ──
const IDX = 'https://micropython.org/pi/v2';
let index = null, indexLoading = null;
try { const c = JSON.parse(localStorage.getItem('sinabro_mip_index') || 'null'); if (c && Date.now() - c.at < 7 * 864e5) index = new Set(c.names); } catch { /* 없음 */ }
export function loadIndex() {
    if (index && indexLoading === null) indexLoading = Promise.resolve(index);
    return indexLoading ||= fetch(IDX + '/index.json').then(r => r.json()).then(d => {
        index = new Set(d.packages.map(p => p.name));
        try { localStorage.setItem('sinabro_mip_index', JSON.stringify({ at: Date.now(), names: [...index] })); } catch { /* 저장 못 해도 됨 */ }
        return index;
    }).catch(() => { indexLoading = null; return index; });
}
export const _setIndexForTest = names => { index = new Set(names); indexLoading = Promise.resolve(index); };

// ── import 읽기 ──
export function importsOf(code) {
    const out = [];
    String(code).split('\n').forEach((raw, n) => {
        const line = raw.replace(/#.*/, '').trim(); let m;
        if ((m = /^import\s+(.+)$/.exec(line))) for (const part of m[1].split(',')) { const [mod, alias] = part.trim().split(/\s+as\s+/); if (mod && /^[\w.]+$/.test(mod)) out.push({ mod, top: mod.split('.')[0], alias: (alias || mod).trim(), names: null, line: raw, n: n + 1 }); }
        else if ((m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(line))) out.push({ mod: m[1], top: m[1].split('.')[0], alias: null, names: m[2].replace(/[()]/g, '').split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean), line: raw, n: n + 1 });
    });
    return out;
}
const lowerMap = obj => Object.fromEntries(Object.keys(obj).map(k => [k.toLowerCase(), k]));
// 하나의 import가 무엇인지(동기: 목록을 아직 못 받았으면 'checking')
export function classify(mod, projectMods = new Set()) {
    const top = mod.split('.')[0];
    if (projectMods.has(top) || projectMods.has(mod)) return { kind: 'project' };
    if (FIRMWARE.has(top)) return { kind: 'firmware' };
    if (SITE[top]) return { kind: 'site', file: SITE[top] };
    if (CURATED[top]) return { kind: 'curated', ...CURATED[top] };
    for (const [re, why, instead] of WRONG) if (re.test(top)) return { kind: 'wrong', why, instead };
    if (index?.has(mod)) return { kind: 'mip', pkg: mod };
    if (index?.has(top)) return { kind: 'mip', pkg: top };
    // 대소문자·다른 이름
    const all = { ...lowerMap(SITE), ...lowerMap(CURATED) }, low = top.toLowerCase();
    if (all[low] && all[low] !== top) return { kind: 'typo', fix: all[low], why: `대소문자가 달라요. '${all[low]}'로 써야 해요.` };
    if (FIRMWARE.has(low) && low !== top) return { kind: 'typo', fix: low, why: `대소문자가 달라요. '${low}'로 써야 해요.` };
    if (Object.hasOwn(ALIAS, top) || Object.hasOwn(ALIAS, low)) { const fix = ALIAS[top] ?? ALIAS[low]; return fix ? { kind: 'typo', fix, why: `이 사이트에서 쓰는 이름은 '${fix}'예요.` } : { kind: 'unknown', why: '이 이름의 공식 라이브러리는 없어요. 받은 .py 파일이 있으면 [올리기]로 넣으세요.' }; }
    if (!index) return { kind: 'checking' };
    return { kind: 'unknown', why: '펌웨어·공식 저장소·이 사이트 어디에도 없는 이름이에요. 받은 .py 파일이 있으면 [올리기]로 넣거나, [새 파일]로 직접 만드세요.' };
}

// ── 파이썬 파일에서 밖으로 보이는 이름 읽기(def·class·대입·import) ──
export function exportedNames(src) {
    const names = new Set(); let star = false;
    for (const raw of String(src).split('\n')) {
        if (/^\s/.test(raw)) continue;
        const line = raw.replace(/#.*/, '').trim(); let m;
        if ((m = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/.exec(line))) names.add(m[1]);
        else if ((m = /^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?::[^=]*)?=(?!=)/.exec(line))) m[1].split(',').forEach(n => names.add(n.trim()));
        else if ((m = /^from\s+\S+\s+import\s+(.+)$/.exec(line))) { if (m[1].trim() === '*') star = true; else m[1].replace(/[()]/g, '').split(',').forEach(p => { const a = p.trim().split(/\s+as\s+/); names.add((a[1] || a[0]).trim()); }); }
        else if ((m = /^import\s+(.+)$/.exec(line))) m[1].split(',').forEach(p => { const a = p.trim().split(/\s+as\s+/); names.add((a[1] || a[0].split('.')[0]).trim()); });
        else if ((m = /^try\s*:|^if\s/.exec(line))) continue;
    }
    return { names, complete: !star };
}
const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1)); return d[a.length][b.length]; };
export const closest = (name, pool) => [...pool].map(p => [p, dist(name, p)]).filter(([p, d]) => d <= Math.max(1, Math.floor(name.length / 3)) && p !== name).sort((a, b) => a[1] - b[1])[0]?.[0];

// ── 파일 받기(해시 확인) ──
const cache = new Map();
async function sha256(bytes) { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function fetchChecked(url, wantPrefix) {
    const key = url + '#' + (wantPrefix || '');
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
        const r = await fetch(url, { cache: 'force-cache' }); if (!r.ok) throw new Error(`받지 못했어요(${r.status}): ${url.split('/').pop()}`);
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (wantPrefix && !(await sha256(bytes)).startsWith(wantPrefix)) throw new Error(`${url.split('/').pop()} 파일이 기대한 내용과 달라 쓰지 않았어요(해시 불일치).`);
        return bytes;
    })();
    cache.set(key, p); p.catch(() => cache.delete(key)); return p;
}
// 설치할 파일 목록: [{path:'/lib/…', get:()=>Promise<bytes>}]
export async function filesFor(c, seen = new Set()) {
    if (c.kind === 'site') return [{ path: '/lib/' + c.file, get: () => fetchChecked('/lib/' + c.file) }];
    if (c.kind === 'curated') return c.files ? c.files.map(([p, url, sha]) => ({ path: '/lib/' + p, get: () => fetchChecked(url, sha) })) : [{ path: '/lib/' + c.url.split('/').pop(), get: () => fetchChecked(c.url, c.sha) }];
    if (c.kind === 'mip') {
        if (seen.has(c.pkg)) return []; seen.add(c.pkg);
        const meta = await (await fetch(`${IDX}/package/py/${encodeURIComponent(c.pkg)}/latest.json`, { cache: 'force-cache' })).json();
        // 펌웨어에 이미 있는 모듈 파일(ssl.py 등)은 올리지 않는다: /lib에 두면 펌웨어 것을 가릴 수 있다
        const list = meta.hashes.filter(([p]) => !FIRMWARE.has(p.replace(/\.py$/, '').split('/')[0]) || p.includes('/') && !FIRMWARE.has(p.split('/')[0])).map(([p, h]) => ({ path: '/lib/' + p, get: () => fetchChecked(`${IDX}/file/${h.slice(0, 2)}/${h}`, h) }));
        for (const [dep] of meta.deps || []) if (!FIRMWARE.has(dep.split('.')[0])) list.push(...await filesFor({ kind: 'mip', pkg: dep }, seen));
        // 목록에 적히지 않은 의존(예: umqtt.robust 안의 import umqtt.simple)도 파일을 읽어 찾는다
        for (const f of list.slice()) if (/\.py$/.test(f.path)) { let txt = ''; try { txt = new TextDecoder().decode(await f.get()); } catch { continue; }
            const pkgDir = f.path.replace(/^\/lib\//, '').split('/').slice(0, -1).join('.');
            for (const im of importsOf(txt)) {
                const mods = /^\./.test(im.mod) ? (im.mod === '.' ? (im.names || []).map(n => pkgDir + '.' + n) : [pkgDir + im.mod]) : [im.mod];   // from . import simple → umqtt.simple
                for (const mod of mods) { const k = classify(mod); if (k.kind === 'mip' && !seen.has(k.pkg)) list.push(...await filesFor(k, seen)); }
            } }
        return list.filter((f, i) => list.findIndex(g => g.path === f.path) === i);
    }
    return [];
}
// 검사용 원본: 라이브러리 모듈 파일 내용
async function sourceOf(c, mod) {
    try {
        const list = await filesFor(c); const want = mod.replace(/\./g, '/');
        const f = list.find(x => x.path === `/lib/${want}.py`) || list.find(x => x.path === `/lib/${want}/__init__.py`) || (list.length === 1 ? list[0] : null);
        return f ? new TextDecoder().decode(await f.get()) : null;
    } catch { return null; }
}

// ── 프로젝트 전체 검사 ──
// files: [{name, code}] → { items:[{mod, kind, where:[파일:줄], why, fix, what}], problems:[{file, n, text, fix?}] }
export async function checkProject(files, { fetchSources = true } = {}) {
    await loadIndex();
    const py = files.filter(f => /\.py$/.test(f.name)), projectMods = new Set(py.map(f => f.name.replace(/^lib\//, '').replace(/\.py$/, '')));
    const items = new Map(), problems = [];
    const ownSrc = Object.fromEntries(py.map(f => [f.name.replace(/^lib\//, '').replace(/\.py$/, ''), f.code]));
    for (const f of py) for (const im of importsOf(f.code)) {
        const c = classify(im.mod, projectMods);
        const key = im.mod; const it = items.get(key) || { mod: im.mod, ...c, where: [], uses: [] };
        it.where.push(`${f.name}:${im.n}`); it.uses.push({ file: f, im }); items.set(key, it);
        if (c.kind === 'wrong') problems.push({ file: f.name, n: im.n, text: `'${im.top}': ${c.why}${c.instead ? ' 대신: ' + c.instead : ''}` });
        if (c.kind === 'typo') problems.push({ file: f.name, n: im.n, text: `'${im.top}': ${c.why}`, fix: { file: f.name, from: im.top, to: c.fix } });
        if (c.kind === 'unknown') problems.push({ file: f.name, n: im.n, text: `'${im.mod}': ${c.why}` });
    }
    // 이름 검사: from X import Y / X.Y(
    const sourceCache = {};
    for (const it of items.values()) {
        let pool = null, complete = true;
        if (FIRMWARE_NAMES[it.mod]) pool = new Set(FIRMWARE_NAMES[it.mod]);
        else if (it.kind === 'project') { const e = exportedNames(ownSrc[it.mod.split('.')[0]] || ''); pool = e.names; complete = e.complete; }
        else if (fetchSources && ['site', 'curated', 'mip'].includes(it.kind)) { const src = sourceCache[it.mod] ??= await sourceOf(it, it.mod); if (src) { const e = exportedNames(src); pool = e.names; complete = e.complete; } }
        if (!pool || !complete || !pool.size) continue;
        for (const { file, im } of it.uses) {
            for (const name of im.names || []) if (name !== '*' && !pool.has(name)) { const s = closest(name, pool); problems.push({ file: file.name, n: im.n, text: `'${it.mod}'에는 '${name}'이(가) 없어요.${s ? ` 혹시 '${s}'?` : ''}`, fix: s ? { file: file.name, from: name, to: s } : null }); }
            if (im.alias) {
                const re = new RegExp('(?<![\\w.])' + im.alias.replace(/\./g, '\\.') + '\\.([A-Za-z_]\\w*)', 'g'), seen = new Set();
                file.code.split('\n').forEach((line, k) => { for (const m of line.replace(/#.*/, '').matchAll(re)) { const name = m[1]; if (pool.has(name) || seen.has(name) || /^(Pin|IN|OUT)$/.test(name) && it.mod === 'machine') continue; if (it.mod === 'machine' && /^(Pin|I2C|SPI|UART|Timer|PWM|ADC|Signal)$/.test(line.match(new RegExp(im.alias + '\\.(\\w+)\\.' + name))?.[1] || '')) continue; seen.add(name); const s = closest(name, pool); problems.push({ file: file.name, n: k + 1, text: `'${im.alias}.${name}'은(는) 없어요.${s ? ` 혹시 '${im.alias}.${s}'?` : ''}`, fix: s ? { file: file.name, from: im.alias + '.' + name, to: im.alias + '.' + s } : null }); } });
            }
        }
    }
    problems.sort((a, b) => a.file.localeCompare(b.file) || a.n - b.n);
    return { items: [...items.values()].map(({ uses, ...x }) => x), problems };
}
