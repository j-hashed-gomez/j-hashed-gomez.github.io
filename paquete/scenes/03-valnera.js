// Stage 3, the river of mail. Thousands of envelopes flow under a bridge of lit arches,
// the mail server; the packet rides among them. Its arch comes down with a 451, the junk
// that tries it sinks, and the packet, being real, comes back and is let in. Past the
// bridge the envelopes file away into the racks of the next world. Everything drawn here
// is a function of the frame.
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { STARTS } from '../core/timeline.js';
import { ascii, hex } from '../core/packet.js';
import { lerp, smooth, monotone } from '../core/math.js';
import {
  T451, ACT_FROM, WINDOW, AUTO, LEAVES, outcome, again, cardAt, warmth, junkHits, ride, shutter, diverted, delay, departure, SHOTS,
} from './03-valnera.plan.js';
import { session } from './03-valnera.smtp.js';
import { envelopes, poseAt, racks, homes, riverForm, COUNT, HOMED } from './03-valnera.river.js';
import { createArt } from './03-valnera.art.js';
import { createSound } from './03-valnera.sound.js';
import { createSlip } from './03-valnera.slip.js';

const look = { bg: '040206', haze: '1a0c08', key: 'ffdcae', rim: 'ffb04a', accent: 'ffb04a', density: 0.018 };
const HANDOVER = 1.6; // from here the shared matter is gone and the envelopes are ours
const LEVELS = [3400, 4800, COUNT]; // the fewest still holds a real letter for every slot

const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const RIGS = { wide: curves(SHOTS.wide), tall: curves(SHOTS.tall) };

// The frame the cube carries at second u: the RCPT TO of the connection in hand.
export function carried(u, decision) {
  const rcpt = session(decision).filter((f) => f.line?.startsWith('RCPT'));
  const now = rcpt.filter((f, i) => i === 0 || f.u - 0.4 <= u).pop();
  const bytes = now.bytes;
  const port = (bytes[34] << 8) | bytes[35];
  const note = (p) => `TTL ${bytes[22]} · ${p} 25 · ${hex(port >> 8)}${hex(port & 0xff)} = ${port}`;
  let start = 0;
  return {
    encoding: 'ip',
    bytes,
    layers: [['Ethernet', 14], ['IPv4', 20], ['TCP', 20], ['SMTP', ascii(now.line).length + 2]].map(([name, length]) => {
      const layer = { name, start, length };
      start += length;
      return layer;
    }),
    note: { es: note('puerto'), en: note('port') },
  };
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  let art = null;
  let slip = null;
  let sound = null;
  let set = null;
  let form = null;
  let last = { u: 0, decision: null };
  const rate = ctx.calm ? 0.3 : 1;

  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, plan) {
    const { camera, calm, u } = frame;
    const weight = smooth(-0.4, 2.6, u) * (1 - smooth(14.4, 17.0, u));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    // the calm version keeps to two quiet viewpoints and drifts between them
    const at = calm && u < 5.4 ? lerp(3.3, 5.4, smooth(2.7, 5.4, u)) : u;
    const v = RIGS[tall ? 'tall' : 'wide'].map((c) => c(at));
    // a small lean in as the shutter lands, and back as it opens
    if (!calm) {
      const lean = smooth(T451 - 0.2, T451 + 0.5, u) * (1 - smooth(plan.retry, plan.retry + 0.8, u));
      for (let n = 0; n < 3; n++) v[n] = lerp(v[n], v[n + 3], lean * 0.1);
      // and a long slow one towards the open arch, as it is let in
      const welcome = smooth(plan.retry + 0.2, plan.retry + 2.8, u) * (1 - smooth(12.6, 14.2, u));
      for (let n = 0; n < 3; n++) v[n] = lerp(v[n], v[n + 3], welcome * (tall ? 0.16 : 0.2));
    }

    // the same shot the engine took, to keep the visitor's own glance
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    eye.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    aim.set(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    rig.position.copy(eye);
    rig.lookAt(aim);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    // on a short wide screen, a little lower in the frame: the stamp clears the header
    if (!tall && typeof innerHeight === 'number' && innerHeight <= 520) rig.rotateX(0.045 * smooth(4, 6, u) * (1 - smooth(11, 13, u)));

    // a very short screen takes a wider lens, so that the stamp and the clock clear the
    // header's buttons while the hint still has its room under the packet
    if (!tall && typeof innerHeight === 'number' && innerHeight <= 420) v[6] *= 1 + (innerHeight <= 365 ? 0.36 : 0.2) * smooth(4, 6, u) * (1 - smooth(11, 13, u));

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 0,
    // the sound answers for itself, so the engine's chime stays quiet
    // strict: a press before the refusal has been seen is not an attempt
    cue: { id: 'retry', hint: 'retry', from: ACT_FROM, strict: true, hintFrom: WINDOW, again, auto: AUTO, quiet: true },

    async load() {
      set = envelopes(COUNT);
      const slots = racks(ctx.index, ctx.dur);
      // the river as it will be when it leaves, to pair each envelope with a slot
      const home = homes(set, slots, (STARTS[ctx.index] + LEAVES) * rate);
      form = riverForm(anchor, set, (STARTS[ctx.index] + HANDOVER) * rate, ride(HANDOVER, outcome(null), ctx.calm));
      art = createArt(THREE, { set, home });
      group.add(...art.objects);
      slip = createSlip();
      sound = createSound();
    },

    matter: () => form,

    update(frame) {
      const { t, u, calm, camera } = frame;
      // once the next stage is on screen the decision is no longer given: it is all behind
      const decision = frame.decision;
      const plan = outcome(decision);
      last = { u, decision };
      art.speak(frame.lang);
      // a phone on its side
      const short = camera.aspect > 1 && typeof innerHeight === 'number' && innerHeight <= 520;
      direct(frame, plan);

      const offset = ride(u, plan, calm);
      const path = pointAt(stageCoord(t));
      const cube = offset.map((v, n) => path[n] - anchor[n] + v);
      const quality = frame.quality ?? 2;
      const out = departure(u);
      // flow time: the river runs on the piece's clock, slower when calm
      const time = t * rate;
      art.update({
        u, time, calm, cube, anchor,
        presence: smooth(-0.6, 1.5, u) * (1 - smooth(14.6, 17.6, u)),
        build: smooth(0.1, 3.4, u),
        down: shutter(u, plan, calm),
        diverted: diverted(u, plan),
        delay: delay(u),
        red: smooth(T451, T451 + 0.12, u) * (1 - smooth(plan.retry + 0.35, plan.retry + 1.0, u)),
        green: smooth(plan.retry + 0.4, plan.retry + 1.2, u),
        warm: warmth(u, plan),
        veil: 0.6 * smooth(plan.retry + 0.2, plan.retry + 1.2, u) * (1 - smooth(14.4, 16.2, u)),
        junk: junkHits(plan),
        dim: 0.45 * smooth(plan.retry + 0.4, plan.retry + 1.4, u),
        stamps: [u >= T451 + 0.16 ? T451 + 0.16 : null, plan.early.filter((e) => e + 0.2 <= u).map((e) => e + 0.2).pop() ?? null],
        out,
        grow: smooth(HANDOVER, HANDOVER + 1.6, u),
        keep: Math.round(HOMED * [0.55, 0.8, 1][quality]),
        departTime: (t - u + LEAVES) * rate,
        rate,
        tall: camera.aspect < 1,
        short,
        count: LEVELS[quality],
        arrive: smooth(HANDOVER - 0.8, HANDOVER, u),
        envelopes: u > HANDOVER - 0.8,
      });
      slip?.update(u, decision, frame.lang);

      // until HANDOVER the arrival is the shared matter's to draw
      return { open: 0, cube: offset, matter: u < HANDOVER, card: cardAt(plan) };
    },

    packet: () => carried(last.u, last.decision),

    sound(graph) { sound?.play(graph, last.u, last.decision); },

    leave() { slip?.hide(); },

    dispose() {
      art?.dispose();
      slip?.dispose();
      art = slip = sound = set = form = null;
    },
  };
}
