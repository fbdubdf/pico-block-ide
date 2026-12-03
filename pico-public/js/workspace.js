// Console visibility is independent of its contents: closing never clears output.
export function initWorkspace() {
 const panel = document.getElementById('sim-console-inline');
 const toggle = document.getElementById('console-toggle');
 const setOpen = open => {
  panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
  document.getElementById('console-toggle-label').textContent = open ? '접기' : '펼치기';
  requestAnimationFrame(() => { document.querySelector('.CodeMirror')?.CodeMirror?.refresh(); window.dispatchEvent(new Event('resize')); });
 };
 toggle.addEventListener('click', () => setOpen(panel.hidden));
 document.getElementById('console-close').addEventListener('click', () => setOpen(false));
 document.getElementById('sim-run-btn').addEventListener('click', () => setOpen(true));
 let received=false;
 window.addEventListener('pico-connection-change',()=>{received=false;});
 window.addEventListener('pico-console-activity',e=>{
  if(e.detail?.source==='real'&&!received){received=true;setOpen(true);window.picoSimDock?.open();}
 });
 setOpen(false);
}
