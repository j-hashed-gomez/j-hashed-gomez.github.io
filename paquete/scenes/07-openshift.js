// Stage 7, the image. The services of stage 6 arrive as seven square frames; they close
// into the five layers of a container image, which wait to be placed. Each seats round the
// packet and latches; with the last one the image is whole and starts to run. Then it is
// cut into floor plates and the floors raise the next stage's city. Everything drawn is a
// function of the frame.
import { makeForm, MATTER } from '../core/form.js';
import { shotAt, pointAt, stageCoord, ANCHORS } from '../core/path.js';
import { clamp, lerp, smooth, rng } from '../core/math.js';
import {
  LAYERS, IMAGE_DIGEST, TAKE, SOLID, CUE_FROM, FLIGHT, EJECT, LAST, LEAVE, SWAP,
  schedule, picksOf, held, landings, runsAt, free, needAt, tooLate, pose, station, failure,
} from './07-openshift.plan.js';
import { buildings, blocks, trio, GROUND, FLOOR, TRIO_Z } from './08-city.layout.js';
import { OUT, IN, STAGES } from '../core/timeline.js';
import { CARRY } from './06-monolith.layout.js';
import { WORLDS, LOOKS } from './worlds.js';
import { createArt } from './07-openshift.art.js';
import { createSound } from './07-openshift.sound.js';

const look = { bg: '040203', haze: '17070b', key: 'fff1e6', rim: 'ff7a66', accent: 'ff5a4a', density: 0.012 };

const TEXT = {
  es: { place: (n, d) => `Colocar la capa ${n}, ${d}`, running: 'Running · READY 1/1' },
  en: { place: (n, d) => `Place the ${n} layer, ${d}`, running: 'Running · READY 1/1' },
};

// a blow is felt as one dip and back: anything that rings would flicker on so many edges
const bump = (s, length) => (s > 0 && s < length ? Math.sin(Math.PI * Math.sqrt(s / length)) ** 2 : 0);

// the layer each of the seven frames of stage 6 goes into, from the lowest up
const FRAME_Y = [-5.4, -4.1, -2.9, -1.9, 2.6, 3.9, 5.2];
const FRAME_LAYER = [0, 0, 1, 2, 3, 3, 4];

// n boxes filling the volume of a layer, a little inside its faces
function cellsOf(layer, n) {
  const { inner, outer, y0, y1 } = layer;
  const h = (y1 - y0) * 0.9, y = (y1 - y0) / 2;
  const out = [];
  if (!inner) {
    const nx = Math.ceil(Math.sqrt(n)), nz = Math.ceil(n / nx), w = (outer * 2 - 0.36) / nx, d = (outer * 2 - 0.36) / nz;
    for (let i = 0; i < n; i++) {
      out.push({ p: [-outer + 0.18 + (i % nx + 0.5) * w, y, -outer + 0.18 + (Math.floor(i / nx) + 0.5) * d], s: [w - 0.012, h, d - 0.012] });
    }
    return out;
  }
  const rows = 2, per = Math.ceil(n / (rows * 4));
  const depth = (outer - inner - 0.16) / rows;
  for (let i = 0; i < n; i++) {
    const side = i % 4, k = Math.floor(i / 4) % per, row = Math.floor(i / (4 * per)) % rows;
    const mid = inner + 0.08 + (row + 0.5) * depth;
    const len = (outer + inner) / per;
    const a = -inner + (k + 0.5) * len;
    const xz = [[a, mid], [mid, -a], [-a, -mid], [-mid, a]][side];
    out.push({ p: [xz[0], y, xz[1]], s: side % 2 ? [depth - 0.012, h, len - 0.012] : [len - 0.012, h, depth - 0.012] });
  }
  return out;
}

// The buildings of stage 8, as its own matter('in') raises them: the three replicas floor by
// floor and every block of the rest. Relative to its anchor. (Stage 8 owns the city; these
// are its numbers, from its own layout.)
export function cityTargets(portrait) {
  const list = buildings();
  const floors = trio(portrait).flatMap((t) => Array.from({ length: t.floors }, (_, i) =>
    ({ x: t.x, y: GROUND + (i + 0.5) * FLOOR, z: t.z, w: t.w, h: FLOOR - 0.04, d: t.d, seed: 0.31 + t.id * 0.002, tower: 1 })));
  return [...floors, ...blocks(list).map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, seed: list[b.b].seed, tower: 0 }))];
}

const SPREAD = 1.5; // seconds between the first block leaving and the last
const FIRST = LEAVE + 0.15;
const FLOOR_STEP = 0.12; // between one floor of a tower and the next
// the top layer comes apart first
export const GONE = [4, 3, 2, 1, 0].map((n) => FIRST + (n / 5) * SPREAD);

// Each piece: the box it is when stage 6 hands it over and its place inside a layer; and,
// leaving, the block of a layer it sets off as and the building it ends up as.
export function buildPieces(ctx, portrait = false) {
  const frames = makeForm(ctx.anchor, WORLDS.layers.motion, 100 + ctx.index);
  WORLDS.layers.build(frames, ctx);
  frames.finish();

  const attr = (w) => new Float32Array(MATTER * w);
  const out = { count: MATTER, aFrame: attr(3), aFrameS: attr(3), aFrameC: attr(4), aCell: attr(3), aCellS: attr(3), aCity: attr(3), aCityS: attr(3),
    aInfo: attr(3), aDrop: attr(4), aPlate: attr(3), aCityI: attr(3) };

  // the frames' boxes, lowest frame first, round each frame in order
  const mine = [];
  for (let i = 0; i < MATTER; i++) {
    if (!frames.scale[i * 3]) continue;
    const y = frames.pos[i * 3 + 1] - ctx.anchor[1];
    const frame = FRAME_Y.reduce((best, v, n) => (Math.abs(v - y) < Math.abs(FRAME_Y[best] - y) ? n : best), 0);
    const turn = Math.atan2(frames.pos[i * 3] - ctx.anchor[0], frames.pos[i * 3 + 2] - ctx.anchor[2]);
    mine.push({ i, layer: FRAME_LAYER[frame], frame, turn });
  }
  mine.sort((a, b) => a.layer - b.layer || a.turn - b.turn || a.i - b.i);
  const cells = LAYERS.map((layer, l) => cellsOf(layer, mine.filter((m) => m.layer === l).length)
    .sort((a, b) => Math.atan2(a.p[0], a.p[2]) - Math.atan2(b.p[0], b.p[2])));
  const used = LAYERS.map(() => 0);
  mine.forEach((m, k) => {
    const cell = cells[m.layer][used[m.layer]++];
    out.aFrame.set(frames.pos.subarray(m.i * 3, m.i * 3 + 3), k * 3);
    out.aFrameS.set(frames.scale.subarray(m.i * 3, m.i * 3 + 3), k * 3);
    out.aFrameC.set(frames.color.subarray(m.i * 4, m.i * 4 + 4), k * 4);
    out.aCell.set(cell.p, k * 3);
    out.aCellS.set(cell.s, k * 3);
    // the frames go one after another, and each is swept round
    out.aInfo.set([m.layer, 0, m.frame * 0.07 + ((m.turn / Math.PI + 1) / 2) * 0.05], k * 3);
  });

  // leaving: the nearest buildings first, so that some are rising while others are landing
  const next = ANCHORS[ctx.index + 1];
  const targets = cityTargets(portrait)
    .map((t) => ({ ...t, far: Math.hypot(next[0] + t.x - ctx.anchor[0], next[2] + t.z - ctx.anchor[2]) }))
    .sort((a, b) => a.far - b.far || a.y - b.y);
  // a few dozen thick blocks to a layer; several set off as one and part on the way
  const chunks = LAYERS.map((layer) => cellsOf(layer, 40));
  const r = rng(707);
  const taken = LAYERS.map(() => 0);
  targets.forEach((t, k) => {
    const share = Math.floor((k / targets.length) * 5);
    const l = 4 - share;
    const chunk = chunks[l][taken[l]++ % chunks[l].length];
    out.aCity.set([next[0] + t.x, next[1] + t.y, next[2] + t.z], k * 3);
    out.aCityS.set([t.w, t.h, t.d], k * 3);
    const wait = r() * 0.08;
    const level = t.tower ? Math.round((t.y - GROUND) / FLOOR - 0.5) : 0;
    const go = t.tower ? FIRST + level * FLOOR_STEP : Math.max(GONE[l], FIRST + (k / targets.length) * SPREAD + wait);
    out.aCityI.set([t.seed, t.tower, Math.max(GONE[l], go)], k * 3);
    out.aDrop.set([...chunk.p, l], k * 4);
    out.aPlate.set(chunk.s, k * 3);
  });
  return out;
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const tall = () => typeof innerHeight === 'number' && innerHeight > innerWidth;
  const portrait = tall(); // the engine builds the scene again when a screen turns
  let art = null;
  let sound = null;
  let form = null;
  let dom = null;
  let plan = schedule();
  let lastU = -9;
  let lastHeld = '';
  let wantsFocus = false;
  let lastCamera = null;
  let shown = { lang: 'en', on: false };

  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const turnBy = new THREE.Quaternion();
  const point = new THREE.Vector3();
  const a = new THREE.Color();
  const b = new THREE.Color();

  const chosen = (id) => Number(`${lastHeld}${id}`);

  // ---------- the words and the five buttons ----------
  function buildDom() {
    if (typeof document === 'undefined') return;
    const root = document.createElement('div');
    root.id = 'ship7';
    root.innerHTML = '<style>'
      + '#ship7{position:fixed;inset:0;z-index:2;pointer-events:none;font:600 12px/1.25 var(--mono,monospace);color:#ffece2}'
      + '#ship7 button{position:absolute;left:0;top:0;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;'
      + 'margin:0;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}'
      + '#ship7 .tag{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:40px;padding:3px 8px;'
      + 'border:1px solid rgba(255,190,170,.35);border-radius:3px;background:rgba(14,4,6,.82);white-space:nowrap}'
      + '#ship7 button:hover,#ship7 button:focus-visible{outline:2px solid #ffd9c8;outline-offset:2px}'
      + '#ship7 button:hover .tag,#ship7 button:focus-visible .tag{border-color:#ffd9c8;background:rgba(70,10,14,.9)}'
      + '#ship7 code{font:500 11px var(--mono,monospace);color:#d9a9a0}'
      + '#ship7 p{position:absolute;left:0;top:0;margin:0;width:max-content;max-width:min(360px,calc(100vw - 20px));'
      + 'text-align:left;padding:6px 12px;border-left:3px solid #ff3b30;background:rgba(14,3,5,.9);font-size:12.5px;overflow-wrap:anywhere}'
      + '#ship7 p b{display:block;color:#ff8a7a}'
      + '#ship7 p.ok{border-color:#ffd9b0;padding:10px 18px;border-left-width:4px;max-width:calc(100vw - 20px)}'
      + '#ship7 p.ok b{color:#ffe2c4;font-size:clamp(20px,2.3vw,32px)}'
      + '#ship7 p.ok span{display:block;font-size:clamp(19px,2.2vw,30px);margin-top:4px;color:#fff4ea;white-space:nowrap}'
      + '@media (max-width:520px){#ship7 .tag{min-height:34px;padding:2px 4px;font-size:10px}#ship7 code{font-size:9px}#ship7 p.ok{text-align:center}}'
      + '@media (max-height:520px){#ship7 .tag{min-height:30px;padding:1px 6px;font-size:10.5px}#ship7 code{font-size:9.5px}#ship7 p{font-size:11px;padding:3px 10px}#ship7 p.ok{padding:5px 12px}#ship7 p.ok b{font-size:17px}#ship7 p.ok span{font-size:16px}}'
      + '@media (max-height:420px){#ship7 button .tag{flex-direction:row;gap:7px;min-height:24px;padding:3px 6px}}'
      + '</style>';
    const buttons = LAYERS.map((layer) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.visibility = 'hidden';
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.append(document.createElement('span'), document.createElement('code'));
      button.append(tag);
      button.addEventListener('click', () => {
        wantsFocus = document.activeElement === button;
        ctx.act?.(chosen(layer.id));
      });
      root.append(button);
      return button;
    });
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.style.visibility = 'hidden';
    status.append(document.createElement('b'), document.createElement('span'));
    root.append(status);
    document.body.prepend(root);
    dom = { root, buttons, status };
  }

  const show = (node, opacity) => {
    const o = opacity < 0.01 ? 0 : Math.min(1, opacity);
    node.style.opacity = o.toFixed(3);
    node.style.visibility = o ? 'visible' : 'hidden';
  };
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  // Where a point of the scene is on the screen, in CSS pixels.
  function onScreen(x, y, z) {
    point.set(anchor[0] + x, anchor[1] + y, anchor[2] + z).project(lastCamera);
    return [(point.x * 0.5 + 0.5) * innerWidth, (0.5 - point.y * 0.5) * innerHeight];
  }

  // Placed after the engine has framed the shot, so that the projection is the final one.
  function words() {
    if (!dom) return;
    const { lang, on } = shown;
    const u = lastU;
    const live = on && u > CUE_FROM - 0.5 && u < LEAVE;
    lastCamera?.updateMatrixWorld();
    // no button sits under the hint or on the route
    const hint = document.getElementById('hint');
    const said = hint && hint.style.visibility === 'visible' ? hint.getBoundingClientRect() : null;
    const floor = said && !hint.classList.contains('high') ? said.top - 4 : innerHeight - 64;
    // while a wrong one is jammed nothing counts, and its error has the room
    const jammed = plan.some((e) => !e.ok && u >= e.at + FLIGHT * 0.8 && u < e.at + EJECT);
    const boxes = [];
    LAYERS.forEach((layer, i) => {
      const button = dom.buttons[i];
      const flying = plan.some((e) => e.id === layer.id && u >= e.at && (e.ok || u < e.at + EJECT));
      const visible = live && !flying && !jammed && u < LAST && (!tooLate(plan, u) || layer.id === needAt(plan, u));
      show(button, visible ? smooth(CUE_FROM - 0.5, CUE_FROM, u) * (1 - smooth(LAST - 0.3, LAST, u)) : 0);
      if (!visible || !lastCamera) return;
      const tag = button.firstChild;
      const [name, code] = tag.children;
      const digest = `sha256:${layer.digest.slice(0, 10)}`;
      say(name, layer.name[lang]);
      say(code, digest);
      button.setAttribute('aria-label', TEXT[lang].place(layer.name[lang], digest));
      // the whole plate as it is seen, so that tapping the drawing picks that one
      const s = station(layer.id, portrait);
      const half = layer.outer * s.scale, high = (layer.y1 - layer.y0) * s.scale;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const dx of [-half, half]) for (const dy of [0, high]) for (const dz of [-half, half]) {
        const [x, y] = onScreen(s.x + dx, s.y + dy, s.z + dz);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const w = Math.max(x1 - x0, tag.offsetWidth), tall_ = tag.offsetHeight;
      const x = clamp((x0 + x1) / 2 - w / 2, 4, innerWidth - w - 4);
      let top = Math.max(56, y0);
      let bottom = Math.min(floor, y1 + tall_ + 2);
      if (said && hint.classList.contains('high') && x < said.right && x + w > said.left && top < said.bottom + 4) {
        top = said.bottom + 4;
        bottom = Math.max(bottom, top + tall_);
      }
      boxes.push({ button, x, w, top: Math.min(top, bottom - tall_), bottom, name: bottom - tall_ });
    });
    // a plate's target never lies over the name of the one above it
    for (const own of boxes) {
      for (const other of boxes) {
        if (other !== own && other.x < own.x + own.w && other.x + other.w > own.x && other.bottom <= own.bottom - 1) {
          own.top = Math.max(own.top, Math.min(other.bottom, own.name));
        }
      }
      own.button.style.width = `${own.w.toFixed(1)}px`;
      own.button.style.height = `${(own.bottom - own.top).toFixed(1)}px`;
      own.button.style.transform = `translate(${own.x.toFixed(1)}px, ${own.top.toFixed(1)}px)`;
    }
    // a used button hides: the keyboard stays among the ones that are left
    if (wantsFocus && (document.activeElement === document.body || !document.activeElement || document.activeElement.style.visibility === 'hidden')) {
      const left = dom.buttons.find((b_) => b_.style.visibility === 'visible');
      if (left) left.focus();
    }
    if (u >= LAST) wantsFocus = false;

    const failed = plan.find((e) => !e.ok && u >= e.at + FLIGHT * 0.9 && u < e.at + EJECT + 0.5);
    const run = runsAt(plan);
    const [head, body] = dom.status.children;
    dom.status.classList.toggle('ok', !failed);
    const box = (x, y) => {
      const w = dom.status.offsetWidth, h = dom.status.offsetHeight;
      dom.status.style.transform = `translate(${clamp(x, 10, innerWidth - w - 10).toFixed(1)}px, ${clamp(y, 60, innerHeight - h - 70).toFixed(1)}px)`;
    };
    if (on && failed && lastCamera) {
      const f = failure(failed.id, failed.need);
      say(head, f.state);
      say(body, f.text);
      show(dom.status, smooth(failed.at + FLIGHT * 0.9, failed.at + FLIGHT + 0.15, u) * (1 - smooth(failed.at + EJECT + 0.2, failed.at + EJECT + 0.5, u)));
      // right by the layer that jammed: just under it, where nothing waits on any screen
      const seat = LAYERS[failed.need - 1].y0 + 0.75;
      const [x, y] = onScreen(0, seat, Math.max(4.7, LAYERS[failed.id - 1].outer));
      box(x - dom.status.offsetWidth / 2, y + 6);
    } else if (on && u > run + 0.4 && u < LEAVE) {
      say(head, TEXT[lang].running);
      say(body, `sha256:${IMAGE_DIGEST.slice(0, 12)}`);
      show(dom.status, smooth(run + 0.4, run + 0.8, u) * (1 - smooth(LEAVE - 0.3, LEAVE, u)));
      const head_ = parseFloat(document.documentElement.style.getPropertyValue('--head')) || 64;
      const w = dom.status.offsetWidth, h = dom.status.offsetHeight;
      if (innerWidth > innerHeight && lastCamera) {
        // beside the image: level with its upper half, just off the lid's left edge
        const lid = LAYERS[4];
        const corners = [-1, 1].flatMap((i) => [-1, 1].map((k) => onScreen(i * lid.outer, lid.y1, k * lid.outer)));
        const left = Math.min(...corners.map((c) => c[0]));
        const middle = onScreen(0, lid.y1, 0)[1];
        box(left - w - 18, Math.max(head_ + 4, middle - h));
      } else box((innerWidth - w) / 2, head_ + 10);
    } else show(dom.status, 0);
  }

  // ---------- camera ----------
  function direct(frame, u, marks, run) {
    const { camera, calm } = frame;
    const weight = smooth(-0.9, 1.8, u) * (1 - smooth(14.6, 17.5, u));
    if (weight <= 0) return;
    const narrow = camera.aspect < 1;
    // how many are seated, gliding from one count to the next
    const n = marks.reduce((sum, l) => sum + smooth(l.at - 0.35, l.at + 0.7, u), 0);
    const inward = smooth(2.6, 5, n);
    const top = smooth(run - 4.2, run - 0.9, u);
    let az = lerp(0.24, -0.14, n / 5);
    let el = lerp(0.29, narrow ? 0.7 : 0.62, n / 5);
    let dist = narrow ? lerp(23.5, 23.8, inward) : lerp(19.5, 17, inward);
    let ay = narrow ? lerp(4.2 + 1.4 * smooth(0.4, 2.2, n), 1.9, inward) : lerp(0.7, -0.6, inward);
    if (calm) az *= 0.4;
    // the waiting layers stand either side: squarer and very long screens need more distance
    if (!narrow) dist *= camera.aspect < 1.6 ? 1.6 / camera.aspect : camera.aspect > 1.95 ? 1.12 : 1;
    // held sideways there is little height: a step back while they wait
    if (!narrow && typeof innerHeight === 'number' && innerHeight <= 520) dist *= 1 + 0.1 * (1 - inward);
    // the image whole: square on, from above, and very slowly turning
    az = lerp(az, calm ? 0 : Math.max(0, u - run - 0.8) * 0.01, top);
    el = lerp(el, narrow ? 1.12 : 1.18, top);
    dist = lerp(dist, narrow ? 25 : 17.8, top);
    ay = lerp(ay, -0.7, top);
    // it has closed: everything holds for a breath, and then in, close over the digest and the
    // movement
    const push = smooth(run + 0.45, run + 2.2, u);
    dist = lerp(dist, narrow ? 17.5 : 12.2, calm ? push * 0.4 : push);
    // (the whole image stays in frame: looking lower lifts it)
    ay = lerp(ay, -1.9, calm ? 0 : push);

    const home = pointAt(stageCoord(frame.t)).map((v, k) => v - anchor[k]);
    const v = [
      Math.sin(az) * Math.cos(el) * dist, ay + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist,
      0, ay, 0, narrow ? 52 : 40,
    ];
    // coming in, hold the shot stage 6 left on, which travels with the frames it is setting
    // down: closing in on them while they still move would make their rows shimmer
    const settle = smooth(0.4, 2.4, u);
    if (settle < 1) {
      const from = narrow ? [4, 13, 27] : [8, 11, 21];
      const hold = [...from.map((x, k) => home[k] + x), home[0], home[1] + 0.5, home[2] - 1, narrow ? 54 : 45];
      hold.forEach((x, k) => { v[k] = lerp(x, v[k], settle); });
    }
    // leaving: close behind the blocks, looking down the way to where the city is rising
    const depart = smooth(LEAVE - 0.1, LEAVE + 2.4, u);
    if (depart > 0) {
      // on the towers, as their floors are set down, with a longer lens
      const from = narrow ? [6, 7, 18] : [5, 5, 12];
      const next = ANCHORS[ctx.index + 1];
      const to = [...from.map((x, k) => home[k] + x),
        next[0] - anchor[0], next[1] - anchor[1] + GROUND + 2.5, next[2] - anchor[2] + TRIO_Z, narrow ? 46 : 31];
      to.forEach((x, k) => { v[k] = lerp(v[k], x, depart); });
    }

    const shot = shotAt(frame.t, { calm, portrait: narrow, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    turnBy.copy(plain.quaternion).invert().multiply(camera.quaternion); // the visitor's own glance

    eye.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    aim.set(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    rig.position.copy(eye);
    rig.lookAt(aim);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred.
    // Room for the card is made during the slow turn to the top view, not when it appears:
    // sliding that many fine edges sideways would make them shimmer
    const tan = Math.tan((v[6] * Math.PI) / 360);
    const card = top * (1 - smooth(LEAVE + 0.8, LEAVE + 2.8, u));
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    if (narrow) rig.rotateX(-Math.atan(0.16 * card * tan));
    else rig.rotateY(Math.atan((camera.aspect < 1.6 ? 0.3 : 0.2) * card * tan * camera.aspect));
    // held sideways, the hint is at the top: the waiting layers stand a little lower
    if (!narrow && typeof innerHeight === 'number' && innerHeight <= 520) rig.rotateX(Math.atan(0.18 * tan * (1 - top)));
    if (!calm) {
      // one that cannot seat stops hard over the gap
      for (const e of plan) {
        if (!e.ok) rig.rotateZ(0.007 * bump(u - e.at - FLIGHT * 0.95, 0.5));
      }
      // each layer seating shakes the bench
      for (const l of marks) {
        const k = bump(u - l.at, 0.42) * (l.id === 1 ? 1.5 : 1) * (narrow ? 0.4 : 1);
        rig.rotateX(-0.004 * k);
        rig.translateZ(0.16 * k);
      }
    }
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(turnBy);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 0,
    covers: true, // stage 6's finished frames are drawn here, from TAKE
    cue: {
      id: 'place', from: CUE_FROM, auto: Infinity, strict: true, quiet: true,
      // (not while the error of a wrong one is still up)
      get hint() { return plan.some((e) => !e.ok && lastU >= e.at && lastU < e.at + EJECT + 0.5) ? null : 'place'; },
      // on a screen held sideways the foot is taken by the layers: the hint goes under the header
      get high() { return typeof innerHeight === 'number' && innerHeight <= 520 && innerWidth > innerHeight; },
      // a click anywhere, or Space, places the layer that goes next
      get value() { return chosen(needAt(plan, lastU)); },
      again: (current, u) => free(plan, u),
    },

    async load() {
      const received = makeForm(anchor, WORLDS.layers.motion, 100 + ctx.index);
      WORLDS.layers.build(received, ctx);
      received.finish();
      // what stage 8 is told it receives: never drawn, the floors are this scene's own
      form = { in: received, out: received };
      art = createArt(THREE, { pieces: buildPieces(ctx, portrait) });
      art.write('en', LAYERS.map((l) => l.name.en));
      group.add(art.bench, art.matter, art.storeys, ...art.bars, ...art.layers.map((l) => l.node));
      sound = createSound();
      buildDom();
    },

    matter: (side) => form?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera } = frame;
      const picks = picksOf(frame.decision);
      lastHeld = held(frame.decision);
      lastU = u;
      lastCamera = camera;
      // once the next stage is on screen the decision is no longer given
      if (u < ctx.dur) plan = schedule(picks);
      const marks = landings(plan);
      const run = runsAt(plan);
      shown = { lang: frame.lang, on: u < ctx.dur };
      art.write(frame.lang, LAYERS.map((l) => l.name[frame.lang]));

      direct(frame, u, marks, run);
      camera.updateMatrixWorld();

      const time = calm ? t * 0.3 : t;
      const home = pointAt(stageCoord(t));
      const bob = Math.sin(time * 0.8) * 0.08;
      // the packet feels each layer seat
      let jolt = 0;
      for (const l of marks) {
        if (!calm) jolt += bump(u - l.at, 0.45);
      }
      // before the last one closes, the packet goes down into the shaft, so that the image
      // closes round it; it comes up again as the image comes apart
      const lock = marks[4].at;
      const sunk = smooth(lock - 1.1, lock - 0.3, u) * (1 - smooth(LEAVE - 0.1, LEAVE + 0.8, u));
      // and it stands clear of one that is jammed, to let it be seen
      const clear_ = plan.reduce((m, e) => (e.ok ? m : Math.max(m, smooth(e.at + 0.2, e.at + FLIGHT, u) * (1 - smooth(e.at + EJECT - 0.4, e.at + EJECT + 0.2, u)))), 0);
      const rest = [home[0], home[1] + bob - 0.16 * jolt + 1.9 * clear_, home[2]];
      const down = [anchor[0], anchor[1] - 0.45, anchor[2]];
      const cube = rest.map((x, i) => lerp(x, down[i] - (i === 1 ? 0.1 * jolt : 0), sunk));
      const nudge = cube.map((x, i) => x - home[i]);
      // smaller still once it has closed, so that the movement shows all round it
      const small = lerp(1, 0.56, sunk) * (1 - 0.36 * sunk * smooth(run + 0.3, run + 1.1, u));

      const solid = u >= SOLID && u < LEAVE + 1.8;
      const live = smooth(run + 0.5, run + 1.4, u);
      // the band that says it runs: down the whole image once, then faintly now and then
      const again = u > run + 2.2 && u < LEAVE - 1 ? ((u - run - 2.2) % 1.8) / 1.8 : null;
      const sweep = again === null ? smooth(run, run + 1.15, u) : smooth(0, 0.62, again);
      const band = again === null ? smooth(run - 0.05, run + 0.15, u) * (1 - smooth(run + 1.15, run + 1.45, u))
        : 0.4 * smooth(0, 0.08, again) * (1 - smooth(0.62, 0.75, again));
      const runY = anchor[1] + lerp(2.4, -2.8, sweep);

      art.layers.forEach((part, i) => {
        const layer = LAYERS[i];
        const p = pose(layer.id, u, plan, portrait, calm);
        // it goes when its first floor plate does
        const go = GONE[i] + 0.02;
        // it appears out of the pieces that gathered for it
        const born = smooth(SOLID - 0.05, SOLID + 0.3, u);
        part.node.visible = solid && u < go;
        // what is under the one that has just landed gives, and springs back
        let sag = 0;
        for (const l of marks) {
          if (l.id > layer.id && l.id < 5 && !calm) sag += 0.06 * bump(u - l.at, 0.4);
        }
        part.node.position.set(p.x, p.y - sag, p.z);
        part.node.rotation.set(p.tilt * 0.4, p.yaw, p.tilt);
        part.node.scale.setScalar(p.scale * lerp(0.965, 1, born));
        const landed = marks.find((l) => l.id === layer.id);
        const since = landed ? u - landed.at : -1;
        if (part.latch) part.latch.position.y = p.seated ? 0.5 * (1 - smooth(0.06, 0.2, since)) : 0.5;
        const heat = since >= 0 ? Math.exp(-since * 2.4) : 0;
        const dim = p.seated || u < SOLID + 0.4 ? 1 : 0.92;
        for (const mesh of [part.body, part.latch, ...(i === 0 ? art.wheels : [])]) {
          if (!mesh) continue;
          const U = mesh.material.uniforms;
          U.uSeam.value = Math.max(heat, u >= SOLID && u < SOLID + 2 ? 0.9 * Math.exp(-(u - SOLID) * 3) : 0);
          U.uJam.value = p.jam;
          U.uRunY.value = runY;
          U.uRun.value = band;
          U.uLive.value = live;
          U.uCut.value = smooth(LEAVE - 0.5, LEAVE + 0.1, u);
          U.uDim.value = dim;
          U.uCube.value.fromArray(cube);
        }
        part.plate.material.opacity = i === 4 ? smooth(run + 0.15, run + 0.7, u) : p.seated ? 0.9 : 0.75;
        part.plate.material.color.setScalar(i === 4 ? 1 : 0.8 + heat * 0.5);
        part.plate.material.opacity *= 1 - smooth(LEAVE - 0.55, LEAVE, u);
      });

      // the movement starts: the rim turns and the balance beats
      const wound = Math.max(0, u - run - 0.5);
      art.wheels[0].rotation.y = -0.17 * (wound - 0.5 * (1 - Math.exp(-2 * wound)));
      art.wheels[1].rotation.y = Math.sin(wound * (calm ? 1.6 : 3.4)) * 0.4 * smooth(0, 0.8, wound);

      // one that has nothing under it: two bars slide in and it comes down on them
      const stuck = plan.find((e) => !e.ok && u >= e.at && u < e.at + EJECT);
      const since_ = stuck ? u - stuck.at : 0;
      const slide = stuck ? smooth(0.2, 0.62, since_) * (1 - smooth(EJECT - 0.35, EJECT - 0.05, since_)) : 0;
      art.bars.forEach((bar, i) => {
        bar.visible = slide > 0;
        if (!bar.visible) return;
        const held_ = pose(stuck.id, u, plan, portrait, calm);
        const side = i ? 1 : -1;
        const x = side * LAYERS[stuck.id - 1].outer * 0.72;
        const seat = LAYERS[stuck.need - 1].y0 + 0.75;
        bar.position.set(x, seat + x * Math.sin(held_.tilt) - 0.17, (1 - slide) * side * 11);
        const U = bar.material.uniforms;
        U.uJam.value = smooth(FLIGHT * 0.9, FLIGHT + 0.1, since_);
        U.uCube.value.fromArray(cube);
      });

      const bench = art.bench.material.uniforms;
      bench.uCentre.value.set(anchor[0], 0, anchor[2]);
      bench.uAlpha.value = smooth(1.0, 2.8, u) * (1 - smooth(LEAVE, LEAVE + 1.4, u));
      bench.uPool.value = live * 0.6;
      bench.uShade.value = marks.length ? smooth(marks[0].at - 0.5, marks[0].at, u) : 0;
      let ring = 0, force = 0;
      for (const l of marks) {
        const s = u - l.at;
        if (s >= 0 && s < 1.2) { ring = 3.9 + s * 9; force = (1 - s / 1.2) * smooth(0, 0.08, s) * (calm ? 0.35 : 1); }
      }
      bench.uRing.value = ring;
      bench.uRingA.value = force;

      // the pieces: as they arrive, and again as they leave
      art.matter.visible = u >= TAKE && u < SWAP && (u < SOLID + 0.12 || u >= LEAVE);
      art.storeys.visible = u >= LEAVE && u < SWAP;
      const M = art.matter.material.uniforms;
      M.uU.value = u;
      // stage 6 is still setting its frames down: where it has them, these are
      const set_ = smooth(CARRY[0], CARRY[1], u + STAGES[ctx.index - 1].dur);
      M.uCarry.value.set(...home.map((x, n) => (x - anchor[n]) * (1 - set_)));
      M.uTime.value = time;
      // on a phone the swarm fills the whole picture as it leaves: a little less contrast
      // while its colours change over, so that it does not flash
      M.uHush.value = portrait ? 0.45 * smooth(LEAVE - 0.3, LEAVE + 0.2, u) * (1 - smooth(LEAVE + 2.4, LEAVE + 3.6, u)) : 0;
      M.uClock.value = calm ? 0 : t;
      M.uResY.value = frame.height ?? 800;
      M.uCalm.value = calm ? 1 : 0;
      M.uRing.value.fromArray(anchor);
      M.uCube.value.fromArray(cube);
      M.uHome.value.fromArray(cube);
      M.uPacket.value.fromArray(cube);
      M.uGround.value = ANCHORS[ctx.index + 1][1] + GROUND;
      for (let i = 0; i < 5; i++) {
        const s = station(i + 1, portrait);
        M.uTo.value[i].set(anchor[0] + s.x, anchor[1] + s.y, anchor[2] + s.z);
        M.uFrom.value[i].set(anchor[0], anchor[1] + LAYERS[i].y0, anchor[2]);
        M.uScaleAt.value[i] = s.scale;
        M.uGone.value[i] = GONE[i];
      }
      // light and air as the engine's own matter has them through both transitions
      const eased = (x) => { const m = clamp(x); return m * m * m * (m * (m * 6 - 15) + 10); };
      const span = OUT + IN;
      const [from, to, mix] = u < IN ? [LOOKS[ctx.index - 1], look, eased((u + OUT) / span)]
        : [look, LOOKS[ctx.index + 1], eased((u - (ctx.dur - OUT)) / span)];
      M.uKey.value.set(`#${from.key}`).lerp(b.set(`#${to.key}`), mix);
      M.uRim.value.set(`#${from.rim}`).lerp(b.set(`#${to.rim}`), mix);
      M.uFog.value.set(`#${from.haze}`).lerp(a.set(`#${to.haze}`), mix).multiplyScalar(0.55);
      M.uDensity.value = lerp(from.density, to.density, mix);

      const squash = [small * (1 + (calm ? 0 : 0.06 * jolt)), small * (1 - (calm ? 0 : 0.07 * jolt)), small];
      return {
        open: 0, cube: nudge, squash, matter: false, covers: u >= TAKE,
        // the card comes once the image runs, and stays four seconds and more
        // gone, and its room given back, before the stage ends: the picture never steps
        card: [Math.min(run + 0.7, 10.2), 15.1],
      };
    },

    sound(graph) {
      words();
      sound?.play(graph, lastU, plan);
    },

    leave() {
      if (!dom) return;
      shown.on = false;
      for (const node of [...dom.buttons, dom.status]) show(node, 0);
    },

    dispose() {
      art?.dispose();
      dom?.root.remove();
      art = form = sound = dom = lastCamera = null;
    },
  };
}
