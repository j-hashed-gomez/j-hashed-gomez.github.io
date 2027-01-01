// Runs in the browser: plays a telling of the journey through the real engine and the real
// scene modules, frame by frame, into an OfflineAudioContext. Nothing is drawn.
import * as THREE from '../lib/three.module.min.js';
import { STAGES, STARTS, TOTAL, IN, locate } from '../core/timeline.js';
import { ANCHORS, shotAt } from '../core/path.js';
import { packetAt } from '../core/packet.js';
import { createAudio } from '../core/audio.js';
import { rng } from '../core/math.js';
import * as measure from './sound-measure.js';

const FPS = 30;
const { RATE } = measure;

// script: { length, decisions: { key: { value, at, tries } }, time: [[seconds, t, rate]], mute: [from, to], only }
async function render(script) {
  const offline = new OfflineAudioContext(1, Math.ceil(script.length * RATE), RATE);
  // (it calls itself suspended while it is held between two frames; for the piece it runs)
  Object.defineProperty(offline, 'state', { get: () => 'running' });
  window.AudioContext = function () { return offline; };
  const audio = createAudio();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 6000);
  const scenes = [];
  for (let i = 0; i < STAGES.length; i++) {
    const module = await import(`../scenes/${STAGES[i].id}.js`);
    const group = new THREE.Group();
    group.position.fromArray(ANCHORS[i]);
    const scene = module.default({ THREE, index: i, stage: STAGES[i], dur: STAGES[i].dur, anchor: ANCHORS[i].slice(), group, rng: rng(1000 + i), data: window.CV_DATA, packetAt, calm: false, vertical: false, act() {} });
    await scene.load?.();
    scenes.push(scene);
  }
  const keyOf = (i, cue) => `${cue.id}${i + 1}`;
  function decisionFor(i, cue, u) {
    if (!cue) return null;
    const fixed = script.decisions?.[keyOf(i, cue)];
    if (fixed) {
      const tries = fixed.tries?.filter((x) => x <= u);
      const at = tries ? tries.at(-1) : fixed.at;
      return at !== undefined && u >= at ? { value: fixed.value, at, by: 'visitor', ...(tries && { tries }) } : null;
    }
    return u >= cue.auto ? { value: cue.value ?? 1, at: cue.auto, by: 'auto' } : null;
  }
  const choices = () => Object.fromEntries(Object.entries(script.decisions ?? {})
    .map(([k, d]) => [k.replace(/\d+$/, ''), d.value]).filter(([n]) => ['volume', 'vlan', 'dport', 'prio'].includes(n)));
  // piece time at a second of the recording
  const timeAt = (s) => {
    let [start, t, rate] = [0, 0, 1];
    for (const seg of script.time ?? [[0, 0, 1]]) if (s >= seg[0]) [start, t, rate] = seg;
    return Math.min(TOTAL, t + (s - start) * rate);
  };
  const acted = new Set();
  let landed = 0, muted = false, on = false;
  const nodes = [];
  const errors = [];
  function step(s) {
    const t = timeAt(s);
    const mute = !!script.mute && s >= script.mute[0] && s < script.mute[1];
    if (mute !== muted) { muted = mute; audio.toggle(); }
    const at = locate(t);
    const { i, u, from, to, mix } = at;
    if (at.i !== landed && at.u > IN) { if (at.i === landed + 1) audio.hit(); landed = at.i; }
    const cue = scenes[i].cue ?? null;
    const decision = decisionFor(i, cue, u);
    const shot = shotAt(t, { calm: false, portrait: false, vertical: false, aspect: 16 / 9 });
    camera.fov = shot.fov; camera.zoom = 1; camera.clearViewOffset();
    camera.position.fromArray(shot.position); camera.lookAt(...shot.target); camera.updateProjectionMatrix();
    for (const j of new Set([from, to, i])) {
      try {
        scenes[j].update?.({ t, u: j === i ? u : j < i ? STAGES[j].dur + u : u - STAGES[i].dur, dur: STAGES[j].dur, mix: from === to ? 0 : mix, decision: j === i ? decision : null, choices: choices(), lang: 'es', calm: false, camera, quality: 2, height: 720 });
      } catch (e) { errors.push(`update ${j} at ${t.toFixed(2)}: ${e.message}`); }
    }
    const live = audio.on ? decision : null;
    if (live?.by === 'visitor' && !acted.has(`${i}:${live.at}`)) {
      acted.add(`${i}:${live.at}`);
      scenes[i].action?.(live.value, live.at);
      if (!cue.quiet) audio.act();
    }
    audio.update({ t, from, to, mix: from === to ? 0 : mix, stage: i, u, ownTape: scenes[i].ownTape, decision });
    try { scenes[i].sound?.(audio.graph(i)); } catch (e) { errors.push(`sound ${i} at ${t.toFixed(2)}: ${e.message}`); }
    if (audio.nodes) nodes.push([+s.toFixed(2), audio.nodes.live, audio.nodes.channels]);
  }
  for (let k = 0; k < script.length * FPS - 1; k++) {
    offline.suspend(k / FPS).then(() => {
      if (!on) { audio.toggle(); on = true; }
      try { step(k / FPS); } catch (e) { errors.push(e.stack); }
      offline.resume();
    });
  }
  const x = (await offline.startRendering()).getChannelData(0);
  return { x, nodes, errors: errors.slice(0, 20) };
}

window.soundRun = async (script, pictures) => {
  const { x, nodes, errors } = await render(script);
  // the same telling again: how far apart the two come out
  let apart = null;
  if (script.twice) {
    const second = (await render(script)).x;
    let worst = 0;
    for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - second[i]));
    apart = 20 * Math.log10(worst || 1e-9);
  }
  const k = measure.kWeighted(x);
  const end = script.length;
  // the scenes heard in this recording, when it is the journey played straight through
  const stretches = script.time ? [] : STAGES.map((s, i) => [s.id, STARTS[i], Math.min(end, STARTS[i] + s.dur)]).filter(([, a]) => a < end);
  const found = measure.clicks(x);
  const phone = measure.kWeighted(measure.phone(x));
  const result = {
    errors,
    apart,
    whole: { ...measure.loudness(k, 0, end), phone: measure.loudness(phone, 0, end).integrated, truePeak: measure.truePeak(x), bands: measure.spectrum(x, 0, end) },
    scenes: stretches.map(([id, a, b]) => ({ id, ...measure.loudness(k, a, b), phone: measure.loudness(phone, a, b).integrated, truePeak: measure.truePeak(x, a * RATE, b * RATE), bands: measure.spectrum(x, a, b) })),
    clicks: found.slice(0, 40), clickCount: found.length,
    nodes,
    // the level second by second, to see where something still sounds
    seconds: Array.from({ length: Math.floor(end) }, (_, s) => +measure.loudness(k, s, s + 1).momentaryMax.toFixed(1)),
  };
  if (pictures) {
    result.pictures = {};
    const canvas = document.createElement('canvas');
    const marks = STAGES.map((s, i) => [STARTS[i], s.id]);
    const parts = script.time ? [['all', 0, end]] : [['a', 0, end / 3], ['b', end / 3, (2 * end) / 3], ['c', (2 * end) / 3, end]];
    for (const [name, a, b] of parts) { measure.spectrogram(canvas, x, a, b, marks); result.pictures[name] = canvas.toDataURL('image/png'); }
  }
  return result;
};
window.soundReady = true;
