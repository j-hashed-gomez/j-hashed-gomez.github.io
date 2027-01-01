// Stage 9, 2025: one becomes many. The cube conducts fifteen copies of itself, each its own
// connection, into the hollows of five destinations that stand at the ends of the lanes it
// received. Shared out, they are all served on one beat; all sent to one, they queue before
// it while the others wait, and are shared out again. Then the copies come back into one and
// the five lanes braid into the line of the arrival. Everything is a function of the frame.
import { createMatter } from '../core/matter.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { locate } from '../core/timeline.js';
import { clamp, lerp, smooth, ease, monotone } from '../core/math.js';
import { CUE_FROM, AUTO, EVEN, DEPART, PERIOD, COPIES, SPLIT, RANK, SECOND, OPEN, LANE, plan as planFor, story, pose, clients, heroAt, assign, knock, secondBeat, hush } from './09-fleet.layout.js';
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
    [1.6, -0.3, 0.44, 19.5, 0, 0.3, -2, 40],
    // close on the one as the five of the first rank come out under it, then back to see them all
    [2.3, -0.15, 0.17, 13.2, 0, 2.8, -2.4, 40], [3.0, -0.12, 0.2, 14.8, 0, 2.2, -2.3, 40], [4.1, 0.0, 0.27, 19.8, 0, 0.25, -2.1, 40],
    // one long slow move while they play: round to one side, closer, and back past the middle
    [7.5, -0.09, 0.27, 19.4, 0, 0.2, -2.1, 40], [9.5, -0.04, 0.255, 18.6, 0, 0.15, -2.1, 40], [12.0, 0.13, 0.24, 17.6, 0, 0.2, -2.1, 40],
  ],
  tall: [
    [1.6, -0.16, 0.6, 29, 0, 1.2, 0, 54], [2.3, -0.07, 0.36, 18.2, 0, 4.2, 0, 54], [3.0, -0.06, 0.45, 19.8, 0, 3.0, 0.5, 54], [4.1, 0.0, 0.63, 23.6, 0, 0.7, 1.2, 54],
    [7.5, -0.05, 0.63, 23.3, 0, 0.7, 1.2, 54], [9.5, -0.02, 0.62, 22.8, 0, 0.65, 1.2, 54], [12.0, 0.07, 0.59, 22.2, 0, 0.65, 1.2, 54],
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
    // (ahead of the cube as it climbs, so that it never leaves the frame)
    const weight = smooth(1.15, 2.2, u) * (1 - ease(clamp((u - DEPART - 1.1) / 2.4)));
    if (weight > 0) follow(frame, u, s, weight);
    // on the way out, turn towards the rope and come closer: it and the cube fill the frame
    const out = ease(clamp((u - DEPART - 0.9) / 1.1)) * (1 - ease(clamp((u - DEPART - 3.2) / 1.25))) * (calm ? 0.5 : 1);
    if (out > 0 && lanes) {
      const [ax, ay] = lanes.braid.axis;
      camera.rotateY(-ax * 0.2 * out);
      // on a wide screen the rope leaves by the side, high up: look above it, so that it crosses
      // the middle of the picture, and come closer still
      // (the extra is let go before the next world takes the camera)
      const extra = 1 - smooth(DEPART + 2.3, DEPART + 3.3, u);
      camera.rotateX((ay * 0.13 + Math.abs(ax) * 0.1 * extra) * out);
      camera.translateZ(-(2.2 + (camera.aspect > 1 ? 2 * extra : 0)) * out);
    }
  }

  function follow(frame, u, s, weight) {
    const { camera, calm } = frame;
    const tall = camera.aspect < 1;
    const set = CURVES[tall ? 'tall' : 'wide'];
    const v = set.map((c) => c(calm ? 7.4 : Math.min(u, DEPART)));
    // a squarer screen stands back so that the five still fit
    // (a sideways phone is short: it stands back too, for the words take a bigger share)
    const short = typeof innerHeight === 'number' ? clamp((560 - innerHeight) / 170) : 0;
    const back = tall ? 1 + clamp(0.5 - camera.aspect) * 1.1 : 1 + clamp(1.7 - camera.aspect) * 0.5 + short * 0.2;
    let [az, el, dist] = v;
    dist *= back;
    // and at the one hit it drives in and gives way
    const q = (u - s.hit) / 0.5;
    const punch = !calm && q > 0 && q < 1 ? Math.sin(Math.PI * Math.sqrt(q)) * (1 - q) : 0;
    dist *= 1 - 0.075 * punch;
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
    rig.rotateX(-0.04 * punch);
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  // The rope of light: first the five lanes of the floor lit along their whole length, from
  // the foot of the cube away; then each lifts and winds onto its strand of the braid.
  function rope(u, from) {
    return lanes.braid.strands().map((line, k, all) => line.map((p, n) => {
      const along = (n / (line.length - 1)) * 50;
      const z = from[2] - along;
      const down = smooth(0, 9, along);
      const floor = [lerp(from[0], LANE[k] * (1.3 + Math.max(0, -z) * 0.2), down), lerp(from[1], -2.3, down), z];
      // far off the strands are drawn together, or their turns pile into a knot
      const mean = [0, 1, 2].map((c) => (all[0][n][c] + all[1][n][c] + all[2][n][c] + all[3][n][c] + all[4][n][c]) / 5);
      const close = 1 - 0.6 * smooth(10, 30, along);
      const m = ease(clamp((u - DEPART - 0.75 - (along / 50) * 0.5) / 1.35));
      return floor.map((v, c) => lerp(v, mean[c] + (p[c] - mean[c]) * close, m));
    }));
  }

  // The thread to copy i: how bright, and where the word running along it has got to
  // (0 at the cube, 1 at the copy; below 0 there is none).
  function thread(i, u, s, c, a) {
    if (c.size === 0 && u < DEPART) return { glow: 0, bead: -1 };
    const row = Math.floor(i / 5), col = i % 5;
    let glow = 0.22 * smooth(SPLIT, SPLIT + 0.5, u);
    let bead = -1;
    const run = (at, length, down = true, strength = 1) => {
      const q = (u - at) / length;
      if (q <= 0 || q >= 1) return;
      bead = down ? q : 1 - q;
      glow += strength * Math.sin(Math.PI * q);
    };
    // its birth, the word to go, the word to go again, its answer, and its return
    run(SPLIT + row * RANK + Math.abs(col - 2) * 0.045, 0.7);
    run(s.poor ? s.at + (a.queue ?? 0) * 0.03 - 0.2 : s.at + col * 0.08 - row * 0.05 - 0.15, 0.55, true, 1.2);
    if (s.poor && a.queue !== null) run(s.again - 0.15, 0.6, true, 1.2);
    if (secondBeat(s)) run(s.hit + SECOND + col * 0.04, 0.6, false, 1.2);
    run(s.leave + (2 - row) * 0.12 + Math.abs(col - 2) * 0.04, 1.2, false, 1.4);
    glow *= (1 - smooth(DEPART + 1.4, DEPART + 2, u)) * (1 - hush(s, u));
    return { glow, bead };
  }

  // The lanes: the very boxes received, then the braid.
  function runLanes(frame, u, head, s, roped) {
    const on = u >= TAKE && u < ARRIVED;
    lanes.matter.mesh.visible = on;
    if (!on) return;
    const time = frame.calm ? frame.t * 0.3 : frame.t;
    // quiet under the ensemble, bright again as they become the way on
    const dim = (1 - 0.78 * smooth(1.65, 2.5, u) * (1 - smooth(DEPART + 0.9, DEPART + 1.7, u))) * (1 - 0.6 * hush(s, u));
    const form = lanes.braid.update({ u, time, head, dim, calm: frame.calm, under: roped });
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
      // on a phone, upright or sideways, each copy shows fewer bytes and larger
      U.uTall.value = plan.portrait || (typeof innerHeight === 'number' && innerHeight < 500) ? 1 : 0;
      U.uCalm.value = calm ? 1 : 0;
      // the one hit: everything draws down, and then all five go up at once
      U.uHush.value = hush(s, u);
      const since_ = u - s.hit;
      U.uHit.value = since_ > 0 ? Math.exp(-since_ * 3.4) * smooth(0, 0.04, since_) * (calm ? 0.3 : 1) : 0;
      const dests = clients(u, s, plan);
      dests.forEach((d, i) => {
        U.uPlace.value[i].set(plan.clients[i].x, plan.clients[i].z, d.up, 0);
        U.uState.value[i].set(d.served, calm ? d.beat * 0.4 : d.beat, d.strain, d.idle);
        U.uFilled.value[i].set(...d.filled);
      });
      U.uPresence.value = smooth(1.4, 2.6, u) * (1 - smooth(DEPART + 2.2, DEPART + 3.0, u));
      // and their answers come back along the lanes, one to a measure
      const since = u - s.hit - 0.35;
      U.uRing.value.set(u >= s.hit && u < DEPART ? u - s.hit : -1, s.poor && u >= s.again ? u - s.again : -1,
        since >= 0 && u < DEPART + 0.6 ? (since % PERIOD) / PERIOD : -1, plan.hero[2]);
      // leaving, their lit edges go down before the rails cross them and they sink
      U.uQuiet.value = 1 - 0.5 * smooth(DEPART - 0.1, DEPART + 0.8, u);
      U.uOpen.value = u >= CUE_FROM && !frame.decision && u < AUTO ? smooth(CUE_FROM, CUE_FROM + 0.4, u) : 0;
      // the shoves against a jammed door, and the SYN sent again a second after the first
      const again = s.poor && u > s.at + 1 && u < s.at + 1.35 ? Math.sin(((u - s.at - 1) / 0.35) * Math.PI) : 0;
      U.uKnock.value = Math.max(knock(s, u), again);
      // the hall stands while they do; on the way out it breaks up and streams into the rope
      U.uRise.value = ease(clamp((u - 1.5) / 1.3));
      U.uGather.value = clamp((u - DEPART - 0.45) / 2.1);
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
        c.still = 1 - 0.45 * smooth(1.5, 7, speed);
        // five laid over one another on the cube would add up to a glare: they are faint
        // until they have parted from it
        const apart = smooth(0.4, 2.4, Math.hypot(c.p[0] - plan.hero[0], c.p[1] - plan.hero[1], c.p[2] - plan.hero[2]));
        c.still = Math.min(c.still, apart);
        // crisp from the moment each rank appears until it has reached its place
        const born = SPLIT + Math.floor(i / 5) * RANK + Math.abs((i % 5) - 2) * 0.045;
        if (u < born + OPEN) c.still = 1;
        c.bytes = face(i, u, s);
        list.push(c);
      }
      art.setCopies(list, cam);
      art.setThreads(list.map((c, i) => ({ to: c.p, ...thread(i, u, s, c, who[i]) })), hero);
      // the light about the one who leads: it swells on each entry and with all they hand back
      let flare = 0;
      for (const at of [SPLIT, s.at, s.hit, secondBeat(s) ? s.hit + SECOND + 0.55 : null]) {
        if (at !== null && u > at) flare = Math.max(flare, Math.exp(-(u - at) * 2.6) * smooth(0, 0.12, u - at));
      }
      const handed = smooth(DEPART + 0.3, DEPART + 1.7, u);
      art.halo.value = smooth(1.5, 2.8, u) * (0.75 + 0.55 * flare + 0.9 * handed) * (1 - smooth(DEPART + 2.6, DEPART + 3.6, u));
      art.haloMesh.visible = art.halo.value > 0.001;
      art.haloSize.value = (plan.portrait ? 12 : 11) * (1 + 0.35 * handed);

      const up = u >= 1.6 && u < DEPART + 2.6;
      const out = u >= 2.2 && u < DEPART + 2;
      const quality = frame.quality ?? 2;
      art.place.visible = U.uRise.value > 0.001 && U.uGather.value < 1 && u < DEPART + 3;
      art.threads.visible = out;
      art.solid.visible = up;
      art.solidBelow.visible = up && quality > 0;
      art.back.visible = art.front.visible = art.words.visible = art.light.visible = out;
      art.frontBelow.visible = out && quality > 0;
      art.floor.visible = art.behind.visible = U.uPresence.value > 0;
      // the rope of light: gone before the boxes are the line
      const roped = u < ARRIVED ? smooth(DEPART + 0.1, DEPART + 0.8, u) * (1 - smooth(ARRIVED - 0.8, ARRIVED - 0.1, u)) : 0;
      runLanes(frame, u, heroAt(u, s, plan, homeAt, true), s, roped);
      const strands = roped > 0.001 || (u > DEPART && u < DEPART + 2.6) ? rope(u, hero) : [];
      art.setRope(strands, roped);
      if (strands.length) art.setPath(strands);
      art.thick.value = (plan.portrait ? 0.8 : 0.95) * (1 - 0.55 * smooth(DEPART + 2.6, ARRIVED - 0.3, u));

      panel?.set({ u, lang, decision, open: u >= CUE_FROM && u < AUTO && !frame.decision });

      // large above them while it leads; larger still with their light in it, and its own
      // size again before the next stage takes it
      const conducting = smooth(1.5, 2.6, u);
      const full = ease(clamp((u - DEPART - 0.4) / 1.4));
      const done = ease(clamp((u - DEPART - 2.6) / 0.39));
      // and it swells with the hit
      const pulse = calm ? 0 : U.uHit.value * 0.16;
      const size = lerp(lerp(lerp(1, plan.heroSize, conducting), plan.portrait ? 2.4 : 2.9, full), 1, done) * (1 + pulse);

      return {
        open: 0,
        squash: [size, size],
        cube: hero.map((v, i) => v - homeAt[i]),
        // the shared lanes until these boxes take their place, and again once they are the line
        matter: u < TAKE || u >= ARRIVED,
        // the card waits until they have all been served
        // four seconds in full, and gone before the next year's name is up
        card: [Math.min(s.land + 0.5, 8.3), Math.min(s.land + 0.5, 8.3) + 5.45],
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
