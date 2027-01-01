// Stage 6, the climax. An immense black stone, almost in silence; the packet strikes it;
// it gives way into hundreds of cubes that do not fall: they find their places, link up
// and keep working. Everything drawn here is a function of the frame.
import { keepIn } from './05-atos.plan.js';
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord, ANCHORS } from '../core/path.js';
import { clamp, lerp, smooth, monotone } from '../core/math.js';
import {
  CUE_FROM, AUTO, EARLIEST, FIRST, SECOND, BURST, ORDER, SETTLED, BLOCK, GROUND, STRIKE, LEAVE, CARRY, SWAP, BUILT, PEEL, BEAT,
  cubes, throwOf, services, slots, assign, links, kinds, victim, named, dieAt, namesAt,
} from './06-monolith.layout.js';
import { WORLDS } from './worlds.js';
import { grain, facets, fracture } from './06-monolith.maps.js';
import { createArt } from './06-monolith.art.js';
import { createSound } from './06-monolith.sound.js';

// when the columns strike the ground, seconds into the stage
const LAND = 0.62;

const look = { bg: '010103', haze: '05060b', key: 'c4d2ff', rim: '7f96d8', accent: 'ffcf96', density: 0.009 };

const rgb = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));

// The camera of this scene, relative to where the packet rests: [time, eye, aim, fov].
// Before the blow the time is that of the scene; after it, seconds since the strike.
const SHOTS = {
  wide: {
    silence: [[1.6, [-30, -1.2, 31], [-2, 5.5, -14], 49], [8, [-23, -2, 24], [0, 5.2, -13], 49]],
    action: [[0, [8, -0.6, 7], [-1, 3.2, -14], 42], [2.05, [8, -0.9, 8], [-1, 2.6, -14], 42], [3.2, [9, -1.2, 16.5], [-0.8, 3.8, -14], 44],
      // back, and then slowly round the system
      [4.6, [5, 3, 39], [-1, 10, -22], 46], [7.6, [19, 5, 27], [-2, 10, -22], 45], [11, [4, 7, 33], [-2, 10.5, -22], 45],
      [14.5, [-16, 8, 28], [-1, 10.5, -22], 45], [18, [-21, 9, 24], [0, 11, -22], 45]],
    calm: [[0, [-13, -2, 26], [-4, 11, -16], 46], [1, [-6, 5, 44], [-2, 10.5, -22], 46]],
  },
  tall: {
    silence: [[1.6, [-30, -2.6, 55], [-6, 12, -16], 57], [8, [-24, -2.8, 48], [-5, 10.5, -16], 57]],
    action: [[0, [4.5, -0.8, 13], [-0.3, 3.2, -14], 52], [2.05, [4, -1.2, 10], [-0.3, 2.6, -14], 52], [3.2, [4, -1.2, 23], [0, 3.6, -14], 54],
      [4.6, [3, 14, 62], [0, 15, -24], 55], [7.6, [9, 21, 56], [0, 14, -24], 53], [11, [3, 23, 57], [0, 14.5, -24], 53],
      [14.5, [-8, 22, 55], [0, 14.5, -24], 53], [18, [-11, 22, 53], [0, 14.5, -24], 53]],
    calm: [[0, [-10, -2, 44], [-2, 16, -18], 54], [1, [-4, 6, 61], [0, 16, -24], 54]],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const RIGS = Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, { silence: curves(v.silence), action: curves(v.action), calm: curves(v.calm) }]));

// Where the packet goes to strike: [seconds since the strike, offset from its place, easing].
const inOut = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k * k;
const settle = (k) => 1 - Math.pow(1 - k, 3);
const FACE = [STRIKE[0], STRIKE[1], BLOCK.front + 1.25];
const DASH = [
  [0, [0, 0, 0], inOut], [0.45, [-0.6, 0.7, 2.6], inOut], [FIRST, FACE, fall], [1.4, [-0.4, 1.1, -5], settle],
  [1.72, [-0.3, 1.0, -3.5], inOut], [SECOND, FACE, fall], [2.75, [-0.5, 1, -6], settle], [BURST, [-0.5, 1.1, -5.4], inOut], [BURST + 1.3, [0, 0, 0], settle],
];
export function dash(tau) {
  if (tau <= 0 || tau >= DASH[DASH.length - 1][0]) return [0, 0, 0];
  const i = DASH.findIndex((k) => k[0] >= tau);
  const [t0, a] = DASH[i - 1];
  const [t1, b, curve] = DASH[i];
  const k = curve(clamp((tau - t0) / (t1 - t0)));
  return a.map((v, n) => lerp(v, b[n], k));
}

// A blow is felt as a stop: the picture holds for three frames where it lands, then catches up.
const HOLD = 0.1, CATCH = 0.5;
export function impact(tau) {
  for (const at of [FIRST, SECOND]) {
    const s = tau - at;
    if (s > 0 && s < CATCH) return at + 0.004 + Math.max(0, s - HOLD) * ((CATCH - 0.004) / (CATCH - HOLD));
  }
  return tau;
}

// The packet flattens against the stone and springs back.
export function squash(tau) {
  let k = 0;
  for (const [at, size] of [[FIRST, 0.24], [SECOND, 0.36]]) {
    const s = tau - at;
    if (s > 0 && s < 0.8) k += size * Math.cos(s * 24) * Math.exp(-s * 7) * (1 - s / 0.8);
  }
  return [1 + k, 1 - k * 0.85];
}

// The fracture: how far the light has run, how wide it is and how hot.
export function crackAt(tau, calm) {
  const grow = settle(clamp((tau - FIRST) / 0.7)) * 0.2 + clamp((tau - FIRST - 0.7) / 0.6) * 0.04
    + settle(clamp((tau - SECOND) / 0.45)) * 0.36 + Math.pow(clamp((tau - SECOND - 0.35) / (BURST - SECOND - 0.35)), 1.6) * 0.46;
  const width = tau < FIRST ? 0 : 0.028 + smooth(SECOND, SECOND + 0.3, tau) * 0.035 + Math.pow(clamp((tau - SECOND) / (BURST - SECOND)), 2) * 0.11;
  const blow = (at) => (tau < at ? 0 : Math.exp(-(tau - at) * 4));
  const breath = calm ? 0 : 0.09 * Math.sin((tau - FIRST) * 7) * smooth(1, 1.4, tau);
  const heat = tau < FIRST ? 0 : 0.7 + blow(FIRST) * 0.45 + smooth(SECOND, BURST, tau) * 0.6 + blow(SECOND) * 0.25 + breath;
  return { grow, width, heat };
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  let art = null;
  let sound = null;
  let forms = null;
  let gateDocks = [];
  let lastStrike = null;
  let lastU = 0;

  const eye = new THREE.Vector3();
  const scratch = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const look3 = new THREE.Quaternion();

  function buildForms() {
    const stone = rgb('1c2236');
    // arriving: the stones close into the block and end just inside its faces
    // the engine lights stone by its 'crack' motion: the same light on the way in
    const arriving = makeForm(anchor, 'crack', 100 + ctx.index);
    const r = arriving.rand;
    const tile = (fixed, at, uFrom, uTo, vFrom, vTo, nu, nv) => {
      const du = (uTo - uFrom) / nu, dv = (vTo - vFrom) / nv;
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const p = [0, 0, 0], s = [0, 0, 0];
          const [a, b] = fixed === 2 ? [0, 1] : [2, 1];
          p[fixed] = at; s[fixed] = 0.6;
          p[a] = uFrom + (i + 0.5) * du; s[a] = du - 0.04;
          p[b] = vFrom + (j + 0.5) * dv; s[b] = dv - 0.04;
          const k = 0.7 + r() * 0.6;
          // broken stone, not tiles: each one off its line, its own size and turn
          p[a] += (r() - 0.5) * du * 0.9;
          p[b] += (r() - 0.5) * dv * 0.9;
          p[fixed] -= r() * 1.4 * (fixed === 2 ? 1 : Math.sign(at));
          const size = 0.5 + r() * r() * 1.3;
          arriving.add(p, [s[0] * size, s[1] * size, s[2] * size], [stone[0] * k, stone[1] * k, stone[2] * k], 0, [r() - 0.5, r() - 0.5, 0.7, r() * 0.9]);
        }
      }
    };
    const { w, h, d, front } = BLOCK;
    const top = GROUND + h;
    tile(2, front - 2.2, -w / 2 + 1.5, w / 2 - 1.5, GROUND, top - 1.5, 30, 42);
    for (const side of [-1, 1]) tile(0, side * (w / 2 - 2.2), front - d + 1.5, front - 2.5, GROUND, top - 1.5, 15, 42);
    arriving.finish();
    // leaving: the next world's own matter, exactly as it will build it, so that once the
    // cubes have laid themselves down in its layers nothing moves when it takes over
    const world = WORLDS.layers;
    const leaving = makeForm(ANCHORS[ctx.index + 1], world.motion, 100 + ctx.index + 1);
    world.build(leaving, ctx);
    leaving.finish();
    return { in: arriving, out: leaving };
  }

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, u, tau, real) {
    const { camera, calm } = frame;
    const weight = smooth(-1.4, 1.5, u) * (1 - smooth(21.2, 23.5, u));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    const set = RIGS[tall ? 'tall' : 'wide'];
    const before = set.silence.map((c) => c(u));
    // for less movement: one slow travel from near the stone to the system, and stay
    const after = calm ? set.calm.map((c) => c(smooth(BURST - 1, BURST + 3, tau))) : set.action.map((c) => c(tau));
    const turn = calm ? smooth(0, 2.5, tau) : smooth(-0.05, 1.1, tau);
    const v = before.map((x, n) => lerp(x, after[n], turn));
    // while it simply runs, it comes up close: the machines, not a map of them
    // (never before the system is running; with less movement the camera stays where it is)
    const near = Math.max(14, u - tau + BURST + BEAT);
    const pull = calm ? 0 : smooth(near, near + 2.4, u) * (1 - smooth(16.8, 18.8, u));
    if (pull > 0) (tall ? [1, 9, 40, 0, 9, -22, 48] : [6, 4.5, 21, 0, 7, -22, 46]).forEach((x, n) => { v[n] = lerp(v[n], x, pull); });
    // leaving: it stays with the packet, far enough back to see services and layers at once
    const depart = smooth(LEAVE - 0.3, LEAVE + 1.9, u);
    if (depart > 0) {
      const home = pointAt(stageCoord(frame.t)).map((x, n) => x - anchor[n]);
      const close = smooth(20.5, 21.4, u);
      // square on to the ranks, then up and over the frames they close into
      const from = tall ? [lerp(2, 4, close), lerp(5, 13, close), lerp(52, 27, close)] : [lerp(2, 8, close), lerp(3, 11, close), lerp(43, 21, close)];
      const to = [...home.map((x, n) => x + from[n]), home[0], home[1] + lerp(1.4, 0.5, close), home[2] - 1, tall ? 54 : 45];
      to.forEach((x, n) => { v[n] = lerp(v[n], x, depart); });
    }

    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    look3.copy(plain.quaternion).invert().multiply(camera.quaternion);

    eye.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    aim.set(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    // while the card is up on a wide screen, the system sits above and to the right of it
    const card = tall ? 0 : smooth(13, 14.8, u) * (1 - smooth(18.8, 19.8, u)) * smooth(BURST + 1, BURST + 3, tau);
    eye.sub(aim).multiplyScalar(1 + 0.3 * card * (1 - pull)).add(aim);
    // the finished stack is not left standing still: the view walks a little round it
    const walk = calm ? 0 : smooth(21.2, 22.1, u) * (1 - smooth(22.5, 23.4, u));
    if (walk > 0) eye.sub(aim).applyAxisAngle(camera.up, 0.42 * walk).add(aim);
    rig.position.copy(eye);
    rig.lookAt(aim);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    rig.rotateY(Math.atan(0.22 * card * tan * camera.aspect));
    rig.rotateX(-Math.atan(0.25 * card * tan));
    if (!calm) {
      // the stone comes down: one blow, felt once
      const s = u - LAND;
      if (s > 0 && s < 0.8) {
        const k = Math.exp(-s * 6) * (1 - s / 0.8) * smooth(0, 0.03, s);
        rig.rotateX(0.04 * k * Math.cos(s * 15));
        rig.rotateZ(0.012 * k * Math.cos(s * 12));
        rig.translateY(-0.9 * k * Math.cos(s * 15));
      }
      // each blow throws the camera back and rattles it, hardest at the moment of contact
      for (const [at, size, back] of [[FIRST, 0.022, 1.1], [SECOND, 0.036, 2], [BURST, 0.02, 1.2]]) {
        const s = real - at;
        if (s < 0 || s > 0.9) continue;
        const k = Math.exp(-s * 6.5) * (1 - s / 0.9) * smooth(0, 0.02, s);
        const wave = Math.cos(Math.max(0, s - HOLD) * 34);
        rig.rotateX(size * k * wave);
        rig.rotateZ(size * k * wave * 0.6);
        rig.translateZ(back * k);
      }
    }

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(look3);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 2,
    cue: { id: 'strike', hint: 'strike', from: CUE_FROM, auto: AUTO, quiet: true },

    async load() {
      const list = cubes();
      // laid out for the shape of the screen: a turned one gets a new scene from the engine
      const groups = services(list.length, typeof innerWidth === 'number' && innerHeight > innerWidth);
      const net = links(groups);
      kinds(groups);
      const portrait = groups.every((g) => g.col < 5);
      const dead = victim(groups, portrait);
      const tags = named(groups, net.hubs, dead, portrait);
      const places = assign(list, slots(groups));
      art = createArt(THREE, { noise: grain(), rock: facets(), crack: fracture(24, list), list, throws: throwOf(list), groups, places, net, dead, tags });
      group.add(...art.objects);
      forms = buildForms();
      gateDocks = groups;
      sound = createSound(gateDocks);
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera } = frame;
      // once the next stage is on screen the decision is no longer given: everything has settled
      const struck = frame.decision ? Math.max(frame.decision.at, EARLIEST) : u >= ctx.dur ? AUTO : null;
      const real = struck === null ? -1 : u - struck;
      // the stone, the packet and the camera stop for an instant at each blow
      const tau = struck === null ? -1 : calm ? real : impact(real);
      lastStrike = struck;
      lastU = u;
      const tb = tau - BURST;
      const broken = struck !== null && tb >= 0;
      const arriving = u < 1.6;

      direct(frame, u, tau, real);

      // the packet goes and strikes; with less movement it only leans in, once
      let offset = calm ? FACE.map((v) => v * 0.3 * smooth(0, FIRST, tau) * (1 - smooth(BURST, BURST + 2, tau))) : dash(tau);
      // asked before the stone is whole, it answers at once: it draws back and waits, taut
      const early = frame.decision && frame.decision.at < EARLIEST ? frame.decision.at : null;
      if (early !== null && tau < 0.45) {
        const ready = smooth(early, early + 0.3, u) * (calm ? 0.3 : 1);
        const windup = [-0.6, 0.7, 2.6];
        offset = offset.map((v, n) => lerp(v, windup[n], ready * (1 - smooth(0, 0.45, tau))));
        if (!calm) offset[0] += Math.sin(u * 47) * 0.05 * ready * (1 - smooth(0, 0.3, tau));
      }
      const time = calm ? t * 0.3 : tau > FIRST ? t - (real - tau) : t;
      const home = pointAt(stageCoord(t));
      const U = art.uniforms;
      U.uCubePos.value.set(home[0] - anchor[0] + offset[0], home[1] - anchor[1] + offset[1] + Math.sin(time * 0.8) * 0.08, home[2] - anchor[2] + offset[2]);
      U.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);

      const crack = crackAt(tau, calm);
      // asked early, the stone answers with a hairline of light where it will be hit
      const heard = early !== null && tau < FIRST ? smooth(early, early + 0.35, u) : 0;
      if (heard > 0) Object.assign(crack, { grow: 0.085 * heard, width: 0.07, heat: heard * 1.1 });
      U.uTime.value = time;
      U.uGrow.value = crack.grow;
      U.uWidth.value = crack.width;
      U.uHeat.value = crack.heat * (broken ? Math.exp(-tb * 1.4) : 1);
      U.uBurst.value = broken ? tb : -1;
      // the windows come on floor by floor as it stands, and each blow puts out more
      U.uRise.value = smooth(0.7, 3.2, u);
      U.uPower.value = struck === null || tau < FIRST ? -10 : 15 * smooth(FIRST, FIRST + 0.25, tau) + 60 * smooth(SECOND, SECOND + 0.7, tau);
      U.uArrive.value = u;
      U.uDie.value = struck === null ? -9 : u - dieAt(struck);
      U.uNames.value = struck === null ? 0 : smooth(namesAt(struck), namesAt(struck) + 0.8, u);
      // the light on the arrises answers the blow, once
      U.uRimK.value = smooth(-1.2, 0.2, u) * (1 - smooth(2.4, 3.1, u)) * (1 + (calm ? 0 : 0.35 * smooth(LAND - 0.2, LAND + 0.25, u) * Math.exp(-Math.max(0, u - LAND - 0.25) * 2.5)));
      U.uStrike.value = calm ? -1 : tau;
      U.uDent.value = struck === null ? -9 : tau;
      U.uLive.value = calm ? 0 : 1;
      U.uCalm.value = calm ? 1 : 0;
      U.uBright.value = camera.aspect < 1 ? 0.6 : 1;
      U.uBlue.value = broken ? smooth(ORDER, SETTLED, tb) : 0;
      U.uSolid.value = arriving ? smooth(0.2, 1.4, u) : broken ? 1 - smooth(0, 0.35, tb) : 1;
      // the frames of the next world form round the packet and are set down where it keeps them
      U.uDepart.value = u;
      U.uSpin.value = (calm ? t * 0.3 : t) * 0.035;
      const set_ = smooth(CARRY[0], CARRY[1], u);
      U.uCarry.value.set(...home.map((x, n) => (x - ANCHORS[ctx.index + 1][n]) * (1 - set_)));
      U.uGone.value = smooth(SWAP, SWAP + 0.4, u);
      U.uFloor.value = 1 - smooth(LEAVE + 0.6, LEAVE + 2.6, u);
      U.uPresence.value = smooth(-2.8, 0.6, u) * (1 - smooth(21.4, 23.4, u));
      const quality = frame.quality ?? 2;
      U.uMist.value = 1 - (broken ? smooth(0, 2.5, tb) * 0.72 : 0);
      // on the lowest level, only the band that lies on the ground
      art.mist.geometry.instanceCount = quality > 0 ? 5 : 1;
      const height = frame.height ?? 800;
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      U.uScale.value = height / (2 * tan);
      U.uPx.value = (2 * tan) / height;

      art.block.visible = !arriving && !broken;
      // straining against its own weight just before it goes
      const shake = !calm && !broken && tau > SECOND ? Math.pow(clamp((tau - SECOND) / (BURST - SECOND)), 3) * 0.07 : 0;
      art.block.position.set(BLOCK.centre[0] + Math.sin(tau * 71) * shake, BLOCK.centre[1], BLOCK.centre[2] + Math.sin(tau * 53) * shake);
      // once the frames are built, stage 7 may draw them itself, closed up solid
      art.pieces.visible = (arriving || broken) && U.uGone.value < 1 && !(frame.covered && u >= BUILT + 0.07);
      art.mirror.visible = broken && quality > 0 && u < LEAVE;
      art.trails.visible = broken && quality > 0 && tb > ORDER && tb < SETTLED + 1.1;
      art.mist.visible = U.uPresence.value > 0;
      art.sky.visible = art.ground.visible = art.lamps.visible = U.uPresence.value > 0;
      art.dust.visible = tau > 0 && !calm && u < ctx.dur;
      art.dust.geometry.setDrawRange(0, quality > 0 ? Infinity : 700);
      art.shards.visible = !calm && tau > FIRST && tau < SECOND + 3.2;
      art.puffs.visible = !calm && (u < 4 || (tau > FIRST && tau < SECOND + 3.2));
      art.lines.visible = broken && tb > ORDER && u < LEAVE + 1.4;
      art.lands.visible = broken && tb > ORDER && u < LEAVE;
      art.pads.visible = broken && tb > ORDER && u < LEAVE + 1.4;
      art.ruin.visible = broken && U.uFloor.value > 0;
      art.labels.visible = broken && tb > BEAT && u < BUILT;
      art.heart.visible = broken && tb < 4;
      art.asks.visible = broken && tb > SETTLED + 0.4 && u < LEAVE;
      if (art.asks.visible) art.ask(tb, calm ? 0.5 : 1);
      else U.uHit.value.forEach((v) => v.set(-9, 0));

      // however the camera is shaken or the screen is shaped, the packet stays in the frame
      if (struck !== null && tau > 0 && tau < BURST + 1.3) {
        camera.updateMatrixWorld();
        scratch.set(...home.map((v, n) => v + offset[n])).project(camera);
        const side = camera.aspect < 1 ? 0.34 : 0.62;
        const x = clamp(scratch.x, -side, side), y = clamp(scratch.y, -0.6, 0.66);
        if (x !== scratch.x || y !== scratch.y) {
          const k = smooth(0, 0.3, tau) * (1 - smooth(BURST + 0.8, BURST + 1.3, tau));
          scratch.set(x, y, scratch.z).unproject(camera);
          offset = offset.map((v, n) => lerp(v, scratch.getComponent(n) - home[n], k));
          U.uCubePos.value.set(home[0] - anchor[0] + offset[0], home[1] - anchor[1] + offset[1], home[2] - anchor[2] + offset[2]);
        }
      }
      // the next world's matter is shown only once the cubes lie exactly where it is
      // arriving on a narrow screen, the packet is kept in the frame until the camera settles
      if (u < 4) {
        camera.updateMatrixWorld();
        const back = keepIn(home.map((v, n) => v + offset[n]), camera, scratch);
        const k = 1 - smooth(2.2, 3.8, u);
        if (back) offset = offset.map((v, n) => v + back[n] * k);
      }
      // the job card: up once the system has stopped moving into place (its coming slides the
      // whole picture), read for four seconds, gone as the ranks close
      return { card: [13.9, 19.4], open: 0, cube: offset, squash: calm ? null : squash(tau), matter: frame.mix > 0 && (u < 0.6 || u > SWAP) };
    },

    sound(graph) { sound?.play(graph, lastU, lastStrike); },

    dispose() {
      art?.dispose();
      art = forms = sound = null;
      gateDocks = [];
    },
  };
}
