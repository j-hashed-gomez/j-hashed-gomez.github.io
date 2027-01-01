// The few words the city carries: a tag over each replica (which is also the button that
// sends the packet there) and one line saying what is happening on the wire.
import { PODS, dotted, readout } from './08-city.wire.js';
import { GROUND } from './08-city.layout.js';

const TAG = 'position:absolute;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;' +
  'touch-action:none;';
const PILL = 'position:absolute;z-index:1;display:flex;align-items:center;justify-content:center;box-sizing:border-box;white-space:nowrap;' +
  'font-family:var(--mono);line-height:1.3;border-radius:5px;background:rgba(2,6,16,.85);border:1px solid;';
const GAP = 7; // between two tags
const SWIPE = 10; // past this many pixels a finger on a tag is moving the journey, not choosing

// Where each tag goes, none touching another: at its own place if it is free, else above what
// it would touch, else below. wants: [{ x (centre), y (bottom), w, h }], in order of importance.
// blocked: what no tag may cover either (the packet itself). floor: nothing goes below it (the
// route of years): a tag with no room above or below goes beside what is in its way.
export function layoutTags(wants, width, top, blocked = [], floor = Infinity) {
  const placed = [...blocked];
  const hits = (r) => placed.find((q) => r.x < q.x + q.w + GAP && q.x < r.x + r.w + GAP && r.y < q.y + q.h + GAP && q.y < r.y + r.h + GAP);
  return wants.map((want) => {
    const low = floor - want.h;
    const r = { x: Math.min(Math.max(want.x - want.w / 2, 6), width - want.w - 6), y: Math.min(Math.max(want.y - want.h, top), low), w: want.w, h: want.h };
    const from = r.y;
    for (let other = hits(r); other && other.y - r.h - GAP >= top; other = hits(r)) r.y = other.y - r.h - GAP;
    if (hits(r)) {
      r.y = from;
      for (let other = hits(r); other; other = hits(r)) r.y = other.y + other.h + GAP;
      if (r.y > low) {
        const home = { x: r.x, y: from };
        const xs = [home.x, ...placed.flatMap((q) => [q.x - GAP - r.w, q.x + q.w + GAP])].filter((x) => x >= 6 && x <= width - r.w - 6);
        const ys = [home.y, ...placed.flatMap((q) => [q.y - GAP - r.h, q.y + q.h + GAP])].filter((y) => y >= top && y <= low);
        const far = (p) => Math.hypot(p.x - home.x, p.y - home.y);
        const free = xs.flatMap((x) => ys.map((y) => ({ x, y }))).filter((p) => !hits({ ...r, ...p })).sort((a, b) => far(a) - far(b));
        Object.assign(r, free[0] ?? { x: home.x, y: low });
      }
    }
    placed.push(r);
    return r;
  });
}

export function createPanel({ THREE, anchor, towers, pick }) {
  if (typeof document === 'undefined') return null;
  const box = document.createElement('div');
  box.id = 'city-panel';
  // (a clipped layer of its own: a tag past the edge must never widen the page on a phone)
  box.style.cssText = 'display:none;position:fixed;inset:0;overflow:hidden;pointer-events:none';
  const tags = towers.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = TAG;
    const pill = document.createElement('span');
    pill.style.cssText = PILL;
    b.append(pill);
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) pick(t.id); });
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
  line.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--foot, 74px) + 50px);margin:0;width:max-content;' +
    'max-width:calc(100vw - 16px);box-sizing:border-box;text-align:center;font:12px/1.35 var(--mono);padding:4px 10px;border-radius:4px;' +
    'background:rgba(2,6,16,.72);pointer-events:none;';
  box.append(line);
  document.getElementById('stage').after(box);

  let state = null;
  let watching = 0;
  const corner = new THREE.Vector3();

  // With the bytes open the tags would lie under them: the three move to a row of their own,
  // beside the panel or, where there is no room beside it, in a strip left free below it.
  let dock = false;
  // the row stands just above the engine's hint, whatever size it is
  function rowTop() {
    const foot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--foot')) || 74;
    const hint = document.getElementById('hint');
    const over = hint && getComputedStyle(hint).visibility !== 'hidden' ? hint.getBoundingClientRect() : null;
    return (over && over.height ? over.top : innerHeight - foot - 44) - 54;
  }
  function docked() {
    const hex = document.body.classList.contains('hex-open') ? document.getElementById('hex') : null;
    const row = hex ? hex.getBoundingClientRect().left - 8 : 0;
    const beside = row >= 330;
    const sheet = document.getElementById('hex');
    const want = hex && !beside && box.style.display !== 'none' ? `${Math.round(innerHeight - rowTop() + 8)}px` : '';
    if (sheet && sheet.style.bottom !== want) sheet.style.bottom = want;
    return hex ? { width: beside ? row : innerWidth } : null;
  }
  function hide() {
    box.style.display = 'none';
    const sheet = document.getElementById('hex');
    if (sheet) sheet.style.bottom = '';
  }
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
    const narrow = innerWidth < 600, short = innerHeight < 500;
    dock = shown ? docked() : null;
    const boxes = [];
    towers.forEach((t, i) => {
      const { b, pill } = tags[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sx of [-0.5, 0.5]) for (const y of [GROUND, t.top]) for (const sz of [-0.5, 0.5]) {
        corner.set(anchor[0] + t.x + sx * t.w, anchor[1] + y, anchor[2] + t.z + sz * t.d).project(camera);
        const px = (corner.x * 0.5 + 0.5) * innerWidth, py = (0.5 - corner.y * 0.5) * innerHeight;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      boxes[i] = { x0, y0, x1, y1, visible: dock ? shown : shown && corner.z < 1 && x1 > 0 && x0 < innerWidth && y1 > 0 && y0 < innerHeight };
      b.style.visibility = boxes[i].visible ? 'visible' : 'hidden';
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
      pill.style.fontSize = narrow || short ? '12px' : '14px';
      pill.style.padding = narrow || short ? '4px 7px' : '6px 11px';
      const address = narrow ? `.${PODS[t.id][3]}` : dotted(PODS[t.id]);
      pill.textContent = `${address} · ${status}`;
      b.setAttribute('aria-label', es ? `Saltar a ${dotted(PODS[t.id])} (${status})` : `Jump to ${dotted(PODS[t.id])} (${status})`);
    });
    line.style.visibility = line_ && !dock ? 'visible' : 'hidden';
    if (line_) {
      line.textContent = line_.text;
      line.style.color = line_.bad ? '#ff8a75' : '#b8f4ff';
      line.style.fontSize = narrow ? '10px' : '12px';
    }
    line.style.opacity = calm ? '1' : '';
    // last, so that the tags can keep clear of the line as well as of the packet
    const said = line_ && !dock ? line.getBoundingClientRect() : null;
    // and of the engine's hint, which stands low in the middle
    const hint = document.getElementById('hint');
    const hinted = hint && getComputedStyle(hint).visibility !== 'hidden' ? hint.getBoundingClientRect() : null;
    arrange(boxes, narrow, [packetBox(camera), ...[said, hinted].filter((r) => r?.height).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))]);
  }

  // where the packet is on screen
  function packetBox(camera) {
    const { cube, grown } = state;
    const at = (dy) => { corner.set(anchor[0] + cube[0], anchor[1] + cube[1] + dy, anchor[2] + cube[2]).project(camera);
      return [(corner.x * 0.5 + 0.5) * innerWidth, (0.5 - corner.y * 0.5) * innerHeight]; };
    const [x, y] = at(0), half = Math.min(90, Math.abs(at(0.8 * grown)[1] - y));
    return { x: x - half, y: y - half, w: half * 2, h: half * 2 };
  }

  function arrange(boxes, narrow, blocked) {
    const place_ = (el, x, y, w, h) => Object.assign(el.style, { left: `${x.toFixed(1)}px`, top: `${y.toFixed(1)}px`, width: w, height: h });
    if (dock) {
      const each = Math.min(180, (dock.width - 16 - GAP * 2) / 3);
      const left = (dock.width - each * 3 - GAP * 2) / 2;
      const y = rowTop();
      // left to right as the buildings stand: .12, .11, .13
      [1, 0, 2].forEach((i, n) => {
        const { b, pill } = tags[i];
        place_(b, left + n * (each + GAP), y, `${each.toFixed(1)}px`, '46px');
        Object.assign(pill.style, { left: '0', top: '0', width: '100%', height: '100%', whiteSpace: 'normal', textAlign: 'center' });
      });
      return;
    }
    // the ones that can still be chosen get their own place first
    const order = [1, 2, 0].filter((i) => boxes[i].visible);
    for (const i of order) Object.assign(tags[i].pill.style, { width: 'auto', height: 'auto', whiteSpace: 'nowrap' });
    const top = narrow ? 128 : 84;
    const floor = innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--foot')) || 74);
    const spots = layoutTags(order.map((i) => {
      const r = boxes[i], { pill } = tags[i];
      return { x: (r.x0 + r.x1) / 2, y: r.y0 - 8, w: pill.offsetWidth, h: pill.offsetHeight };
    }), innerWidth, top, blocked, floor);
    order.forEach((i, n) => {
      const r = boxes[i], { b, pill } = tags[i], spot = spots[n];
      // the button is the tower itself; its tag goes with it
      const w = Math.max(44, r.x1 - r.x0), x = (r.x0 + r.x1) / 2 - w / 2, y = Math.min(Math.max(top, r.y0), floor - 44);
      place_(b, x, y, `${w.toFixed(1)}px`, `${Math.max(44, Math.min(r.y1, innerHeight - 90, floor) - y).toFixed(1)}px`);
      pill.style.left = `${(spot.x - x).toFixed(1)}px`;
      pill.style.top = `${(spot.y - y).toFixed(1)}px`;
    });
  }

  return {
    set(next) {
      state = next;
      // (placing is done as the city is drawn; once it no longer is, nothing must be left behind)
      if (next.u < 3.6 || next.u >= 15) hide();
    },
    place,
    dispose() {
      if (watching) cancelAnimationFrame(watching);
      hide();
      box.remove();
    },
  };
}
