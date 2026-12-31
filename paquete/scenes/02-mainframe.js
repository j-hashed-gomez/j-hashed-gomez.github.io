// Stage 2, 2006: the night shift in a machine room. A nave of tape drives; your request runs
// under a head that writes it in EBCDIC, byte by byte; then it takes its place in the batch
// queue with the priority you give it, and waits its turn while the other reels run.
// Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt } from '../core/path.js';
import { lerp, smooth, monotone } from '../core/math.js';
import { CHOICE_FROM, AUTO, FLOOR, DRIVE, drives, banks, startOf } from './02-mainframe.plan.js';
import { createArt, PORTRAIT_LIFT } from './02-mainframe.art.js';
import { createConsole } from './02-mainframe.console.js';
import { createSound } from './02-mainframe.sound.js';

const look = { bg: '000101', haze: '021009', key: 'a8ffc0', rim: '39ff7a', accent: '39ff7a', density: 0.03 };

// The camera, relative to where the packet rests: [seconds, eye, aim, fov].
const RIGS = {
  wide: {
    // first low and looking up at what towers over you, then down to the terminal
    hall: [[-3.6, [-0.6, -2.8, 13], [-2.4, 3.2, -8], 46], [0, [-0.8, -2.85, 12.4], [-2.3, 5.0, -6], 48], [2.6, [-1.2, -2.4, 11.5], [-2.2, 2.8, -5], 45],
      [5.6, [-1.65, 0.05, 10.9], [-2.05, -1.2, -1], 42], [14, [-1.3, 0.25, 10.5], [-1.9, -1.2, -1], 42]],
    run: [[-2.3, 2.9, 11.2], [-1.6, 3.3, -22], 48],
  },
  // a wide screen with little height (a phone on its side): closer on the terminal, so that
  // its choices stay clear of the hint underneath
  short: {
    hall: [[-3.6, [-0.6, -2.6, 13], [-2.4, 2.2, -8], 46], [0, [-0.8, -2.45, 12], [-2.3, 1.75, -6], 45], [3.4, [-1.6, -1.6, 10.4], [-2.3, -0.4, -2], 43],
      [5.4, [-2.2, -1.3, 8.9], [-2.05, -3.2, 0], 43], [14, [-2.15, -1.25, 8.8], [-2.05, -3.2, 0], 43]],
    run: [[-2.3, 2.9, 11.2], [-1.6, 3.3, -22], 48],
  },
  tall: {
    hall: [[-3.6, [0, -2.4, 17], [0, 0.6, -5], 54], [0, [0, -2.1, 15.5], [0, 0.2, -4], 53], [3.4, [0, -1, 14], [0, -0.9, -1], 52],
      [5.6, [0, 0.4, 14.2], [0, -1.75, 0], 52], [14, [0, 0.5, 14], [0, -1.75, 0], 52]],
    run: [[0, 5.3, 14.5], [0, 3.0, -22], 60],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const HALL = { wide: curves(RIGS.wide.hall), short: curves(RIGS.short.hall), tall: curves(RIGS.tall.hall) };

// The doors and side panels of the machines as envelope-sized tiles. Arriving, the last
// world settles into them just inside the cabinets, which close over them as they come up,
// so nothing has to be switched off. Leaving, they lie on the faces and come off the hinges.
function panels(anchor, seed, portrait, proud) {
  const form = makeForm(anchor, 'none', seed);
  const r = form.rand;
  const flat = Math.SQRT1_2;
  const face = (m, width, height, turn, out, side, cols, rows) => {
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
    const w = width / cols, h = height / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const across = -width / 2 + (i + 0.5) * w;
        // on the front, or on the flank that looks at the aisle
        const lx = side ? side * out : across, lz = side ? across : out;
        // a flat tile stood up (a quarter turn about x), then turned to its face
        const yaw = (m.yaw + turn) / 2;
        const q = [Math.cos(yaw) * flat, Math.sin(yaw) * flat, -Math.sin(yaw) * flat, Math.cos(yaw) * flat];
        const angle = 2 * Math.acos(q[3]), k = Math.sin(angle / 2) || 1;
        const shade = 0.8 + r() * 0.4;
        form.add([m.x + c * lx + s * lz, FLOOR + (j + 0.5) * h, m.z - s * lx + c * lz], [w - 0.025, 0.035, h - 0.025],
          [0.012 * shade, 0.033 * shade, 0.024 * shade], 0.02, [q[0] / k, q[1] / k, q[2] / k, angle]);
      }
    }
  };
  const list = drives(portrait);
  for (const d of list) face(d, DRIVE.w - (proud < 0 ? 0.3 : 0), DRIVE.h - 0.3, 0, DRIVE.d / 2 + proud, 0, 4, 15);
  for (const d of list.slice(0, 14)) {
    const side = d.x < 0 ? 1 : -1;
    face(d, DRIVE.d - (proud < 0 ? 0.4 : 0), DRIVE.h - 0.3, side * Math.PI / 2, DRIVE.w / 2 + proud, side, 2, 15);
  }
  for (const b of banks(portrait)) face(b, b.w - (proud < 0 ? 0.4 : 0), b.h - 0.3, 0, b.d / 2 + proud, 0, 4, 18);
  return form.finish();
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const short = !portrait && typeof innerHeight === 'number' && innerHeight <= 500;
  let art = null;
  let screen = null;
  let sound = null;
  let forms = null;
  let graph = null;
  let state = { u: 0, choice: null, at: 0, mix: 0 };

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, u, start) {
    const { camera, calm } = frame;
    const weight = smooth(-0.7, 2.0, u) * (1 - smooth(13.5, 16.8, u));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    const kind = tall ? 'tall' : short ? 'short' : 'wide';
    const v = HALL[kind].map((c) => c(calm ? 6 : u));
    // your job starts: up and back, to see the whole nave answer (unhurried when calm)
    if (start !== null) {
      const k = smooth(start - 0.1, start + (calm ? 4.0 : 2.0), u);
      const [eye, aim, fov] = RIGS[kind].run;
      const to = [...eye, ...aim, fov];
      for (let i = 0; i < 7; i++) v[i] = lerp(v[i], to[i], k);
      // then a slow walk in towards the wall
      const walk = calm ? 0 : smooth(start + 1.4, start + 9, u) * k;
      v[0] += walk * 0.9;
      v[1] += walk * 0.5;
      v[2] -= walk * 2.6;
    }
    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    rig.position.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    rig.up.set(0, 1, 0);
    rig.lookAt(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 1,
    // strict: a click before the console has asked does not choose for you
    cue: { id: 'prio', hint: 'priority', from: CHOICE_FROM, auto: AUTO, value: 2, quiet: true, strict: true },

    async load() {
      art = createArt(THREE, { portrait });
      screen = createConsole(THREE, { portrait, desk: art.console, onDesk: art.onDesk, list: art.list, head: art.head, group, pick: (value) => ctx.act?.(value) });
      sound = createSound();
      group.add(...art.objects, ...screen.objects);
      // the same seed, so the same tile is the same instance in both
      forms = { in: panels(anchor, 100 + ctx.index, portrait, -0.22), out: panels(anchor, 100 + ctx.index, portrait, 0.03) };
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { u, calm, camera, lang } = frame;
      const mix = u > 1.6 ? frame.mix : 0; // only the way out takes the machines apart
      // once the next stage is on screen the decision is no longer given: any will do by then
      const d = frame.decision ?? (u >= ctx.dur ? { value: 2, at: AUTO } : null);
      const choice = d ? (d.value === 1 || d.value === 3 ? d.value : 2) : null;
      const at = d ? Math.max(d.at, CHOICE_FROM) : 0;
      const start = choice === null ? null : startOf(choice, at);
      state = { u, choice, at, mix };

      direct(frame, u, start);

      const U = art.shared;
      U.uTime.value = calm ? frame.t * 0.3 : frame.t;
      U.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);
      const power = smooth(0.7, 1.9, u);
      U.uDeskGlow.value = 0.4 * power;
      const desk = art.onDesk(0, 0, 0.9);
      U.uDesk.value.set(desk[0], desk[1], desk[2]);
      const wave = !calm && start !== null && u >= start ? u - start : -1;

      // on a tall screen the cube steps up, out of the tape's way, until your job takes over
      const busyDesk = smooth(0.4, 2.0, u) * (1 - (start === null ? 0 : smooth(start, start + 1.6, u))) * (1 - smooth(11.6, 13.2, u));
      const lift = portrait ? PORTRAIT_LIFT * busyDesk : short ? -1.7 * smooth(3.4, 5.4, u) * busyDesk : 0;
      U.uCube.value.set(0, lift, 0);

      art.update({ u, choice, at, quality: frame.quality ?? 2, calm, mix, wave, fade: smooth(-2.4, 0.8, u) });
      screen.update({ u, choice, at, lang, power, mix, calm });
      return { open: 0, cube: [0, lift, 0], matter: frame.mix > 0 };
    },

    sound(next) {
      graph = next;
      sound?.play(next, state.u, state.choice, state.at, state.mix);
    },

    action() { sound?.key(graph); },

    dispose() {
      art?.dispose();
      screen?.dispose();
      sound?.dispose();
      art = screen = sound = forms = graph = null;
    },
  };
}
