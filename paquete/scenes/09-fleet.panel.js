// The destinations are also buttons (press one and every copy goes to it), and one quiet
// line says what is happening on the wire when something is wrong.
import { DEST, dotted, readout } from './09-fleet.wire.js';
import { FLOOR } from './09-fleet.layout.js';

const AREA = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;touch-action:manipulation;';

export function createPanel({ THREE, anchor, plan, pick }) {
  if (typeof document === 'undefined') return null;
  const box = document.createElement('div');
  box.id = 'fleet-panel';
  box.style.cssText = 'display:none';
  const areas = plan.clients.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = AREA;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) pick(i + 1); });
    box.append(b);
    return b;
  });
  const line = document.createElement('p');
  line.setAttribute('role', 'status');
  line.style.cssText = 'position:fixed;bottom:calc(var(--foot, 74px) + 8px);margin:0;white-space:nowrap;' +
    'font:12px var(--mono);padding:4px 10px;border-radius:4px;background:rgba(3,3,12,.78);pointer-events:none;';
  box.append(line);
  document.getElementById('stage').after(box);

  let state = null;
  let watching = 0;
  const corner = new THREE.Vector3();
  const hide = () => { box.style.display = 'none'; };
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
    if (!open && !words) { hide(); return; }
    box.style.display = '';
    if (!watching) watching = requestAnimationFrame(() => watch(group));
    const es = lang === 'es';
    plan.clients.forEach((c, i) => {
      const b = areas[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sx of [-0.5, 0.5]) for (const y of [FLOOR, plan.sockets[2] + 1.1]) {
        corner.set(anchor[0] + c.x + sx * plan.width, anchor[1] + y, anchor[2] + c.z).project(camera);
        const px = (corner.x * 0.5 + 0.5) * innerWidth, py = (0.5 - corner.y * 0.5) * innerHeight;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      b.style.display = open ? '' : 'none';
      b.disabled = !open;
      b.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
      b.style.width = `${(x1 - x0).toFixed(1)}px`;
      b.style.height = `${Math.max(44, y1 - y0).toFixed(1)}px`;
      b.style.cursor = 'pointer';
      b.setAttribute('aria-label', es ? `Enviar todas las copias a ${dotted(DEST[i])}` : `Send every copy to ${dotted(DEST[i])}`);
    });
    line.style.visibility = words ? 'visible' : 'hidden';
    if (words) {
      line.textContent = words.text;
      line.style.color = words.bad ? '#ffb257' : '#a8f4ff';
      // in the corner the card will take once all is well, clear of the cube; centred on a tall screen
      const tall = innerHeight > innerWidth;
      line.style.left = tall ? '50%' : '16px';
      line.style.transform = tall ? 'translateX(-50%)' : 'none';
      line.style.fontSize = innerWidth < 900 ? '10px' : '12px';
    }
  }

  return {
    set(next) { state = next; },
    place,
    dispose() {
      if (watching) cancelAnimationFrame(watching);
      box.remove();
    },
  };
}
