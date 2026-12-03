// data-log.js — 센서 데이터 장기 기록 (2026-10-28)
//  · Pico 2 W 혼자: 와이파이로 학교 서버 /api/pico/log 에 보낸다(기기 키). 이 화면에서 코드를 만들어 준다.
//  · USB 연결: 이 화면을 열어 둔 동안 받은 값을 모아 서버에 올린다(와이파이 없는 Pico도 됨).
//  · 서버에 쌓인 채널을 그래프·CSV·데이터 분석으로 본다. 기록은 30일 보관.
import { api, isReady, openLogin } from './school.js?v=sinabro52';
import { setCode, getCode } from './editor.js?v=sinabro52';
import { readerCode } from './train-code.js?v=sinabro52';
import { loadCSVText } from './orange.js?v=sinabro52';
import { showToast } from './ui.js?v=sinabro52';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { SCHOOL_SERVER } from './config.js';
const SCHOOL = SCHOOL_SERVER.replace(/\/+$/, '') || 'https://학교서버.example';
const FIELD = /^[A-Za-z가-힣_][\w가-힣]{0,31}$/;
const CHANNEL = /^[\w가-힣 .-]{1,24}$/;
let chart = null, current = null, refreshTimer = null;

// ── USB로 받은 값을 서버로 (화면이 열려 있는 동안) ──
const relay = { on: false, channel: '', every: 10, last: 0, buf: [], sent: 0, error: '', timer: null };
export function relayFrame(frame) {
    if (!relay.on || frame?.source !== 'real') return;
    const now = Date.now(); if (now - relay.last < relay.every * 1000) return;
    const data = {}; (frame.names || frame.keys || []).forEach((n, i) => { const k = String(n).replace(/\s+/g, '_'); if (FIELD.test(k) && Number.isFinite(frame.values[i])) data[k] = frame.values[i]; });
    if (!Object.keys(data).length) return;
    relay.last = now; relay.buf.push({ t: now / 1000, data });
    if (relay.buf.length >= 50) flush();
    paintRelay();
}
async function flush() {
    if (!relay.buf.length || !isReady()) return;
    const rows = relay.buf.splice(0, 500);
    try { const r = await api('/api/pico/logs/' + encodeURIComponent(relay.channel) + '/rows', { method: 'POST', body: JSON.stringify({ rows }) }); relay.sent += r.saved; relay.error = ''; }
    catch (e) { relay.error = e.message; if (e.status !== 422 && e.status !== 409) relay.buf.unshift(...rows.slice(-200)); else relay.on = false; }
    paintRelay();
}
function startRelay(channel, every) {
    if (!CHANNEL.test(channel)) { showToast('채널 이름은 24자 안의 한글·영문·숫자로 써 주세요(예: 교실공기).', 'error'); return false; }
    Object.assign(relay, { on: true, channel, every, last: 0, sent: 0, error: '' });
    clearInterval(relay.timer); relay.timer = setInterval(flush, 20000);
    return true;
}
function stopRelay() { relay.on = false; clearInterval(relay.timer); flush(); }
function paintRelay() {
    const el = $('dl-relay-status'); if (!el) return;
    el.textContent = relay.on ? `● 기록 중: '${relay.channel}' · ${relay.every}초마다 · 서버에 ${relay.sent}줄${relay.buf.length ? ` (+보낼 것 ${relay.buf.length})` : ''}${relay.error ? ' · ' + relay.error : ''}` : relay.sent ? `멈춤 · 서버에 ${relay.sent}줄 보냄` : '';
    el.className = relay.on ? 'dl-on' : '';
    const hb = $('dl-relay-badge'); if (hb) hb.hidden = !relay.on;
}
window.addEventListener('pico-sensor-frame', e => relayFrame(e.detail));
window.addEventListener('beforeunload', () => { if (relay.on && relay.buf.length) flush(); });

// ── Pico 2 W 코드 만들기 ──
export function loggerCode({ channel, every, names = [], comps = [], varPins = {} }) {
    const r = readerCode(names.length ? names : ['adc26'], comps, varPins);
    const fields = (names.length ? names : ['adc26']).map(n => String(n).replace(/[^\w가-힣]/g, '_'));
    const q = s => JSON.stringify(s);
    return `# 센서 장기 기록 — Pico 2 W가 혼자 와이파이로 시나브로 AI 서버에 값을 보낸다
# 1) 아래 WIFI_·KEY를 고치고  2) 보드 파일에 main.py로 저장하면 전원만 연결해도 계속 기록해요.
# 기록 보기: 시나브로 Pico → 수업 → 센서 장기 기록 (기록은 30일 보관, 기기 키 기한이 지나면 새 키로 바꾸기)
import network, time, json
import urequests
${r.setup}

WIFI_SSID = "와이파이 이름"
WIFI_PASSWORD = "와이파이 비밀번호"
KEY = "pico_여기에_기기_키"          # 시나브로 AI → 내 계정 → 피코 기기 키 (친구와 공유하지 않기)
CHANNEL = ${q(channel)}
EVERY = ${Math.max(10, every)}                        # 초. 서버는 5초에 한 번 꼴까지 받아요
URL = "${SCHOOL}/api/pico/log"
FIELDS = ${q(fields)}


def read_features():
${r.readBody}


def wifi():
    wlan = network.WLAN(network.STA_IF)
    wlan.active(True)
    if not wlan.isconnected():
        wlan.connect(WIFI_SSID, WIFI_PASSWORD)
        for i in range(30):
            if wlan.isconnected():
                break
            time.sleep(1)
    return wlan.isconnected()


while True:
    vals = read_features()
    data = {}
    for i in range(len(FIELDS)):
        data[FIELDS[i]] = vals[i]
    print("DATA:", ", ".join([k + "=" + str(data[k]) for k in data]))
    try:
        if wifi():
            r = urequests.post(URL, data=json.dumps({"channel": CHANNEL, "data": data}).encode(),
                               headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
            print("서버:", r.text)
            r.close()
        else:
            print("와이파이에 연결하지 못했어요. 이름·비밀번호를 확인하세요.")
    except Exception as e:
        print("보내기 실패:", e)
    time.sleep(EVERY)
`;
}

// ── 화면 ──
function modal() {
    let m = $('datalog-modal');
    if (!m) {
        m = document.createElement('div'); m.id = 'datalog-modal'; m.className = 'modal-overlay'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'dl-title');
        m.innerHTML = `<div class="modal-content class-modal datalog-modal"><div class="modal-header"><h2 id="dl-title"><span class="material-symbols-rounded">monitoring</span> 센서 장기 기록</h2>
            <button type="button" class="close-btn" id="close-datalog" aria-label="닫기">&times;</button></div><div class="modal-body" id="datalog-body"></div></div>`;
        document.body.append(m);
        const close = () => { m.classList.remove('active'); clearInterval(refreshTimer); };
        $('close-datalog').onclick = close;
        m.addEventListener('click', e => { if (e.target === m) close(); });
    }
    m.classList.add('active'); return $('datalog-body');
}
const fmtT = t => new Date(t * 1000).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export async function openDataLog() {
    const body = modal();
    if (!isReady()) { body.innerHTML = '<p>시나브로 AI 계정으로 로그인하면 센서 값을 서버에 며칠씩 모아 둘 수 있어요.</p><button type="button" class="aa-btn primary" id="dl-login">로그인</button>'; $('dl-login').onclick = openLogin; return; }
    body.innerHTML = '<p class="aa-muted">불러오는 중…</p>';
    let info;
    try { info = await api('/api/pico/logs'); }
    catch (e) { body.innerHTML = /로그인이 필요/.test(e.message) ? `<p>${esc(e.message)}</p>` : '<p>서버의 장기 기록 기능을 준비하고 있어요. 곧 쓸 수 있어요.</p>'; return; }
    const names = window.picoSimInfo?.().monitorNames || [];
    body.innerHTML = `<p class="aa-muted">센서 값을 서버에 모아 며칠 동안의 변화를 봐요. 채널 ${info.limits.channels}개 · 모두 ${info.limits.rows.toLocaleString()}줄까지 · ${info.limits.keep_days}일 보관.</p>
      <section class="dl-sec"><h3>📈 내 기록</h3>${info.items.length ? `<table class="dl-table"><thead><tr><th>채널</th><th>줄</th><th>마지막</th><th>최근 값</th><th></th></tr></thead><tbody>${info.items.map(c => `<tr>
          <td><b>${esc(c.channel)}</b></td><td>${c.rows.toLocaleString()}</td><td>${fmtT(c.last)}</td><td class="dl-latest">${esc(Object.entries(c.latest).map(([k, v]) => `${k}=${+(+v).toFixed(2)}`).join(', '))}</td>
          <td class="dl-act"><button type="button" class="aa-btn" data-dl-view="${esc(c.channel)}">그래프</button><button type="button" class="aa-btn" data-dl-csv="${esc(c.channel)}">CSV</button><button type="button" class="aa-btn" data-dl-ml="${esc(c.channel)}">데이터 분석</button><button type="button" class="aa-btn" data-dl-del="${esc(c.channel)}" aria-label="${esc(c.channel)} 지우기">지우기</button></td></tr>`).join('')}</tbody></table>
          <div id="dl-chart-box" hidden><div class="dl-chart-head"><b id="dl-chart-title"></b><select id="dl-range" aria-label="기간"><option value="21600">최근 6시간</option><option value="86400" selected>최근 1일</option><option value="604800">최근 7일</option><option value="2592000">전체(30일)</option></select></div><div class="dl-chart"><canvas id="dl-canvas"></canvas></div><p class="aa-muted" id="dl-chart-note"></p></div>`
        : '<p class="aa-muted">아직 기록이 없어요. 아래 두 방법 중 하나로 시작하세요.</p>'}</section>
      <section class="dl-sec"><h3>① USB로 연결한 채로 기록</h3><p class="aa-muted">와이파이가 없는 Pico도 돼요. 이 페이지를 열어 둔 동안, 실제 Pico에서 받은 값(받은 값 목록)을 정한 간격으로 서버에 올려요.</p>
        <div class="think-row"><input id="dl-ch" maxlength="24" placeholder="채널 이름(예: 교실공기)" value="${esc(relay.channel)}" aria-label="채널 이름"><select id="dl-every" aria-label="간격">${[5, 10, 30, 60, 300].map(s => `<option value="${s}" ${s === relay.every ? 'selected' : ''}>${s < 60 ? s + '초' : s / 60 + '분'}마다</option>`).join('')}</select>
          <button type="button" class="aa-btn ${relay.on ? '' : 'primary'}" id="dl-relay">${relay.on ? '기록 멈추기' : '기록 시작'}</button></div><p id="dl-relay-status"></p></section>
      <section class="dl-sec"><h3>② Pico 2 W 혼자 와이파이로 기록</h3><p class="aa-muted">컴퓨터 없이 며칠씩 기록해요. ⑴ <a href="${SCHOOL}/account.html#pico-keys" target="_blank" rel="noopener">시나브로 AI 내 계정 → 피코 기기 키</a>를 만들고 ⑵ 코드를 만들어 와이파이·키를 넣은 뒤 ⑶ 보드에 main.py로 저장해요.</p>
        <div class="think-row"><input id="dl-ch2" maxlength="24" placeholder="채널 이름(예: 화분1)" aria-label="채널 이름"><select id="dl-every2" aria-label="간격">${[10, 30, 60, 300, 600].map(s => `<option value="${s}" ${s === 60 ? 'selected' : ''}>${s < 60 ? s + '초' : s / 60 + '분'}마다</option>`).join('')}</select><button type="button" class="aa-btn primary" id="dl-code">기록 코드 만들기</button></div>
        <p class="aa-muted">센서 읽는 부분은 지금 받은 값(${names.length ? esc(names.join(', ')) : '없음 — 먼저 Run 해서 값을 받아 보면 그 센서로 만들어요'})으로 만들어요.</p></section>`;
    paintRelay();
    body.onclick = async e => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.dlView) return showChart(t.dataset.dlView);
        if (t.dataset.dlCsv) return downloadCSV(t.dataset.dlCsv);
        if (t.dataset.dlMl) return toAnalysis(t.dataset.dlMl);
        if (t.dataset.dlDel) { if (!confirm(`'${t.dataset.dlDel}' 기록을 서버에서 모두 지울까요? 되돌릴 수 없어요.`)) return; try { await api('/api/pico/logs/' + encodeURIComponent(t.dataset.dlDel), { method: 'DELETE' }); openDataLog(); } catch (err) { showToast(err.message, 'error'); } return; }
        if (t.id === 'dl-relay') { if (relay.on) stopRelay(); else if (!startRelay($('dl-ch').value.trim(), +$('dl-every').value)) return; t.textContent = relay.on ? '기록 멈추기' : '기록 시작'; t.classList.toggle('primary', !relay.on); paintRelay(); if (relay.on) showToast('기록을 시작했어요. Pico를 연결하고 Run 하세요. 이 페이지를 닫으면 멈춰요.', 'info'); return; }
        if (t.id === 'dl-code') {
            const ch = $('dl-ch2').value.trim(); if (!CHANNEL.test(ch)) { showToast('채널 이름을 먼저 써 주세요(예: 화분1).', 'error'); return; }
            const s = window.picoSimInfo?.() || {};
            if (getCode().trim() && !confirm('편집기의 지금 코드를 장기 기록 코드로 바꿀까요? (지금 코드가 필요하면 먼저 저장하세요)')) return;
            setCode(loggerCode({ channel: ch, every: +$('dl-every2').value, names: s.monitorNames || [], comps: s.comps || [], varPins: s.varPins || {} }));
            $('datalog-modal').classList.remove('active'); showToast('코드를 넣었어요. WIFI_SSID·WIFI_PASSWORD·KEY를 고친 뒤 보드에 main.py로 저장하세요.', 'success');
        }
    };
    $('dl-range')?.addEventListener('change', () => current && showChart(current));
    if (current && info.items.some(c => c.channel === current)) showChart(current);
}
async function rows(channel, seconds) {
    const since = seconds ? Date.now() / 1000 - seconds : 0;
    return (await api('/api/pico/logs/' + encodeURIComponent(channel) + '?limit=5000&since=' + since)).rows;
}
async function showChart(channel) {
    current = channel; const box = $('dl-chart-box'); if (!box) return; box.hidden = false;
    $('dl-chart-title').textContent = channel;
    const list = await rows(channel, +$('dl-range').value).catch(e => { $('dl-chart-note').textContent = e.message; return []; });
    const fields = [...new Set(list.flatMap(r => Object.keys(r.data)))].slice(0, 6), colors = ['#d95f00', '#2b6cb0', '#2f855a', '#b83280', '#6b46c1', '#718096'];
    chart?.destroy();
    if (!window.Chart) { $('dl-chart-note').textContent = '그래프 도구를 불러오지 못했어요. CSV로 받아 보세요.'; return; }
    chart = new window.Chart($('dl-canvas'), { type: 'line', data: { labels: list.map(r => fmtT(r.t)), datasets: fields.map((f, i) => ({ label: f, data: list.map(r => r.data[f] ?? null), borderColor: colors[i], backgroundColor: colors[i] + '22', borderWidth: 1.6, pointRadius: list.length > 200 ? 0 : 2, spanGaps: true, tension: 0.2, yAxisID: i ? 'y' + i : 'y' })) },
        options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { labels: { boxWidth: 10 } } },
            scales: Object.fromEntries([['x', { ticks: { maxTicksLimit: 8 } }], ...fields.map((f, i) => [i ? 'y' + i : 'y', { display: i < 2, position: i ? 'right' : 'left', grid: { drawOnChartArea: !i } }])]) } });
    $('dl-chart-note').textContent = list.length ? `${list.length.toLocaleString()}줄 · ${fmtT(list[0].t)} ~ ${fmtT(list.at(-1).t)}${list.length >= 5000 ? ' (최근 5,000줄만 그렸어요. 전체는 CSV로)' : ''} · 30초마다 새로 고침` : '이 기간에는 기록이 없어요.';
    clearInterval(refreshTimer); refreshTimer = setInterval(() => { if ($('datalog-modal')?.classList.contains('active') && current === channel) showChart(channel); else clearInterval(refreshTimer); }, 30000);
}
async function fetchCSV(channel) {
    const r = await fetch(SCHOOL + '/api/pico/logs/' + encodeURIComponent(channel) + '/csv', { credentials: 'include', mode: 'cors', cache: 'no-store' });
    if (!r.ok) throw new Error('CSV를 받지 못했어요. (' + r.status + ')');
    return r.text();
}
async function downloadCSV(channel) {
    try { const text = await fetchCSV(channel); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = channel.replace(/[\\/:*?"<>|]/g, '_') + '.csv'; document.body.append(a); a.click(); a.remove(); }
    catch (e) { showToast(e.message, 'error'); }
}
async function toAnalysis(channel) {
    try { const text = (await fetchCSV(channel)).replace(/^\ufeff/, ''); $('datalog-modal').classList.remove('active'); (document.getElementById('open-data-studio-header-btn') || document.getElementById('open-data-studio-btn'))?.click(); setTimeout(() => loadCSVText(text, channel + ' (장기 기록)'), 300); }
    catch (e) { showToast(e.message, 'error'); }
}
export function initDataLog() {
    const host = document.querySelector('.editor-header-row .file-info');
    if (host && !$('datalog-btn')) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'datalog-btn'; b.className = 'icon-btn-small'; b.title = '센서 장기 기록 (서버에 며칠씩 모으기)'; b.setAttribute('aria-label', b.title);
        b.innerHTML = '<span class="material-symbols-rounded">monitoring</span>'; b.onclick = openDataLog; host.append(b);
    }
    if (!$('dl-relay-badge')) {
        const g = document.createElement('button'); g.type = 'button'; g.id = 'dl-relay-badge'; g.className = 'dl-badge'; g.hidden = true; g.textContent = '● 장기 기록 중'; g.title = '센서 장기 기록 열기'; g.onclick = openDataLog;
        document.body.append(g);
    }
}
