// Stage 6, the climax. An immense black stone, almost in silence; the packet strikes it;
// it gives way into hundreds of cubes that do not fall: they find their places, link up
// and keep working. Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { clamp, lerp, smooth, monotone } from '../core/math.js';
import {
  CUE_FROM, AUTO, EARLIEST, FIRST, SECOND, BURST, ORDER, SETTLED, BLOCK, GROUND, STRIKE, NODE,
  cubes, throwOf, services, slots, assign, links,
} from './06-monolith.layout.js';
import { grain, facets, fracture } from './06-monolith.maps.js';
import { createArt } from './06-monolith.art.js';
import { createSound } from './06-monolith.sound.js';

const look = { bg: '010103', haze: '05060b', key: 'c4d2ff', rim: '7f96d8', accent: 'ffcf96', density: 0.009 };

const rgb = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));

// The camera of this scene, relative to where the packet rests: [time, eye, aim, fov].
// Before the blow the time is that of the scene; after it, seconds since the strike.
const SHOTS = {
  wide: {
    silence: [[1.6, [-43, -3.4, 40], [-3, 14.5, -20], 40], [8, [-32, -3.8, 29], [-2, 11.5, -19], 40]],
    action: [[0, [10, -1.2, 19], [-1, 4.6, -14], 40], [2.05, [9, -1.6, 15], [-1, 3.6, -14], 40], [3.2, [8, -0.8, 17.5], [-0.5, 4, -14], 42],
      [4.6, [1, 2.5, 46], [-1, 10, -22], 46], [7.4, [-17, 4, 35], [-6, 9.5, -24], 44], [11, [-10, 6, 31], [-7, 9.5, -24], 44], [17, [10, 8, 30], [-6, 9.5, -24], 44]],
  },
  tall: {
    silence: [[1.6, [-32, -3.6, 74], [-7, 21, -19], 50], [8, [-26, -4, 64], [-6.5, 19, -19], 50]],
    action: [[0, [5, -1.5, 25], [0, 4, -14], 50], [2.05, [4.5, -1.8, 21], [0, 3, -14], 50], [3.2, [3.5, -1, 24], [0, 3.6, -14], 52],
      [4.6, [0.5, 6, 62], [0, 16, -24], 55], [7.4, [-10, 7, 56], [-1, 16, -24], 53], [11, [-6, 9, 54], [-1, 16.5, -24], 53], [17, [7, 10, 52], [0, 16.5, -24], 53]],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const RIGS = Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, { silence: curves(v.silence), action: curves(v.action) }]));

// Where the packet goes to strike: [seconds since the strike, offset from its place, easing].
const inOut = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k * k;
const settle = (k) => 1 - Math.pow(1 - k, 3);
const FACE = [STRIKE[0], STRIKE[1], BLOCK.front + 1.25];
const DASH = [
  [0, [0, 0, 0], inOut], [0.45, [-0.6, 0.7, 2.6], inOut], [FIRST, FACE, fall], [1.4, [-0.4, 1.1, -5], settle],
  [1.72, [-0.8, 1.3, 1.6], inOut], [SECOND, FACE, fall], [2.75, [-0.5, 1, -6], settle], [BURST, [-0.5, 1.1, -5.4], inOut], [BURST + 1.3, [0, 0, 0], settle],
];
export function dash(tau) {
  if (tau <= 0 || tau >= DASH[DASH.length - 1][0]) return [0, 0, 0];
  const i = DASH.findIndex((k) => k[0] >= tau);
  const [t0, a] = DASH[i - 1];
  const [t1, b, curve] = DASH[i];
  const k = curve(clamp((tau - t0) / (t1 - t0)));
  return a.map((v, n) => lerp(v, b[n], k));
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
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  let art = null;
  let sound = null;
  let forms = null;
  let gateDocks = [];
  let lastStrike = null;
  let lastU = 0;

  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const look3 = new THREE.Quaternion();

  function buildForms(list, places) {
    const stone = rgb('1c2236'), blue = rgb('1a4cb0');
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
    // leaving: the same matter is inside every node, ready to lift off
    const leaving = makeForm(anchor, 'none', 300 + ctx.index);
    for (const place of places) {
      for (let k = 0; k < 4; k++) {
        leaving.add([place.p[0] + (k & 1 ? 0.14 : -0.14), place.p[1] + (k & 2 ? 0.16 : -0.16), place.p[2]], [NODE * 0.34, NODE * 0.34, NODE * 0.4],
          [blue[0] * 0.3, blue[1] * 0.3, blue[2] * 0.3], 0.5, place.yaw);
      }
    }
    leaving.finish();
    return { in: arriving, out: leaving };
  }

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, u, tau) {
    const { camera, calm } = frame;
    const weight = smooth(0.1, 3.6, u) * (1 - smooth(18, 21.8, u));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    const set = RIGS[tall ? 'tall' : 'wide'];
    const before = set.silence.map((c) => c(u));
    const after = set.action.map((c) => c(calm ? Math.max(tau, 0) * 0.35 + (tau > 0 ? smooth(BURST, BURST + 3, tau) * 6 : 0) : tau));
    const turn = calm ? smooth(BURST - 1, BURST + 2.5, tau) : smooth(-0.05, 1.1, tau);
    const v = before.map((x, n) => lerp(x, after[n], turn));

    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    look3.copy(plain.quaternion).invert().multiply(camera.quaternion);

    eye.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    aim.set(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    rig.position.copy(eye);
    rig.lookAt(aim);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    if (!calm) {
      for (const [at, size] of [[FIRST, 0.006], [SECOND, 0.01], [BURST, 0.012]]) {
        const s = tau - at;
        if (s <= 0 || s > 1) continue;
        const amp = size * Math.exp(-s * 6) * (1 - s);
        rig.rotateX(Math.sin(s * 34) * amp);
        rig.rotateZ(Math.sin(s * 27) * amp * 0.5);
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
      const throws = throwOf(list);
      const groups = services(list.length, portrait);
      const net = links(groups);
      const places = assign(list, slots(groups));
      art = createArt(THREE, { noise: grain(), rock: facets(), crack: fracture(), list, throws, slots: groups, places, links: net, portrait });
      group.add(...art.objects);
      forms = buildForms(list, places);
      gateDocks = groups;
      sound = createSound(gateDocks);
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera } = frame;
      // once the next stage is on screen the decision is no longer given: everything has settled
      const struck = frame.decision ? Math.max(frame.decision.at, EARLIEST) : u >= ctx.dur ? AUTO : null;
      const tau = struck === null ? -1 : u - struck;
      lastStrike = struck;
      lastU = u;
      const tb = tau - BURST;
      const broken = struck !== null && tb >= 0;
      const arriving = u < 1.6;

      direct(frame, u, tau);

      const offset = dash(tau);
      const time = calm ? t * 0.3 : t;
      const home = pointAt(stageCoord(t));
      const U = art.uniforms;
      U.uCubePos.value.set(home[0] - anchor[0] + offset[0], home[1] - anchor[1] + offset[1] + Math.sin(time * 0.8) * 0.08, home[2] - anchor[2] + offset[2]);
      U.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);

      const crack = crackAt(tau, calm);
      U.uTime.value = time;
      U.uGrow.value = crack.grow;
      U.uWidth.value = crack.width;
      U.uHeat.value = crack.heat * (broken ? Math.exp(-tb * 1.4) : 1);
      const ring = tau >= SECOND ? (tau - SECOND) / 0.9 : (tau - FIRST) / 0.9;
      U.uRing.value = ring > 0 && ring < 1 && !calm ? ring : 0;
      U.uBurst.value = broken ? tb : -1;
      U.uArrive.value = u;
      U.uStrike.value = calm ? -1 : tau;
      U.uCalm.value = calm ? 1 : 0;
      U.uBlue.value = broken ? smooth(ORDER, SETTLED, tb) : 0;
      U.uPresence.value = smooth(-2.8, 0.6, u) * (1 - smooth(19, 22.8, u));
      U.uSolid.value = arriving ? smooth(0.2, 1.4, u) : broken ? 1 - smooth(0, 0.35, tb) : 1;
      U.uLeave.value = smooth(ctx.dur - 3.6, ctx.dur - 1.2, u);
      const quality = frame.quality ?? 2;
      U.uMist.value = 1 - (broken ? smooth(0, 2.5, tb) * 0.72 : 0);
      // on the lowest level, only the band that lies on the ground
      art.mist.geometry.instanceCount = quality > 0 ? 3 : 1;
      const height = frame.height ?? 800;
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      U.uScale.value = height / (2 * tan);
      U.uPx.value = (2 * tan) / height;

      art.block.visible = !arriving && !broken;
      // straining against its own weight just before it goes
      const shake = !calm && !broken && tau > SECOND ? Math.pow(clamp((tau - SECOND) / (BURST - SECOND)), 3) * 0.07 : 0;
      art.block.position.set(BLOCK.centre[0] + Math.sin(tau * 71) * shake, BLOCK.centre[1], BLOCK.centre[2] + Math.sin(tau * 53) * shake);
      art.pieces.visible = arriving || broken;
      art.mirror.visible = broken && quality > 0 && U.uLeave.value < 0.6;
      art.mist.visible = U.uPresence.value > 0;
      art.sky.visible = art.ground.visible = art.lamps.visible = U.uPresence.value > 0;
      art.dust.visible = tau > 0 && !calm && u < ctx.dur;
      art.dust.geometry.setDrawRange(0, quality > 0 ? Infinity : 700);
      art.lines.visible = broken && tb > ORDER;
      art.heart.visible = broken && tb < 4;

      return { open: 0, cube: offset, matter: frame.mix > 0 };
    },

    sound(graph) { sound?.play(graph, lastU, lastStrike); },

    dispose() {
      art?.dispose();
      art = forms = sound = null;
      gateDocks = [];
    },
  };
}
