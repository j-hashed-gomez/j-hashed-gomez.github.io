// GET /jose — entry point. Each frame is computed from the current time t, the visitor's
// decisions and the language; playing only advances t.
import * as THREE from './lib/three.module.min.js';
import { readParams } from './core/params.js';
import { pickLanguage, STRINGS } from './core/i18n.js';
import { STAGES, STARTS, TOTAL, IN, landing, locate } from './core/timeline.js';
import { ANCHORS, pointAt, journeyPoint, stageCoord, shotAt, revealAt } from './core/path.js';
import { freeArea, fit } from './core/layout.js';
import { packetAt, framesAt } from './core/packet.js';
import { createMatter } from './core/matter.js';
import { makeForm } from './core/form.js';
import { createCube } from './core/cube.js';
import { createSky, createDust, createJourney, createRings } from './core/backdrop.js';
import { createPost } from './core/post.js';
import { createStages } from './core/stages.js';
import { createAudio } from './core/audio.js';
import { createSoundSwitch, GESTURES } from './core/sound-switch.js';
import { createInput } from './core/input.js';
import { createZoom, applyLens, limitAt, reachAt } from './core/zoom.js';
import { createUI } from './core/ui.js';
import { keepInFrame } from './scenes/01-02.handover.js';
import { clamp, lerp, ease, rng, smooth } from './core/math.js';
import { LOOKS, ERA_COLORS } from './scenes/worlds.js';
import { createConsole } from './console/panel.js';

// The glass takes each era's colour; the last one, white on the line, stays blue here.
const GLASS_TINT = [...ERA_COLORS.slice(0, 9), '6fd6ff'];
const params = readParams(location.search);
const data = window.CV_DATA;
let lang = pickLanguage(params.lang, document.cookie);
const remember = () => { document.cookie = `selectedLanguage=${lang};max-age=31536000;path=/;SameSite=Lax`; };
if (params.lang) remember();

function refuse(message) {
  const s = STRINGS[lang];
  document.documentElement.lang = lang;
  document.body.classList.remove('booting');
  document.body.classList.add('refused');
  document.getElementById('refusal-text').textContent = s[message];
  document.getElementById('refusal-cv').textContent = s.cv;
  document.getElementById('refusal').hidden = false;
}

function start() {
  const canvas = document.getElementById('stage');
  let renderer;
  try {
    if (params.nogl) throw new Error('disabled by URL');
    const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  } catch {
    refuse('noGl');
    return;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass encodes sRGB itself

  const frozen = params.t !== null;
  const touch = matchMedia('(pointer: coarse)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => params.calm || reduced.matches;
  document.body.classList.toggle('frozen', frozen);

  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 6000);
  // The visitor's zoom goes on top of whatever frames the shot: every projection made with
  // this camera has it, so what scenes pin to the picture follows. The shot itself is
  // composed with the lens off.
  const zoom = createZoom();
  const lens = { on: true, z: 1, x: 0, y: 0 };
  camera.updateProjectionMatrix = function () {
    THREE.PerspectiveCamera.prototype.updateProjectionMatrix.call(this);
    if (lens.on) applyLens(this, lens);
  };
  const focused = (on) => { lens.on = on; if (lens.z > 1) camera.updateProjectionMatrix(); };
  zoom.set(params.zoom, [params.focus[0] * 2 - 1, 1 - params.focus[1] * 2]);
  const sky = createSky();
  const matter = createMatter();
  const dust = createDust();
  world.add(sky.mesh, matter.mesh, dust.mesh);
  // The closing line stands upright on tall and on short screens, where the response sits beside it.
  const upright = () => innerHeight > innerWidth || innerHeight <= 600;
  let vertical = upright();
  let journey = null;
  let rings = null;
  function layLine() {
    for (const old of [journey, rings]) {
      if (!old) continue;
      world.remove(old.mesh);
      old.mesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    }
    journey = createJourney(vertical);
    rings = createRings(vertical);
    world.add(journey.mesh, rings.mesh);
  }
  layLine();
  const cube = createCube();
  const post = createPost(renderer);

  let dirty = true;
  const stages = createStages({
    count: STAGES.length,
    onChange: () => { dirty = true; },
    async load(i) {
      if (params.fail && params.fail.stage === i + 1 && params.fail.when === 'load') throw new Error('failed on purpose');
      const module = await import(`./scenes/${STAGES[i].id}.js`);
      if (params.fail && params.fail.stage === i + 1 && params.fail.when === 'update') {
        return (ctx) => {
          const scene = module.default(ctx);
          scene.update = () => { throw new Error('failed on purpose'); };
          return scene;
        };
      }
      return module.default;
    },
    context(i) {
      const group = new THREE.Group();
      group.position.fromArray(ANCHORS[i]);
      group.visible = false;
      world.add(group);
      return { THREE, index: i, stage: STAGES[i], dur: STAGES[i].dur, anchor: ANCHORS[i].slice(), group, rng: rng(1000 + i), data, packetAt, calm: calm(), vertical,
        // a scene with several choices of its own hands the chosen one to the engine
        act: (value) => { if (locate(state.t).i === i) on.act(value); } };
    },
    release(ctx) {
      ctx.group.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material || [])) {
          for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
          m.dispose();
        }
      });
      world.remove(ctx.group);
    },
  });

  // A quiet drift of boxes for a stage that could not be loaded.
  const fallbacks = new Map();
  const fallback = (i) => {
    if (!fallbacks.has(i)) {
      const f = makeForm(ANCHORS[i], 'none', 900 + i);
      for (let k = 0; k < 500; k++) {
        const a = k * 2.399;
        const radius = 6 + f.rand() * 9;
        f.add([Math.cos(a) * radius, Math.sin(a) * radius * 0.6, 14 - f.rand() * 40], [0.06, 0.06, 0.4], [0.2, 0.25, 0.35], 0.6);
      }
      fallbacks.set(i, f.finish());
    }
    return fallbacks.get(i);
  };
  const formOf = (i, side) => stages.call(i, 'matter', side) || fallback(i);

  // ---------- state ----------
  const state = {
    t: clamp(params.t ?? params.at ?? 0, 0, TOTAL),
    decisions: {},
    seek: null,
    pending: 0,
    lookTarget: [0, 0],
    look: [0, 0],
    hex: params.hex,
    landed: -1,
    after: 0,
    rewind: null,
  };
  state.landed = locate(state.t).i;
  // The stages the visitor has been on, not merely jumped over: the capture holds no others.
  const seen = new Set();
  const visited = () => [...new Set([...seen, locate(state.t).i])].sort((a, b) => a - b);

  const entered = new WeakSet();
  const audio = createAudio();
  const sound = createSoundSwitch(audio, { frozen, show: (state) => ui.setSound(state) });
  // (a hidden tab is silent for a while: the button is told when it is seen again)
  audio.onchange = () => { if (!document.hidden) sound.tell(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(sound.tell, 400); });
  for (const type of GESTURES) addEventListener(type, (e) => sound.gesture(e), true);
  let actionNow = null;

  const keyOf = (i, action) => `${action.id}${i + 1}`;
  // The decision in force at this instant: the visitor's, the URL's, or the automatic one.
  function decisionFor(i, action, u) {
    if (!action) return null;
    const fixed = state.decisions[keyOf(i, action)] ?? params.decisions[keyOf(i, action)];
    if (fixed) {
      // an action that may be repeated keeps every attempt made so far
      const tries = fixed.tries?.filter((x) => x <= u);
      const at = tries ? tries.at(-1) : fixed.at ?? action.fixedAt ?? action.hintFrom ?? action.from;
      return at !== undefined && u >= at ? { value: fixed.value, at, by: 'visitor', ...(tries && { tries }) } : null;
    }
    return u >= action.auto ? { value: action.value ?? 1, at: action.auto, by: 'auto' } : null;
  }
  // Choices the packet records (tape volume, VLAN, port) reach the packet model from here.
  function choices() {
    const out = {};
    for (const [key, d] of Object.entries({ ...params.decisions, ...state.decisions })) {
      const name = key.replace(/\d+$/, '');
      if (name === 'volume' || name === 'vlan' || name === 'dport' || name === 'prio' || name === 'replica' || name === 'share') out[name] = d.value;
      // the layers placed in the image and the retries: every attempt, so the whole decision
      if (name === 'place' || name === 'retry') out[name] = d;
    }
    return out;
  }

  // screen pixels to -1..1 from the centre, y up
  const onScreen = (x, y) => [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2];
  function glideTo(target) {
    target = clamp(target, 0, TOTAL);
    if (!frozen) zoom.reset();
    state.after = 0;
    state.rewind = null;
    if (frozen) { state.t = target; dirty = true; return; }
    const span = Math.abs(target - state.t);
    state.pending = 0;
    state.seek = { from: state.t, to: target, age: 0, length: clamp(0.5 + span * 0.025, 0.6, 3.2) };
  }

  const on = {
    scrub(seconds) {
      if (frozen) return glideTo(state.t + seconds);
      state.seek = null;
      state.rewind = null;
      if (seconds < 0) state.after = 0;
      state.pending = clamp(state.pending + seconds, -12, 12);
    },
    step(seconds) { glideTo((state.seek?.to ?? state.t) + seconds); },
    jump(i) { glideTo(landing(i)); },
    // value: what a scene's own buttons chose; otherwise the cue's.
    act(value) {
      const at = locate(state.t);
      const action = actionNow;
      // The response only unfolds once the journey is in view.
      if (!action || stages.failed(at.i) || at.u < (action.id === 'unfold' || action.strict ? action.from : Math.min(action.from, 1))) return;
      const current = decisionFor(at.i, action, at.u);
      // Acting again once it has closed opens it again.
      const again = current && action.again?.(current, at.u);
      if (current && !again && at.u < current.at + (action.hold ?? Infinity)) return;
      const tries = again ? { tries: [...(current.tries ?? [current.at]), at.u] } : null;
      const chosen = value ?? action.value ?? 1;
      state.decisions[keyOf(at.i, action)] = { value: chosen, at: at.u, ...tries };
      stages.call(at.i, 'action', chosen, at.u);
      if (!action.quiet) audio.act(); // the scene may have its own answer
      dirty = true;
    },
    look(x, y) { if (!frozen) state.lookTarget = [x, y]; },
    // factor > 1 comes closer, towards the pointer; without one, towards the packet
    zoom(factor, x, y, now = false) {
      if (state.rewind) return;
      const at = x === undefined ? cubeAt : onScreen(x, y);
      zoom.by(factor, at, { limit: limitAt(locate(state.t)), now: now || frozen || calm() });
      asked = 3.5;
      dirty = true;
    },
    pan(dx, dy) {
      if (zoom.level === 1) return;
      zoom.pan((dx / innerWidth) * 2, (-dy / innerHeight) * 2);
      dirty = true;
    },
    unzoom() {
      if (frozen || calm()) zoom.set(1);
      else zoom.reset();
      dirty = true;
    },
    zoomed: () => lens.z > 1.01,
    hex(force) { state.hex = force ?? !state.hex; ui.hexOpen(state.hex); dirty = true; },
    sound() { sound.toggle(); },
    lang() {
      lang = lang === 'es' ? 'en' : 'es';
      remember();
      const q = new URLSearchParams(location.search);
      if (q.has('lang')) { q.set('lang', lang); history.replaceState(null, '', `?${q}`); }
      ui.setLanguage(lang, sound.state);
      terminal.relabel();
      dirty = true;
    },
    replay() {
      const at = locate(state.t);
      // a scene with a way back of its own takes it; otherwise the journey glides back
      const length = !frozen && !state.rewind ? stages.scene(at.i)?.back : 0;
      // a jump or a step still under way would bring the visitor back to the end
      state.seek = null;
      state.pending = 0;
      if (length) { state.rewind = { age: 0, length }; stages.ensure(0); zoom.reset(); }
      else if (!state.rewind) { state.decisions = {}; seen.clear(); glideTo(0); }
    },
  };
  const ui = createUI({ data, on, touch });
  ui.setLanguage(lang, 'off'); // the sound says how it is once the journey starts
  ui.hexOpen(state.hex);
  createInput(canvas, on);

  // ---------- the console ----------
  const decided = () => ({ ...params.decisions, ...state.decisions });
  // (a scene's own packet in hand keeps what the model recorded along the way)
  const packetNow = (i) => {
    const model = packetAt(i, choices());
    const own = stages.call(i, 'packet');
    return own ? { ...(model.record && { record: model.record }), ...(model.image && { image: model.image }), ...own } : model;
  };
  const terminal = createConsole({
    opener: document.getElementById('btn-console'),
    touch,
    state: () => ({ lang, stage: locate(state.t).i, packet: packetNow(locate(state.t).i) }),
    // (loaded when asked for: a scene's file that fails must not take the journey with it)
    async act(action, close) {
      if (action.type === 'capture') {
        const { downloadCapture } = await import('./scenes/10-arrival.capture.js');
        downloadCapture({ lang, data, history: decided(), seen: visited() });
      }
      // (what window.paquete.zoom does)
      if (action.type === 'zoom') {
        if (action.factor === null) on.unzoom();
        else on.zoom(action.factor, action.x, action.y);
      }
      if (action.type !== 'dport') return;
      // the choice of stage 5, made from here: go there to see it happen
      const { CUE_FROM } = await import('./scenes/05-atos.plan.js');
      state.decisions.dport5 = { value: action.value, at: CUE_FROM };
      glideTo(STARTS[4] + CUE_FROM - 1);
      setTimeout(close, 1500);
      dirty = true;
    },
  });

  // ---------- size and quality ----------
  const LEVELS = [
    { ratio: 0.7, matter: 0.55, samples: 0 },
    { ratio: 1, matter: 0.8, samples: 2 },
    { ratio: touch ? 1.5 : 1.75, matter: 1, samples: 4 },
  ];
  let level = params.quality ?? (touch ? 1 : 2);
  let width = 1;
  let height = 1;
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, LEVELS[level].ratio);
    renderer.setPixelRatio(1);
    width = Math.max(2, Math.round(innerWidth * ratio));
    height = Math.max(2, Math.round(innerHeight * ratio));
    renderer.setSize(width, height, false);
    post.resize(width, height, LEVELS[level].samples);
    matter.limit(LEVELS[level].matter);
    dirty = true;
  }
  resize();
  // Stages are also built for one orientation, which can change while upright() does not.
  const portraitNow = () => innerHeight > innerWidth;
  let turned = portraitNow();
  let turnedWords = false; // the size changed: the card's words are set down again once drawn
  addEventListener('resize', () => {
    resize();
    turnedWords = true;
    if (vertical === upright() && turned === portraitNow()) return;
    // the screen turned: the line and the stages built around it are laid out again
    vertical = upright();
    turned = portraitNow();
    layLine();
    for (const i of stages.held()) stages.drop(i);
    matter.forget();
    fallbacks.clear();
  });
  const pace = { sum: 0, frames: 0, good: 0 };
  // Judged over at least two seconds, however slow the frames are.
  function adapt(dt) {
    if (frozen || params.quality !== null || document.hidden || dt > 5) return;
    pace.sum += dt;
    pace.frames++;
    if (pace.sum < 2 || pace.frames < 3) return;
    const mean = pace.sum / pace.frames;
    pace.sum = pace.frames = 0;
    const budget = touch ? 1 / 30 : 1 / 60;
    if (mean > budget * 1.3 && level > 0) { level = mean > budget * 4 ? 0 : level - 1; pace.good = 0; resize(); }
    else if (mean < budget * 1.08 && level < 2 && ++pace.good >= 4) { level++; pace.good = 0; resize(); }
  }

  // ---------- one frame ----------
  const mixed = new THREE.Color();
  const blend = (a, b, k, into) => into.set(`#${a}`).lerp(mixed.set(`#${b}`), k);
  const hexOf = (a, b, k) => blend(a, b, k, new THREE.Color()).getHexString();
  const projector = new THREE.Vector3();
  let asked = 0; // seconds left of saying what the wheel does now
  let cubeAt = [0, 0]; // where the packet is on screen, without the lens
  let asking = false; // a scene was waiting for the visitor at the draw before
  const tint = new THREE.Color();

  // Screen box of a set of world points.
  function screenBox(points, size) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of points) {
      projector.copy(p).project(camera);
      const x = (projector.x * 0.5 + 0.5) * size.width, y = (0.5 - projector.y * 0.5) * size.height;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // What must stay uncovered: the whole line once unfolded, otherwise the cube and its layers.
  function subject(size, open, line) {
    camera.updateMatrixWorld();
    cube.group.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const around = (centre, radius) => [right, up].flatMap((axis) => [-1, 1].map((s) => centre.clone().addScaledVector(axis, s * radius)));
    const points = [];
    if (line) {
      for (let s = 0; s <= 9; s += 0.125) points.push(new THREE.Vector3().fromArray(journeyPoint(s, vertical)));
      for (let s = 0; s <= 9; s++) points.push(...around(new THREE.Vector3().fromArray(journeyPoint(s, vertical)), 16));
      return screenBox(points, size);
    }
    points.push(...around(cube.group.position, 1.6 * cube.group.scale.x));
    if (open > 0.02) {
      for (const p of cube.panes()) {
        if (p.body) continue;
        const half = 0.35 + 0.65 * open;
        for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) {
          points.push(new THREE.Vector3(p.centre[0] * open + sx * p.w * half, p.centre[1] * open + sy * p.h * half, p.centre[2] * open).applyMatrix4(cube.group.matrixWorld));
        }
      }
    }
    const box = screenBox(points, size);
    // room for the layer names
    box.y -= 24 * open;
    box.h += 48 * open;
    return box;
  }
  let framing = null;
  // Place the cube where the shot wants it; then, if words are on screen (or the packet is
  // open), move and zoom just enough that nothing covers it and nothing leaves the frame.
  function compose(at, size, shot, { open, unfold, hint }) {
    const line = unfold > 0 || revealAt(at.t) > 0.97;
    const d0x = -shot.x * size.width / 2, d0y = shot.y * size.height / 2;
    camera.setViewOffset(size.width, size.height, d0x, d0y, size.width, size.height);
    camera.updateProjectionMatrix();
    const { top, bottom, words } = ui.reserved(at, { failed: stages.failed(at.i), unfold, hint });
    framing = null;
    // while pulling out, ease into keeping the whole line inside the frame
    const pull = line ? 1 : smooth(0.6, 0.97, revealAt(at.t));
    if (!words && open <= 0 && pull <= 0) return;
    const box = subject(size, open, pull > 0);
    const alone = fit(box, { x: 8, y: top, w: size.width - 16, h: bottom - top }, size.width, size.height, Math.max(pull, Math.min(1, open * 2)));
    let { zoom, dx, dy } = alone;
    if (words) {
      const free = freeArea({ ...size, top, bottom, words: words.box, centred: words.centred });
      const beside = fit(box, free, size.width, size.height, 1);
      zoom = lerp(alone.zoom, beside.zoom, words.k);
      dx = lerp(alone.dx, beside.dx, words.k);
      dy = lerp(alone.dy, beside.dy, words.k);
    }
    camera.zoom = zoom;
    camera.setViewOffset(size.width, size.height, dx + d0x * zoom, dy + d0y * zoom, size.width, size.height);
    camera.updateProjectionMatrix();
    framing = { id: words?.id ?? null, words: words?.box ?? null, top, size, open, line: pull > 0 };
  }

  // a scene is asking for the first picture (on its way back, played or frozen)
  let looking = false;
  const stale = () => !(still?.width === canvas.width && still.height === canvas.height && still.dataset.lang === lang);
  function draw() {
    const at = locate(state.t);
    const { i, u, from, to, mix } = at;

    const wanted = new Set([from, to, i]);
    if (state.rewind || looking) wanted.add(0);
    // looking ahead at the start must not let go of what is on screen
    if (peeking) for (const j of stages.held()) wanted.add(j);
    if (i + 1 < STAGES.length) wanted.add(i + 1);
    stages.keep(wanted);

    const k = ease(mix);
    // a scene may hand over a different form from the one it received
    matter.set(0, formOf(from, 'out'));
    matter.set(1, formOf(to, 'in'));

    const lookA = stages.scene(from)?.look ?? LOOKS[from];
    const lookB = stages.scene(to)?.look ?? LOOKS[to];
    const reveal = revealAt(at.t);

    const scene = stages.scene(i);
    const action = scene?.cue ?? null;
    actionNow = action;
    const decision = decisionFor(i, action, u);
    const size = { width: innerWidth, height: innerHeight };
    const portrait = size.height > size.width;
    const shot = shotAt(at.t, { calm: calm(), portrait, vertical, aspect: size.width / size.height });
    const limit = limitAt(at);
    zoom.reach(reachAt(at));
    // (a replay asked for while closer eases out: the way back sets no limit of its own)
    Object.assign(lens, { on: true }, peeking ? { z: 1, x: 0, y: 0 } : zoom.view(state.rewind ? undefined : limit));
    // scenes that pin names to the picture may want to know it is being looked at closer
    camera.userData.lens = lens;
    camera.aspect = size.width / size.height;
    camera.fov = shot.fov;
    camera.zoom = 1;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.position.fromArray(shot.position);
    camera.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    camera.lookAt(...shot.target);
    camera.rotateY((-state.look[0] * 0.3) / lens.z);
    camera.rotateX((-state.look[1] * 0.16) / lens.z);

    let open = 0;
    let unfold = 0;
    let nudge = null;
    let shrink = 1;
    let showMatter = true;
    const rewritten = {}; // bytes a scene is still rewriting in the cube
    let squash = null;
    let split = 0;
    let scan = null;
    let sealed = 0;
    const lights = []; // where scenes light their world from the packet
    let staged = false;
    let portal = null;
    for (const j of stages.held()) {
      const ctx = stages.ctx(j);
      const onScreen = j === from || j === to;
      if (ctx) ctx.group.visible = onScreen && !stages.failed(j);
      if (!onScreen) { if (entered.delete(stages.scene(j))) stages.call(j, 'leave'); continue; }
      const present = stages.scene(j);
      if (present && !entered.has(present)) { entered.add(present); stages.call(j, 'enter'); }
      const frame = { t: at.t, u: j === i ? u : j < i ? STAGES[j].dur + u : u - STAGES[i].dur, dur: STAGES[j].dur, mix: from === to ? 0 : mix,
        decision: j === i ? decision : null, choices: choices(), lang, calm: calm(), camera, quality: level, height,
        // the scene coming in may draw what this one hands over, before the hand-over is done
        covered: j === from && from !== to && !!stages.scene(to)?.covers,
        // what the visitor has done so far, how long the piece has rested at its end, and how far back it has gone
        opening: still?.opening, history: { ...params.decisions, ...state.decisions }, after: state.after, rewind: state.rewind ? clamp(state.rewind.age / state.rewind.length) : undefined, seen: visited() };
      const out = stages.call(j, 'update', frame);
      if (j === i) staged = out?.staged === true;
      if (j === i) portal = out?.portal ?? null;
      // one that failed half way through is not left half drawn behind what stands in for it
      if (ctx && stages.failed(j)) ctx.group.visible = false;
      if (j === i) shrink = out?.scale ?? 1;
      if (j === from && from !== to) stages.call(j, 'transitionOut', frame, k);
      if (out?.bytes) rewritten[j] = out.bytes;
      if (out?.light) lights.push(out.light);
      if (j === i && out) { open = out.open ?? 0; unfold = out.unfold ?? 0; nudge = out.cube ?? null; squash = out.squash ?? null; split = out.split ?? 0; scan = out.scan ?? null; sealed = out.sealed ?? 0; at.card = out.card; }
      // the scene on screen, or one still handing over, may draw the matter itself
      if ((j === i || (j === from && from !== to)) && out?.matter === false) showMatter = false;
      // and the one coming in may already have drawn those very boxes itself
      if (j === to && from !== to && out?.covers) showMatter = false;
    }
    // a scene may move the cube from its place, or hide the shared matter while it draws its own
    matter.mesh.visible = showMatter;

    camera.updateMatrixWorld();

    const time = calm() ? at.t * 0.3 : at.t;
    const home = pointAt(stageCoord(at.t));
    cube.group.position.set(home[0], home[1] + Math.sin(time * 0.8) * 0.08, home[2]);
    if (nudge) cube.group.position.x += nudge[0], cube.group.position.y += nudge[1], cube.group.position.z += nudge[2];
    // Seen from far away it stays a bright point at the end of the line.
    // a scene that frames its own view also sizes the packet in it
    cube.group.scale.setScalar(staged ? shrink : lerp(1, 9, reveal) * (1 - unfold * 0.25) * shrink);
    const accent = hexOf(lookA.accent, lookB.accent, k);
    const mu = matter.uniforms;
    blend(lookA.key, lookB.key, k, mu.uKey.value);
    // the air lights up a little while the world is in pieces, so it never goes flat black
    const surge = Math.sin(Math.PI * (from === to ? 0 : mix)) ** 2;
    blend(lookA.haze, lookB.haze, k, sky.uniforms.uHaze.value).multiplyScalar(1 + 1.2 * surge);
    const heading = mix > 0.5 ? to : from;
    const chosen = choices();
    // a scene may say which of its packets is in hand (a retransmission, say), and may still
    // be rewriting its bytes
    const bytesOf = (j) => stages.call(j, 'packet') ?? packetAt(j, chosen);
    const packet = bytesOf(heading);
    const inCube = (j) => {
      const p = bytesOf(j);
      return rewritten[j] ? { ...p, bytes: rewritten[j] } : p;
    };
    // going back to the start, it is rewritten into the packet of 1986 and stands as it did then
    const pose = portal?.pose ?? 0;
    cube.update({ pose, turn: still?.opening.turn, from: inCube(from), to: inCube(pose ? 0 : to), mix: pose || (from === to ? 0 : mix), eraFrom: from, eraTo: pose ? 0 : to,
      style: stages.scene(heading)?.style ?? 0, open, time: pose === 1 ? 0 : time,
      // half way between two colours it would turn grey: keep it saturated
      tint: blend(GLASS_TINT[from], pose ? GLASS_TINT[0] : GLASS_TINT[to], pose || k, tint).offsetHSL(0, 0.7 * surge, 0), t: pose === 1 ? 0 : at.t, haze: sky.uniforms.uHaze.value, key: mu.uKey.value,
      background: post.background, width, height, portrait, camera, split, scan, sealed });
    // a scene may flatten the cube against what it hits (width, height)
    if (squash) cube.group.scale.x *= squash[0], cube.group.scale.y *= squash[1], cube.group.scale.z *= squash[2] ?? 1;
    const hint = ui.hintAt(at, { action, decision, failed: stages.failed(i) });
    // a choice waiting to be made is shown as the author framed it
    if (!peeking) {
      if (hint.v > 0 && !asking && !frozen) zoom.reset();
      asking = hint.v > 0;
    }
    focused(false);
    if (staged) framing = null;
    else compose(at, size, shot, { open, unfold, hint });
    // from 1986 to 2006 the cube is kept in the frame, and what it lights moves with it
    const kept = keepInFrame(camera, cube.group.position.toArray(), at.t, calm());
    cube.group.position.x += kept[0], cube.group.position.y += kept[1], cube.group.position.z += kept[2];
    for (const light of lights) light.x += kept[0], light.y += kept[1], light.z += kept[2];
    projector.copy(cube.group.position).project(camera);
    cubeAt = [clamp(projector.x, -1, 1), clamp(projector.y, -1, 1)];
    focused(true);

    mu.uGrammar.value = from;
    mu.uCube.value.copy(cube.group.position);
    mu.uResY.value = height;
    mu.uMix.value = from === to ? 0 : mix;
    mu.uTime.value = time;
    mu.uCalm.value = calm() ? 1 : 0;
    mu.uDensity.value = lerp(lerp(lookA.density, lookB.density, k), 0.0004, reveal);
    blend(lookA.rim, lookB.rim, k, mu.uRim.value);
    blend(lookA.haze, lookB.haze, k, mu.uFog.value).multiplyScalar(0.55);

    blend(lookA.bg, lookB.bg, k, sky.uniforms.uBg.value);
    projector.copy(cube.group.position).project(camera);
    sky.uniforms.uFocus.value.set(projector.x * 0.5 + 0.5, projector.y * 0.5 + 0.5);
    sky.uniforms.uAspect.value = camera.aspect;
    projector.set(camera.position.x, camera.position.y - 2, camera.position.z - 1000).project(camera);
    sky.uniforms.uHorizon.value = clamp(projector.y * 0.5 + 0.5, -0.5, 1.5);

    dust.uniforms.uColor.value.set(`#${accent}`).multiplyScalar(0.4 * (1 - reveal * 0.6));
    dust.uniforms.uScale.value = (height * camera.zoom * lens.z) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    dust.uniforms.uTime.value = time;
    journey.uniforms.uReveal.value = reveal;
    journey.uniforms.uTime.value = time;
    journey.mesh.visible = reveal > 0 && !staged;
    rings.update(staged ? 0 : reveal, camera);

    post.render(world, cube.scene, camera, {
      seed: Math.floor(at.t * 24) % 997,
      aberration: 0.009 + (calm() ? 0 : surge * (lookA.surge ?? 0.018)),
      bloom: 1 - reveal * 0.25,
    });

    ui.update({
      at, packet, panes: cube.panes(), open, unfold, action, decision, failed: stages.failed(i), reveal: staged ? 0 : reveal, heading,
      project(what) {
        if (typeof what === 'number') projector.fromArray(journeyPoint(what, vertical));
        else {
          cube.group.updateMatrixWorld();
          projector.fromArray(what).applyMatrix4(cube.group.matrixWorld);
        }
        projector.project(camera);
        return [(projector.x * 0.5 + 0.5) * size.width, (0.5 - projector.y * 0.5) * size.height];
      },
    });
    // (the still of the opening is drawn without a sound: the journey has not moved)
    if (!peeking) audio.update({ t: at.t, from, to, mix: from === to ? 0 : mix, stage: i, u, ownTape: scene?.ownTape, decision });
    // a scene with sounds of its own plays them on the same output
    if (!peeking) {
      looking = !!portal;
      if (!portal) dropStill();
      // once the start is there, copy it and draw this instant again with it
      else if (stale() && stages.scene(0)) {
        takeStill();
        draw();
        return;
      }
      stages.call(i, 'sound', audio.graph(i));
      ui.zoomShow(lens.z, asked > 0, limitAt(at) < 1.05);
      placeStill(portal);
      lastWord(i);
    }
  }

  // Whatever happens to the last scene, the answer is shown.
  let plain = null;
  function lastWord(i) {
    const needed = i === STAGES.length - 1 && stages.failed(i);
    if (!needed && !plain) return;
    plain ??= import('./scenes/10-arrival.plain.js');
    plain.then((m) => (needed ? m.showPlain(data, lang) : m.hidePlain())).catch((error) => console.error(error));
  }

  // The way back ends on the real first picture: it is drawn and copied in one go, never shown,
  // and the scene places the copy in its window. At full size it is pixel for pixel what the
  // start draws next, so there is no cut and no dissolve.
  let still = null;
  let peeking = false;
  function takeStill() {
    const kept = { t: state.t, rewind: state.rewind, decisions: state.decisions, after: state.after };
    Object.assign(state, { t: 0, rewind: null, decisions: {}, after: 0 });
    peeking = true;
    // twice: the shot is framed against the words the draw before left on screen, and those of
    // the end are not those of the opening
    draw();
    draw();
    peeking = false;
    still ??= document.createElement('canvas');
    still.width = canvas.width;
    still.height = canvas.height;
    still.getContext('2d').drawImage(canvas, 0, 0);
    still.dataset.lang = lang;
    still.setAttribute('aria-hidden', 'true');
    // where the packet is in it, and how large, so that a scene can bring its own there
    camera.updateMatrixWorld();
    const at = cube.group.position.clone().project(camera);
    const depth = -cube.group.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
    still.opening = { x: at.x, y: at.y, size: cube.group.scale.x / (depth * Math.tan((camera.fov * Math.PI) / 360)),
      turn: cube.turn() };
    still.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:0';
    canvas.after(still);
    Object.assign(state, kept);
  }
  function dropStill() {
    still?.remove();
    still = null;
  }
  // portal: { x, y (screen centre of the window), scale (1 = the whole screen), opacity,
  //   mask: null or the soft oval { x, y, rx, ry } it is seen through, in screen pixels }
  function placeStill(portal) {
    if (!still) return;
    const mask = portal?.mask;
    let shape = 'none';
    if (mask) {
      // the oval is given on screen; the picture is scaled about its own middle
      const s = portal.scale;
      const mx = (mask.x - portal.x) / s + innerWidth / 2, my = (mask.y - portal.y) / s + innerHeight / 2;
      shape = `radial-gradient(ellipse ${(mask.rx / s).toFixed(1)}px ${(mask.ry / s).toFixed(1)}px at ${mx.toFixed(1)}px ${my.toFixed(1)}px, #000 58%, transparent 100%)`;
    }
    still.style.maskImage = shape;
    still.style.opacity = String(portal?.opacity ?? 0);
    if (portal) still.style.transform = portal.scale === 1 && portal.x === innerWidth / 2 && portal.y === innerHeight / 2 ? 'none'
      : `translate(${(portal.x - innerWidth / 2).toFixed(2)}px, ${(portal.y - innerHeight / 2).toFixed(2)}px) scale(${portal.scale.toFixed(5)})`;
  }

  function home() {
    Object.assign(state, { decisions: {}, t: 0, after: 0, rewind: null, seek: null, pending: 0, landed: 0 });
    seen.clear();
    draw();
    // the words of the opening come up over the picture already there
    document.getElementById('intro')?.animate([{ opacity: 0 }, {}], 900);
  }

  // ---------- loop ----------
  let last = null;
  let running = true;
  let settled = false;
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    // real time, so a slow machine sees the same film; capped only against long stalls
    const dt = last === null ? 0 : Math.min(1, (now - last) / 1000);
    adapt(last === null ? 0 : (now - last) / 1000);
    last = now;
    if (!frozen) {
      if (state.rewind) {
        state.rewind.age += dt;
        if (state.rewind.age >= state.rewind.length && (stages.scene(0) || stages.failed(0))) home();
      } else if (state.seek) {
        const s = state.seek;
        s.age += dt;
        state.t = lerp(s.from, s.to, ease(s.age / s.length));
        if (s.age >= s.length) state.seek = null;
      } else {
        const take = state.pending * (1 - Math.exp(-7 * dt));
        state.pending -= take;
        if (state.t >= TOTAL && take >= 0) state.after += dt;
        state.t = clamp(state.t + dt + take, 0, TOTAL);
      }
      const at = locate(state.t);
      // (a jump on its way passes through stages without showing them)
      if (!state.seek && (at.i === 0 || at.u >= IN)) seen.add(at.i);
      // A failed stage is passed through quickly.
      if (stages.failed(at.i) && !state.seek && at.from === at.to && at.i < STAGES.length - 1) {
        glideTo(landing(at.i + 1));
      }
      if (at.i !== state.landed && at.u > IN) {
        if (at.i === state.landed + 1) audio.hit();
        state.landed = at.i;
      }
      zoom.step(dt, limitAt(at), calm());
      asked -= dt;
      state.look = state.look.map((v, n) => lerp(v, calm() ? 0 : state.lookTarget[n], 1 - Math.exp(-4 * dt)));
    } else if (!dirty) {
      return;
    }
    dirty = false;
    try {
      draw();
      document.body.classList.remove('booting');
      // Ready once what is on screen is really there.
      const at = locate(state.t);
      if ([at.from, at.to].every((j) => stages.scene(j) || stages.failed(j)) && !(looking && !still && !stages.failed(0))) {
        // words are laid out against what the draw before left on screen: a frozen instant
        // is drawn once more, so that it does not depend on how the load went
        if (frozen && !settled) { settled = true; dirty = true; }
        else document.body.dataset.ready = String(at.t.toFixed(2));
        if (turnedWords) { turnedWords = false; ui.resized(); }
      } else dirty = true;
    } catch (error) {
      console.error(error);
      running = false;
      refuse('lost');
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    running = false;
    refuse('lost');
  });
  addEventListener('keyup', () => { dirty = true; });

  // For checks: the state, and a way to draw an instant without waiting for the loop.
  window.paquete = {
    // Where the words and the subject ended up, to check that they never overlap.
    layout() {
      return framing && { id: framing.id, words: framing.words, top: framing.top, subject: subject(framing.size, framing.open, framing.line) };
    },
    render(t) {
      state.t = clamp(t, 0, TOTAL);
      draw();
      document.body.classList.remove('booting');
    },
    // how far back along its own way the last scene is (0..1), for checks
    back(k) {
      const length = stages.scene(STAGES.length - 1)?.back ?? 1;
      state.rewind = k === null ? null : { age: k * length, length };
      if (k !== null) stages.ensure(0);
      draw();
    },
    // look closer, as the wheel does; x and y in screen pixels (the packet, if not given)
    zoom(factor, x, y) { on.zoom(factor, x, y, true); draw(); },
    get lens() { return { z: lens.z, x: lens.x, y: lens.y }; },
    get t() { return state.t; },
    get held() { return stages.held(); },
    get memory() { return { ...renderer.info.memory }; },
    get level() { return level; },
    // the packet in hand, and every frame sent at a stage (a retransmission keeps both)
    packet: () => packetNow(locate(state.t).i),
    frames: (stage = locate(state.t).i) => framesAt(stage, choices()),
  };

  const first = locate(state.t);
  stages.keep(new Set([first.from, first.to, first.i])).then(() => {
    // In frozen mode, wait for the fonts so the glyphs are the same every time.
    requestAnimationFrame(tick);
    sound.start();
  });
}

start();
