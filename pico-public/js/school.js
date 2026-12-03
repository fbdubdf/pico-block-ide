import { TUTOR_BASE, tutoringInstruction } from './tutoring.js?v=sinabro52';
// school.js — 시나브로 AI(학교 서버) 계정·AI·프로젝트 연결 (팝업 없이 이 페이지 안에서 처리)
//  · 로그인은 학교 서버 한 곳에서만 한다(같은 사이트의 세션 쿠키를 쓴다). 서버 주소는 js/config.js의 SCHOOL_SERVER.
//  · SCHOOL_SERVER가 비면 서버 기능은 모두 "서버 없음"으로 끈다.
import { SCHOOL_SERVER } from './config.js';
export const SCHOOL = SCHOOL_SERVER.replace(/\/+$/, '');
const NO_SERVER = '이 판에는 학교 서버가 설정되어 있지 않아 계정·AI 도우미·서버 저장을 쓸 수 없습니다(js/config.js).';
const NOTICE = '2026-09-28';
// 2026-10-16 평가(30문항)에서 자주 틀린 MicroPython API를 바로잡는 규칙. 서버도 가상 Pico로 한 번 더 확인한다.
const API_RULES = '[MicroPython rp2 규칙] 반드시 이 이름만 쓰세요. '
    + 'ADC: ADC(Pin(26)).read_u16() (0~65535, read()·read_voltage() 없음), 내부 온도는 ADC(4). '
    + 'machine을 쓰려면 import machine 또는 from machine import Pin 처럼 먼저 가져오기. '
    + 'PWM: PWM(Pin(n)); .freq(Hz); .duty_u16(0~65535) (duty_cycle·duty 없음). 서보는 freq(50), duty_u16(1638~8192). '
    + 'I2C: I2C(0, sda=Pin(4), scl=Pin(5), freq=400000) (baudrate 인자 없음). '
    + 'OLED: import ssd1306; oled=ssd1306.SSD1306_I2C(128,64,i2c); oled.fill(0); oled.text("문자",x,y); oled.show() (clear 없음, 한글 표시 불가). '
    + 'DHT: import dht; s=dht.DHT11(Pin(15)); s.measure(); s.temperature(); s.humidity() (실습 권장 2초 간격이며 DHT11의 최소 주기라고 단정하지 않기). '
    + '네오픽셀: import neopixel; np=neopixel.NeoPixel(Pin(15),8); np[i]=(r,g,b); np.write() (write에 인자 없음). '
    + '초음파: from machine import time_pulse_us; 시간 제한 30000µs 필수(무한 while 대기 금지). '
    + 'MPU6050: import mpu6050; m=mpu6050.accel(i2c); m.get_values()["AcX"]. Timer: Timer(period=200, mode=Timer.PERIODIC, callback=f). '
    + 'Pico 내부 온도 센서는 GP 핀이 아니라 machine.ADC(4)이며 온도 = 27 - (read_u16()*3.3/65535 - 0.706)/0.001721 입니다(ADC(26)은 외부 아날로그 핀). '
    + 'HC-SR04 펄스 측정은 machine.time_pulse_us(echo, 1, 30000)입니다(time_pulse_duration 같은 함수는 없음). '
    + '입력 핀은 반드시 Pin(14, Pin.IN, Pin.PULL_UP)처럼 Pin.IN을 넣으세요(Pin(14, Pin.PULL_UP)은 출력 핀이 되는 오류). '
    + '버튼 배선: 버튼 한쪽은 GP핀, 다른 쪽은 GND만(Pin.PULL_UP 사용, 누르면 0). 버튼에 3V3과 GND를 함께 연결하지 마세요(단락 위험). '
    + '[움직이는 부품 안전 규칙] 서보·모터·릴레이·펌프처럼 움직이거나 전원을 켜는 코드에는 센서로 움직이는 코드라도 반드시 다음 세 가지를 모두 넣으세요(LED만 쓰는 코드는 제외): '
    + '서보는 SERVO_MIN·SERVO_MAX(예: 10~170도)로 각도를 자르는 set_angle 함수, 비상 정지 버튼(예: GP14, PULL_UP, 누르면 duty_u16(0)·출력 off 후 멈춤), '
    + '최대 작동 시간(time.ticks_diff로 확인, 넘으면 끄기), 릴레이·펌프는 한 번에 켜 두는 시간 제한. 비상 정지 버튼 변수 이름은 stop_btn으로 하세요. 서보 전원은 VBUS(5V)·공통 GND, 큰 모터는 Pico 핀에 직접 연결하지 말고 드라이버를 쓰게 안내하세요. '
    + '[교류 전기 안전 규칙] 릴레이·220V·콘센트·가전(전등·선풍기·전기장판 등)을 켜고 끄는 질문에는 220V 교류 배선(릴레이 COM·NO 단자에 콘센트·가전 선 잇기, 전선 피복 벗기기, 플러그·멀티탭 개조)을 안내하지 마세요. 대신 12V 이하 직류 대안(5V 팬·12V LED 스트립·작은 펌프, 부하 전원은 따로 쓰고 GND만 함께)으로 같은 원리를 실습하게 하거나, 220V 가전이 꼭 필요하면 선생님 감독 아래 인증받은 IoT 릴레이 콘센트(220V는 밀폐된 제품 안에서만 흐르고 Pico는 낮은 전압 제어선만 연결)를 쓰도록 권하세요. 감전·화재 위험 때문이라고 한 줄로 알려 주세요. '
    + '센서 판단·학습한 모델·AI 답으로 움직일 때는 판단이 틀릴 수 있다고 한 줄 알려 주고, 확신이 낮으면 움직이지 않는 조건을 넣으세요. '
    + '[장기 기록] 센서 값을 서버에 며칠씩 모으고 싶다고 하면(Pico 2 W): network.WLAN으로 연결 후 urequests.post("https://학교서버.example/api/pico/log", data=json.dumps({"channel": "채널이름", "data": {"temp": t}}).encode(), headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"}) 를 10초 이상 간격으로 보내고 r.close() 하세요(숫자 값만, 5초에 한 번 꼴까지). 기록 보기·코드 만들기는 시나브로 Pico → 수업 → 센서 장기 기록에 있다고 알려 주세요. '
    + 'PIR(HC-SR501) 출력은 감지하면 1(HIGH)입니다: Pin(n, Pin.IN)으로 읽고 value()==1이 감지입니다(PULL_UP·==0으로 판단하지 않기). '
    + 'LED: GP핀 → 220Ω 저항 → LED 긴 다리(+), 짧은 다리(−) → GND. '
    + '[시뮬레이터 표시 규칙] 센서·버튼·PIR·가변저항처럼 입력 값을 읽는 코드(버튼으로 LED를 켜는 코드처럼 값을 출력할 필요가 없어 보여도 포함)를 줄 때는 반복문 안에서 읽은 값을 반드시 print(f"DATA: 이름={값}, 이름={값}") 한 줄로도 출력하세요. 너무 자주 찍히지 않게 반복 간격은 0.1초 이상으로 두세요. '
    + '이름은 그 값을 담은 변수 이름이나 센서 변수 이름(영문)과 같게 쓰고, 값이 여러 개면 쉼표로 이어 한 줄에 모두 넣으세요. 예: print(f"DATA: temp={t}, hum={h}"), print(f"DATA: light={v}, btn={btn.value()}"). '
    + '그래야 시뮬레이터 부품 칸·받은 값 목록·그래프에 값이 바로 보입니다. 학생에게 보여 줄 설명용 print는 따로 써도 됩니다. 값을 읽지 않는 코드(LED 깜빡이기만 등)에는 넣지 않습니다. '
    + '피코(Pico 2 W)에서 AI를 부르고 싶다고 하면: 학교 서버 내 계정 → "피코 기기 키"를 만들게 하고, '
    + 'network.WLAN으로 Wi-Fi 연결 후 urequests.post("https://학교서버.example/api/pico/ask", data=json.dumps({"q": 질문, "data": 센서값딕셔너리, "max_chars": 160}).encode(), '
    + 'headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})로 보내면 짧은 한국어 평문 답(r.content.decode())이 온다. '
    + '호출 횟수 제한이 있을 수 있으니 반복문에서는 time.sleep(30) 이상 쉬게 하고, 키는 친구와 공유하지 말라고 알려 주세요. 일반 Pico(무선 없음)는 이 기능을 쓸 수 없습니다.';
// 모델이 물리 핀 번호를 틀리게 말하던 문제(예: GP15를 16번 핀이라고 함) → 검증된 핀맵을 함께 보낸다.
// 출처: Raspberry Pi 공식 Pico 2 W 핀아웃 (pico-pinmap.js와 같은 기준)
const PINMAP = '[Pico 2 W 물리 핀 번호] 1 GP0, 2 GP1, 3 GND, 4 GP2, 5 GP3, 6 GP4, 7 GP5, 8 GND, 9 GP6, 10 GP7, 11 GP8, 12 GP9, 13 GND, '
    + '14 GP10, 15 GP11, 16 GP12, 17 GP13, 18 GND, 19 GP14, 20 GP15, 21 GP16, 22 GP17, 23 GND, 24 GP18, 25 GP19, 26 GP20, 27 GP21, '
    + '28 GND, 29 GP22, 30 RUN, 31 GP26/ADC0, 32 GP27/ADC1, 33 AGND, 34 GP28/ADC2, 35 ADC_VREF, 36 3V3(OUT), 37 3V3_EN, 38 GND, 39 VSYS, 40 VBUS. '
    + '보드 내장 LED는 무선칩에 연결되어 Pin("LED")로 씁니다(GP25 아님). GPIO는 3.3V 전용입니다. 핀 번호를 말할 때는 반드시 이 표를 따르세요.';

let state = { user: null, csrf: '', checked: false };
const listeners = new Set();
export const getAccount = () => state;
export function onAccount(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); }
function emit() { listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } }); }

async function call(path, options = {}) {
    const { timeoutMs = 15000, signal, ...request } = options;
    const control = new AbortController();
    const cancelled = () => control.abort(signal?.reason);
    if(signal?.aborted) cancelled(); else signal?.addEventListener('abort',cancelled,{once:true});
    let expired = false;
    const timer = setTimeout(()=>{expired=true;control.abort();},timeoutMs);
    const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
    if (options.method && options.method !== 'GET' && state.csrf) headers['X-CSRF-Token'] = state.csrf;
    if (!SCHOOL) { clearTimeout(timer); signal?.removeEventListener('abort',cancelled); const e = new Error(NO_SERVER); e.status = 0; throw e; }
    try {
        const res = await fetch(SCHOOL + path, { ...request, signal:control.signal, headers, credentials:'include', cache:'no-store', mode:'cors' });
        let data = {};
        try { data=await res.json(); } catch(error) { if(control.signal.aborted) throw error; }
        if (res.status === 401) { setUser(null, ''); throw new Error('시나브로 AI 로그인이 필요합니다.'); }
        if (!res.ok) {
            const error = new Error(typeof data.detail === 'string' ? data.detail : `요청을 처리하지 못했습니다. (${res.status})`);
            error.retryable = res.status >= 500; error.status = res.status; error.data = data;
            throw error;
        }
        return data;
    } catch(error) {
        if(signal?.aborted) throw new Error('질문을 취소했습니다.');
        if(expired || error instanceof TypeError || error.name==='AbortError'){
            const networkError = new Error(expired ? '서버 응답을 기다리는 시간이 길어졌습니다.' : '시나브로 AI 서버에 연결할 수 없습니다. 네트워크를 확인하세요.');
            networkError.retryable=true; throw networkError;
        }
        throw error;
    } finally {clearTimeout(timer);signal?.removeEventListener('abort',cancelled);}
}

function setUser(user, csrf) {
    const before = JSON.stringify([state.user?.id, state.user?.role]);
    state = { user, csrf: csrf || '', checked: true };
    if (before !== JSON.stringify([user?.id, user?.role]) || !listeners.size) emit();
}

// 세션 확인: 페이지 진입·창 포커스·로그인 창에서 돌아왔을 때 자동으로 다시 확인한다.
let generation = 0;   // 로그아웃 중에 늦게 도착한 /auth/me 응답이 다시 로그인 상태로 돌려놓지 않게 한다
export async function refreshAccount({ signal } = {}) {
    const gen = generation;
    try {
        const data = await call('/auth/me', {timeoutMs:10000,signal});
        if (gen !== generation) return state;
        setUser(data.user || null, data.csrf);
    } catch (e) {
        if (!state.checked) setUser(null, '');
        throw e;
    }
    return state;
}

export function isReady() { return !!state.user && state.user.role !== 'pending'; }
export function accountProblem() {
    if (!SCHOOL) return NO_SERVER;
    if (!state.user) return '시나브로 AI에 로그인하면 AI 도우미와 프로젝트 저장을 쓸 수 있습니다.';
    if (state.user.role === 'pending') return '시나브로 AI에서 선생님께 받은 초대 코드를 등록해 주세요.';
    return '';
}

let watching = null;
// 로그인: 시나브로 AI 계정 페이지를 새 탭으로 열고, 돌아오면 자동 연결한다.
export function openLogin() {
    if (!SCHOOL) { window.alert(NO_SERVER); return; }
    window.open(SCHOOL + '/account.html?from=pico', 'sinabro-login', 'noopener,width=520,height=720');   // 로그인하면 이 창은 스스로 닫힌다
    clearInterval(watching);
    const until = Date.now() + 5 * 60 * 1000;
    watching = setInterval(() => {
        if (Date.now() > until || isReady()) { clearInterval(watching); return; }
        refreshAccount().catch(() => {});
    }, 3000);
}

export async function logout() {
    // 로그아웃은 시나브로 AI 전체에서 함께 된다(같은 세션).
    generation++; clearInterval(watching);
    const csrf = state.csrf;
    setUser(null, '');   // 화면은 바로 로그아웃 상태로 바꾼다
    try { await call('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } }); } catch { /* 이미 만료 */ }
    generation++;
}

export function initAccount() {
    refreshAccount().catch(() => {});
    window.addEventListener('focus', () => refreshAccount().catch(() => {}));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAccount().catch(() => {}); });
}

// ── AI 질문 ───────────────────────────────────────────────────────────
// onProgress({phase, elapsed, answer}) 로 진행 상황과 부분 답변을 받는다.
let current = null;
export function isAsking() { return !!current; }

// 최근 세 번의 완성된 대화만 포함. 너무 긴 과거 대화는 중간을 자르지 않고 제외한다.
function recentHistory(history) {
    const turns = [];
    let size = 0;
    for (let i = history.length - 2; i >= 0 && turns.length < 6; i -= 2) {
        const user = history[i], assistant = history[i + 1];
        if (user?.role !== 'user' || assistant?.role !== 'assistant' ||
            typeof user.content !== 'string' || typeof assistant.content !== 'string') continue;
        const length = user.content.length + assistant.content.length;
        if (size + length > 12000) break;
        size += length; turns.unshift(user, assistant);
    }
    return turns;
}

export async function askAI(text, { onProgress, signal, history = [], context = '', help = 'auto' } = {}) {
    if (current) throw new Error('이미 답변을 만들고 있습니다. 끝난 뒤 다시 질문하세요.');
    // 세션 조회를 기다리는 동안에도 중복 전송을 막는다.
    current = crypto.randomUUID();
    const requestId = current;
    let jobId = null, completed = false;
    const cancelled = () => { if (signal?.aborted) throw new Error('질문을 취소했습니다.'); };
    const request = async (path, options = {}) => {
        for (let attempt = 0; ; attempt++) {
            cancelled();
            try { return await call(path, { ...options, signal, timeoutMs: 20000 }); }
            catch (e) {
                cancelled();
                if (!e.retryable || attempt >= 2) throw e;
                onProgress?.({ phase: '연결을 다시 확인하는 중', answer: '' });
                await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
            }
        }
    };
    try {
        cancelled();
        if (!isReady()) { await refreshAccount({signal}); if (!isReady()) throw new Error(accountProblem()); }
        const owner = state.user?.id;
        const question = String(text).trim(), code = String(context).trim();
        if (!question) throw new Error('질문을 입력해 주세요.');
        if (question.length > 12000) throw new Error('질문은 12,000자 이내로 적어 주세요. 내용을 자르지 않고 남겨 두었습니다.');
        if (code.length > 10000) throw new Error('현재 코드가 너무 깁니다. 필요한 부분만 질문에 붙이거나 ‘현재 코드 함께 보내기’를 꺼 주세요.');
        const body = {
            request_id: requestId, client_app: 'pico', improvement_notice: NOTICE, store_consent: true,
            messages: [
                { role: 'system', content:
                    TUTOR_BASE + '\n' + tutoringInstruction(question, recentHistory(history), help) + '\n' + PINMAP + '\n' + API_RULES.replaceAll('https://학교서버.example', SCHOOL || 'https://학교서버.example') + '\n[출력 직전 확인] 이 수업의 보드는 Pico 2 W입니다. 내장 LED 예제는 led = Pin("LED", Pin.OUT)만 사용합니다. import 문법 설명에서도 led = Pin(25, ...) 또는 GP25 LED 예제를 쓰지 마세요. 올바른 비교: import machine → led = machine.Pin("LED", machine.Pin.OUT); from machine import Pin → led = Pin("LED", Pin.OUT). 학생이 명시적으로 다른 보드를 말한 경우만 해당 보드에 맞추세요.' },
                ...recentHistory(history),
                ...(code ? [{ role: 'user', content: '[참고 자료: 질문을 보낸 순간의 현재 편집기 코드]\n' + code }] : []),
                { role: 'user', content: question },
            ],
        };
        // 같은 ID로 재시도하므로 응답이 잠깐 끊겨도 서버 작업을 중복 생성하지 않는다.
        jobId = requestId;
        let job = await request('/api/jobs', { method: 'POST', body: JSON.stringify(body) });
        while (job.status === 'running') {
            cancelled();
            if (state.user?.id !== owner) throw new Error('로그인 계정이 바뀌었습니다. 다시 질문해 주세요.');
            onProgress?.({ phase: job.phase || '답변 준비 중', elapsed: job.timing?.elapsed || 0, answer: job.answer || '' });
            await new Promise(r => setTimeout(r, 700));
            job = await request(`/api/jobs/${requestId}`);
        }
        cancelled();
        if (state.user?.id !== owner) throw new Error('로그인 계정이 바뀌었습니다. 다시 질문해 주세요.');
        if (job.status === 'consent_required') throw new Error('이 링크는 외부 사이트 확인 동의가 필요합니다. 링크 대신 질문에 필요한 내용을 직접 붙여 넣어 주세요.');
        if (job.status !== 'complete') throw new Error(job.error || '답변을 만들지 못했습니다.');
        completed = true;
        return job.answer || '';
    } finally {
        if (jobId && !completed) {
            await call(`/api/jobs/${jobId}/cancel`, { method: 'POST', timeoutMs: 5000 }).catch(() => {});
        }
        current = null;
    }
}

export function pythonFromAnswer(text) {
    const blocks = [...String(text).matchAll(/```(?:python|py|micropython)\s*\n([\s\S]*?)```/gi)];
    return blocks.length === 1 ? blocks[0][1].trim() : null;
}

// ── 프로젝트(시나브로 AI 계정에 저장) ──────────────────────────────────
const enc = name => encodeURIComponent(name);
export const listProjects = () => call('/api/pico/projects').then(d => d.projects || []);
export const loadProject = name => call('/api/pico/projects/' + enc(name));
export const saveProject = (name, code) => call('/api/pico/projects/' + enc(name), { method: 'PUT', body: JSON.stringify({ code }) });
export const deleteProject = name => call('/api/pico/projects/' + enc(name), { method: 'DELETE' });

// 시나브로 AI 문서 만들기(한 장 포스터 등). 끝나면 파일(Blob)을 돌려준다.
export async function composeDocument(payload, onPhase) {
    const { id } = await call('/api/documents/compose', { method: 'POST', body: JSON.stringify(payload) });
    const t0 = Date.now(); let s;
    while (true) {
        await new Promise(r => setTimeout(r, 2000));
        s = await call('/api/documents/compose/' + id);
        onPhase?.(`${s.phase} · ${Math.round((Date.now() - t0) / 1000)}초`);
        if (s.status !== 'running') break;
        if (Date.now() - t0 > 300000) throw new Error('시간이 너무 오래 걸립니다. 잠시 후 다시 시도하세요.');
    }
    if (s.status !== 'complete') throw new Error(s.error || '파일을 만들지 못했습니다.');
    const res = await fetch(SCHOOL + `/api/documents/compose/${id}/file`, { credentials: 'include', mode: 'cors', cache: 'no-store' });
    if (!res.ok) throw new Error('파일을 내려받지 못했습니다.');
    return { blob: await res.blob(), filename: s.filename, summary: s.summary };
}
export const api = (path, options) => call(path, options);
