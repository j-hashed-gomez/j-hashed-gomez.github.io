// Stage 10, the arrival. The packet gets there and, for the first time, the whole journey is
// seen from outside: one road of light from 1986 to here, each era standing on it in its own
// matter, with the knots the visitor tied. Then the answer runs it, from the first day to
// this one, and the CV unfolds as the body of a 200 OK.
import { makeForm } from '../core/form.js';
import { STAGES } from '../core/timeline.js';
import { pointAt, stageCoord, shotAt } from '../core/path.js';
import { clamp, lerp, smooth, ease, monotone } from '../core/math.js';
import { WORLDS } from './worlds.js';
import { ROAD, GROUND, baseAt, frameAt, knotsOf, KNOT_TEXT, LOOP } from './10-arrival.path.js';
import { createArt, SCALE } from './10-arrival.art.js';
import { createSheet, sheetRect, usable } from './10-arrival.sheet.js';
import { createSound } from './10-arrival.sound.js';
import { responseFrames } from './10-arrival.response.js';
import { ERA_COLORS } from './worlds.js';

const look = { bg: '01030a', haze: '0a1330', key: 'ffffff', rim: 'bcd8ff', accent: 'cfe6ff', density: 0.02 };

// Seconds into the stage.
export const TAKE = 1.6; // the line received is taken over
export const STIR = 2.05; // and, after a breath, starts to lie down
export const CUE_FROM = 10.5;
export const AUTO = 13.6;
export const ANSWER = 2.1; // how long the answer takes to run from 1986 to here
export const OPENS = 1.9; // and how long after the action the response starts to unfold
export const BACK = 9.6; // seconds of the way back to 1986
export const BACK_CALM = 1.8; // with less movement: the first picture just comes up
// the job card: whole for more than five seconds; its room is asked for once the scene frames
// its own shot, not before
export const CARD = [2.6, 9.1];

// How far back along the line the light has reached (9 = the last stop, below 0 = all of it).
const front = monotone([[2.1, 10.4], [2.7, 9.0], [3.4, 7.0], [4.4, 5.4], [5.6, 4.0], [7, 2.6], [8.4, 1.2], [9.6, -0.4], [10.4, -1.2]]);
export const frontAt = (u, calm = false) => (calm ? lerp(10.4, -1.2, smooth(1.6, 6.5, u)) : front(u));

// Where the answer is on the line, `since` seconds after the action (s: 0 = 1986, 9 = here).
export const answerAt = (since) => (since < 0 ? -5 : since >= ANSWER ? 9 + (since - ANSWER) * 4 : 9 * ease(since / ANSWER) - 0.4 * (1 - since / ANSWER));

const D2R = Math.PI / 180;

// The camera that holds `points` inside the rectangle `rect` of a W x H screen, looking from
// azimuth az and elevation el: its position and the aim at the same depth as the points.
export function frameUp(points, { az, el, fov, rect, height }) {
  const sa = Math.sin(az), ca = Math.cos(az), se = Math.sin(el), ce = Math.cos(el);
  const fwd = [-sa * ce, -se, -ca * ce];
  const right = [ca, 0, -sa];
  const up = [-sa * se, ce, -ca * se];
  const tan = Math.tan((fov * D2R) / 2);
  const tx = (tan * rect.w) / height, ty = (tan * rect.h) / height;
  let A = Infinity, B = Infinity, C = Infinity, D = Infinity, depth = 0;
  for (const p of points) {
    const a = p[0] * right[0] + p[1] * right[1] + p[2] * right[2];
    const b = p[0] * up[0] + p[1] * up[1] + p[2] * up[2];
    const c = p[0] * fwd[0] + p[1] * fwd[1] + p[2] * fwd[2];
    A = Math.min(A, c - a / tx);
    B = Math.min(B, c + a / tx);
    C = Math.min(C, c - b / ty);
    D = Math.min(D, c + b / ty);
    depth += c / points.length;
  }
  const x = (tx * (B - A)) / 2, y = (ty * (D - C)) / 2, z = Math.min((A + B) / 2, (C + D) / 2);
  const position = [0, 1, 2].map((k) => right[k] * x + up[k] * y + fwd[k] * z);
  const target = [0, 1, 2].map((k) => position[k] + fwd[k] * (depth - z));
  return { position, target };
}

const CUBE_HOME = [0, 0, 0];

export default function createScene(ctx) {
  const { THREE, anchor, group, data } = ctx;
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const sound = createSound();
  let art = null;
  let built = null;
  let form = null;
  let sheet = null;
  let history = {};
  let seen; // the stages the visitor has been on, for the capture
  let now = { u: 0, front: 10, answer: null, rewind: 0 };
  let less = false; // whether the last frame asked for less movement
  let answered = null; // the response frames, in the language on screen
  let inHand = null;

  const vec = new THREE.Vector3();
  const plain = new THREE.PerspectiveCamera();
  const rig = new THREE.PerspectiveCamera();

  // The art depends on the knots, which depend on what the visitor did: rebuilt only when they change.
  function dress(knots) {
    const key = knots.map((k) => `${k.id}${k.value.vlan ?? ''}`).join();
    if (art && built === key) return;
    if (art) {
      group.remove(...art.objects);
      art.dispose();
    }
    art = createArt(THREE, { tall, vertical: ctx.vertical, bytes: ctx.packetAt(0).bytes, knots, received: form });
    built = key;
    group.add(...art.objects);
  }

  // The points of era e that must be in the picture.
  function extent(e) {
    const f = frameAt(e, tall);
    const out = [];
    const along = tall ? 12 : 22, across = tall ? 8.5 : 10, high = e === 9 ? 9 : e === 0 ? 18 : 15;
    for (const a of [-along, along]) {
      for (const b of [-across, across]) out.push([f.p[0] + f.u[0] * a + f.v[0] * b, GROUND, f.p[2] + f.u[2] * a + f.v[2] * b]);
      out.push([f.p[0] + f.u[0] * a * 0.8, GROUND + high, f.p[2] + f.u[2] * a * 0.8]);
    }
    return out;
  }
  const extents = Array.from({ length: 10 }, (_, e) => extent(e));
  const head = [[-11, -2, 11], [11, -2, 11], [-9, 9, -6], [9, 9, -6]];
  function subjects(reached) {
    const points = head.slice();
    for (let e = 9; e >= 0; e--) {
      const w = smooth(e + 1.6, e - 0.2, reached);
      if (w <= 0) continue;
      for (const p of extents[e]) points.push(p.map((v, k) => lerp(head[0][k] * 0.2, v, w)));
    }
    return points;
  }

  // The camera of this scene, relative to where the packet rests, and the place on screen.
  function view(u, { calm, room, unfolded, card, after }) {
    const full = { x: 10, y: room.top, w: room.width - 20, h: room.bottom - room.top - (room.width < 640 ? 8 : 20) };
    const rect = { ...full };
    const sh = sheetRect(room);
    // the closing sentence has a strip of its own over the far end: always on a tall screen,
    // and once the sheet is out on the others
    // (on a tall screen the sheet takes the sentence with it)
    const strip = smooth(9.4, 10.4, u) * (room.height <= 560 ? 40 : 56) * (sh.side === 'below' ? 1 - unfolded : 1);
    full.y += strip; full.h -= strip; rect.y += strip; rect.h -= strip;
    if (unfolded > 0) {
      const beside = sh.side === 'below'
        ? { x: full.x, y: full.y, w: full.w, h: sh.y - full.y - 10 }
        : { x: sh.x + sh.w + 12, y: full.y, w: room.width - sh.x - sh.w - 22, h: full.h };
      for (const k of ['x', 'y', 'w', 'h']) rect[k] = lerp(rect[k], beside[k], unfolded);
    }
    if (card > 0) {
      if (room.height >= room.width * 0.95) rect.h = lerp(rect.h, rect.h * 0.62, card);
      else {
        const x = Math.min(room.width * 0.42, 440);
        rect.w = lerp(rect.w, rect.x + rect.w - x, card);
        rect.x = lerp(rect.x, x, card);
      }
    }
    const reached = calm ? -1.2 : frontAt(u + 0.35);
    const out = smooth(2.6, 9.5, u);
    const narrow = room.height >= room.width * 0.95;
    // beside the sheet the free room is squarer: look down more, so the road fills it
    // Over the sheet of a tall screen the road lies from corner to corner and ends just above
    // it. Beside the sheet of a wide one, look almost straight down.
    const across = sh.side === 'below';
    const swung = calm ? 0.04 : lerp(narrow ? 0.34 : 0.55, narrow ? 0 : 0.02, smooth(2.5, 10, u)) + Math.sin((u + after) * 0.11) * 0.025 * smooth(9, 12, u);
    const az = lerp(swung, across ? -0.72 : 0, unfolded);
    const el = lerp(calm ? (narrow ? 0.86 : 0.7) : lerp(0.4, narrow ? 0.88 : 0.68, out), across ? 1.12 : 1.08, unfolded);
    const fov = narrow ? 44 : 36;
    return { ...frameUp(subjects(reached), { az, el, fov, rect, height: room.height }), fov, rect };
  }

  // The way back. High over the road past every era, newest first; then down to the axis of the
  // 1986 tunnel before its mouth, and straight in, inside the arches all the way.
  function tunnel() {
    const [W, K] = SCALE(tall);
    const f = frameAt(0, tall);
    // a: along the axis from the middle of the tunnel, towards the road it came by
    const axis = (a, h) => [f.p[0] + f.u[0] * a, GROUND + h, f.p[2] + f.u[2] * a];
    return {
      axis, v: f.v,
      mouth: 16 * W * K, far: -16 * W * K, // the first and the last arch
      half: 5.9 * K, high: 12.8 * K, mid: 6.4 * K, // inside an arch
    };
  }

  function wayBack(p) {
    // an even pace, eased only at its ends: no stretch is rushed
    const q = clamp(p / 0.6);
    const s = lerp(9.3, 2.0, lerp(q, ease(q), 0.45));
    const here = frameAt(s, tall), ahead = baseAt(Math.max(0, s - 0.75), tall);
    const aside = tall ? 5 : 13, high = tall ? 60 : 32;
    const over = {
      position: [here.p[0] + here.v[0] * aside, GROUND + high, here.p[2] + here.v[2] * aside],
      target: [ahead[0], GROUND + 3, ahead[2]],
    };
    const t = tunnel();
    const end = t.far + (tall ? 17 : 15);
    // not a long look at the tunnel from outside: quickly up to it, and gently once inside
    const near = clamp((p - 0.42) / 0.58);
    const a = lerp(t.mouth + 50, end, lerp(near, ease(near), 0.35));
    // level and on the axis from just before the mouth
    const out = smooth(t.mouth + 13, t.mouth + 34, a);
    const level = {
      position: t.axis(a, lerp(t.mid, high, out)),
      target: t.axis(t.far, t.mid),
    };
    level.position[0] += t.v[0] * aside * 0.5 * out;
    level.position[2] += t.v[2] * aside * 0.5 * out;
    const m = smooth(0.4, 0.58, p);
    const mix = (key) => over[key].map((v, n) => lerp(v, level[key][n], m));
    // (the era named: the flight's own, and then the one it is heading into)
    return { position: mix('position'), target: mix('target'), fov: lerp(46, 50, m), s: lerp(s, 0.35, smooth(0.52, 0.68, p)) };
  }

  function direct(frame, u, opts) {
    const { camera, calm, t } = frame;
    const W = opts.room.width, H = opts.room.height;
    const mine = view(u, opts);
    // from the engine's shot, close on the packet, to this one
    let weight = smooth(STIR, 3.9, u);
    const shot = shotAt(t, { calm, portrait: H > W, vertical: ctx.vertical, aspect: W / H });
    let position = mine.position.map((v, n) => v + anchor[n]);
    let target = mine.target.map((v, n) => v + anchor[n]);
    let fov = mine.fov;
    let dx = W / 2 - (mine.rect.x + mine.rect.w / 2), dy = H / 2 - (mine.rect.y + mine.rect.h / 2);

    if (opts.rewind > 0) {
      const back = wayBack(opts.rewind);
      const k = smooth(0, 0.22, opts.rewind);
      position = position.map((v, n) => lerp(v, back.position[n] + anchor[n], k));
      target = target.map((v, n) => lerp(v, back.target[n] + anchor[n], k));
      fov = lerp(fov, back.fov, k);
      dx *= 1 - k;
      dy *= 1 - k;
    }

    // before it takes over, exactly the engine's own shot
    plain.position.fromArray(pointAt(stageCoord(t))).add(vec.set(0, 0.95, 9.5));
    rig.position.fromArray(position);
    rig.up.set(0, 1, 0);
    rig.lookAt(...target);
    if (weight < 1) {
      camera.position.lerp(rig.position, weight);
      // The road is framed a long way off: keep an eye on the packet while pulling back, and
      // let go of it gently, so that it never drops out of an empty picture.
      rig.position.copy(camera.position);
      vec.fromArray(anchor).lerp(plain.position.fromArray(target), weight * weight);
      rig.lookAt(vec.x, vec.y, vec.z);
      // (with less movement at once: a turn that comes late drops the packet and snaps it back)
      camera.quaternion.slerp(rig.quaternion, smooth(0, calm ? 0.001 : 0.12, weight));
    } else {
      camera.position.copy(rig.position);
      camera.quaternion.copy(rig.quaternion);
    }
    camera.fov = lerp(shot.fov, fov, weight);
    // from the frame the engine keeps for its own shot
    camera.setViewOffset(W, H, lerp(-shot.x * W / 2, dx, weight), lerp(shot.y * H / 2, dy, weight), W, H);
    camera.updateProjectionMatrix();
  }

  // The window into the real first picture: inside the last arch, soft edged, widening to the
  // whole screen at the end. Also where the packet has to be so that the picture's own takes over.
  function lookThrough(camera, room, rewind, opening) {
    const W = room.width, H = room.height;
    const t = tunnel();
    camera.updateMatrixWorld();
    const centre = project(camera, t.axis(t.far, t.mid), room);
    const top = project(camera, t.axis(t.far, t.high), room);
    const [f0, fv] = [t.axis(t.far, t.mid), t.v];
    const side = project(camera, [f0[0] + fv[0] * t.half, f0[1], f0[2] + fv[2] * t.half], room);
    if (!centre || !top || !side) return { x: W / 2, y: H / 2, scale: 0.05, opacity: 0, mask: null, cube: null };
    const rx = Math.max(8, Math.hypot(side[0] - centre[0], side[1] - centre[1]));
    const ry = Math.max(8, Math.hypot(top[0] - centre[0], top[1] - centre[1]), (rx * H * 0.6) / W);
    const grow = smooth(0.82, 0.975, rewind);
    const cover = Math.min(1, Math.max(rx / (W / 2), ry / (H / 2)) * 1.1);
    const scale = lerp(cover, 1, grow);
    const x = lerp(centre[0], W / 2, grow), y = lerp(centre[1], H / 2, grow);
    // an oval that ends up with its solid part past the corners of the screen
    const mask = rewind >= 0.99 ? null
      : { x, y, rx: lerp(rx * 1.15, W * 1.25, grow), ry: lerp(ry * 1.15, H * 1.25, grow) };
    let cube = null;
    if (opening) {
      // its place in the picture, as the window shows the picture, and from there into the world
      const sx = x + opening.x * scale * (W / 2), sy = y - opening.y * scale * (H / 2);
      const depth = tall ? 30 : 18;
      vec.set((sx / W) * 2 - 1, 1 - (sy / H) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      vec.multiplyScalar(depth / vec.dot(forward)).add(camera.position);
      cube = {
        at: [vec.x - anchor[0], vec.y - anchor[1], vec.z - anchor[2]],
        scale: opening.size * scale * depth * Math.tan((camera.fov * D2R) / 2),
      };
    }
    // and the packet turns into the one of the picture before the picture shows
    return { x, y, scale, opacity: smooth(0.72, 0.84, rewind), mask, cube, pose: smooth(0.46, 0.7, rewind) };
  }

  const project = (camera, p, room) => {
    vec.set(p[0] + anchor[0], p[1] + anchor[1], p[2] + anchor[2]).project(camera);
    return vec.z > 1 ? null : [(vec.x * 0.5 + 0.5) * room.width, (0.5 - vec.y * 0.5) * room.height];
  };

  // The names along the line, the most important first: every year, then what the visitor did.
  function labels(camera, room, { u, reached, knots, lang, fade, unfolded }) {
    const list = [];
    const small = room.width < 900 || room.height < 600;
    // looked at closer, a name whose place has left the screen goes with it
    const close = camera.userData?.lens?.z > 1.01;
    const add = (entry, p) => {
      const at = project(camera, p, room);
      if (at && !(close && (at[0] < 0 || at[0] > room.width || at[1] < 0 || at[1] > room.height))) list.push({ ...entry, x: at[0], y: at[1] });
    };
    for (const i of [9, 0, 8, 7, 6, 5, 4, 3, 2, 1]) {
      const f = frameAt(i, tall);
      // each name lies on the ground in front of what it names
      const b = tall ? 11 : i === 9 ? 14 : i === 8 ? 10 : 14;
      add({ key: `era-${i}`, cls: small || unfolded > 0.5 ? 'era plain' : 'era', required: true, title: String(STAGES[i].year), sub: STAGES[i].place,
        color: i === 9 ? '#dbe9ff' : `#${ERA_COLORS[i]}`, opacity: smooth(i + 0.9, i + 0.1, reached) * smooth(2.4, 3.2, u) * fade },
      [f.p[0] + f.v[0] * b, GROUND + (tall ? 0 : 0.2), f.p[2] + f.v[2] * b]);
    }
    // each scene as a box on screen: a tag stays off the ones that are not its own
    const scenes = Array.from({ length: 10 }, (_, e) => {
      const at = extent(e).map((p) => project(camera, p, room)).filter(Boolean);
      const xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
      return at.length ? { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null;
    });
    for (const knot of knots) {
      // the greylisting happens to everybody: its loop stands without words
      if (!KNOT_TEXT[knot.id]) continue;
      const p = baseAt(knot.s, tall);
      add({ key: `knot-${knot.id}`, beside: `era-${knot.era}`, avoid: scenes.filter((s, e) => s && e !== knot.era), cls: 'knot', title: KNOT_TEXT[knot.id](knot.value)[lang], color: `#${ERA_COLORS[knot.era]}`,
        opacity: smooth(knot.era + 0.4, knot.era - 0.4, reached) * smooth(8.5, 9.6, u) * fade }, [p[0], ROAD + LOOP * 2 + 0.6, p[2]]);
    }
    return list;
  }

  // On the way back the era under the eye is named, large, one at a time.
  function passing(room, rewind, calm) {
    if (calm || rewind <= 0) return [];
    const { s } = wayBack(rewind);
    const i = clamp(Math.round(s - 0.35), 0, 9);
    const gap = Math.abs(s - 0.35 - i);
    return [{ key: 'way', cls: 'way', required: true, title: String(STAGES[i].year), sub: STAGES[i].place, color: i === 9 ? '#dbe9ff' : `#${ERA_COLORS[i]}`,
      x: room.width / 2, y: room.bottom - (room.height <= 560 ? 40 : 90), opacity: smooth(0.52, 0.4, gap) * smooth(0.08, 0.18, rewind) * (1 - smooth(0.72, 0.8, rewind)) }];
  }

  // The job card, where the engine has laid it.
  function cardBox(shown) {
    const node = shown > 0.01 && document.getElementById('card');
    return node && node.offsetWidth ? { x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight } : null;
  }

  return {
    look,
    // the way back to 1986 is this scene's own
    get back() { return less ? BACK_CALM : BACK; },
    cue: { id: 'unfold', hint: 'unfold', from: CUE_FROM, auto: AUTO, quiet: true },

    async load() {
      // the line as the stage before hands it over: its boxes are the ones that build this
      form = makeForm(anchor, WORLDS.line.motion, 100 + ctx.index);
      WORLDS.line.build(form, ctx);
      form.finish();
      dress(knotsOf({}));
      sheet = createSheet({ data, history: () => history, seen: () => seen });
    },

    matter: () => form,
    packet: () => inHand,
    leave() { sheet?.hide(); },

    update(frame) {
      const { t, u, calm, camera, lang } = frame;
      const after = frame.after ?? 0;
      history = frame.history ?? {};
      seen = frame.seen;
      less = !!calm;
      const knots = knotsOf(ctx.packetAt(9, frame.choices).record);
      dress(knots);
      const onStage = u >= TAKE;
      const decision = frame.decision;
      const since = decision ? u + after - decision.at : null;
      const rewind = clamp(frame.rewind ?? (history.back10 ? history.back10.value / 100 : 0));
      const unfold = since === null ? 0 : smooth(OPENS, OPENS + 1.4, since);
      // with less movement the camera stays where it is while the first picture comes up
      const travelled = calm ? 0 : rewind;
      const unfolded = unfold * (1 - smooth(0, 0.15, travelled));
      const card = smooth(CARD[0] - 1, CARD[0], u) * (1 - smooth(CARD[1], CARD[1] + 1.2, u));
      const room = usable();
      const reached = frontAt(u + after, calm);
      now = { u, front: reached, answer: since, rewind };

      if (answered?.lang !== lang) answered = { lang, frames: responseFrames(data, lang) };
      // once the sheet is out, the packet in hand is the first segment of the answer
      inHand = since !== null && since >= OPENS && rewind === 0 ? answered.frames[0] : null;

      const U = art.uniforms;
      const time = (calm ? 0.3 : 1) * (t + after); // the engine's own clock for matter
      U.shared.uTime.value = time;
      // the view is travelling: on the pull-out and on the way back
      U.shared.uShine.value = smooth(2.6, 4.2, u);
      const reframing = since === null ? 0 : Math.sin(Math.PI * clamp((since - ANSWER + 0.3) / 1.9));
      // in the calm version only the framing moves: when the card leaves and the sheet comes out
      const travel = calm ? Math.max(Math.sin(Math.PI * clamp((u - CARD[1]) / 1.2)), smooth(1.9, 2.1, u) * (1 - smooth(3.9, 4.6, u)))
        : smooth(1.9, 2.3, u) * (1 - smooth(8.6, 10.6, u));
      U.shared.uMoving.value = Math.max(travel, 0.55 * smooth(0, 0.15, travelled), reframing);
      U.shared.uDusk.value = smooth(0, 0.2, travelled);
      U.shared.uFront.value = reached;
      U.shared.uPulse.value = since === null || calm ? -5 : answerAt(since);
      U.shared.uHaze.value.set(`#${look.haze}`);
      U.shared.uGroundY.value = anchor[1] + GROUND;
      for (const own of [U.blocks, U.mirror]) {
        own.uLay.value = u - STIR;
        own.uDim.value = smooth(TAKE, STIR + 0.35, u);
        own.uBeyond.value = u - 10.4 + after;
        own.uCalm.value = calm ? 1 : 0;
        own.uResY.value = frame.height ?? 800;
        own.uLimit.value = [0.55, 0.8, 1][frame.quality ?? 2];
      }
      const quality = frame.quality ?? 2;
      art.solid.visible = art.line.visible = art.ground.visible = onStage;
      art.mirror.visible = art.lineMirror.visible = onStage && quality > 0 && u > 2.6;
      U.ground.uShock.value = since === null || calm || since < ANSWER ? -1 : since - ANSWER;
      // it comes in under the line that lies down
      U.ground.uPresence.value = smooth(STIR, STIR + 1.5, u);
      for (const own of art.uniforms.threadShow) {
        own.uShow.value = smooth(STIR, STIR + 1.1, u);
        own.uAnswered.value = since === null ? 0 : smooth(ANSWER - 0.3, ANSWER + 0.6, since);
        own.uBack.value = anchor[1] + GROUND;
        own.uNear.value = smooth(0, 0.2, travelled);
        own.uWidth.value = lerp(0.24, tall ? 0.5 : 0.46, smooth(3, 9, u)) * (1 - 0.4 * travelled);
      }

      let nudge = null;
      let scale = 1;
      let portal = null;
      if (onStage) {
        direct(frame, u, { calm, room, unfolded, card, rewind: travelled, after });
        // the packet grows into a beacon as the view pulls away, and stands on its road
        scale = calm ? lerp(1, tall ? 3 : 4, smooth(2, 5, u)) : lerp(1, tall ? 3 : 4, smooth(4, 9.5, u));
        // the answer arrives: one swell, no flash
        if (since !== null && !calm && since > ANSWER) scale *= 1 + 0.22 * Math.exp(-(since - ANSWER) * 3) * smooth(ANSWER, ANSWER + 0.15, since);
        let cube = [CUBE_HOME[0], (scale - 1) * 1.25, CUBE_HOME[2]];
        const open = rewind > 0 && !calm ? lookThrough(camera, room, rewind, frame.opening) : null;
        if (travelled > 0) {
          const back = wayBack(travelled);
          const dir = back.target.map((v, n) => v - back.position[n]);
          const len = Math.hypot(...dir) || 1;
          const ahead = back.position.map((v, n) => v + (dir[n] / len) * (tall ? 30 : 18));
          const k = smooth(0, 0.22, travelled);
          cube = cube.map((v, n) => lerp(v, ahead[n], k));
          scale = lerp(scale, 1, k);
          // and goes to where the first picture has it, as large as it has it there
          if (open?.cube) {
            const into = smooth(0.52, 0.7, travelled);
            cube = cube.map((v, n) => lerp(v, open.cube.at[n], into));
            scale = lerp(scale, open.cube.scale, into);
          }
        }
        const home = pointAt(stageCoord(t));
        // it eases from where the path has it to its place at the end of the road
        const settle = smooth(STIR, 3.9, u);
        nudge = cube.map((v, n) => (v + anchor[n] - home[n]) * settle);
        camera.updateMatrixWorld();

        if (rewind > 0) portal = calm ? { x: room.width / 2, y: room.height / 2, scale: 1, opacity: ease(rewind), mask: null } : open;
        const fade = 1 - smooth(0, 0.12, travelled);
        const gone = calm ? 1 - smooth(0, 0.4, rewind) : 1;
        const hinting = since === null && u >= CUE_FROM && u < AUTO;
        const sh = sheetRect(room);
        const free = sh.side === 'left' ? lerp(0, sh.x + sh.w, unfolded) : 0;
        const end = project(camera, [0, ROAD, 0], room);
        sheet.update({
          lang, unfold: unfolded, fade: gone, room, hinting,
          end: end && { x: end[0], y: end[1] },
          card: cardBox(card),
          // the sentence that closes it all has a strip of its own over the far end
          cause: { x: (free + room.width) / 2, width: Math.min(room.width - free - 20, 520),
            opacity: smooth(10.2, 11.2, u) * fade * gone * (sh.side === 'below' ? 1 - smooth(0, 0.3, unfolded) : 1) },
          labels: [...labels(camera, room, { u: u + after, reached, knots, lang, fade: fade * gone, unfolded }), ...passing(room, rewind, calm)],
        });
      } else {
        sheet.hide();
      }

      return {
        open: 0,
        unfold: 0,
        cube: nudge,
        scale,
        card: CARD,
        portal,
        // this scene frames its own closing view
        staged: onStage,
        matter: !onStage,
      };
    },

    sound(graph) { sound.play(graph, now); },

    dispose() {
      art?.dispose();
      sheet?.dispose();
      art = sheet = form = answered = inHand = null;
      built = null;
    },
  };
}
