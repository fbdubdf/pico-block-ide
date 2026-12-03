// sim-audio.js — 가상 부저 소리 (WebAudio, 2026-11-06)
//  · 첫 소리는 [실행]을 누른 클릭 안에서 unlockAudio()로 깨워 자동재생 정책을 통과한다.
//  · 소리는 작게(마스터 0.18 × 부저당 최대 0.22). 교실용 음소거 단추는 sim-viz.js의 setMuted()와 연결.
//  · 정지·코드 다시 넣기·작업대 닫기에서는 stopAllTones()로 모두 끈다(오실레이터 남지 않게).
const KEY = 'sinabro_sim_mute';
let ctx = null, master = null, muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* 저장소 없음 */ }
const voices = new Map();   // 부저 핀 → { osc, gain, freq, level }
const listeners = new Set();

export function unlockAudio() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
        if (!ctx) { ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.18; master.connect(ctx.destination); }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return true;
    } catch { return false; }
}
export const isMuted = () => muted;
export function setMuted(m) {
    muted = !!m; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* 저장소 없음 */ }
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.18, ctx.currentTime, 0.02);
    listeners.forEach(f => f(muted));
}
export const onMuteChange = f => { listeners.add(f); return () => listeners.delete(f); };

// 부저 하나의 소리를 바꾼다. level 0이면 조용. level은 0~1(듀티 비율). 주파수가 사람 귀 범위(20~20000Hz) 밖이면 소리가 없다.
export function setTone(key, freq, level) {
    const audible = level > 0 && freq >= 20 && freq <= 20000;
    if (!audible) { stopTone(key); return; }
    if (!unlockAudio() || !ctx) return;
    let v = voices.get(key);
    if (!v) {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), lp = ctx.createBiquadFilter();
        osc.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 5000; gain.gain.value = 0;
        osc.connect(lp); lp.connect(gain); gain.connect(master); osc.start();
        v = { osc, gain, lp, freq: 0, level: 0 }; voices.set(key, v);
    }
    // 듀티가 작으면 실제 부저도 작게 울린다. 1/64만 켜져도 들리도록 바닥을 둔다
    const g = 0.22 * Math.min(1, 0.25 + 0.75 * Math.min(1, level * 2));
    v.osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.005); v.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.01);
    v.freq = freq; v.level = g;
}
export function stopTone(key) {
    const v = voices.get(key); if (!v) return; voices.delete(key);
    try { v.gain.gain.cancelScheduledValues(0); v.gain.gain.value = 0; v.osc.stop(); v.osc.disconnect(); v.gain.disconnect(); v.lp.disconnect(); } catch { /* 이미 멈춤 */ }
}
export function stopAllTones() { [...voices.keys()].forEach(stopTone); }
// 시험용: 지금 울리는 소리 목록(오실레이터 주파수·이득)
export const activeTones = () => [...voices.entries()].map(([pin, v]) => ({ pin, freq: v.freq, gain: +v.level.toFixed(3) }));
window.__picoAudio = { tones: activeTones, muted: isMuted, state: () => ctx?.state || 'none', created: () => !!ctx };
