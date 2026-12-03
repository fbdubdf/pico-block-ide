// Korean school-year seasons; no location permission or network request needed.
export const SEASONS = {
    spring: { label: '봄', icon: 'local_florist', accent: '#326b54', hover: '#24543f', soft: '#edf5ed', canvas: '#f2f6f1', border: '#cedfd1', header: '#263d36' },
    summer: { label: '여름', icon: 'water_drop', accent: '#116e85', hover: '#085468', soft: '#e9f5f8', canvas: '#eef5f8', border: '#c8e0e8', header: '#223c4a' },
    autumn: { label: '가을', icon: 'eco', accent: '#96502c', hover: '#753b1f', soft: '#faf0e5', canvas: '#f6f2eb', border: '#e5d4c3', header: '#40372f' },
    winter: { label: '겨울', icon: 'ac_unit', accent: '#515c91', hover: '#3c456f', soft: '#eef0f9', canvas: '#f1f3f8', border: '#d5dbee', header: '#2d344e' }
};
export function seasonForMonth(month) {
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new RangeError('month must be 1–12');
    return month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter';
}
export function autoSeason(date = new Date()) {
    return seasonForMonth(Number(new Intl.DateTimeFormat('en-US', { month: 'numeric', timeZone: 'Asia/Seoul' }).format(date)));
}
export function initSeason() {
    const control = document.getElementById('season-theme');
    let preference = 'auto';
    try { const saved = localStorage.getItem('pico-season'); if (saved === 'auto' || SEASONS[saved]) preference = saved; } catch { /* storage can be blocked */ }
    const apply = () => {
        const key = SEASONS[preference] ? preference : autoSeason(), theme = SEASONS[key];
        const root = document.documentElement;
        root.dataset.season = key;
        for (const [name, value] of Object.entries({primary:theme.accent,'primary-hover':theme.hover,secondary:theme.accent,'bg-main':theme.canvas,'header-dark':theme.header,'season-soft':theme.soft,'season-border':theme.border})) root.style.setProperty('--'+name,value);
        if (control) { control.value = preference; control.options[0].textContent = `자동 · ${SEASONS[autoSeason()].label}`; control.title = '한국 달력 기준 · 봄 3–5월, 여름 6–8월, 가을 9–11월, 겨울 12–2월'; }
        const icon = document.getElementById('season-icon'); if (icon) icon.textContent = theme.icon;
    };
    apply();
    control?.addEventListener('change', () => { preference = control.value; try { localStorage.setItem('pico-season',preference); } catch {} apply(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
    setInterval(() => { if (!document.hidden) apply(); }, 60*60*1000);
}
