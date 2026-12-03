// breadboard.js — 센서 가이드의 "브레드보드에 꽂는 모습". 작업대(workbench-board.js)와 같은 배치·같은 그림을 쓴다(2026-11-04).
import { layout, renderBoard, picoHole } from './workbench-board.js?v=sinabro52';
import { partInfo, roleOf } from './workbench-parts.js?v=sinabro52';

export { picoHole };
export function breadboardSVG(sensorName, wiring, id = '') {
    const wires = (wiring.wires || []).map(w => ({ ...w, role: roleOf(w) }));
    const lay = layout({ parts: [{ uid: 'guide', id: id || partInfo(id).id, wires }] });
    return renderBoard(lay).replace('class="wb-svg"', 'class="wb-svg wiring-svg bb-svg"').replace(/aria-label="[^"]*"/, `aria-label="${String(sensorName).replace(/[&<>"']/g, '')} 브레드보드 배선"`);
}
