import { pythonToBlocks } from './py2blocks.js?v=sinabro52';

let workspace;
let lastSynced = null;      // 블록과 맞춰 둔 마지막 코드
let loading = false;
let lastBlockState = null;
let conversionFailed = false;

export function initBlocks(editor) {
    if (!document.getElementById('blocklyDiv')) return;

    // Define Custom Blocks
    defineCustomBlocks();
    definePythonGenerators();

    // Inject Blockly
    workspace = Blockly.inject('blocklyDiv', {
        toolbox: getToolbox(),
        scrollbars: true,
        trashcan: true,
        grid: {
            spacing: 20,
            length: 3,
            colour: '#ccc',
            snap: true
        }
    });

    // Only user edits in the visible block workspace may replace Code.
    // Empty workspaces are also edits: deleting the last block must clear old code.
    workspace.addChangeListener(event => {
        if (event.isUiEvent || event.type === Blockly.Events.UI || loading) return;
        if (!document.getElementById('blockly-view')?.classList.contains('active')) return;
        window.dispatchEvent(new Event('pico:self-action'));
        commitToCode(editor);
    });

    // AI 답변 반영 등으로 코드가 통째로 바뀌었을 때, Blocks 탭을 보고 있으면 바로 다시 조립한다.
    window.addEventListener('pico:code-set', () => {
        const v = document.getElementById('blockly-view');
        if (v && v.classList.contains('active')) syncFromCode(editor);
    });
    window.picoBlocks = { syncFromCode: () => syncFromCode(editor, { force: true }), workspace: () => workspace,
        toCode: () => Blockly.Python.workspaceToCode(workspace), commit: () => commitToCode(editor) };

    // Expose Resize Helper globally
    window.onBlocklyResize = () => {
        if (workspace) Blockly.svgResize(workspace);
    };
    // 브라우저 확대·창 크기·전체화면·시뮬레이터 접기 등 어떤 이유로든 블록 칸 크기가 바뀌면 다시 맞춘다.
    if (window.ResizeObserver) {
        let raf = 0;
        new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
            const div = document.getElementById('blocklyDiv');
            if (workspace && div && div.offsetHeight > 0) {
                Blockly.svgResize(workspace);
                // 블록이 화면 밖으로 밀려 있으면 보이는 곳으로 데려온다
                const tops = workspace.getTopBlocks(false);
                if (tops.length && !tops.some(b => { const r = b.getSvgRoot().getBoundingClientRect(), d = div.getBoundingClientRect(); return r.right > d.left && r.left < d.right && r.bottom > d.top && r.top < d.bottom; })) workspace.scrollCenter();
            }
        }); }).observe(document.getElementById('blocklyDiv'));
    }

    // Capture before ui.js hides Blocks; Blockly change events can still be queued.
    document.querySelector('[data-target="code-view"]')?.addEventListener('click', () => commitToCode(editor), true);

    // Handle Tab Switching (Blockly needs resize when becoming visible)
    document.querySelectorAll('.editor-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            const targetId = e.currentTarget.dataset.target; // Using currentTarget for safety
            if (!targetId) return;

            if (targetId === 'blockly-view') {
                syncFromCode(editor);
                setTimeout(() => { if (typeof window.onBlocklyResize === 'function') window.onBlocklyResize(); }, 100);
            }
        });
    });
}

// Flush synchronously before Run/tab switches, not only on delayed Blockly events.
export function commitToCode(editor) {
    if (!workspace || loading || !document.getElementById('blockly-view')?.classList.contains('active')) return true;
    if (conversionFailed) {
        window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: '변환하지 못한 코드가 있어요. 원본을 확인하려면 Code 탭으로 이동해 주세요.' }));
        return false;
    }
    try {
        const state = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        if (state === lastBlockState) return true;
        const code = Blockly.Python.workspaceToCode(workspace);
        if (editor.getValue() !== code) editor.setValue(code);
        lastSynced = code;
        lastBlockState = state;
        const blocks = workspace.getAllBlocks(false), imports = blocks.filter(b => b.type === 'py_import').length;
        const note = document.getElementById('blocks-import-status');
        if (note) note.textContent = !blocks.length ? '왼쪽에서 블록을 끌어와 시작해요' : imports ? `도구 준비 ${imports}개 · 이름과 실행 순서 유지` : '필요한 도구는 블록이 자동으로 준비해요';
        return true;
    } catch (error) {
        console.error('Blockly generation', error);
        window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: '블록을 코드로 바꾸지 못해 실행을 멈췄어요. 연결되지 않은 블록과 입력값을 확인해 주세요.' }));
        return false;
    }
}

// 코드 → 블록. 코드가 블록에서 나온 그대로면 다시 만들지 않는다(학생이 조립 중인 블록 배치를 지키기 위해).
export function syncFromCode(editor, { force = false } = {}) {
    if (!workspace || !editor) return null;
    const code = editor.getValue();
    if (!force && code === lastSynced) return null;
    let result;
    try { result = pythonToBlocks(code); }
    catch (e) { conversionFailed = true; console.error('py2blocks', e); window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: '코드를 블록으로 바꾸지 못했습니다: ' + e.message })); return null; }
    loading = true;
    const previous = Blockly.serialization.workspaces.save(workspace);
    Blockly.Events.disable();
    try {
        workspace.clear();
        Blockly.serialization.workspaces.load(result.json, workspace);
    } catch (error) {
        conversionFailed = true;
        workspace.clear();
        Blockly.serialization.workspaces.load(previous, workspace);
        window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: '블록 변환에 실패해 이전 블록과 원본 코드를 유지했어요. Code 탭에서 계속할 수 있어요.' }));
        return null;
    } finally {
        Blockly.Events.enable();
        loading = false;
    }
    conversionFailed = false;
    lastBlockState = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    lastSynced = code;   // 사용자가 블록을 고치기 전까지는 원래 코드를 그대로 둔다
    const { blocks, raw } = result.stats;
    // 블록이 0개면 빈 화면만 보여 고장 난 것처럼 보였다 → 이유를 알려 준다
    const empty = !code.trim() ? '코드가 비어 있어요. 왼쪽 도구 상자에서 블록을 끌어 와 만들어 보세요.'
        : !code.split('\n').some(l => l.trim() && !l.trim().startsWith('#')) ? '주석(#)만 있어서 만들 블록이 없어요. 코드를 한 줄 이상 써 보세요.' : '';
    const msg = blocks ? `코드를 블록 ${blocks}개로 조립했습니다` + (raw ? ` (Python 식·원문 ${raw}개 보존)` : '') : empty;
    if (msg) window.dispatchEvent(new CustomEvent('pico:blocks-note', { detail: msg }));
    const note = document.getElementById('blocks-import-status');
    if (note) note.textContent = result.stats.preserved ? '원문 보존 · 세부 수정은 Code 탭에서' : result.stats.imports ? `도구 준비 ${result.stats.imports}개 · 이름과 실행 순서 유지` : '필요한 도구는 블록이 자동으로 준비해요';
    return result;
}

export function defineCustomBlocks() {
    console.log("Defining Custom Blocks...");

    // --- BASIC ---
    Blockly.Blocks['pico_led_toggle'] = {
        init: function () {
            this.appendDummyInput().appendField("Pico LED 토글");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(230); this.setTooltip("내장 LED를 반전시킵니다.");
        }
    };

    Blockly.Blocks['pico_led_set'] = {
        init: function () {
            this.appendValueInput("STATE").setCheck("Number").appendField("Pico LED 설정 (0/1)");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(230);
        }
    };

    Blockly.Blocks['pico_pin_set'] = {
        init: function () {
            this.appendDummyInput().appendField("핀").appendField(new Blockly.FieldTextInput("0"), "PIN")
                .appendField("번 상태를").appendField(new Blockly.FieldDropdown([["HIGH", "1"], ["LOW", "0"]]), "VAL").appendField("로 설정");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(230);
        }
    };

    Blockly.Blocks['pico_print'] = {
        init: function () {
            this.appendValueInput("TEXT").setCheck(null).appendField("출력 (print)");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(160);
        }
    };

    Blockly.Blocks['pico_sleep'] = {
        init: function () {
            this.appendValueInput("SECONDS").setCheck("Number").appendField("대기 (초)");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(230);
        }
    };

    Blockly.Blocks['pico_forever'] = {
        init: function () {
            this.appendDummyInput().appendField("무한 반복 실행");
            this.appendStatementInput("DO").setCheck(null);
            this.setColour(120);
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);   // 준비 코드 뒤에 이어 붙일 수 있게
        }
    };

    Blockly.Blocks['pico_buzzer_tone'] = {
        init: function () {
            this.appendDummyInput().appendField("부저 (핀").appendField(new Blockly.FieldTextInput("15"), "PIN").appendField(")")
                .appendField("주파수").appendField(new Blockly.FieldTextInput("440"), "FREQ").appendField("Hz로 소리내기");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(230);
        }
    };

    // --- SENSORS ---
    Blockly.Blocks['sensor_dht11'] = {
        init: function () {
            this.appendDummyInput().appendField("온습도 센서").appendField(new Blockly.FieldDropdown([["DHT11", "DHT11"], ["DHT22", "DHT22"]]), "MODEL")
                .appendField("핀").appendField(new Blockly.FieldTextInput("15"), "PIN")
                .appendField("에서").appendField(new Blockly.FieldDropdown([["온도(℃)", "temp"], ["습도(%)", "hum"]]), "TYPE").appendField("읽기");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    Blockly.Blocks['sensor_ultrasonic'] = {
        init: function () {
            this.appendDummyInput().appendField("초음파 거리 센서 Trig:").appendField(new Blockly.FieldTextInput("17"), "TRIG")
                .appendField("Echo:").appendField(new Blockly.FieldTextInput("16"), "ECHO").appendField("거리(cm)");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    Blockly.Blocks['sensor_pir'] = {
        init: function () {
            this.appendDummyInput().appendField("PIR 움직임 감지 핀").appendField(new Blockly.FieldTextInput("28"), "PIN");
            this.setOutput(true, "Boolean");
            this.setColour(60);
        }
    };

    Blockly.Blocks['sensor_analog'] = {
        init: function () {
            this.appendDummyInput().appendField("아날로그(ADC/조도/수위) 핀").appendField(new Blockly.FieldTextInput("26"), "PIN").appendField("값 읽기");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    Blockly.Blocks['sensor_mpu6050'] = {
        init: function () {
            this.appendDummyInput().appendField("MPU6050(가속도/자이로)").appendField(new Blockly.FieldDropdown([["가속도 X", "ax"], ["가속도 Y", "ay"], ["가속도 Z", "az"], ["자이로 X", "gx"], ["자이로 Y", "gy"], ["자이로 Z", "gz"], ["온도(℃)", "tmp"]]), "VAL").appendField("값");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    // --- MOTION ---
    Blockly.Blocks['motion_servo'] = {
        init: function () {
            this.appendValueInput("ANGLE").setCheck("Number").appendField("서보 모터 핀").appendField(new Blockly.FieldTextInput("19"), "PIN").appendField("각도 설정");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(20);
        }
    };

    Blockly.Blocks['motion_motor_dc'] = {
        init: function () {
            this.appendDummyInput().appendField("DC 모터 제어 핀A").appendField(new Blockly.FieldTextInput("10"), "PINA").appendField("핀B").appendField(new Blockly.FieldTextInput("11"), "PINB")
                .appendField("동작:").appendField(new Blockly.FieldDropdown([["전진", "FWD"], ["후진", "BWD"], ["정지", "STOP"]]), "DIR");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(20);
        }
    };

    Blockly.Blocks['motion_neopixel'] = {
        init: function () {
            this.appendDummyInput().appendField("네오픽셀 핀").appendField(new Blockly.FieldTextInput("15"), "PIN").appendField("번 모듈").appendField(new Blockly.FieldTextInput("0"), "NUM").appendField("번 색상 R")
                .appendField(new Blockly.FieldTextInput("255"), "R").appendField("G").appendField(new Blockly.FieldTextInput("0"), "G").appendField("B").appendField(new Blockly.FieldTextInput("0"), "B");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(290);
        }
    };

    // --- DISPLAY ---
    Blockly.Blocks['display_oled_clear'] = {
        init: function () {
            this.appendDummyInput().appendField("OLED 디스플레이 초기화/지우기");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(290);
        }
    };

    Blockly.Blocks['display_oled_text'] = {
        init: function () {
            this.appendValueInput("TEXT").setCheck(null).appendField("OLED 텍스트 출력 X:").appendField(new Blockly.FieldTextInput("0"), "X").appendField("Y:").appendField(new Blockly.FieldTextInput("0"), "Y");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(290);
        }
    };

    // --- COMMUNICATION ---
    Blockly.Blocks['comm_bluetooth_send'] = {
        init: function () {
            this.appendValueInput("MSG").setCheck(null).appendField("블루투스(HC-06) 메시지 전송");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(190);
        }
    };

    Blockly.Blocks['comm_rfid_read'] = {
        init: function () {
            this.appendDummyInput().appendField("RFID(RC522) 카드 태그 읽기");
            this.setOutput(true, "String");
            this.setColour(190);
        }
    };

    Blockly.Blocks['sensor_joystick'] = {
        init: function () {
            this.appendDummyInput().appendField("조이스틱 X:").appendField(new Blockly.FieldTextInput("26"), "PIN_X")
                .appendField("Y:").appendField(new Blockly.FieldTextInput("27"), "PIN_Y").appendField("축").appendField(new Blockly.FieldDropdown([["X축", "x"], ["Y축", "y"]]), "AXIS").appendField("읽기");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    Blockly.Blocks['sensor_joystick_btn'] = {
        init: function () {
            this.appendDummyInput().appendField("조이스틱 버튼(SW) 핀:").appendField(new Blockly.FieldTextInput("22"), "PIN_SW").appendField("눌림 감지");
            this.setOutput(true, "Boolean");
            this.setColour(60);
        }
    };

    Blockly.Blocks['motion_relay'] = {
        init: function () {
            this.appendDummyInput().appendField("릴레이(Relay) 핀").appendField(new Blockly.FieldTextInput("15"), "PIN").appendField("상태를")
                .appendField(new Blockly.FieldDropdown([["켜기(ON)", "1"], ["끄기(OFF)", "0"]]), "STATE").appendField("로 설정");
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(20);
        }
    };

    Blockly.Blocks['sensor_ldr'] = {
        init: function () {
            this.appendDummyInput().appendField("조도 센서(LDR, 아날로그) 핀").appendField(new Blockly.FieldTextInput("27"), "PIN").appendField("밝기 읽기");
            this.setOutput(true, "Number");
            this.setColour(60);
        }
    };

    Blockly.Blocks['pico_button'] = {
        init: function () {
            this.appendDummyInput().appendField("푸시 버튼 핀").appendField(new Blockly.FieldTextInput("14"), "PIN").appendField("눌림 감지 (버튼↔GND)");
            this.setOutput(true, "Boolean");
            this.setColour(60);
        }
    };

    // --- 코드 블록: 코드→블록 변환에서 전용 블록이 없는 부분을 그대로 담는다(동작 보존) ---
    const CodeField = (v) => (Blockly.FieldMultilineInput ? new Blockly.FieldMultilineInput(v) : new Blockly.FieldTextInput(v));
    Blockly.Blocks['py_import'] = {
        init: function () {
            this.appendDummyInput().appendField('도구 준비').appendField(new Blockly.FieldDropdown([
                ['모듈 가져오기', 'IMPORT'], ['모듈에서 가져오기', 'FROM']
            ], function(value) { this.getSourceBlock()?.getInput('MEMBERS')?.setVisible(value === 'FROM'); return value; }), 'MODE');
            this.appendDummyInput().appendField('모듈').appendField(new Blockly.FieldTextInput('machine'), 'MODULE');
            this.appendDummyInput('MEMBERS').appendField('가져올 이름').appendField(new Blockly.FieldTextInput('Pin'), 'NAMES').setVisible(false);
            this.setPreviousStatement(true); this.setNextStatement(true); this.setColour('#57778b');
            this.setTooltip('import는 도구를 불러오는 준비 과정이에요. machine에서 Pin을 가져오면 핀을 다룰 수 있어요. 외부 라이브러리는 Pico에 별도로 설치해야 해요.');
        }
    };
    Blockly.Blocks['py_call'] = {
        init: function () {
            this.appendValueInput('ARGS').appendField('실행').appendField(new Blockly.FieldTextInput('print'), 'CALL').appendField('입력');
            this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(230);
            this.setTooltip('원래 함수 이름과 입력값을 사용해요. led.on은 켜기, utime.sleep은 기다리기, print는 출력이에요. 입력이 없으면 빈칸으로 두세요.');
        }
    };
    Blockly.Blocks['py_raw'] = {
        init: function () {
            this.appendDummyInput().appendField('⌨').appendField(CodeField('pass'), 'CODE');
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour('#7a7a7a'); this.setTooltip('Python 원문을 그대로 실행합니다. 여러 줄 원문은 접힌 상태로 보존하며 Code 탭에서 수정할 수 있어요.');
        }
    };
    Blockly.Blocks['py_expr'] = {
        init: function () {
            this.appendDummyInput().appendField(new Blockly.FieldTextInput('0'), 'EXPR');
            this.setOutput(true, null); this.setColour('#8a8a8a'); this.setTooltip('파이썬 식(값)');
        }
    };
    Blockly.Blocks['py_assign'] = {
        init: function () {
            this.appendValueInput('VALUE').appendField('변수').appendField(new Blockly.FieldTextInput('x'), 'NAME')
                .appendField(new Blockly.FieldDropdown([['=', '='], ['+=', '+='], ['-=', '-='], ['*=', '*='], ['/=', '/=']]), 'OP');
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(330); this.setTooltip('변수에 값을 넣습니다.');
        }
    };
    Blockly.Blocks['py_for'] = {
        init: function () {
            this.appendDummyInput().appendField('반복').appendField(new Blockly.FieldTextInput('i'), 'VAR').appendField('in').appendField(new Blockly.FieldTextInput('range(10)'), 'ITER');
            this.appendStatementInput('DO');
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(120); this.setTooltip('for 반복문');
        }
    };
    Blockly.Blocks['py_block'] = {
        init: function () {
            this.appendDummyInput().appendField(new Blockly.FieldTextInput('def f()'), 'HEAD').appendField(':');
            this.appendStatementInput('DO');
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour('#6b6b8f'); this.setTooltip('함수(def)·try·with 같은 파이썬 묶음 문장');
        }
    };

    // --- AI (인공지능) : AI 스튜디오에서 학습한 분류 모델을 블록으로 사용 ---
    const AI_COLOUR = 170;

    // [시작하면] 이벤트 블록 (MakeCode on start 스타일) — 프로그램 시작 시 1회 실행
    Blockly.Blocks['event_on_start'] = {
        init: function () {
            this.appendDummyInput().appendField("▶ 시작하면");
            this.appendStatementInput("DO").setCheck(null);
            this.setColour(45);
            this.setTooltip("프로그램을 시작할 때 한 번 실행할 블록을 넣습니다.");
        }
    };

    // [AI 분류 결과] — 최신 예측 레이블(문자열) 반환
    Blockly.Blocks['ai_result'] = {
        init: function () {
            this.appendDummyInput().appendField("🤖 AI 분류 결과");
            this.setOutput(true, "String");
            this.setColour(AI_COLOUR);
            this.setTooltip("AI 스튜디오에서 학습한 모델의 가장 최근 분류 결과(이름)를 가져옵니다.");
        }
    };

    // [AI 신뢰도(%)] — 최신 예측 신뢰도(0~100) 반환
    Blockly.Blocks['ai_confidence'] = {
        init: function () {
            this.appendDummyInput().appendField("🤖 AI 신뢰도(%)");
            this.setOutput(true, "Number");
            this.setColour(AI_COLOUR);
            this.setTooltip("가장 최근 분류 결과의 신뢰도(0~100)를 가져옵니다.");
        }
    };

    // [AI 분류 결과가 (     ) 입니까?] — 조건(Boolean)
    Blockly.Blocks['ai_is'] = {
        init: function () {
            this.appendValueInput("NAME").setCheck("String").appendField("🤖 AI 분류 결과가");
            this.appendDummyInput().appendField("입니까?");
            this.setInputsInline(true);
            this.setOutput(true, "Boolean");
            this.setColour(AI_COLOUR);
            this.setTooltip("최근 분류 결과가 입력한 클래스 이름과 같으면 참(True)입니다.");
        }
    };

    // [AI 분류 결과가 (     ) 이면 ~ 실행] — 이벤트형 statement
    Blockly.Blocks['ai_on_detect'] = {
        init: function () {
            this.appendValueInput("NAME").setCheck("String").appendField("🤖 AI 결과가");
            this.appendDummyInput().appendField("이면");
            this.setInputsInline(true);
            this.appendStatementInput("DO").setCheck(null);
            this.setPreviousStatement(true, null); this.setNextStatement(true, null);
            this.setColour(AI_COLOUR);
            this.setTooltip("최근 분류 결과가 입력한 클래스 이름과 같을 때 안쪽 블록을 실행합니다.");
        }
    };

    // [AI 분류 모델 결과 읽기 시작] — 피코가 시리얼로 받은 AI 결과를 변수에 저장(온디바이스 연계)
    Blockly.Blocks['ai_read_serial'] = {
        init: function () {
            this.appendDummyInput().appendField("🤖 (피코) 컴퓨터에서 보낸 AI 결과 받기");
            this.setOutput(true, "String");
            this.setColour(AI_COLOUR);
            this.setTooltip("웹 AI 스튜디오가 USB 시리얼로 보낸 분류 결과를 피코에서 한 줄 읽습니다.");
        }
    };
}

export function definePythonGenerators() {
    if (!Blockly.Python) return;

    // Helper to ensure imports
    // Native toolbox imports are deduplicated. Source imports stay in their original scope/order.
    const addImport = (mod) => { Blockly.Python.definitions_['imp:import ' + mod] = 'import ' + mod; };
    const addFrom = (mod, item) => { Blockly.Python.definitions_['imp:from ' + mod + ' import ' + item] = 'from ' + mod + ' import ' + item; };
    const shared = (key, code) => { Blockly.Python.definitions_[key] = code; };
    const I2C0 = () => { addFrom('machine', 'Pin, I2C'); shared('i2c0', 'i2c0 = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)'); return 'i2c0'; };

    const generators = Blockly.Python.forBlock;

    generators['pico_led_toggle'] = function (block, generator) {
        addFrom('machine', 'Pin');
        Blockly.Python.definitions_['led_init'] = 'led = Pin("LED", Pin.OUT)';
        return 'led.toggle()\n';
    };

    generators['pico_led_set'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const state = generator.valueToCode(block, 'STATE', Blockly.Python.ORDER_ATOMIC) || '0';
        Blockly.Python.definitions_['led_init'] = 'led = Pin("LED", Pin.OUT)';
        return `led.value(${state})\n`;
    };

    generators['pico_pin_set'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        const val = block.getFieldValue('VAL');
        Blockly.Python.definitions_['pin_' + pin] = `pin${pin} = Pin(${pin}, Pin.OUT)`;
        return `pin${pin}.value(${val})\n`;
    };

    generators['pico_print'] = function (block, generator) {
        const text = generator.valueToCode(block, 'TEXT', Blockly.Python.ORDER_ATOMIC) || '""';
        return `print(${text})\n`;
    };

    generators['pico_sleep'] = function (block, generator) {
        addImport('utime');
        const sec = generator.valueToCode(block, 'SECONDS', Blockly.Python.ORDER_ATOMIC) || '1';
        return `utime.sleep(${sec})\n`;
    };

    generators['pico_forever'] = function (block, generator) {
        const branch = generator.statementToCode(block, 'DO') || '    pass\n';
        return `while True:\n${branch}`;
    };

    generators['pico_buzzer_tone'] = function (block, generator) {
        addFrom('machine', 'Pin, PWM');
        const pin = block.getFieldValue('PIN');
        const freq = block.getFieldValue('FREQ');
        Blockly.Python.definitions_['pwm_' + pin] = `bz${pin} = PWM(Pin(${pin}))`;
        return `bz${pin}.freq(${freq})\nbz${pin}.duty_u16(32768)\n`;
    };

    // 버그 수정: 예전 코드는 measure() 없이 .temp()/.hum()(없는 함수)을 불러 값이 나오지 않았다.
    // 읽을 때마다 measure()하되, DHT는 1초(DHT22는 2초)보다 자주 재면 오류가 나므로 직전 측정값을 다시 쓴다.
    generators['sensor_dht11'] = function (block, generator) {
        addImport('dht'); addFrom('machine', 'Pin'); addImport('time');
        const pin = block.getFieldValue('PIN');
        const type = block.getFieldValue('TYPE');
        const model = block.getFieldValue('MODEL') || 'DHT11';
        Blockly.Python.definitions_['dht_' + pin] = `dht${pin} = dht.${model}(Pin(${pin}))`;
        Blockly.Python.definitions_['dht_read'] = `_dht_last = {}
def dht_read(sensor, kind, gap):
    now = time.ticks_ms()
    t = _dht_last.get(id(sensor))
    if t is None or time.ticks_diff(now, t) >= gap:
        sensor.measure()
        _dht_last[id(sensor)] = now
    return sensor.temperature() if kind == 'temp' else sensor.humidity()`;
        return [`dht_read(dht${pin}, '${type}', ${model === 'DHT22' ? 2000 : 1100})`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['display_oled_clear'] = function (block, generator) {
        addFrom('machine', 'Pin, I2C'); addImport('ssd1306');
        Blockly.Python.definitions_['oled_init'] = `oled = ssd1306.SSD1306_I2C(128, 64, ${I2C0()})`;
        return 'oled.fill(0)\noled.show()\n';
    };

    generators['display_oled_text'] = function (block, generator) {
        addFrom('machine', 'Pin, I2C'); addImport('ssd1306');
        const x = block.getFieldValue('X'); const y = block.getFieldValue('Y');
        const text = generator.valueToCode(block, 'TEXT', Blockly.Python.ORDER_ATOMIC) || '""';
        Blockly.Python.definitions_['oled_init'] = `oled = ssd1306.SSD1306_I2C(128, 64, ${I2C0()})`;
        return `oled.text(str(${text}), ${x}, ${y})\noled.show()\n`;
    };

    generators['sensor_ultrasonic'] = function (block, generator) {
        addFrom('machine', 'Pin'); addImport('utime');
        const trig = block.getFieldValue('TRIG');
        const echo = block.getFieldValue('ECHO');
        // 버그 수정: 예전 코드는 Echo가 안 오면 while 에서 영원히 멈췄다 → time_pulse_us 30ms 제한, 실패하면 -1
        addFrom('machine', 'time_pulse_us');
        Blockly.Python.definitions_['usonic_func'] = `def get_dist(t, e):\n    tp = Pin(t, Pin.OUT); ep = Pin(e, Pin.IN)\n    tp.low(); utime.sleep_us(5)\n    tp.high(); utime.sleep_us(10); tp.low()\n    d = time_pulse_us(ep, 1, 30000)\n    if d < 0:\n        return -1\n    return round(d * 0.0343 / 2, 1)`;
        return [`get_dist(${trig}, ${echo})`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['motion_servo'] = function (block, generator) {
        addFrom('machine', 'Pin, PWM');
        const pin = block.getFieldValue('PIN');
        const angle = generator.valueToCode(block, 'ANGLE', Blockly.Python.ORDER_ATOMIC) || '90';
        Blockly.Python.definitions_['servo_' + pin] = `sv${pin} = PWM(Pin(${pin})); sv${pin}.freq(50)`;
        return `sv${pin}.duty_u16(int(1638 + (${angle} * 6554 / 180)))\n`;
    };

    generators['motion_neopixel'] = function (block, generator) {
        addFrom('machine', 'Pin'); addImport('neopixel');
        const pin = block.getFieldValue('PIN');
        const num = block.getFieldValue('NUM');
        const r = block.getFieldValue('R'); const g = block.getFieldValue('G'); const b = block.getFieldValue('B');
        Blockly.Python.definitions_['np_' + pin] = `np${pin} = neopixel.NeoPixel(Pin(${pin}), 8)`;
        return `np${pin}[${num}] = (${r}, ${g}, ${b})\nnp${pin}.write()\n`;
    };

    generators['sensor_pir'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        Blockly.Python.definitions_['pir_' + pin] = `pir${pin} = Pin(${pin}, Pin.IN, Pin.PULL_DOWN)`;
        return [`pir${pin}.value() == 1`, Blockly.Python.ORDER_RELATIONAL];
    };

    generators['sensor_analog'] = function (block, generator) {
        addFrom('machine', 'ADC'); addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        Blockly.Python.definitions_['adc_' + pin] = `adc${pin} = ADC(Pin(${pin}))`;
        return [`adc${pin}.read_u16()`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['sensor_mpu6050'] = function (block, generator) {
        addFrom('machine', 'I2C, Pin');
        Blockly.Python.definitions_['mpu_import'] = 'import mpu6050';
        Blockly.Python.definitions_['mpu_init'] = `mpu = mpu6050.accel(${I2C0()})`;
        const key = { ax: 'AcX', ay: 'AcY', az: 'AcZ', gx: 'GyX', gy: 'GyY', gz: 'GyZ', tmp: 'Tmp' }[block.getFieldValue('VAL')] || 'AcX';
        return [`mpu.get_values()['${key}']`, Blockly.Python.ORDER_MEMBER];
    };

    generators['sensor_joystick'] = function (block, generator) {
        addFrom('machine', 'ADC'); addFrom('machine', 'Pin');
        const pin_x = block.getFieldValue('PIN_X');
        const pin_y = block.getFieldValue('PIN_Y');
        const axis = block.getFieldValue('AXIS');
        Blockly.Python.definitions_['joy_x_' + pin_x] = `joy_x${pin_x} = ADC(Pin(${pin_x}))`;
        Blockly.Python.definitions_['joy_y_' + pin_y] = `joy_y${pin_y} = ADC(Pin(${pin_y}))`;
        return [`joy_${axis}${axis === 'x' ? pin_x : pin_y}.read_u16()`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['sensor_joystick_btn'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pin_sw = block.getFieldValue('PIN_SW');
        Blockly.Python.definitions_['joy_sw_' + pin_sw] = `joy_sw${pin_sw} = Pin(${pin_sw}, Pin.IN, Pin.PULL_UP)`;
        return [`joy_sw${pin_sw}.value() == 0`, Blockly.Python.ORDER_RELATIONAL];
    };

    generators['motion_relay'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        const state = block.getFieldValue('STATE');
        Blockly.Python.definitions_['relay_' + pin] = `relay${pin} = Pin(${pin}, Pin.OUT)`;
        return `relay${pin}.value(${state})\n`;
    };

    generators['sensor_ldr'] = function (block, generator) {
        addFrom('machine', 'ADC'); addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        Blockly.Python.definitions_['ldr_' + pin] = `ldr${pin} = ADC(Pin(${pin}))`;
        return [`ldr${pin}.read_u16()`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['pico_button'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pin = block.getFieldValue('PIN');
        // Pico 2 W(RP2350) Erratum E9: 내부 풀다운 불안정 → 버튼은 GND에 연결하고 PULL_UP, 누르면 0
        Blockly.Python.definitions_['btn_' + pin] = `btn${pin} = Pin(${pin}, Pin.IN, Pin.PULL_UP)`;
        return [`btn${pin}.value() == 0`, Blockly.Python.ORDER_RELATIONAL];
    };

    generators['motion_motor_dc'] = function (block, generator) {
        addFrom('machine', 'Pin');
        const pinA = block.getFieldValue('PINA');
        const pinB = block.getFieldValue('PINB');
        const dir = block.getFieldValue('DIR');
        const a = `dc_a${pinA}_${pinB}`, b = `dc_b${pinA}_${pinB}`;
        Blockly.Python.definitions_['dc_m_' + pinA + '_' + pinB] = `${a} = Pin(${pinA}, Pin.OUT)\n${b} = Pin(${pinB}, Pin.OUT)`;
        if (dir === 'FWD') return `${a}.high()\n${b}.low()\n`;
        else if (dir === 'BWD') return `${a}.low()\n${b}.high()\n`;
        else return `${a}.low()\n${b}.low()\n`;
    };

    generators['comm_bluetooth_send'] = function (block, generator) {
        addFrom('machine', 'UART, Pin');
        const msg = generator.valueToCode(block, 'MSG', Blockly.Python.ORDER_ATOMIC) || '""';
        Blockly.Python.definitions_['bt_uart'] = `bt_uart = UART(0, baudrate=9600, tx=Pin(0), rx=Pin(1))`;
        return `bt_uart.write(str(${msg}) + '\\n')\n`;
    };

    generators['comm_rfid_read'] = function (block, generator) {
        addFrom('machine', 'Pin, SPI');
        Blockly.Python.definitions_['rfid_import'] = 'from mfrc522 import MFRC522';
        Blockly.Python.definitions_['rfid_init'] = `rfid = MFRC522(sck=2, mosi=3, miso=4, rst=0, cs=5)`;
        Blockly.Python.definitions_['rfid_func'] = `def read_rfid():\n    rfid.init()\n    (stat, tag_type) = rfid.request(rfid.REQIDL)\n    if stat == rfid.OK:\n        (stat, uid) = rfid.SelectTagSN()\n        if stat == rfid.OK:\n            return "".join("%02X" % b for b in uid)\n    return ""`;
        return [`read_rfid()`, Blockly.Python.ORDER_FUNCTION_CALL];
    };

    // ── 코드 블록 생성기 ──
    generators['py_raw'] = block => (block.getFieldValue('CODE') || 'pass') + '\n';
    generators['py_import'] = block => {
        const module = (block.getFieldValue('MODULE') || '').trim();
        const names = (block.getFieldValue('NAMES') || '').trim();
        return block.getFieldValue('MODE') === 'FROM' ? `from ${module} import ${names}\n` : `import ${module}\n`;
    };
    generators['py_call'] = (block, generator) => `${block.getFieldValue('CALL')}(${generator.valueToCode(block, 'ARGS', generator.ORDER_NONE) || ''})\n`;
    generators['py_expr'] = block => [block.getFieldValue('EXPR') || 'None', Blockly.Python.ORDER_NONE];
    generators['py_assign'] = function (block, generator) {
        const v = generator.valueToCode(block, 'VALUE', Blockly.Python.ORDER_NONE) || 'None';
        return `${block.getFieldValue('NAME')} ${block.getFieldValue('OP')} ${v}\n`;
    };
    generators['py_for'] = function (block, generator) {
        const branch = generator.statementToCode(block, 'DO') || Blockly.Python.INDENT + 'pass\n';
        return `for ${block.getFieldValue('VAR')} in ${block.getFieldValue('ITER')}:\n${branch}`;
    };
    generators['py_block'] = function (block, generator) {
        const branch = generator.statementToCode(block, 'DO') || Blockly.Python.INDENT + 'pass\n';
        return `${block.getFieldValue('HEAD')}:\n${branch}`;
    };

    // ── 이벤트 블록 생성기 ──
    generators['event_on_start'] = function (block, generator) {
        // on start: 시작 시 1회 실행 → 안쪽 블록을 최상위로 전개(들여쓰기 한 단계 제거)
        const branch = generator.statementToCode(block, 'DO');
        if (!branch || !branch.trim()) return '';
        return branch.split('\n').map(line => line.startsWith(generator.INDENT) ? line.slice(generator.INDENT.length) : line).join('\n');
    };

    // ── AI 블록 생성기 ──
    // 교육 모델: PC의 AI 스튜디오(이미지/포즈/소리 분류)가 USB 시리얼로 결과 문자열을 보내고,
    // 피코는 그 결과를 ai_result 변수에 저장해 블록 로직으로 반응한다.
    // 공통 헬퍼: 시리얼에서 한 줄(=분류 결과)을 읽어 전역 ai_result 를 갱신하는 함수.
    const ensureAIHelper = () => {
        addImport('sys');
        addFrom('machine', 'Pin');
        Blockly.Python.definitions_['ai_state'] = 'ai_result = ""\nai_score = 0';
        Blockly.Python.definitions_['ai_poll_func'] =
            'import select\n' +
            '_ai_poll = select.poll()\n' +
            '_ai_poll.register(sys.stdin, select.POLLIN)\n' +
            'def ai_update():\n' +
            '    global ai_result, ai_score\n' +
            '    if _ai_poll.poll(0):\n' +
            '        line = sys.stdin.readline()\n' +
            '        if line:\n' +
            '            parts = line.strip().rsplit(",", 1)\n' +
            '            if len(parts) == 2:\n' +
            '                try:\n' +
            '                    ai_score = int(parts[1])\n' +
            '                    ai_result = parts[0]\n' +
            '                except ValueError:\n' +
            '                    pass\n' +
            '    return ai_result';
    };

    generators['ai_result'] = function (block, generator) {
        ensureAIHelper();
        return ['ai_update()', Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['ai_confidence'] = function (block, generator) {
        // 신뢰도는 "결과,신뢰도" 형식(예: "cat,92")으로 올 때를 대비해 파싱
        ensureAIHelper();
        Blockly.Python.definitions_['ai_conf_func'] =
            'def ai_confidence():\n' +
            '    ai_update()\n' +
            '    return ai_score';
        return ['ai_confidence()', Blockly.Python.ORDER_FUNCTION_CALL];
    };

    generators['ai_is'] = function (block, generator) {
        ensureAIHelper();
        const name = generator.valueToCode(block, 'NAME', Blockly.Python.ORDER_ATOMIC) || '""';
        // "결과,신뢰도" 형식이면 결과 부분만 비교
        return [`(ai_update() == ${name})`, Blockly.Python.ORDER_RELATIONAL];
    };

    generators['ai_on_detect'] = function (block, generator) {
        ensureAIHelper();
        const name = generator.valueToCode(block, 'NAME', Blockly.Python.ORDER_ATOMIC) || '""';
        const branch = generator.statementToCode(block, 'DO') || '    pass\n';
        return `if ai_update() == ${name}:\n${branch}`;
    };

    generators['ai_read_serial'] = function (block, generator) {
        ensureAIHelper();
        return ['ai_update()', Blockly.Python.ORDER_FUNCTION_CALL];
    };
}

function getToolbox() {
    return `
    <xml>
        <category name="▶ 이벤트" colour="45">
            <block type="event_on_start"></block>
            <block type="pico_forever"></block>
        </category>
        <category name="기본 (Pico)" colour="230">
            <block type="pico_forever"></block>
            <block type="pico_sleep"><value name="SECONDS"><shadow type="math_number"><field name="NUM">1</field></shadow></value></block>
            <block type="pico_led_toggle"></block>
            <block type="pico_led_set"></block>
            <block type="pico_pin_set"></block>
            <block type="pico_print"></block>
            <block type="pico_buzzer_tone"></block>
            <block type="pico_button"></block>
        </category>
        <category name="센서 (Sensors)" colour="60">
            <block type="sensor_dht11"></block>
            <block type="sensor_ultrasonic"></block>
            <block type="sensor_pir"></block>
            <block type="sensor_analog"></block>
            <block type="sensor_ldr"></block>
            <block type="sensor_mpu6050"></block>
            <block type="sensor_joystick"></block>
            <block type="sensor_joystick_btn"></block>
        </category>
        <category name="모터/모션" colour="20">
            <block type="motion_servo"></block>
            <block type="motion_motor_dc"></block>
            <block type="motion_relay"></block>
            <block type="motion_neopixel"></block>
        </category>
        <category name="디스플레이" colour="290">
            <block type="display_oled_clear"></block>
            <block type="display_oled_text"></block>
        </category>
        <category name="통신/고급" colour="190">
            <block type="comm_bluetooth_send"></block>
            <block type="comm_rfid_read"></block>
        </category>
        <category name="🤖 AI (인공지능)" colour="170">
            <label text="AI 스튜디오에서 학습한 모델을 사용합니다"></label>
            <block type="ai_on_detect">
                <value name="NAME"><shadow type="text"><field name="TEXT">고양이</field></shadow></value>
            </block>
            <block type="ai_is">
                <value name="NAME"><shadow type="text"><field name="TEXT">고양이</field></shadow></value>
            </block>
            <block type="ai_result"></block>
            <block type="ai_confidence"></block>
            <block type="ai_read_serial"></block>
        </category>
        <sep></sep>
        <category name="논리 (Logic)" colour="210">
            <block type="controls_if"></block>
            <block type="logic_compare"></block>
            <block type="logic_operation"></block>
            <block type="logic_boolean"></block>
        </category>
        <category name="반복 (Loops)" colour="120">
            <block type="controls_repeat_ext"></block>
            <block type="controls_whileUntil"></block>
        </category>
        <category name="수학 (Math)" colour="230">
            <block type="math_number"></block>
            <block type="math_arithmetic"></block>
            <block type="math_random_int"></block>
        </category>
        <category name="텍스트 (Text)" colour="160">
            <block type="text"></block>
            <block type="text_join"></block>
            <block type="text_print"></block>
        </category>
        <category name="변수 (Variables)" colour="330" custom="VARIABLE"></category>
        <category name="⌨ 코드" colour="#7a7a7a">
            <label text="준비 → 값 저장 → 실행 순서로 조립해요"></label>
            <block type="py_import"></block>
            <block type="py_call"></block>
            <block type="py_assign"><value name="VALUE"><block type="py_expr"><field name="EXPR">0</field></block></value></block>
            <block type="py_for"></block>
            <block type="py_raw"></block>
            <block type="py_expr"></block>
            <block type="py_block"></block>
        </category>
    </xml>
    `;
}
