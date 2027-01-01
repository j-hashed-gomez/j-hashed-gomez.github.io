// The few words the city carries: a tag over each replica (which is also the button that
// sends the packet there) and one line saying what is happening on the wire.
import { PODS, dotted, readout } from './08-city.wire.js';
import { GROUND } from './08-city.layout.js';

const TAG = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;display:flex;' +
  'flex-direction:column;align-items:center;justify-content:flex-start;touch-action:manipulation;';
const PILL = 'display:block;white-space:nowrap;font:11px/1.35 var(--mono);padding:3px 7px;border-radius:4px;background:rgba(2,6,16,.8);' +
  'border:1px solid;text-align:center;transform:translateY(-100%);';

export function createPanel({ THREE, anchor, towers, pick }) {
  if (typeof document === 'undefined') return null;
  const box = document.createElement('div');
  box.id = 'city-panel';
  box.style.cssText = 'display:none';
  const tags = towers.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = TAG;
    const pill = document.createElement('span');
    pill.style.cssText = PILL;
    b.append(pill);
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) pick(t.id); });
    box.append(b);
    return { b, pill };
  });
  const line = document.createElement('p');
  line.setAttribute('role', 'status');
  line.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--foot, 74px) + 50px);margin:0;white-space:nowrap;' +
    'font:12px var(--mono);padding:4px 10px;border-radius:4px;background:rgba(2,6,16,.72);pointer-events:none;';
  box.append(line);
  document.getElementById('stage').after(box);

  let state = null;
  let watching = 0;
  const corner = new THREE.Vector3();

  function hide() { box.style.display = 'none'; }
  // If the engine stops drawing this scene, its words must go with it.
  function watch(group) {
    if (box.style.display === 'none') { watching = 0; return; }
    if (!group.visible) { hide(); watching = 0; return; }
    watching = requestAnimationFrame(() => watch(group));
  }

  // called with the camera that really draws the frame, after the engine has framed it
  function place(camera, group) {
    if (!state) return;
    const { u, lang, calm, decision, story: s, open } = state;
    const es = lang === 'es';
    const shown = u >= 3.6 && u < Math.min(13.4, s.land + 1.3);
    const line_ = u >= 5.3 && u < Math.min(12.9, s.land + 1.9) ? readout(u, decision, lang) : null;
    if (!shown && !line_) { hide(); return; }
    box.style.display = '';
    if (!watching) watching = requestAnimationFrame(() => watch(group));
    const narrow = innerWidth < 600;
    towers.forEach((t, i) => {
      const { b, pill } = tags[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sx of [-0.5, 0.5]) for (const y of [GROUND, t.top]) for (const sz of [-0.5, 0.5]) {
        corner.set(anchor[0] + t.x + sx * t.w, anchor[1] + y, anchor[2] + t.z + sz * t.d).project(camera);
        const px = (corner.x * 0.5 + 0.5) * innerWidth, py = (0.5 - corner.y * 0.5) * innerHeight;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      const visible = shown && corner.z < 1 && x1 > 0 && x0 < innerWidth && y1 > 0 && y0 < innerHeight;
      b.style.visibility = visible ? 'visible' : 'hidden';
      // the tags never run into one another, or under the header
      const width = Math.max(44, x1 - x0);
      const top = Math.max(narrow ? 128 : 84, y0 - 6) + (t.id === 1 ? 0 : 20);
      b.style.transform = `translate(${((x0 + x1) / 2 - width / 2).toFixed(1)}px, ${top.toFixed(1)}px)`;
      b.style.width = `${width.toFixed(1)}px`;
      b.style.height = `${Math.max(44, Math.min(y1, innerHeight - 90) - top).toFixed(1)}px`;
      b.disabled = !open;
      b.style.pointerEvents = open ? 'auto' : 'none';
      b.style.cursor = open ? 'pointer' : 'default';
      const down = t.id === 1 && u >= 5.0 && u < s.land + 2.5;
      const here = t.id === s.target && u >= s.land;
      const colour = down ? '#ff6a55' : here ? '#9dffd0' : '#8fd8ff';
      const status = down ? (u >= s.land + 0.8 ? (es ? 'reponiendo' : 'replacing') : (es ? 'caído' : 'down'))
        : here ? (es ? 'conectado' : 'connected') : (es ? 'lista' : 'ready');
      pill.style.color = colour;
      pill.style.borderColor = open && !down ? colour : 'rgba(143,216,255,.25)';
      pill.style.fontSize = narrow ? '10px' : '11px';
      pill.style.padding = narrow ? '2px 4px' : '3px 7px';
      const address = narrow ? `.${PODS[t.id][3]}` : dotted(PODS[t.id]);
      pill.textContent = `${address} · ${status}`;
      b.setAttribute('aria-label', es ? `Saltar a ${dotted(PODS[t.id])} (${status})` : `Jump to ${dotted(PODS[t.id])} (${status})`);
    });
    line.style.visibility = line_ ? 'visible' : 'hidden';
    if (line_) {
      line.textContent = line_.text;
      line.style.color = line_.bad ? '#ff8a75' : '#b8f4ff';
      line.style.fontSize = narrow ? '10px' : '12px';
    }
    line.style.opacity = calm ? '1' : '';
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
