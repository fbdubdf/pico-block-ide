export let codeEditor;

export function initEditor() {
    codeEditor = CodeMirror.fromTextArea(document.getElementById('code-editor'), {
        mode: 'python',
        theme: 'material-darker',
        lineNumbers: true,
        indentUnit: 4,
        viewportMargin: Infinity,   // 코드가 길어지면 편집기가 아래로 늘어난다(페이지가 스크롤)
        extraKeys: {
            "Ctrl-Space": "autocomplete",
            "Cmd-Space": "autocomplete"
        }
    });

    // 편집기 폭이 바뀌면(확대·창 크기·시뮬레이터 접기·전체화면·글꼴 늦게 로드) 글자 위치를 다시 잰다.
    if (window.ResizeObserver) {
        let lastW = 0, lastDpr = devicePixelRatio, raf = 0;
        new ResizeObserver(entries => { const w = Math.round(entries[0].contentRect.width);
            if (w && (w !== lastW || devicePixelRatio !== lastDpr)) { lastW = w; lastDpr = devicePixelRatio; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => codeEditor.refresh()); } })
            .observe(codeEditor.getWrapperElement());
    }
    document.fonts?.ready.then(() => codeEditor.refresh());

    // AI Floating Menu logic
    codeEditor.on("cursorActivity", () => {
        const menu = document.getElementById('ai-floating-menu');
        if (!codeEditor.somethingSelected()) {
            menu.style.display = 'none';
            return;
        }

        const selection = codeEditor.getSelection();
        if (selection.trim().length < 2) {
            menu.style.display = 'none';
            return;
        }

        // Show menu near selection
        const cursor = codeEditor.getCursor('to');
        const coords = codeEditor.cursorCoords(cursor, 'window');

        menu.style.display = 'flex';
        menu.style.top = `${coords.top - 50}px`;
        menu.style.left = `${coords.left}px`;

        // Store current selection for AI actions
        menu.dataset.selection = selection;
    });

    // Auto-show hints while typing (Disabled as it breaks typing)
    // codeEditor.on("inputRead", function (editor, change) {
    //     if (change.origin !== "+input" || change.text[0] === " " || change.text[0] === ";" || change.text[0] === "(") {
    //         return;
    //     }
    //     editor.showHint({ completeSingle: false });
    // });

    // Default Code
    const defaultCode = `from machine import Pin
import utime

led = Pin("LED", Pin.OUT)

while True:
    print("Hello Pico!")
    led.toggle()
    utime.sleep(1)
`;

    if (codeEditor.getValue().trim() === "") {
        codeEditor.setValue(defaultCode);
    }

    // Refresh layout just in case
    setTimeout(() => codeEditor.refresh(), 100);

    return codeEditor;
}

export function getCode() {
    return codeEditor ? codeEditor.getValue() : "";
}

export function setCode(code) {
    if (codeEditor) {
        codeEditor.setValue(code);
        window.dispatchEvent(new Event('pico:code-set'));   // Blocks 탭이 열려 있으면 블록도 다시 조립
    }
}

// Handle AI Floating Menu Actions
document.querySelectorAll('.ai-menu-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const menu = document.getElementById('ai-floating-menu');
        const selection = menu.dataset.selection;

        if (!selection) return;
        menu.style.display = 'none';

        // Direct call to ai.js handler (assumes handleSmartAction is exported in ai.js)
        if (window.handleSmartAction) {
            await window.handleSmartAction(action, selection);
        }
    });
});
