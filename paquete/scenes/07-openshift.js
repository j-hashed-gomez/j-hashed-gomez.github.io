// Stage 7, the image. The services of stage 6 arrive as seven square frames; they close
// into the five layers of a container image, which wait to be placed. Each seats round the
// packet and latches; with the last one the image is whole and starts to run. Then it is
// cut into floor plates and the floors raise the next stage's city. Everything drawn is a
// function of the frame.
import { makeForm, MATTER } from '../core/form.js';
import { shotAt, pointAt, stageCoord, ANCHORS } from '../core/path.js';
import { clamp, lerp, smooth, rng } from '../core/math.js';
import {
  LAYERS, IMAGE_DIGEST, TAKE, SOLID, CUE_FROM, FLIGHT, EJECT, LAST, LEAVE,
  schedule, picksOf, landings, runsAt, free, needAt, pose, station, failure,
} from './07-openshift.plan.js';
import { WORLDS, LOOKS } from './worlds.js';
import { createArt } from './07-openshift.art.js';
import { createSound } from './07-openshift.sound.js';

const look = { bg: '040203', haze: '17070b', key: 'fff1e6', rim: 'ff7a66', accent: 'ff5a4a', density: 0.012 };

const TEXT = {
  es: { place: (n, d) => `Colocar la capa ${n}, ${d}`, running: 'Running · READY 1/1', image: 'imagen' },
  en: { place: (n, d) => `Place the ${n} layer, ${d}`, running: 'Running · READY 1/1', image: 'image' },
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

// Each piece: the box it is when stage 6 hands it over, its place inside a layer, and the
// floor of the city it ends up as. Instance k is box k of the next world, so that its
// windows are the ones the shared matter will light there.
export function buildPieces(ctx) {
  const frames = makeForm(ctx.anchor, WORLDS.layers.motion, 100 + ctx.index);
  WORLDS.layers.build(frames, ctx);
  frames.finish();
  const city = makeForm(ANCHORS[ctx.index + 1], WORLDS.city.motion, 100 + ctx.index + 1);
  WORLDS.city.build(city, ctx);
  city.finish();

  const attr = (w) => new Float32Array(MATTER * w);
  const out = { count: MATTER, aFrame: attr(3), aFrameS: attr(3), aFrameC: attr(4), aCell: attr(3), aCellS: attr(3), aCity: attr(3), aCityS: attr(3), aCityC: attr(4),
    aInfo: attr(3), aDrop: attr(4), aPlate: attr(2) };
  const origin = ANCHORS[ctx.index + 1];
  const built = (k) => city.scale[k * 3] > 0;
  // which floor of its column a box of the city is (the beacons count as one more)
  const level = (k) => {
    if (city.scale[k * 3] < 0.1) return 9;
    const storey = city.scale[k * 3 + 1] + 0.015;
    return clamp(Math.round((city.pos[k * 3 + 1] - origin[1] + 7) / storey - 0.5), 0, 8);
  };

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
  // the lowest floors come from the lowest layers
  const order = Array.from({ length: MATTER }, (_, k) => k).sort((a, b) => (built(b) - built(a)) || (built(a) ? level(a) - level(b) : 0) || a - b);

  const seeds = rng(424242); // core/matter.js seeds its boxes with this
  const window_ = attr(1);
  for (let i = 0; i < MATTER * 4; i++) { const v = seeds(); if (i % 4 === 3) window_[(i - 3) / 4] = v; }

  // the footprint of the city, which each floor plate holds in small
  let wide = 1, mid = 0, deep = 1;
  let near = Infinity, far = -Infinity;
  for (let k = 0; k < MATTER; k++) {
    if (!built(k)) continue;
    wide = Math.max(wide, Math.abs(city.pos[k * 3] - origin[0]) + city.scale[k * 3] / 2);
    near = Math.min(near, city.pos[k * 3 + 2]);
    far = Math.max(far, city.pos[k * 3 + 2]);
  }
  mid = (near + far) / 2;
  deep = (far - near) / 2 + 1.5;

  const r = rng(707);
  const used = LAYERS.map(() => 0);
  order.forEach((k, n) => {
    const m = mine[n];
    const layer = m ? m.layer : 4;
    if (m) {
      const cell = cells[layer][used[layer]++];
      out.aFrame.set(frames.pos.subarray(m.i * 3, m.i * 3 + 3), k * 3);
      out.aFrameS.set(frames.scale.subarray(m.i * 3, m.i * 3 + 3), k * 3);
      out.aFrameC.set(frames.color.subarray(m.i * 4, m.i * 4 + 4), k * 4);
      out.aCell.set(cell.p, k * 3);
      out.aCellS.set(cell.s, k * 3);
    }
    out.aCity.set(city.pos.subarray(k * 3, k * 3 + 3), k * 3);
    out.aCityS.set(city.scale.subarray(k * 3, k * 3 + 3), k * 3);
    out.aCityC.set(city.color.subarray(k * 4, k * 4 + 4), k * 4);
    // the frames go one after another, and each is swept round
    out.aInfo.set([layer, window_[k], m ? m.frame * 0.07 + ((m.turn / Math.PI + 1) / 2) * 0.05 : 0], k * 3);
    if (built(k)) {
      const floor = level(k);
      const half = LAYERS[Math.min(4, Math.floor(floor / 2))].outer;
      const x = (city.pos[k * 3] - origin[0]) / wide, z = (city.pos[k * 3 + 2] - mid) / deep;
      out.aDrop.set([x * half, z * half, floor, clamp(Math.hypot(x, z) / 1.4) * 0.8 + r() * 0.2], k * 4);
      out.aPlate.set(floor < 9 ? [(half * 2) / 17 - 0.02, (half * 2) / 16 - 0.02] : [0.05, 0.05], k * 2);
    } else {
      out.aDrop.set([0, 0, 0, 0], k * 4);
    }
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
  let lastValue = null;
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

  const chosen = (id) => Number(`${lastValue ?? ''}${id}`);

  // ---------- the words and the five buttons ----------
  function buildDom() {
    if (typeof document === 'undefined') return;
    const root = document.createElement('div');
    root.id = 'ship7';
    root.innerHTML = '<style>'
      + '#ship7{position:fixed;inset:0;pointer-events:none;font:600 12px/1.25 var(--mono,monospace);color:#ffece2}'
      + '#ship7 button{position:absolute;left:0;top:0;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;'
      + 'min-width:118px;min-height:44px;padding:5px 10px;border:1px solid rgba(255,190,170,.35);border-radius:3px;background:rgba(14,4,6,.82);color:inherit;font:inherit;cursor:pointer}'
      + '#ship7 button:hover,#ship7 button:focus-visible{border-color:#ffd9c8;background:rgba(70,10,14,.9);outline:2px solid #ffd9c8;outline-offset:2px}'
      + '#ship7 code{font:500 11px var(--mono,monospace);color:#d9a9a0}'
      + '#ship7 p{position:absolute;left:50%;top:calc(var(--head,64px) + 4px);translate:-50% 0;margin:0;width:max-content;max-width:calc(100vw - 20px);'
      + 'text-align:center;padding:6px 12px;border-left:3px solid #ff3b30;background:rgba(14,3,5,.88);font-size:12.5px;overflow-wrap:anywhere}'
      + '@media (min-aspect-ratio:1/1){#ship7 p{left:14px;translate:none;max-width:38vw;text-align:left}}'
      + '#ship7 p b{display:block;color:#ff8a7a}#ship7 p.ok{border-color:#ffd9b0}#ship7 p.ok b{color:#ffe2c4}'
      + '@media (max-height:520px){#ship7 button{min-height:36px;min-width:104px;padding:2px 8px;font-size:11px}#ship7 p{font-size:11px;padding:3px 10px}}'
      + '</style>';
    const buttons = LAYERS.map((layer) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.visibility = 'hidden';
      button.append(document.createElement('span'), document.createElement('code'));
      button.addEventListener('click', () => ctx.act?.(chosen(layer.id)));
      root.append(button);
      return button;
    });
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.style.visibility = 'hidden';
    status.append(document.createElement('b'), document.createElement('span'));
    root.append(status);
    document.body.append(root);
    dom = { root, buttons, status };
  }

  const show = (node, opacity) => {
    const o = opacity < 0.01 ? 0 : Math.min(1, opacity);
    node.style.opacity = o.toFixed(3);
    node.style.visibility = o ? 'visible' : 'hidden';
  };
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  // Placed after the engine has framed the shot, so that the projection is the final one.
  function words() {
    if (!dom) return;
    const { lang, on } = shown;
    const u = lastU;
    const live = on && u > CUE_FROM - 0.5 && u < LEAVE;
    lastCamera?.updateMatrixWorld();
    // no button sits under the hint or on the route
    const hint = document.getElementById('hint');
    const floor = hint && hint.style.visibility === 'visible' && !hint.classList.contains('high') ? hint.getBoundingClientRect().top - 4 : innerHeight - 64;
    LAYERS.forEach((layer, i) => {
      const button = dom.buttons[i];
      const flying = plan.some((e) => e.id === layer.id && u >= e.at && (e.ok || u < e.at + EJECT));
      const visible = live && !flying && u < LAST;
      show(button, visible ? smooth(CUE_FROM - 0.5, CUE_FROM, u) * (1 - smooth(LAST - 0.3, LAST, u)) : 0);
      if (!visible || !lastCamera) return;
      const [name, code] = button.children;
      const digest = `sha256:${layer.digest.slice(0, 10)}`;
      say(name, layer.name[lang]);
      say(code, digest);
      button.setAttribute('aria-label', TEXT[lang].place(layer.name[lang], digest));
      const s = station(layer.id, portrait);
      // under the front face of the layer it names
      point.set(anchor[0] + s.x, anchor[1] + s.y - 0.12, anchor[2] + s.z + layer.outer * s.scale).project(lastCamera);
      const w = button.offsetWidth, h = button.offsetHeight;
      const x = clamp((point.x * 0.5 + 0.5) * innerWidth - w / 2, 4, innerWidth - w - 4);
      const y = clamp((0.5 - point.y * 0.5) * innerHeight - h * 0.2, 56, floor - h);
      button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });

    const failed = plan.find((e) => !e.ok && u >= e.at + FLIGHT * 0.9 && u < e.at + EJECT + 0.5);
    const run = runsAt(plan);
    const [head, body] = dom.status.children;
    dom.status.classList.toggle('ok', !failed);
    if (on && failed) {
      const f = failure(failed.id, failed.need);
      say(head, f.state);
      say(body, f.text);
      show(dom.status, smooth(failed.at + FLIGHT * 0.9, failed.at + FLIGHT + 0.15, u) * (1 - smooth(failed.at + EJECT + 0.2, failed.at + EJECT + 0.5, u)));
    } else if (on && u > run + 0.4 && u < LEAVE) {
      say(head, TEXT[lang].running);
      say(body, `${TEXT[lang].image} sha256:${IMAGE_DIGEST.slice(0, 20)}`);
      show(dom.status, smooth(run + 0.4, run + 0.8, u) * (1 - smooth(LEAVE - 0.3, LEAVE, u)));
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
    const top = smooth(run - 5, run - 0.9, u);
    let az = lerp(0.24, -0.14, n / 5);
    let el = lerp(0.29, narrow ? 0.7 : 0.62, n / 5);
    let dist = narrow ? lerp(27, 22, inward) : lerp(21.5, 17, inward);
    let ay = narrow ? lerp(3.4, -0.2, inward) : lerp(0.35, -0.6, inward);
    if (calm) az *= 0.4;
    // the waiting layers stand either side: squarer and very long screens need more distance
    if (!narrow) dist *= camera.aspect < 1.6 ? 1.6 / camera.aspect : camera.aspect > 1.95 ? 1.12 : 1;
    // the image whole: square on, from above, and very slowly turning
    az = lerp(az, calm ? 0 : Math.max(0, u - run - 0.8) * 0.01, top);
    el = lerp(el, narrow ? 1.12 : 1.18, top);
    dist = lerp(dist, narrow ? 25 : 17.8, top);
    ay = lerp(ay, -0.7, top);

    const home = pointAt(stageCoord(frame.t)).map((v, k) => v - anchor[k]);
    const v = [
      Math.sin(az) * Math.cos(el) * dist, ay + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist,
      0, ay, 0, narrow ? 52 : 40,
    ];
    // coming in, hold the shot stage 6 left on, which travels with the frames it is setting
    // down: closing in on them while they still move would make their rows shimmer
    const settle = smooth(1.0, 3.2, u);
    if (settle < 1) {
      const from = narrow ? [4, 13, 27] : [8, 11, 21];
      const hold = [...from.map((x, k) => home[k] + x), home[0], home[1] + 0.5, home[2] - 1, narrow ? 54 : 45];
      hold.forEach((x, k) => { v[k] = lerp(x, v[k], settle); });
    }
    // leaving: with the packet, high enough to see the floors fly ahead and stack
    const depart = smooth(LEAVE - 0.1, LEAVE + 2.8, u);
    if (depart > 0) {
      const city = ANCHORS[ctx.index + 1].map((x, k) => x - anchor[k] + [0, -4, -4][k]);
      const from = narrow ? [12, 9, 37] : [11, 5, 26];
      const ahead = smooth(LEAVE + 0.4, LEAVE + 3, u);
      const to = [...from.map((x, k) => home[k] + x), ...city.map((x, k) => lerp(home[k] - [1, 3, 6][k], x, ahead)), narrow ? 54 : 44];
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
    const card = top * (1 - depart);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    if (narrow) rig.rotateX(-Math.atan(0.16 * card * tan));
    else rig.rotateY(Math.atan((camera.aspect < 1.6 ? 0.3 : 0.2) * card * tan * camera.aspect));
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
    cue: {
      id: 'place', hint: 'place', from: CUE_FROM, auto: Infinity, strict: true, quiet: true,
      // on a screen held sideways the foot is taken by the layers: the hint goes under the header
      get high() { return typeof innerHeight === 'number' && innerHeight <= 520 && innerWidth > innerHeight; },
      // a click anywhere, or Space, places the layer that goes next
      get value() { return chosen(needAt(plan, lastU)); },
      again: (current, u) => free(plan, u),
    },

    async load() {
      form = makeForm(ANCHORS[ctx.index + 1], WORLDS.city.motion, 100 + ctx.index + 1);
      WORLDS.city.build(form, ctx);
      form.finish();
      const received = makeForm(anchor, WORLDS.layers.motion, 100 + ctx.index);
      WORLDS.layers.build(received, ctx);
      received.finish();
      form = { in: received, out: form };
      art = createArt(THREE, { pieces: buildPieces(ctx) });
      art.write('en', LAYERS.map((l) => l.name.en));
      group.add(art.bench, art.matter, ...art.layers.map((l) => l.node));
      sound = createSound();
      buildDom();
    },

    matter: (side) => form?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera } = frame;
      const picks = picksOf(frame.decision);
      lastValue = frame.decision?.value ?? null;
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
      const nudge = [0, -0.16 * jolt - bob * smooth(run, run + 1, u) * (1 - smooth(LEAVE, LEAVE + 1, u)), 0];
      const cube = [home[0], home[1] + bob + nudge[1], home[2]];

      const solid = u >= SOLID && u < LEAVE + 1.4;
      const live = smooth(run + 0.2, run + 1.2, u);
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
        const go = LEAVE + i * 2 * 0.12 + 0.04;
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
      });

      // the movement starts: the rim turns and the balance beats
      const wound = Math.max(0, u - run - 0.25);
      art.wheels[0].rotation.y = -0.17 * (wound - 0.5 * (1 - Math.exp(-2 * wound)));
      art.wheels[1].rotation.y = Math.sin(wound * (calm ? 1.6 : 3.4)) * 0.4 * smooth(0, 0.8, wound);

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
      art.matter.visible = u >= TAKE && (u < SOLID + 0.12 || u >= LEAVE);
      const M = art.matter.material.uniforms;
      M.uU.value = u;
      M.uTime.value = time;
      M.uResY.value = frame.height ?? 800;
      M.uCalm.value = calm ? 1 : 0;
      M.uRing.value.fromArray(anchor);
      M.uCube.value.fromArray(cube);
      M.uHome.value.fromArray(cube);
      for (let i = 0; i < 5; i++) {
        const s = station(i + 1, portrait);
        M.uTo.value[i].set(anchor[0] + s.x, anchor[1] + s.y, anchor[2] + s.z);
        M.uFrom.value[i].set(anchor[0], anchor[1] + LAYERS[i].y0, anchor[2]);
        M.uScaleAt.value[i] = s.scale;
      }
      // while leaving, the light and air turn into the city's, as the engine's matter does
      const k = u > ctx.dur - 3.6 ? smooth(0, 1, (u - (ctx.dur - 3.6)) / 5.2) : 0;
      const next = LOOKS[ctx.index + 1];
      const eased = (x) => { const m = clamp(x); return m * m * m * (m * (m * 6 - 15) + 10); };
      const mix = u > ctx.dur - 3.6 ? eased((u - (ctx.dur - 3.6)) / 5.2) : 0;
      M.uKey.value.set(`#${look.key}`).lerp(b.set(`#${next.key}`), mix);
      M.uRim.value.set(`#${look.rim}`).lerp(b.set(`#${next.rim}`), mix);
      M.uFog.value.set(`#${look.haze}`).lerp(a.set(`#${next.haze}`), mix).multiplyScalar(0.55);
      M.uDensity.value = lerp(look.density, next.density, mix) * (k < 0 ? 0 : 1);

      const squash = calm ? null : [1 + 0.06 * jolt, 1 - 0.07 * jolt];
      return { open: 0, cube: nudge, squash, matter: u < TAKE };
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
