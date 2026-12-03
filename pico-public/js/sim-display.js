// sim-display.js — 가상 실행용 작은 화면 메모리(OLED·도트 매트릭스)와 8×8 글꼴 (2026-11-06)
// 실제 MicroPython의 framebuf처럼 점 하나(0/1)씩 그린다. 글꼴은 IBM VGA 8×8(ASCII 32~126, 공개 글꼴)이라 framebuf 글꼴과 모양이 거의 같다.
// framebuf는 ASCII(32~127) 밖의 글자를 모두 '네모' 한 칸으로 그리고, 한글은 글자마다 3바이트라서 네모가 3개 나온다.
const FONT_HEX = '0000000000000000183c3c181800180066662400000000006c6cfe6cfe6c6c00183e603c067c180000c6cc183066c600386c3876dccc760018183000000000000c18303030180c0030180c0c0c18300000663cff3c6600000018187e1818000000000000001818300000007e000000000000000000181800060c183060c08000386cc6d6c66c38001838181818187e007cc6061c3066fe007cc6063c06c67c001c3c6cccfe0c1e00fec0c0fc06c67c003860c0fcc6c67c00fec60c18303030007cc6c67cc6c67c007cc6c67e060c780000181800001818000018180000181830060c1830180c060000007e00007e00006030180c183060007cc60c18180018007cc6dededec07800386cc6fec6c6c600fc66667c6666fc003c66c0c0c0663c00f86c6666666cf800fe6268786862fe00fe6268786860f0003c66c0c0ce663a00c6c6c6fec6c6c6003c18181818183c001e0c0c0ccccc7800e6666c786c66e600f06060606266fe00c6eefefed6c6c600c6e6f6decec6c6007cc6c6c6c6c67c00fc66667c6060f0007cc6c6c6c6ce7c0efc66667c6c66e6003c6630180c663c007e7e5a1818183c00c6c6c6c6c6c67c00c6c6c6c6c66c3800c6c6c6d6d6fe6c00c6c66c386cc6c6006666663c18183c00fec68c183266fe003c30303030303c00c06030180c0602003c0c0c0c0c0c3c0010386cc60000000000000000000000ff30180c00000000000000780c7ccc7600e0607c666666dc0000007cc6c0c67c001c0c7ccccccc760000007cc6fec07c003c6660f86060f000000076cccc7c0cf8e0606c766666e6001800381818183c00060006060666663ce060666c786ce6003818181818183c000000ecfed6d6d6000000dc666666660000007cc6c6c67c000000dc66667c60f0000076cccc7c0c1e0000dc766060f00000007ec07c06fc003030fc3030361c000000cccccccc76000000c6c6c66c38000000c6d6d6fe6c000000c66c386cc6000000c6c6c67e06fc00007e4c18327e000e18187018180e0018181818181818007018180e1818700076dc000000000000';
const GLYPHS = Array.from({ length: 95 }, (_, c) => Array.from({ length: 8 }, (_, r) => parseInt(FONT_HEX.slice(c * 16 + r * 2, c * 16 + r * 2 + 2), 16)));
const TOFU = [0x7e, 0x42, 0x42, 0x42, 0x42, 0x42, 0x7e, 0x00];
const utf8 = s => Array.from(new TextEncoder().encode(String(s)));
export const hasNonAscii = s => /[^\x00-\x7f]/.test(String(s));

export class Fb {
    constructor(w, h) { this.w = w; this.h = h; this.px = new Uint8Array(w * h); }
    set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c ? 1 : 0; }
    get(x, y) { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0; }
    fill(c = 0) { this.px.fill(c ? 1 : 0); }
    hline(x, y, n, c = 1) { for (let i = 0; i < n; i++) this.set(x + i, y, c); }
    vline(x, y, n, c = 1) { for (let i = 0; i < n; i++) this.set(x, y + i, c); }
    fillRect(x, y, w, h, c = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
    rect(x, y, w, h, c = 1, f = false) {
        if (f) return this.fillRect(x, y, w, h, c);
        this.hline(x, y, w, c); this.hline(x, y + h - 1, w, c); this.vline(x, y, h, c); this.vline(x + w - 1, y, h, c);
    }
    line(x0, y0, x1, y1, c = 1) {   // 브레젠험 직선
        x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy;
        for (let n = 0; n < 4096; n++) { this.set(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    }
    ellipse(cx, cy, xr, yr, c = 1, f = false) {
        for (let a = 0; a < 720; a++) { const t = a * Math.PI / 360; if (f) { for (let k = 0; k <= 1; k += 1 / Math.max(xr, yr, 1)) this.set(cx + Math.cos(t) * xr * k, cy + Math.sin(t) * yr * k, c); } else this.set(cx + Math.cos(t) * xr, cy + Math.sin(t) * yr, c); }
    }
    text(s, x, y, c = 1) {
        let ox = Math.round(x); y = Math.round(y);
        for (const b of utf8(s)) {
            const g = b >= 32 && b <= 126 ? GLYPHS[b - 32] : b === 127 || b > 127 ? TOFU : null;
            if (g) for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) if (g[r] & (0x80 >> q)) this.set(ox + q, y + r, c);
            ox += 8;
        }
    }
    scroll(dx, dy) {
        const n = new Uint8Array(this.px.length);
        for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) { const x = i + dx, y = j + dy; if (x >= 0 && y >= 0 && x < this.w && y < this.h) n[y * this.w + x] = this.px[j * this.w + i]; }
        this.px = n;
    }
    snapshot() { return this.px.slice(); }
}
