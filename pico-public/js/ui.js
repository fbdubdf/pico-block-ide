import { initSensorGuide, openGuideFromURL } from './sensor-guide.js?v=sinabro52';

export function initUI() {
    console.log("Initializing UI...");

    // Font Controls
    const fontInc = document.getElementById('font-size-inc');
    const fontDec = document.getElementById('font-size-dec');
    if (fontInc && fontDec) {
        // 글자 크기를 바꾼 뒤 CodeMirror가 글자 폭·줄 높이를 다시 재야 커서·선택·클릭 위치가 맞는다(예전엔 refresh가 없어 어긋났다).
        const setSize = delta => {
            const editorEl = document.querySelector('.CodeMirror');
            if (!editorEl) return;
            const size = parseInt(window.getComputedStyle(editorEl).fontSize);
            const next = Math.min(32, Math.max(10, size + delta));
            editorEl.style.fontSize = next + 'px';
            editorEl.CodeMirror?.refresh();
        };
        fontInc.addEventListener('click', () => setSize(2));
        fontDec.addEventListener('click', () => setSize(-2));

    }

    // Fullscreen Logic
    const fullscreenBtn = document.getElementById('fullscreen-btn');
    if (fullscreenBtn) {
        fullscreenBtn.addEventListener('click', toggleFullscreen);
    }

    // Exit fullscreen on ESC
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.body.classList.contains('fullscreen-mode')) {
            toggleFullscreen();
        }
    });

    function toggleFullscreen() {
        document.body.classList.toggle('fullscreen-mode');
        window.scrollTo(0, 0);
        const btn = document.getElementById('fullscreen-btn');
        const icon = btn.querySelector('.material-symbols-rounded');

        if (document.body.classList.contains('fullscreen-mode')) {
            icon.innerText = 'close_fullscreen';
            btn.title = "전체화면 종료 (ESC)";
        } else {
            icon.innerText = 'fullscreen';
            btn.title = "전체화면";
        }

        // Resize Editors based on mode
        setTimeout(() => {
            const blocklyView = document.getElementById('blockly-view');
            const blocklyActive = blocklyView && blocklyView.classList.contains('active');

            if (blocklyActive) {
                // 높이는 CSS가 정한다(예전엔 여기서 인라인 높이를 박아 전체화면을 끈 뒤 블록 칸이 0이 됐다).
                blocklyView.style.height = '';
                if (window.onBlocklyResize) window.onBlocklyResize();
            } else {
                const editorEl = document.querySelector('.CodeMirror');
                const cm = editorEl && editorEl.CodeMirror;
                if (cm) cm.refresh();
            }
        }, 100);
    }

    // AI Studio Modal Logic
    const modal = document.getElementById('ai-studio-modal');
    const openBtn = document.getElementById('open-ai-studio-btn');
    const closeBtn = document.getElementById('close-ai-modal');

    if (openBtn && modal) {
        openBtn.addEventListener('click', () => {
            // const user = getUser();
            // if (!user) {
            //     alert("AI 기능을 사용하려면 먼저 구글 로그인이 필요합니다.");
            //     return;
            // }
            modal.classList.add('active');
        });
    }

    if (closeBtn && modal) {
        closeBtn.addEventListener('click', () => {
            modal.classList.remove('active');
        });
    }

    // Close on click outside
    // Sensor Guide Modal Logic
    const sensorModal = document.getElementById('sensor-guide-modal');
    const sensorOpenBtn = document.getElementById('open-sensor-guide-btn');
    const sensorCloseBtn = document.getElementById('close-sensor-guide');

    if (sensorModal && sensorOpenBtn) {
        sensorOpenBtn.addEventListener('click', () => {
            sensorModal.classList.add('active');
            initSensorGuide(); // Lazy-init or refresh
        });
        openGuideFromURL();   // ?guide=센서 주소로 들어오면 그 센서 상세를 연다
    }

    if (sensorCloseBtn) {
        sensorCloseBtn.addEventListener('click', () => {
            sensorModal.classList.remove('active');
        });
    }

    if (sensorModal) {
        sensorModal.addEventListener('click', (e) => {
            if (e.target === sensorModal) sensorModal.classList.remove('active');
        });
    }

    // Editor Tabs (Code vs Blocks)
    const editorTabs = document.querySelectorAll('.editor-tab');
    const editorViews = document.querySelectorAll('.editor-view');

    editorTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const targetId = tab.dataset.target;

            // Deactivate all
            editorTabs.forEach(t => t.classList.remove('active'));
            editorViews.forEach(v => v.classList.remove('active'));

            // Activate clicked
            tab.classList.add('active');
            const targetView = document.getElementById(targetId);
            if (targetView) {
                targetView.classList.add('active');
            }

            // Toggle elements based on tab
            if (targetId === 'blockly-view') {
                // Optimization: Resize Blockly after a short delay for accurate measurement
                if (window.onBlocklyResize) {
                    setTimeout(() => window.onBlocklyResize(), 150);
                }
            } else {
                const editorEl = document.querySelector('.CodeMirror');
                const cm = editorEl && editorEl.CodeMirror;
                if (cm) {
                    setTimeout(() => cm.refresh(), 100);
                }
            }
        });
    });

    // --- NEW: Web Mode Toggle ---
    const webToggle = document.getElementById('web-mode-toggle');
    if (webToggle) {
        // Load initial state
        const isWebMode = localStorage.getItem('webModeActive') === 'true';
        webToggle.checked = isWebMode;
        if (isWebMode) document.body.classList.add('web-mode-active');
        else document.body.classList.remove('web-mode-active');

        webToggle.addEventListener('change', (e) => {
            const active = e.target.checked;
            localStorage.setItem('webModeActive', active);
            if (active) {
                document.body.classList.add('web-mode-active');
                showToast("웹 모드 활성화됨", "success");
            } else {
                document.body.classList.remove('web-mode-active');
                showToast("웹 모드 비활성화됨");
                // Switch back to simulator if web-preview was active
                const activeTab = document.querySelector('.tab-button.active');
                if (activeTab && activeTab.dataset.tab === 'web-preview') {
                    document.querySelector('.tab-button[data-tab="simulator"]').click();
                }
            }
        });
    }
}

// Simple Toast Notification
export function showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast-message ${type}`;
    toast.innerHTML = `
    <span class="material-symbols-rounded">${type === 'success' ? 'check_circle' : 'info'}</span>
    <span class="notification-text"></span>
`;

    toast.querySelector('.notification-text').textContent = String(message ?? '');
    container.appendChild(toast);

    // Animate In
    setTimeout(() => toast.classList.add('show'), 10);

    // Remove after 3s
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

export function showSystemNotification(message, type = 'info', duration = 5000) {
    const banner = document.getElementById('system-notification-banner');
    if (!banner) return;

    banner.className = `system-notification-banner show ${type}`;

    let icon = 'info';
    if (type === 'success') icon = 'check_circle';
    if (type === 'error') icon = 'error';
    if (type === 'loading') icon = 'sync'; // Will spin via CSS

    banner.innerHTML = `
    <span class="material-symbols-rounded">${icon}</span>
    <span class="notification-text"></span>
`;

    banner.querySelector('.notification-text').textContent = String(message ?? '');

    // Clear previous timeout if any
    if (banner.notificationTimeout) clearTimeout(banner.notificationTimeout);

    if (type !== 'loading' && duration > 0) {
        banner.notificationTimeout = setTimeout(() => {
            banner.classList.remove('show');
        }, duration);
    }
}
