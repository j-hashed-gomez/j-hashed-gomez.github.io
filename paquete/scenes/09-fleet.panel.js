// The destinations are also buttons (press one and every copy goes to it), and one quiet
// line says what is happening on the wire when something is wrong.
import { DEST, dotted, readout } from './09-fleet.wire.js';
import { FLOOR } from './09-fleet.layout.js';

const AREA = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;touch-action:none;';
// the word on the crown of each tower that says it can be pressed
const PILL = 'position:absolute;left:50%;top:0;transform:translate(-50%,-50%);white-space:nowrap;font:12px var(--mono);' +
  'padding:3px 8px;border-radius:5px;background:rgba(3,3,14,.86);border:1px solid #6fe8ff;color:#bdf4ff;';
const SWIPE = 10; // past this many pixels a finger on a tower is moving the journey, not choosing

export function createPanel({ THREE, anchor, plan, pick }) {
  if (typeof document === 'undefined') return null;
  const box = document.createElement('div');
  box.id = 'fleet-panel';
  box.style.cssText = 'display:none';
  let kept = -1; // the tower chosen from the keyboard: it keeps the focus while it stands
  const areas = plan.clients.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = AREA;
    const pill = document.createElement('span');
    pill.style.cssText = PILL;
    pill.textContent = `.${DEST[i][3]}`;
    b.append(pill);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.getAttribute('aria-disabled') === 'true') return;
      // (a click made by a key has no count)
      if (e.detail === 0) kept = i;
      pick(i + 1);
    });
    // A swipe that starts here belongs to the journey: hand the finger over to the picture.
    let start = null;
    b.addEventListener('pointerdown', (e) => { start = e; });
    b.addEventListener('pointerup', () => { start = null; });
    b.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.pointerId || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= SWIPE) return;
      const picture = document.getElementById('stage');
      picture.dispatchEvent(new PointerEvent('pointerdown', { pointerId: e.pointerId, pointerType: e.pointerType, button: 0,
        clientX: start.clientX, clientY: start.clientY }));
      start = null;
    });
    box.append(b);
    return { b, pill };
  });
  const line = document.createElement('p');
  line.setAttribute('role', 'status');
  line.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--foot, 74px) + 8px);margin:0;white-space:nowrap;' +
    'font:12px var(--mono);padding:4px 10px;border-radius:4px;background:rgba(3,3,12,.78);pointer-events:none;';
  box.append(line);
  document.getElementById('stage').after(box);

  let state = null;
  let watching = 0;
  const corner = new THREE.Vector3();
  // Hidden words cannot hold the focus: it goes to where the journey says it is.
  function release() {
    if (box.contains(document.activeElement)) document.querySelector('#route .tick.on')?.focus({ preventScroll: true });
    kept = -1;
  }
  const hide = () => { if (box.style.display !== 'none') release(); box.style.display = 'none'; };
  // If the engine stops drawing this scene, its buttons and words must go with it.
  function watch(group) {
    if (box.style.display === 'none') { watching = 0; return; }
    if (!group.visible) { hide(); watching = 0; return; }
    watching = requestAnimationFrame(() => watch(group));
  }

  // called with the camera that really draws the frame, after the engine has framed it
  function place(camera, group) {
    if (!state) return;
    const { u, lang, decision, open } = state;
    const words = u < 12 ? readout(u, decision, lang) : null;
    // the chosen tower stays, unseen and inert, for as long as it stands and has the focus
    const holding = !open && kept >= 0 && u < 12.2 && document.activeElement === areas[kept].b;
    if (!open && kept >= 0 && !holding) release();
    if (!open && !words && !holding) { hide(); return; }
    box.style.display = '';
    if (!watching) watching = requestAnimationFrame(() => watch(group));
    const es = lang === 'es';
    plan.clients.forEach((c, i) => {
      const { b, pill } = areas[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sx of [-0.5, 0.5]) for (const y of [FLOOR, plan.sockets[2] + 1.1]) {
        corner.set(anchor[0] + c.x + sx * plan.width, anchor[1] + y, anchor[2] + c.z).project(camera);
        const px = (corner.x * 0.5 + 0.5) * innerWidth, py = (0.5 - corner.y * 0.5) * innerHeight;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      // never smaller than a fingertip
      const w = Math.max(44, x1 - x0), h = Math.max(44, y1 - y0);
      b.style.display = open || (holding && i === kept) ? '' : 'none';
      b.setAttribute('aria-disabled', String(!open));
      b.style.pointerEvents = open ? 'auto' : 'none';
      b.style.opacity = open ? '1' : '0';
      b.style.transform = `translate(${((x0 + x1 - w) / 2).toFixed(1)}px, ${y0.toFixed(1)}px)`;
      b.style.width = `${w.toFixed(1)}px`;
      b.style.height = `${h.toFixed(1)}px`;
      b.style.cursor = 'pointer';
      pill.style.fontSize = innerWidth < 600 || innerHeight < 500 ? '11px' : '13px';
      b.setAttribute('aria-label', es ? `Enviar todas las copias a ${dotted(DEST[i])}` : `Send every copy to ${dotted(DEST[i])}`);
    });
    line.style.visibility = words ? 'visible' : 'hidden';
    if (words) {
      line.textContent = words.text;
      line.style.color = words.bad ? '#ffb257' : '#a8f4ff';
      line.style.fontSize = innerWidth < 900 ? '10px' : '12px';
    }
  }

  return {
    set(next) { state = next; },
    place,
    dispose() {
      if (watching) cancelAnimationFrame(watching);
      release();
      box.remove();
    },
  };
}
