// wiring-diagram.js — 검증된 배선 데이터로 회로도(SVG)를 자동으로 그린다.
// 보드: Pico 2 W를 가로로 눕힌 모습(USB 왼쪽). 윗줄 = 물리핀 40→21, 아랫줄 = 1→20.
import { PICO_PINS, PIN_COLORS, findPin, gpFuncs, funcColorKey } from './pico-pinmap.js?v=sinabro52';
import { WIRE_COLORS } from './wiring-data.js?v=sinabro52';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── 보드 기하 ──
const B = { x: 140, y: 240, w: 640, h: 200 };
const PITCH = 31, X0 = B.x + 25;
const TOP_Y = B.y + 12, BOT_Y = B.y + B.h - 12;

function pinPos(n) {
    if (n >= 21) { const i = 40 - n; return { x: X0 + i * PITCH, y: TOP_Y, row: 'top' }; }
    const i = n - 1; return { x: X0 + i * PITCH, y: BOT_Y, row: 'bot' };
}

function chip(x, y, w, h, color, text, rotate = true) {
    const c = PIN_COLORS[color] || PIN_COLORS.gpio;
    const t = rotate
        ? `<text x="${x + w / 2}" y="${y + h / 2}" transform="rotate(-90 ${x + w / 2} ${y + h / 2})" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="${c.fg}">${esc(text)}</text>`
        : `<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="${c.fg}">${esc(text)}</text>`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${c.bg}"/>${t}`;
}

// 보드 + 40핀 라벨(공식 색). used: 사용 중인 물리핀 Set
function boardSVG(used = new Set()) {
    let s = `<rect x="${B.x}" y="${B.y}" width="${B.w}" height="${B.h}" rx="10" fill="#1F7A3A" stroke="#155C2B" stroke-width="2"/>`;
    // USB 커넥터(왼쪽), 칩, 무선 모듈
    s += `<rect x="${B.x - 18}" y="${B.y + B.h / 2 - 22}" width="26" height="44" rx="4" fill="#B9BEC7" stroke="#8B9099"/>`;
    s += `<text x="${B.x + 18}" y="${B.y + B.h / 2}" font-size="9" fill="#CFE8D5" transform="rotate(-90 ${B.x + 18} ${B.y + B.h / 2})" text-anchor="middle">USB</text>`;
    const mid = B.y + B.h / 2;
    s += `<text x="${B.x + 40}" y="${mid + 4}" font-size="12" font-weight="800" fill="#E8F5EC">Raspberry Pi Pico 2 W</text>`;
    s += `<rect x="${B.x + 300}" y="${mid - 9}" width="64" height="18" rx="3" fill="#222"/><text x="${B.x + 332}" y="${mid + 4}" font-size="9" fill="#bbb" text-anchor="middle">RP2350</text>`;
    s += `<rect x="${B.x + 440}" y="${mid - 9}" width="120" height="18" rx="3" fill="#C9CDD3"/><text x="${B.x + 500}" y="${mid + 4}" font-size="9" fill="#555" text-anchor="middle">CYW43439 Wi-Fi</text>`;
    for (const p of PICO_PINS) {
        const { x, y, row } = pinPos(p.n);
        const isUsed = used.has(p.n);
        // 핀 구멍
        s += `<circle cx="${x}" cy="${y}" r="${isUsed ? 6 : 4.5}" fill="${isUsed ? '#FFD54F' : '#E6C35C'}" stroke="${isUsed ? '#FF6F00' : '#8a6d1e'}" stroke-width="${isUsed ? 2.5 : 1}"/>`;
        // 라벨 칩(보드 안쪽, 공식 색)
        const cy = row === 'top' ? TOP_Y + 9 : BOT_Y - 9 - 62;
        if (p.gp >= 26 && p.gp <= 28) {
            // 공식 핀맵처럼: GPn(연두, GPIO) + ADCn(진초록) 두 칸
            const top = row === 'top';
            const g = chip(x - 11, top ? cy : cy + 24, 22, 38, 'gpio', p.name) + chip(x - 11, top ? cy + 40 : cy, 22, 22, 'adc', 'A' + (p.gp - 26));
            s += `<g class="pm-pin" data-pin="${p.n}" style="cursor:help">${g}<title>${esc(pinTitle(p))}</title></g>`;
        } else {
            s += `<g class="pm-pin" data-pin="${p.n}" style="cursor:help">${chip(x - 11, cy, 22, 62, p.type, p.name)}<title>${esc(pinTitle(p))}</title></g>`;
        }
        // 물리핀 번호
        const ny = row === 'top' ? TOP_Y - 9 : BOT_Y + 15;
        s += `<text x="${x}" y="${ny}" font-size="8" fill="#5C4F3A" text-anchor="middle">${p.n}</text>`;
    }
    return s;
}

function pinTitle(p) {
    const f = p.gp != null ? gpFuncs(p.gp) : [];
    return `${p.n}번 핀 · ${p.name}\n${p.desc}${f.length ? '\n기능: ' + f.join(', ') : ''}`;
}

// 배선 대상 GND 핀을 신호선 위치 근처로 자동 선택
const GND_PINS = [3, 8, 13, 18, 23, 28, 38];
function resolveWires(wires) {
    const sig = wires.map(w => w.p === 'GND' ? null : findPin(w.p)).filter(p => p && p.type !== 'gnd').map(p => pinPos(p.n));
    const avg = sig.length ? sig.reduce((a, b) => a + b.x, 0) / sig.length : X0;
    const topCnt = sig.filter(q => q.row === 'top').length;
    const row = topCnt * 2 >= sig.length && sig.length ? 'top' : 'bot';
    const score = n => Math.abs(pinPos(n).x - avg) + (pinPos(n).row === row ? 0 : 1000);
    const takenGnd = [];
    return wires.map(w => {
        let pin;
        if (w.p === 'GND') {
            const cand = GND_PINS.filter(n => !takenGnd.includes(n)).sort((a, b) => score(a) - score(b));
            pin = findPin(cand[0] || 38); takenGnd.push(pin.n);
        } else pin = findPin(w.p);
        return { ...w, pin };
    });
}

// 회로도 SVG 생성
export function wiringSVG(sensorName, wiring) {
    const wires = resolveWires(wiring.wires || []);
    const used = new Set(wires.map(w => w.pin?.n).filter(Boolean));
    const n = wires.length;
    const MOD_W = Math.max(280, n * 74), MOD_X = B.x + B.w / 2 - MOD_W / 2, MOD_Y = 28, MOD_H = 66;
    const W = 920, H = B.y + B.h + 40 + n * 10 + 20 * 4;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="wiring-svg" role="img" aria-label="${esc(sensorName)} 배선도">`;
    s += `<rect width="${W}" height="${H}" fill="#FDFAF6"/>`;
    // 모듈
    s += `<rect x="${MOD_X}" y="${MOD_Y}" width="${MOD_W}" height="${MOD_H}" rx="10" fill="#FFFFFF" stroke="#D5C9B8" stroke-width="2"/>`;
    s += `<text x="${MOD_X + MOD_W / 2}" y="${MOD_Y + 22}" text-anchor="middle" font-size="14" font-weight="800" fill="#1E1A14">${esc(sensorName)}</text>`;
    const legend = [];
    let wireSvg = '', topSvg = '';
    wires.forEach((w, i) => {
        if (!w.pin) return;
        const mx = MOD_X + (MOD_W / n) * (i + 0.5), my = MOD_Y + MOD_H;
        const pp = pinPos(w.pin.n);
        const color = w.color || WIRE_COLORS[w.k] || '#444';
        const lane = 128 + i * 12;
        let pts;
        if (pp.row === 'top') {
            pts = [[pp.x, pp.y], [pp.x, lane], [mx, lane], [mx, my]];
        } else {
            const below = B.y + B.h + 18 + i * 10, right = B.x + B.w + 22 + i * 10;
            pts = [[pp.x, pp.y], [pp.x, below], [right, below], [right, lane], [mx, lane], [mx, my]];
        }
        const d = pts.map((p, j) => (j ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
        wireSvg += `<path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linejoin="round" opacity="0.9"/>`;
        wireSvg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>`;
        // 모듈 핀
        topSvg += `<circle cx="${mx}" cy="${my}" r="5" fill="${color}" stroke="#fff" stroke-width="1.5"/>`;
        topSvg += `<text x="${mx}" y="${MOD_Y + 46}" text-anchor="middle" font-size="11" font-weight="700" fill="#5C4F3A">${esc(w.m)}</text>`;
        // 선 위 부품
        if (w.via) {
            const short = w.via.length <= 6;
            const label = short ? w.via : String.fromCharCode(65 + legend.length);
            if (!short) legend.push({ mark: label, text: w.via, m: w.m, p: w.pin.name });
            const by = (lane + my) / 2, bw = short ? 44 : 22;
            topSvg += `<rect x="${mx - bw / 2}" y="${by - 9}" width="${bw}" height="18" rx="4" fill="#FFF0E0" stroke="#D95F00" stroke-width="1.5"/>`;
            topSvg += `<text x="${mx}" y="${by}" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="800" fill="#B34D00">${esc(label)}</text>`;
        }
    });
    s += boardSVG(used) + wireSvg + topSvg;
    // 범례
    let ly = B.y + B.h + 30 + n * 10 + 14;
    if (legend.length) {
        legend.forEach(l => {
            s += `<text x="${B.x}" y="${ly}" font-size="12" fill="#1E1A14"><tspan font-weight="800" fill="#B34D00">${esc(l.mark)}</tspan> = ${esc(l.text)}  (${esc(l.m)} ↔ ${esc(l.p)})</text>`;
            ly += 17;
        });
    }
    s += `</svg>`;
    return { svg: s, wires };
}

// 연결표(HTML): 모듈 핀 → Pico 핀(물리 번호, 공식 색 칩)
export function wiringTable(wires) {
    return `<table class="sensor-pin-table wiring-table"><thead><tr><th>모듈 핀</th><th>Pico 2 W 핀</th><th>물리 번호</th><th>부품/주의</th></tr></thead><tbody>` +
        wires.map(w => {
            const c = PIN_COLORS[w.pin?.type] || PIN_COLORS.gpio;
            return `<tr><td><strong>${esc(w.m)}</strong></td>
                <td><span class="pm-chip" style="background:${c.bg};color:${c.fg}">${esc(w.pin?.name || w.p)}</span></td>
                <td>${w.pin ? w.pin.n + '번' : '-'}</td><td>${esc(w.via || '')}</td></tr>`;
        }).join('') + `</tbody></table>`;
}

// 전체 핀맵 보기(SVG + 범례 + 기능표)
export function pinmapHTML() {
    const W = 920, H = B.y + B.h + 30;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 120 ${W} ${H - 120}" class="wiring-svg">` +
        `<rect y="120" width="${W}" height="${H}" fill="#FDFAF6"/>` + boardSVG() + `</svg>`;
    const legendKeys = ['power', 'gnd', 'gpio', 'adc', 'uartDef', 'uart', 'spiDef', 'spi', 'i2cDef', 'i2c', 'system', 'wl'];
    const legend = `<div class="pm-legend">` + legendKeys.map(k => {
        const c = PIN_COLORS[k]; return `<span class="pm-chip" style="background:${c.bg};color:${c.fg}">${esc(c.name)}</span>`;
    }).join('') + `</div>`;
    const rows = PICO_PINS.map(p => {
        const c = PIN_COLORS[p.type];
        const fs = p.gp != null ? gpFuncs(p.gp).map(f => {
            const fc = PIN_COLORS[funcColorKey(f, p.gp)]; return `<span class="pm-chip sm" style="background:${fc.bg};color:${fc.fg}">${esc(f)}</span>`;
        }).join('') : '';
        return `<tr><td>${p.n}</td><td><span class="pm-chip" style="background:${c.bg};color:${c.fg}">${esc(p.name)}</span></td><td>${fs}</td><td>${esc(p.desc)}</td></tr>`;
    }).join('');
    return `${svg}${legend}
        <p class="pm-note">⚠ 모든 GPIO는 <strong>3.3V 전용</strong>입니다(5V 비허용). 3V3(OUT)은 300mA 이하로 사용하세요. ADC는 0~3.3V를 0~65535(read_u16)로 읽습니다.<br>
        출처: Raspberry Pi 공식 Pico 2 W 핀아웃 PDF · pico2.pinout.xyz · Pico 2 W 데이터시트</p>
        <table class="sensor-pin-table pm-table"><thead><tr><th>번호</th><th>핀</th><th>대체 기능(공식 색)</th><th>설명</th></tr></thead><tbody>${rows}</tbody></table>`;
}
