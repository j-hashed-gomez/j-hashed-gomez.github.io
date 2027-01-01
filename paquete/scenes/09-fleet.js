// Stage 9, 2025: one becomes many. The cube conducts fifteen copies of itself, each its own
// connection, into the hollows of five destinations that stand at the ends of the lanes it
// received. Shared out, they are all served on one beat; all sent to one, they queue before
// it while the others wait, and are shared out again. Then the copies come back into one and
// the five lanes braid into the line of the arrival. Everything is a function of the frame.
import { createMatter } from '../core/matter.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { locate } from '../core/timeline.js';
import { clamp, lerp, smooth, ease, monotone } from '../core/math.js';
import { CUE_FROM, AUTO, EVEN, DEPART, PERIOD, COPIES, plan as planFor, story, pose, clients, heroAt, assign } from './09-fleet.layout.js';
import { createArt } from './09-fleet.art.js';
import { createBraid, worldForm, TAKE, ARRIVED } from './09-fleet.braid.js';
import { createPanel } from './09-fleet.panel.js';
import { createSound } from './09-fleet.sound.js';
import { packetNow, face } from './09-fleet.wire.js';
import { LOOKS } from './worlds.js';

const look = { bg: '020208', haze: '120a2a', key: 'd8d0ff', rim: '9a7bff', accent: '34f0c8', density: 0.022 };

// ---------- the camera: [seconds, azimuth, height, distance, aim x y z, fov] ----------
const RIGS = {
  wide: [
    [1.6, -0.3, 0.46, 18.5, 0, -1.2, -2, 40], [2.9, -0.2, 0.29, 15, 0, -1.35, -0.6, 40], [3.9, 0.02, 0.29, 18.5, 0, -1.72, -2.1, 40],
    [7.4, 0.02, 0.29, 18.5, 0, -1.72, -2.1, 40], [11.4, 0.02, 0.29, 18.5, 0, -1.72, -2.1, 40],
  ],
  tall: [
    [1.6, -0.16, 0.54, 29, 0, -0.9, 0, 54], [2.9, -0.1, 0.46, 23.5, 0, -1.2, 1.6, 54], [3.9, 0.02, 0.48, 26, 0, -1.3, 0.9, 54],
    [7.4, 0.02, 0.48, 26, 0, -1.3, 0.9, 54], [11.4, 0.02, 0.48, 26, 0, -1.3, 0.9, 54],
  ],
};
const curves = (keys) => [1, 2, 3, 4, 5, 6, 7].map((c) => monotone(keys.map((k) => [k[0], k[c]])));
const CURVES = { wide: curves(RIGS.wide), tall: curves(RIGS.tall) };

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const plan = planFor(portrait);
  let forms = null;
  let art = null;
  let lanes = null; // { matter, braid }
  let panel = null;
  let sound = null;
  let state = { u: 0, decision: null, story: story(null), choices: {} };

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // The engine's own path on the way in and out, this scene's in between.
  function direct(frame, u, s) {
    const { camera, calm } = frame;
    const weight = smooth(1.3, 3.0, u) * (1 - ease(clamp((u - DEPART - 1.1) / 2.4)));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    const set = CURVES[tall ? 'tall' : 'wide'];
    const v = set.map((c) => c(calm ? 7.4 : Math.min(u, DEPART)));
    // a squarer screen stands back so that the five still fit
    // (a sideways phone is short: it stands back too, for the words take a bigger share)
    const short = typeof innerHeight === 'number' ? clamp((560 - innerHeight) / 170) : 0;
    const back = tall ? 1 + clamp(0.5 - camera.aspect) * 1.1 : 1 + clamp(1.7 - camera.aspect) * 0.5 + short * 0.34;
    let [az, el, dist] = v;
    dist *= back;
    const aim = [v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]];
    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    rig.position.set(aim[0] + Math.sin(az) * Math.cos(el) * dist, aim[1] + Math.sin(el) * dist, aim[2] + Math.cos(az) * Math.cos(el) * dist);
    rig.up.set(0, 1, 0);
    rig.lookAt(...aim);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    if (!calm) {
      // one dip as they all arrive, never a rattle
      const q = (u - s.land) / 0.55;
      if (q > 0 && q < 1) rig.rotateX(-0.012 * Math.sin(Math.PI * Math.sqrt(q)) * (1 - q));
    }
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  // The lanes: the very boxes received, then the braid.
  function runLanes(frame, u, head) {
    const on = u >= TAKE && u < ARRIVED;
    lanes.matter.mesh.visible = on;
    if (!on) return;
    const time = frame.calm ? frame.t * 0.3 : frame.t;
    // quiet under the ensemble, bright again as they become the way on
    const dim = 1 - 0.78 * smooth(1.65, 2.5, u) * (1 - smooth(DEPART + 0.9, DEPART + 1.7, u));
    const form = lanes.braid.update({ u, time, head, dim, calm: frame.calm });
    const m = lanes.matter;
    m.set(0, { ...form });
    const at = locate(frame.t);
    const a = LOOKS[8], b = at.to === 9 ? LOOKS[9] : LOOKS[8];
    const k = at.to === 9 ? ease(at.mix) : 0;
    const blend = (x, y, into) => into.set(`#${x}`).lerp(new THREE.Color(`#${y}`), k);
    const U = m.uniforms;
    U.uTime.value = time;
    U.uCalm.value = frame.calm ? 1 : 0;
    U.uResY.value = frame.height ?? 800;
    U.uDensity.value = lerp(a.density, b.density, k);
    U.uCube.value.set(anchor[0] + head[0], anchor[1] + head[1], anchor[2] + head[2]);
    blend(a.key, b.key, U.uKey.value);
    blend(a.rim, b.rim, U.uRim.value);
    blend(a.haze, b.haze, U.uFog.value).multiplyScalar(0.55);
    m.limit([0.55, 0.8, 1][frame.quality ?? 2]);
  }

  return {
    look,
    style: 2,
    // strict: nothing counts before there is something to share out
    cue: { id: 'share', hint: 'share', from: CUE_FROM, auto: AUTO, value: EVEN, quiet: true, strict: true, still: true },

    async load() {
      const received = worldForm('fleet', ctx.index);
      // what it is handed over as: the next world's line, as that stage will build it
      const line = worldForm('line', ctx.index + 1, { vertical: ctx.vertical });
      forms = { in: received, out: received };
      const matter = createMatter();
      const braid = createBraid(received, line);
      matter.set(0, { ...braid.update({ u: TAKE, time: 0, head: [0, 0, 0] }) });
      matter.set(1, received);
      matter.mesh.visible = false;
      lanes = { matter, braid };
      art = createArt(THREE, plan);
      panel = createPanel({ THREE, anchor, plan, pick: (value) => ctx.act?.(value) });
      sound = createSound();
      // placed with the camera that really draws the frame
      art.floor.onBeforeRender = (renderer, scene, camera) => panel?.place(camera, group);
      group.add(...art.objects);
      // the lanes' boxes are in the world's own coordinates
      matter.mesh.position.set(-anchor[0], -anchor[1], -anchor[2]);
      group.add(matter.mesh);
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera, lang } = frame;
      // once the next stage is on screen the decision is no longer given: any will do by then
      const decision = frame.decision ?? (u >= ctx.dur ? { value: EVEN, at: AUTO, by: 'auto' } : null);
      const s = story(decision);
      state = { u, decision, story: s, choices: frame.choices ?? {} };

      direct(frame, u, s);
      camera.updateMatrixWorld();

      const homeAt = pointAt(stageCoord(t)).map((x, i) => x - anchor[i]);
      const hero = heroAt(u, s, plan, homeAt, calm);
      const cam = { x: camera.position.x - anchor[0], y: camera.position.y - anchor[1], z: camera.position.z - anchor[2] };

      const U = art.uniforms;
      U.uCam.value.set(cam.x, cam.y, cam.z);
      U.uHero.value.set(...hero);
      U.uTime.value = calm ? 0 : t;
      U.uCalm.value = calm ? 1 : 0;
      const dests = clients(u, s, plan);
      dests.forEach((d, i) => {
        U.uPlace.value[i].set(plan.clients[i].x, plan.clients[i].z, d.up, 0);
        U.uState.value[i].set(d.served, calm ? d.beat * 0.4 : d.beat, d.strain, d.idle);
        U.uFilled.value[i].set(...d.filled);
      });
      U.uPresence.value = smooth(1.4, 2.6, u) * (1 - smooth(DEPART + 1, DEPART + 2.4, u));
      // and their answers come back along the lanes, one to a measure
      const since = u - s.land - 0.35;
      U.uRing.value.set(u >= s.land && u < DEPART ? u - s.land : -1, s.poor && u >= s.again ? u - s.again : -1,
        since >= 0 && u < DEPART + 0.6 ? (since % PERIOD) / PERIOD : -1, plan.hero[2]);
      // leaving, their lit edges go down before the rails cross them and they sink
      U.uQuiet.value = 1 - 0.7 * smooth(DEPART - 0.1, DEPART + 0.8, u);
      U.uLift.value = dests[2].served * 0.5 + dests[2].beat;

      const who = assign(s);
      const list = [];
      for (let i = 0; i < COPIES; i++) {
        const c = pose(i, u, s, plan, calm);
        const waiting = who[i].queue !== null;
        c.strain = waiting ? smooth(s.at + 0.7, s.at + 1.3, u) * (1 - smooth(s.again, s.again + 0.5, u)) : 0;
        // bytes that race across the picture only flicker: they are quiet in flight and
        // read again once the copy slows
        const was = pose(i, u - 0.05, s, plan, calm);
        const speed = was.size > 0 ? Math.hypot(c.p[0] - was.p[0], c.p[1] - was.p[1], c.p[2] - was.p[2]) / 0.05 : 9;
        c.still = 1 - smooth(0.8, 4, speed);
        // five laid over one another on the cube would add up to a glare: they are faint
        // until they have parted from it
        const apart = smooth(0.4, 2.4, Math.hypot(c.p[0] - plan.hero[0], c.p[1] - plan.hero[1], c.p[2] - plan.hero[2]));
        c.still = Math.min(c.still, apart);
        c.bytes = face(i, u, s);
        list.push(c);
      }
      art.setCopies(list, cam);

      const up = u >= 1.6 && u < DEPART + 2.6;
      const out = u >= 2.2 && u < DEPART + 2;
      const quality = frame.quality ?? 2;
      art.solid.visible = up;
      art.solidBelow.visible = up && quality > 0;
      art.back.visible = art.front.visible = art.words.visible = art.light.visible = out;
      art.frontBelow.visible = out && quality > 0;
      art.floor.visible = art.behind.visible = U.uPresence.value > 0;
      runLanes(frame, u, heroAt(u, s, plan, homeAt, true));

      panel?.set({ u, lang, decision, open: u >= CUE_FROM && u < AUTO && !frame.decision });

      // smaller while it conducts, so that it never hides those it conducts
      const conducting = smooth(1.5, 2.6, u) * (1 - ease(clamp((u - DEPART - 0.6) / 2.2)));
      const size = lerp(1, plan.heroSize, conducting);

      return {
        open: 0,
        squash: [size, size],
        cube: hero.map((v, i) => v - homeAt[i]),
        // the shared lanes until these boxes take their place, and again once they are the line
        matter: u < TAKE || u >= ARRIVED,
        // the card waits until they have all been served
        card: [Math.min(s.land + 0.8, 10.6), 12.9],
      };
    },

    // the request the copies were made from, with what became of each
    packet: () => packetNow(state.u, state.decision, state.choices),

    sound(graph) { sound?.play(graph, state.u, state.story); },

    dispose() {
      art?.dispose();
      panel?.dispose();
      sound?.dispose();
      art = panel = sound = lanes = forms = null;
    },
  };
}

