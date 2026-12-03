// 로딩 감시 (2026-10-20): 화면 스크립트 하나라도 못 받거나 오류가 나면 반쯤 그려진 화면만 남았다.
// 12초 안에 시작이 끝나지 않으면 이유와 '다시 불러오기' 버튼을 보여 준다(모듈 스크립트와 따로 도는 일반 스크립트).
(function () {
  var errs = [];
  window.addEventListener('error', function (e) { errs.push((e.message || (e.target && (e.target.src || e.target.href)) || '알 수 없는 오류').toString().slice(0, 160)); }, true);
  window.addEventListener('unhandledrejection', function (e) { errs.push(String(e.reason && e.reason.message || e.reason).slice(0, 160)); });
  function show() {
    if (window.__picoReady || document.getElementById('boot-guard')) return;
    var d = document.createElement('div'); d.id = 'boot-guard'; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;left:50%;top:90px;transform:translateX(-50%);z-index:99999;max-width:min(560px,92vw);background:#fff;border:2px solid #D95F00;border-radius:14px;padding:16px 18px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:14px/1.6 system-ui,sans-serif;color:#2d3748';
    var msg = navigator.onLine === false ? '인터넷 연결이 끊겨 화면을 다 불러오지 못했어요.' : '화면을 다 불러오지 못했어요. 학교망이 느리거나 일부 파일이 막혔을 수 있어요.';
    d.innerHTML = '<b style="font-size:15px">⚠️ ' + msg + '</b><p style="margin:6px 0 10px">다시 불러오기를 눌러 주세요. 계속되면 선생님께 아래 내용을 보여 주세요.</p>' +
      '<button type="button" id="boot-reload" style="background:#D95F00;color:#fff;border:0;border-radius:999px;padding:8px 16px;font-weight:700;cursor:pointer">다시 불러오기</button>' +
      (errs.length ? '<pre style="margin:10px 0 0;white-space:pre-wrap;font-size:12px;color:#718096;max-height:120px;overflow:auto"></pre>' : '');
    document.body.appendChild(d);
    if (errs.length) d.querySelector('pre').textContent = errs.slice(0, 4).join('\n');
    document.getElementById('boot-reload').onclick = function () { location.reload(); };
  }
  setTimeout(show, 12000);
})();
