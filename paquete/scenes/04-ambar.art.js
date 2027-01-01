// The aisle of stage 4: two rows of racks with real fronts, the raised floor that reflects
// them, cold air coming up through it, the fibre trays overhead, the light at the far end,
// and the traffic. Every activity light is one end of a frame train that can be seen on
// the fibre: the same numbers drive both.
import { rng, smooth } from '../core/math.js';
import {
  FLOOR, RACKS, SWITCH, VLANS, VLAN_HEX, FLOW_SPEED, TRAY, PATH, rackZ, unitY, devices, flows,
} from './04-ambar.plan.js';

const f = (n) => n.toFixed(4);
export const linear = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));
const vec = (hex) => `vec3(${linear(hex).map(f).join(', ')})`;

export const ATLAS = { w: 1024, h: 1024, row: 112 };
export const ROWS = { srv1: 0, srv2: 1, switch: 3, patch: 4, blank: 5, store: 6 };
export const FACE_X = RACKS.face - 0.012;
export const WIDE = 2.26; // of a device front

export const COMMON = /* glsl */`
precision highp float;
#define FLOOR ${f(FLOOR)}
#define SPEED ${f(FLOW_SPEED)}
uniform float uTime, uWave, uChosen, uCalm, uPower, uLeave;
uniform vec3 uCam, uCube, uOrigin;
const vec3 COLD = vec3(0.36, 0.66, 1.0);
const vec3 SW = vec3(${SWITCH.centre.map(f).join(', ')});

vec3 vlanColor(float v) { return v < 15.0 ? ${vec(VLAN_HEX[10])} : v < 25.0 ? ${vec(VLAN_HEX[20])} : ${vec(VLAN_HEX[30])}; }
// how much of the chosen path's state has reached a place: 0 before the wave, 1 behind it
float waved(vec3 p) { return uWave < 0.0 ? 0.0 : smoothstep(0.0, 2.5, uWave - distance(p, SW)); }
// what a light of VLAN v does once the wave is past: its own colour stays, the rest go dark
// (reduced motion: gentler, so that turning past them does not flicker)
float kept(float v, vec3 p) { return mix(1.0, abs(v - uChosen) < 1.0 ? 2.1 - 1.25 * uCalm : 0.04, waved(p)); }

float front_(vec3 p) {
  float w = distance(p, SW) - uWave;
  return exp(-w * w * 0.45) * step(0.0, uWave) * (1.0 - uCalm) * (1.0 - uLeave);
}

// light in the aisle: two strips overhead, the doorway at the far end, the packet itself
vec3 lit(vec3 p, vec3 n, vec3 albedo, float gloss) {
  vec3 V = normalize(uCam - p);
  vec3 R = reflect(-V, n);
  vec3 up = vec3(clamp(p.x, -1.1, 1.1), 5.1, p.z + 0.5) - p;
  float fall = 1.0 / (1.0 + dot(up, up) * 0.028);
  vec3 col = albedo * COLD * (max(dot(n, normalize(up)), 0.0) * 1.7 * fall + 0.16 + 0.12 * max(n.y, 0.0));
  // the strips seen in polished metal: long bright lines
  if (R.y > 0.02) {
    vec3 hit = p + R * ((5.1 - p.y) / R.y);
    col += COLD * gloss * 0.35 * exp(-pow(abs((abs(hit.x) - 1.1) * 2.2), 2.0)) * exp(-length(hit - p) * 0.09);
  }
  vec3 door = vec3(0.0, 0.0, -39.0) - p;
  float far = 1.0 / (1.0 + dot(door, door) * 0.0035);
  vec3 D = normalize(door);
  col += COLD * far * (albedo * max(dot(n, D), 0.0) * 1.5 + gloss * pow(max(dot(R, D), 0.0), 7.0) * 0.55);
  vec3 c = uCube - p;
  col += vec3(0.05, 0.6, 0.85) * (albedo * 2.6 + gloss * 0.03) * max(dot(n, normalize(c)), 0.0) / (1.0 + dot(c, c) * 0.35);
  // the front of the change, sweeping every surface as it passes
  col += vlanColor(uChosen) * front_(p) * (albedo * 5.5 + 0.022);
  return col;
}
// cold air thickens with distance and takes the light of the far end
vec3 air(vec3 col, vec3 p) {
  float d = length(uCam - p);
  float fog = 1.0 - exp(-pow(d / 46.0, 1.7));
  vec3 haze = mix(vec3(0.002, 0.008, 0.018), vec3(0.02, 0.07, 0.11), smoothstep(-8.0, -36.0, p.z));
  return mix(col, haze, fog) * uPower;
}
`;

// ---------- the drawing of the fronts ----------
// red: how pale the metal is; green: how polished; blue: how deep (a hole, a port)
function paintFronts() {
  const c = document.createElement('canvas');
  c.width = ATLAS.w;
  c.height = ATLAS.h;
  const g = c.getContext('2d');
  const r = rng(4100);
  const ink = (a, gl, deep = 0) => `rgb(${a | 0},${gl | 0},${deep | 0})`;
  const box = (x, y, w, h, style) => { g.fillStyle = style; g.fillRect(x, y, w, h); };
  // a raised part: its own face, a lit upper edge and a shadow below
  const raised = (x, y, w, h, tone = 84, gloss = 110) => {
    box(x, y + h, w, 4, ink(12, 30, 80));
    box(x, y, w, h, ink(tone, gloss));
    box(x, y, w, 2, ink(tone + 70, 220));
    box(x, y, 2, h, ink(tone + 30, 150));
  };
  const hole = (x, y, rad) => {
    g.fillStyle = ink(105, 170);
    g.beginPath(); g.arc(x, y + 1.2, rad, 0, 7); g.fill();
    g.fillStyle = ink(3, 0, 255);
    g.beginPath(); g.arc(x, y - 0.4, rad, 0, 7); g.fill();
  };
  const vents = (x, y, w, h, step = 11) => {
    box(x, y, w, h, ink(46, 70, 40));
    for (let j = 0, row = y + step / 2; row < y + h - 3; j++, row += step * 0.87) {
      for (let col = x + step / 2 + (j % 2) * step / 2; col < x + w - 3; col += step) hole(col, row, step * 0.37);
    }
  };
  const screw = (x, y) => {
    g.fillStyle = ink(130, 230);
    g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
    box(x - 5, y - 1.2, 10, 2.4, ink(20, 40, 100));
  };
  const port = (x, y, w, h) => {
    box(x - 2, y - 2, w + 4, h + 4, ink(150, 230));
    box(x, y, w, h, ink(2, 0, 255));
    box(x + w * 0.25, y + h - 5, w * 0.5, 5, ink(60, 90, 120));
  };
  const face = (row, units) => {
    const y = row * ATLAS.row, h = units * ATLAS.row;
    box(0, y, ATLAS.w, h, ink(62, 96));
    for (let i = 0; i < 260 * units; i++) box(r() * ATLAS.w, y + r() * h, 30 + r() * 220, 1, ink(44 + r() * 46, 60 + r() * 90));
    box(0, y, ATLAS.w, 3, ink(165, 235));
    box(0, y + h - 6, ATLAS.w, 6, ink(8, 20, 130));
    // the flanges that bolt it to the rack
    for (const x of [0, ATLAS.w - 38]) {
      raised(x + 2, y + 6, 34, h - 14, 96, 150);
      screw(x + 19, y + 22);
      screw(x + 19, y + h - 24);
    }
    return { y, h };
  };
  const bay = (x, y, w, h) => {
    box(x - 3, y - 3, w + 6, h + 6, ink(6, 10, 160));
    raised(x, y, w, h - 4, 70, 120);
    vents(x + 8, y + 9, w * 0.56, h - 24, 9);
    raised(x + w * 0.66, y + 12, w * 0.26, h - 32, 112, 190);
    box(x + w * 0.69, y + 18, w * 0.2, 3, ink(10, 20, 120));
  };
  {
    const { y } = face(ROWS.srv1, 1);
    for (let i = 0; i < 4; i++) bay(56 + i * 128, y + 14, 118, 84);
    vents(580, y + 14, 300, 82);
    raised(896, y + 30, 48, 48, 100, 180);
    hole(920, y + 54, 9);
    raised(956, y + 38, 24, 36, 150, 120);
  }
  {
    const { y } = face(ROWS.srv2, 2);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) bay(52 + i * 92, y + 16 + j * 100, 84, 90);
    vents(800, y + 18, 176, 186, 14);
  }
  {
    const { y } = face(ROWS.switch, 1);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 24; i++) port(60 + i * 31 + Math.floor(i / 8) * 14, y + 24 + j * 40, 24, 28);
    for (let i = 0; i < 4; i++) port(866 + (i % 2) * 60, y + 24 + Math.floor(i / 2) * 40, 46, 26);
  }
  {
    const { y } = face(ROWS.patch, 1);
    box(56, y + 16, 910, 18, ink(150, 40));
    for (let i = 0; i < 24; i++) {
      for (let k = 0; k < 4; k++) box(64 + i * 37 + k * 6, y + 22 + (k % 2) * 3, 4, 5, ink(30, 20));
      port(62 + i * 37 + Math.floor(i / 6) * 6, y + 46, 27, 36);
    }
  }
  {
    const { y } = face(ROWS.blank, 1);
    for (let i = 0; i < 3; i++) vents(90 + i * 295, y + 34, 250, 44, 10);
  }
  {
    const { y } = face(ROWS.store, 3);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) bay(56 + i * 154, y + 16 + j * 102, 144, 94);
  }
  return c;
}

// where the little lights of each kind of front are: [across 0..1, up 0..1]
function lightsOf(type) {
  const out = [];
  const at = (px, py, units, link) => out.push([px / ATLAS.w, 1 - py / (units * ATLAS.row), link]);
  if (type === 'srv1') {
    for (let i = 0; i < 4; i++) at(56 + i * 128 + 108, 88, 1, 0);
    at(920, 22, 1, 1); at(968, 24, 1, 0);
  } else if (type === 'srv2') {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) at(52 + i * 92 + 72, 98 + j * 100, 2, 0);
    at(988, 24, 2, 1);
  } else if (type === 'switch') {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 24; i += 1) at(72 + i * 31 + Math.floor(i / 8) * 14, j ? 101 : 14, 1, i % 3 === 0 ? 1 : 0);
  } else if (type === 'patch') {
    for (let i = 0; i < 24; i += 5) at(76 + i * 37 + Math.floor(i / 6) * 6, 94, 1, 1);
  } else if (type === 'store') {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) at(56 + i * 154 + 130, 100 + j * 102, 3, 0);
  }
  return out;
}

const DEVICE_VERT = /* glsl */`
attribute vec4 aAt, aBox; // x y z side ; height row units shade
uniform float uIn;
varying vec3 vP, vN, vLocal;
varying vec4 vBox;
varying float vSide;
void main() {
  // it comes up course by course, the near racks first
  float order = clamp((9.0 - aAt.z) / 46.0, 0.0, 1.0) * 0.55 + clamp((aAt.y - FLOOR) / 8.0, 0.0, 1.0) * 0.45;
  float k = smoothstep(0.0, 1.0, clamp(uIn * 1.6 - order * 0.6, 0.0, 1.0));
  vec3 size = vec3(1.2, aBox.x * k, ${f(WIDE)});
  vec3 p = aAt.xyz + vec3(aAt.w * 0.6, 0.0, 0.0) + position * size;
  p *= step(0.001, k);
  vP = p;
  vN = normal;
  vLocal = position;
  vBox = aBox;
  vSide = aAt.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const FRONT = /* glsl */`
uniform sampler2D uFronts;
// across and up are 0..1 over the front of a device
vec3 front(vec3 p, vec3 n, float across, float up, float row, float units, float shade, float side) {
  vec2 uv = vec2(across, 1.0 - (row + (1.0 - up) * units) * ${f(ATLAS.row / ATLAS.h)});
  vec4 t = texture2D(uFronts, uv);
  float deep = t.b;
  vec3 metal = mix(vec3(0.010, 0.013, 0.018), vec3(0.20, 0.23, 0.27), t.r * t.r * 1.8) * shade;
  vec3 col = lit(p, n, metal, t.g * t.g * (1.0 - deep));
  return col * (1.0 - deep * 0.85);
}
`;

const DEVICE_FRAG = /* glsl */`
${FRONT}
varying vec3 vP, vN, vLocal;
varying vec4 vBox;
varying float vSide;
void main() {
  vec3 n = vN;
  // both worked out for every pixel: the texture is never read inside a branch
  float across = vSide > 0.0 ? vLocal.z + 0.5 : 0.5 - vLocal.z;
  vec3 drawn = front(vP, n, across, vLocal.y + 0.5, vBox.y, vBox.z, vBox.w, vSide);
  // lids and flanks: plain sheet, a bright fold along the front edge
  vec3 sheet = lit(vP, n, vec3(0.022, 0.027, 0.035) * vBox.w, 0.35);
  sheet += COLD * (1.0 - smoothstep(0.0, 0.025, (vLocal.x * vSide + 0.5) * 1.2)) * 0.05;
  vec3 col = mix(sheet, drawn, step(n.x * vSide, -0.5));
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;

// ---------- the little lights ----------
const LED_VERT = /* glsl */`
attribute vec4 aLed, aFlow; // x y z side ; period, start, burst, vlan
attribute float aLink;
uniform float uMirror, uRes, uSurge;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  float side = aLed.w;
  vec3 p = aLed.xyz;
  float since = mod(uTime - aFlow.y, aFlow.x);
  float train = step(since, aFlow.z);
  // frames within the train: the light answers to each one, shallowly, because a zoomed view
  // makes one lamp large enough to flash
  float frame = uCalm > 0.5 ? 1.0 : 0.75 + 0.25 * step(0.38, fract(since * 7.0));
  float level = (aLink > 0.5 ? 0.55 : 0.07 + train * frame * 1.9) * (1.0 + uSurge * 2.0) * (1.0 - 0.3 * uCalm) + front_(p) * 1.6;
  vec3 c = vlanColor(aFlow.w);
  vColor = c * level * kept(aFlow.w, p) * uPower * (1.0 - uLeave);
  float d = distance(uCam, p);
  vColor *= exp(-pow(d / 50.0, 1.7));
  // never smaller than a pixel and a half: dimmer instead of sparkling
  float unit = d / (projectionMatrix[1][1] * uRes * 0.5);
  vec2 size = vec2(0.056, 0.032) * (1.0 + uSurge * 0.8);
  vec2 drawn = max(size, vec2(unit * 1.5));
  vColor *= (size.x * size.y) / (drawn.x * drawn.y) * 0.5 + 0.5;
  vec2 grow = uMirror > 0.5 ? vec2(2.6, 7.0) : vec2(1.0);
  p.z += position.x * drawn.x * grow.x;
  p.y += position.y * drawn.y;
  if (uMirror > 0.5) p.y = 2.0 * FLOOR - p.y + position.y * drawn.y * (grow.y - 1.0);
  vUv = uv - 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const LED_FRAG = /* glsl */`
uniform float uMirror;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  float a = uMirror > 0.5 ? exp(-dot(vUv, vUv) * 14.0) * 0.085 : 1.0 - smoothstep(0.3, 0.5, max(abs(vUv.x), abs(vUv.y))) * 0.6;
  gl_FragColor = vec4(vColor * a * 1.25, 1.0);
}`;

// ---------- the fibre ----------
const FIBRE_VERT = /* glsl */`
attribute float aS;
attribute vec4 aFlow;
varying vec3 vP, vN;
varying vec4 vFlow;
varying float vS;
void main() {
  vec3 p = position;
  // the trays are lifted out when the room is taken apart
  p.y += uLeave * uLeave * 60.0;
  vP = p;
  vN = normal;
  vS = aS;
  vFlow = aFlow;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FIBRE_FRAG = /* glsl */`
varying vec3 vP, vN;
varying vec4 vFlow;
varying float vS;
void main() {
  float since = mod(uTime - vFlow.y - vS / SPEED, vFlow.x);
  float train = step(since, vFlow.z) * smoothstep(0.0, 0.015, since);
  float frames = smoothstep(0.15, 0.3, fract(since * 7.0)) * (1.0 - smoothstep(0.7, 0.95, fract(since * 7.0)));
  float head = exp(-since * 9.0);
  vec3 c = vlanColor(vFlow.w);
  vec3 V = normalize(uCam - vP);
  float core = pow(abs(dot(normalize(vN), V)), 2.0);
  vec3 col = c * (0.035 + 0.05 * core + train * (frames * 0.9 + head * 1.4));
  col *= kept(vFlow.w, vP) * (1.0 - uLeave);
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;

// your frame's own way, lit as far as it has got
const PATH_FRAG = /* glsl */`
uniform float uRun;
uniform vec3 uMine;
varying vec3 vP, vN;
varying vec4 vFlow;
varying float vS;
void main() {
  float behind = uRun - vS;
  vec3 V = normalize(uCam - vP);
  float core = pow(abs(dot(normalize(vN), V)), 1.5);
  float frames = smoothstep(0.55, 0.95, sin((vS - uTime * 5.0) * 4.2) * 0.5 + 0.5);
  float head = exp(-behind * 0.7);
  vec3 lively = uMine * (0.5 + 0.9 * core + frames * 0.8 + head * 2.5);
  // ahead of the frame it is only a jacket lying there
  vec3 col = (behind < 0.0 ? vec3(0.004, 0.012, 0.02) * (0.5 + core) : lively * (1.0 - 0.55 * uCalm)) * (1.0 - uLeave);
  gl_FragColor = vec4(air(col, vP) * 0.9, 1.0);
}`;

// ---------- floor, far end, air ----------
export const PLAIN_VERT = /* glsl */`
uniform float uDrop, uShrink;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
  vec4 local = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    // taken away solid: each bar draws into itself, never fades to a black shape
    local.xyz *= 1.0 - smoothstep(0.1, 0.75, uLeave) * uShrink;
    local = instanceMatrix * local;
    n = normalize(mat3(instanceMatrix) * n);
  #endif
  vec4 world = modelMatrix * local;
  world.y -= uLeave * uLeave * uDrop;
  vP = world.xyz - uOrigin;
  vN = normalize(mat3(modelMatrix) * n);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FLOOR_FRAG = /* glsl */`
uniform float uMine, uShut, uFar;
uniform vec3 uMineCol;
varying vec3 vP;
void main() {
  vec3 p = vP;
  vec2 tile = p.xz / 1.2 + vec2(0.5, 0.0);
  vec2 cell = fract(tile);
  float aa = max(fwidth(tile.x), fwidth(tile.y));
  vec2 seamD = min(cell, 1.0 - cell);
  float seam = 1.0 - smoothstep(0.006, 0.006 + aa, min(seamD.x, seamD.y));
  // the middle row is perforated: cold air comes up through it
  float perforated = step(abs(floor(tile.x)), 0.5);
  vec2 dots = fract(cell * 11.0) - 0.5;
  float inside = step(max(abs(cell.x - 0.5), abs(cell.y - 0.5)), 0.41);
  float da = fwidth(tile.x) * 11.0;
  float hole = (1.0 - smoothstep(0.24 - da, 0.24 + da, length(dots))) * inside * perforated;
  hole = mix(hole, 0.12 * perforated, clamp(da * 1.6, 0.0, 1.0));
  float grain = fract(sin(dot(floor(p.xz * 37.0), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 col = lit(p, n, vec3(0.020, 0.026, 0.034) * (0.85 + 0.3 * grain) * (1.0 - hole * 0.9) * (1.0 - seam * 0.7), 0.0);
  col += vec3(0.03, 0.2, 0.3) * hole * 0.32;

  // what the polished tiles give back: walls, strips and the door
  vec3 V = normalize(uCam - p);
  vec3 R = reflect(-V, n);
  R.x += (grain - 0.5) * 0.008;
  float fres = 0.05 + 0.95 * pow(abs(1.0 - clamp(V.y, 0.0, 1.0)), 4.0);
  vec3 mirror = vec3(0.001, 0.004, 0.009);
  float wall = (sign(R.x) * ${f(RACKS.face)} - p.x) / (abs(R.x) < 1e-4 ? 1e-4 : R.x);
  float roof = (5.1 - p.y) / max(R.y, 1e-4);
  vec3 w = p + R * wall;
  if (wall < roof && w.y < 3.2 && w.z > -37.0 && w.z < 10.0) {
    float shelf = smoothstep(0.35, 0.0, abs(fract((w.y - ${f(RACKS.low)}) / ${f(RACKS.unit)}) - 0.5));
    float post = step(0.2, fract((w.z - 10.2) / ${f(RACKS.pitch)}));
    mirror = vec3(0.004, 0.014, 0.024) * (0.4 + shelf) * post * exp(-wall * 0.07);
  } else {
    vec3 c = p + R * roof;
    float strip = exp(-pow(abs((abs(c.x) - 1.1) * 4.0), 2.0)) * step(-37.0, c.z);
    mirror += COLD * strip * 0.32 * exp(-roof * 0.045);
  }
  float door = (-38.6 - p.z) / min(R.z, -1e-4);
  vec3 d = p + R * door;
  if (R.z < 0.0 && d.y < 2.6) mirror += COLD * (1.0 - uShut) * exp(-pow(abs(d.x / 1.8), 4.0)) * 0.55 * smoothstep(-1.0, 3.0, d.y - FLOOR + 1.0);
  col += mirror * fres * (1.0 - hole) * (1.0 - seam) * 1.5;
  // your path lights the floor under it
  col += uMineCol * uMine * 0.035 * exp(-pow(abs((p.x - 1.9) / 1.6), 2.0)) * smoothstep(2.0, -6.0, p.z);
  col += vec3(0.05, 0.1, 0.16) * seam * 0.06;
  // on the way out it has no edge: it thins into the air with distance
  float away = 1.0 - uFar * smoothstep(9.0, 30.0, length(p.xz - uCam.xz));
  gl_FragColor = vec4(air(col, p), away * (1.0 - uLeave));
}`;

const METAL_FRAG = /* glsl */`
uniform float uTone;
varying vec3 vP, vN;
void main() {
  vec3 col = lit(vP, normalize(vN), vec3(0.03, 0.038, 0.05) * uTone, 0.55);
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;

const STRIP_FRAG = /* glsl */`
varying vec3 vP, vN;
void main() {
  vec3 col = COLD * (vN.y < -0.5 ? 0.85 : 0.1);
  gl_FragColor = vec4(air(col, vP) * (1.0 - uLeave), 1.0);
}`;

const DOOR_FRAG = /* glsl */`
varying vec3 vP;
void main() {
  vec2 q = vec2(vP.x, vP.y - FLOOR);
  float pane = step(abs(q.x), 2.0) * step(q.y, 6.2);
  float frame = pane * max(step(1.86, abs(q.x)), max(step(6.06, q.y), step(abs(q.x), 0.05)));
  float frost = 0.82 + 0.18 * sin(q.x * 9.0 + sin(q.y * 2.0));
  vec3 col = vec3(0.003, 0.01, 0.018);
  col += COLD * pane * (1.0 - frame) * (0.28 + 0.55 * smoothstep(0.0, 6.0, q.y)) * frost * (1.0 - 0.35 * abs(q.x) / 2.0);
  // and what spills round it
  col += COLD * (1.0 - pane) * 0.11 * exp(-length(max(vec2(abs(q.x) - 2.0, q.y - 6.2), 0.0)) * 0.8);
  // it answers when the front gets to the end of the aisle
  float hit = exp(-pow(abs((uWave - 37.0) / 5.0), 2.0)) * step(0.0, uWave) * (1.0 - uCalm);
  col += vlanColor(uChosen) * pane * (1.0 - frame) * hit * 0.4;
  gl_FragColor = vec4(col * uPower * (1.0 - uLeave), 1.0);
}`;

// the front seen edge on to the air: a bright line round the aisle's section
const FRONT_FRAG = /* glsl */`
uniform float uShow;
varying vec2 vUv;
varying vec3 vP;
void main() {
  vec2 q = (vUv - 0.5) * vec2(8.5, 8.6);
  float side = 4.25 - abs(q.x), low = q.y + 4.3, top = 4.3 - q.y;
  float edge = min(side, min(low, top));
  float a = exp(-edge * edge * 60.0) * 0.9 + exp(-edge * 2.2) * 0.14 + exp(-low * 1.3) * 0.1;
  gl_FragColor = vec4(vlanColor(uChosen) * a * uShow, 1.0);
}`;

const MIST_FRAG = /* glsl */`
uniform float uAmount;
varying vec3 vP;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), k.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), k.x), k.y);
}
void main() {
  // rising in slow curls from the perforated row and spreading along the floor
  vec2 q = vec2(vP.x * 0.9, (vP.y - FLOOR) * 1.3 - uTime * 0.28) + vP.z * 0.37;
  float n = noise(q + noise(q * 1.7 + uTime * 0.07) * 1.4) * 0.65 + noise(q * 3.1) * 0.35;
  float h = (vP.y - FLOOR) / 2.3;
  float a = smoothstep(0.2, 1.05, n) * 0.62 * pow(max(1.0 - h, 0.0), 2.0) * smoothstep(0.0, 0.06, h)
    * exp(-pow(abs(vP.x / 2.6), 2.0));
  a *= smoothstep(1.0, 4.0, distance(uCam, vP));
  gl_FragColor = vec4(vec3(0.13, 0.3, 0.44) * a * uAmount * uPower * (1.0 - uLeave), 1.0);
}`;

export function shader(THREE, vertex, fragment, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({ vertexShader: COMMON + vertex, fragmentShader: COMMON + fragment, uniforms, ...extra });
}

// Instanced copies of a box, with the attributes given as { name: [width, array] }.
export function instanced(THREE, base, count, attributes) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, base.getAttribute(k));
  for (const [name, [width, array]] of Object.entries(attributes)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(array, width));
  geo.instanceCount = count;
  return geo;
}

// A polyline with its corners eased, as fibre is laid.
function laid(THREE, way, radius) {
  const path = new THREE.CurvePath();
  const points = way.map((p) => new THREE.Vector3(...p));
  let from = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const back = p.clone().sub(from);
    const on = points[i + 1].clone().sub(p);
    const a = p.clone().addScaledVector(back.clone().normalize(), -Math.min(radius, back.length() * 0.5));
    const b = p.clone().addScaledVector(on.clone().normalize(), Math.min(radius, on.length() * 0.5));
    path.add(new THREE.LineCurve3(from, a));
    path.add(new THREE.QuadraticBezierCurve3(a, p, b));
    from = b;
  }
  path.add(new THREE.LineCurve3(from, points[points.length - 1]));
  return path;
}

function tubes(THREE, list, radius, segments) {
  const pos = [], normal = [], s = [], flow = [], index = [];
  let base = 0;
  for (const item of list) {
    const curve = laid(THREE, item.way, 0.45);
    const length = curve.getLength();
    const tube = new THREE.TubeGeometry(curve, segments, item.radius ?? radius, 4, false);
    const p = tube.attributes.position, n = tube.attributes.normal, uv = tube.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      s.push(uv.getX(i) * length);
      flow.push(item.period, item.phase, item.burst, item.vlan);
    }
    for (let i = 0; i < tube.index.count; i++) index.push(tube.index.getX(i) + base);
    base += p.count;
    tube.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  geo.setIndex(index);
  return geo;
}

// Stage 3 files its envelopes into these too, so they are where it expects them
// (the same curve as WORLDS.aisle).
function bundles() {
  return [[-3.2, 10], [-2.6, 30], [2.4, 10], [3.1, 10]].map(([x, vlan], b) => {
    const way = [];
    for (let i = 0; i < 74; i += 2) {
      const z = 10 - i * 0.68;
      way.push([x, 3.6 + b * 0.18 - Math.abs(Math.sin((z + b * 2) * 0.42)) * 0.5, z]);
    }
    return { way, radius: 0.019, vlan, period: 2.3 + b * 0.4, phase: b * 0.7, burst: 0.35 };
  });
}

export function createAisle(THREE, { shared }) {
  const fronts = new THREE.CanvasTexture(paintFronts());
  fronts.anisotropy = 8;
  const list = devices();
  const traffic = flows();
  const objects = [];
  const add = (mesh, order = 0) => { mesh.frustumCulled = false; mesh.renderOrder = order; objects.push(mesh); return mesh; };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // the fronts
  const at = new Float32Array(list.length * 4), boxes = new Float32Array(list.length * 4);
  const centreY = (d) => unitY(d.u) + ((d.units - 1) * RACKS.unit) / 2;
  list.forEach((d, i) => {
    at.set([d.side * FACE_X, centreY(d), rackZ(d.k), d.side], i * 4);
    boxes.set([d.units * RACKS.unit - 0.022, ROWS[d.type], d.units, d.shade], i * 4);
  });
  const uIn = { value: 1 };
  const deviceMat = shader(THREE, DEVICE_VERT, DEVICE_FRAG, { ...shared, uFronts: { value: fronts }, uIn });
  const deviceMesh = add(new THREE.Mesh(instanced(THREE, unitBox, list.length, { aAt: [4, at], aBox: [4, boxes] }), deviceMat));

  // the lights on them: each one belongs to a flow of its own side and nearest rack
  const ends = traffic.flatMap((fl) => [
    { p: fl.a, start: fl.phase, fl }, { p: fl.b, start: fl.phase + fl.length / FLOW_SPEED, fl },
  ]);
  const r = rng(4101);
  const led = [], ledFlow = [], link = [];
  const put = (p, side, end, isLink) => {
    led.push(p[0], p[1], p[2], side);
    ledFlow.push(end.fl.period, end.start, end.fl.burst, end.fl.vlan);
    link.push(isLink);
  };
  list.forEach((d) => {
    const near = ends.filter((e) => Math.sign(e.p[0]) === d.side && Math.abs(e.p[2] - rackZ(d.k)) < 1.45);
    const pool = near.length ? near : ends.filter((e) => Math.sign(e.p[0]) === d.side);
    const mine = pool[Math.floor(r() * pool.length)];
    lightsOf(d.type).forEach(([across, up, isLink], n) => {
      const end = d.type === 'switch' ? pool[(n + d.u) % pool.length] : mine;
      const z = rackZ(d.k) + (d.side > 0 ? across - 0.5 : 0.5 - across) * WIDE;
      put([d.side * (FACE_X - 0.006), centreY(d) + (up - 0.5) * (d.units * RACKS.unit - 0.022), z], d.side, end, isLink);
    });
  });
  // and the two ends of every flow, exactly where its fibre leaves the face
  for (const e of ends) put([Math.sign(e.p[0]) * (FACE_X - 0.008), e.p[1], e.p[2]], Math.sign(e.p[0]), e, 0);
  const uRes = { value: 800 };
  const uSurge = { value: 0 };
  const ledGeo = instanced(THREE, new THREE.PlaneGeometry(1, 1), link.length, {
    aLed: [4, new Float32Array(led)], aFlow: [4, new Float32Array(ledFlow)], aLink: [1, new Float32Array(link)],
  });
  const ledMat = (mirror) => shader(THREE, LED_VERT, LED_FRAG, { ...shared, uMirror: { value: mirror }, uRes, uSurge }, {
    transparent: true, depthWrite: false, depthTest: !mirror, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  add(new THREE.Mesh(ledGeo, ledMat(0)), 3);
  const mirrored = add(new THREE.Mesh(ledGeo, ledMat(1)), 2);

  // fibre, and the four bundles that sag between the trays
  const fibre = add(new THREE.Mesh(tubes(THREE, [...traffic, ...bundles()], 0.011, 90), shader(THREE, FIBRE_VERT, FIBRE_FRAG, { ...shared })));
  const uRun = { value: -1 }, uMine = { value: new THREE.Color() };
  const way = { way: PATH, period: 1, phase: 0, burst: 0, vlan: 20 };
  const path = add(new THREE.Mesh(tubes(THREE, [way], 0.034, 240), shader(THREE, FIBRE_VERT, PATH_FRAG, { ...shared, uRun, uMine })));
  const pathLength = laid(THREE, PATH, 0.45).getLength();

  // The room itself outlasts its contents: floor, lights and steel stay until the wall the
  // units build beyond it is standing.
  const room = { value: 0 }, far = { value: 0 }, doorway = { value: 0 }, steelwork = { value: 0 }, lamps = { value: 0 };

  // floor
  const floorMine = { value: 0 }, floorColor = { value: new THREE.Color() };
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(17, 64), shader(THREE, PLAIN_VERT, FLOOR_FRAG, { ...shared, uLeave: room, uShut: doorway, uFar: far, uMine: floorMine, uMineCol: floorColor, uDrop: { value: 0 } }, { transparent: true })), 1);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, -12);

  // the steel: rack posts and rails, the trays and their rungs
  const bars = [];
  const bar = (x, y, z, w, h, d) => bars.push([x, y, z, w, h, d]);
  const top = unitY(RACKS.units) - 0.05;
  for (const side of [-1, 1]) {
    for (let k = 0; k <= RACKS.count; k++) {
      const z = rackZ(k) + RACKS.pitch / 2;
      // the two posts of neighbouring racks and the panel between them
      for (const dz of [-0.19, 0.19]) bar(side * (RACKS.face + 0.03), (top + FLOOR) / 2, z + dz, 0.11, top - FLOOR, 0.09);
      bar(side * (RACKS.face + 0.2), (top + FLOOR) / 2, z, 0.06, top - FLOOR, 0.3);
    }
    for (let k = 0; k < RACKS.count; k++) {
      bar(side * (RACKS.face + 0.55), top + 0.09, rackZ(k), 1.3, 0.16, 2.34);
      bar(side * (RACKS.face + 0.55), FLOOR + 0.05, rackZ(k), 1.2, 0.1, 2.34);
    }
    for (const dx of [-0.42, 0.42]) bar(side * TRAY.x + dx, TRAY.y - 0.1, -13.5, 0.05, 0.14, 49);
    for (let i = 0; i < 90; i++) bar(side * TRAY.x, TRAY.y - 0.15, 10.5 - i * 0.55, 0.86, 0.035, 0.07);
  }
  for (let k = 0; k <= RACKS.count; k += 1) {
    const z = rackZ(k) + RACKS.pitch / 2;
    bar(0, 4.72, z, 9.4, 0.07, 0.1);
    for (const x of [-TRAY.x - 0.46, -TRAY.x + 0.46, TRAY.x - 0.46, TRAY.x + 0.46]) bar(x, TRAY.y + 0.3, z, 0.03, 0.9, 0.03);
  }
  const steel = new THREE.InstancedMesh(unitBox.clone(), shader(THREE, PLAIN_VERT, METAL_FRAG, { ...shared, uLeave: steelwork, uTone: { value: 1 }, uShrink: { value: 1 } }), bars.length);
  const m = new THREE.Matrix4();
  bars.forEach(([x, y, z, w, h, d], i) => steel.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z)));
  add(steel);

  // the strips of light overhead
  // (unbroken: travelling under dashes made the light beat)
  const strips = new THREE.InstancedMesh(unitBox.clone(), shader(THREE, PLAIN_VERT, STRIP_FRAG, { ...shared, uLeave: lamps, uShrink: { value: 1 } }), 2);
  for (let s = 0; s < 2; s++) strips.setMatrixAt(s, m.makeScale(0.07, 0.05, 50).setPosition(s ? 1.1 : -1.1, 5.1, -13.5));
  add(strips);

  const door = add(new THREE.Mesh(new THREE.PlaneGeometry(16, 12), shader(THREE, PLAIN_VERT, DOOR_FRAG, { ...shared, uLeave: doorway, uDrop: { value: 0 } },
    // only light: before it comes on there is no dark shape standing there
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 2);
  door.position.set(0, FLOOR + 6, -38.7);

  const showFront = { value: 0 };
  const front = add(new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.6), shader(THREE, PLAIN_VERT, FRONT_FRAG, { ...shared, uShow: showFront },
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), 5);

  const amount = { value: 1 };
  const mistMat = shader(THREE, PLAIN_VERT, MIST_FRAG, { ...shared, uAmount: amount }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const mist = [8.5, 4.6, 0.9, -3.8, -8, -13, -19, -26].map((z) => {
    const sheet = add(new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.4), mistMat), 4);
    sheet.position.set(0, FLOOR + 1.2, z);
    return sheet;
  });

  const VL = Object.fromEntries(VLANS.map((v) => [v, linear(VLAN_HEX[v])]));
  return {
    objects,
    fronts,
    list,
    // s: { calm, in, run (0..1, or -1), mine (the VLAN), quality, height, departing, mix }
    update(s) {
      // the floor runs on under the camera to where the wall goes up, rising to its level,
      // and the ceiling lights with it
      const on = smooth(0.1, 0.5, s.mix);
      room.value = smooth(0.7, 0.9, s.mix);
      floor.scale.set(1 + 2.4 * on, 1 + 0.9 * on, 1);
      floor.position.set(-8 * on, FLOOR + 1.17 * on - 1.1 * room.value, -12 - 28.8 * on);
      strips.scale.z = 1 + 0.6 * on;
      strips.position.z = 11.5 * (1 - strips.scale.z);
      // the posts and trays go before they can stand between the camera and the wall
      steelwork.value = smooth(0.18, 0.36, s.mix);
      far.value = smooth(0.2, 0.42, s.mix);
      lamps.value = smooth(0.22, 0.4, s.mix);
      doorway.value = smooth(0.08, 0.4, s.mix);
      // where the front crosses the aisle, ahead of the switch's rack
      const radius = shared.uWave.value;
      const along = Math.sqrt(Math.max(0, radius * radius - RACKS.face * RACKS.face));
      showFront.value = radius < 0 || s.calm ? 0 : smooth(4.5, 8, radius) * (1 - smooth(33, 39, radius));
      front.visible = showFront.value > 0.005;
      front.position.set(0, FLOOR + 4.3, SWITCH.centre[2] - along);
      uIn.value = s.in;
      uRes.value = s.height;
      uSurge.value = s.surge;
      uRun.value = s.run < 0 ? -1 : s.run * pathLength;
      uMine.value.setRGB(...VL[s.mine]);
      floorColor.value.setRGB(...VL[s.mine]);
      floorMine.value = s.run < 0 ? 0 : s.run;
      deviceMesh.visible = !s.departing;
      mirrored.visible = s.quality > 0;
      mist.forEach((sheet, i) => { sheet.visible = s.quality > 1 || (s.quality > 0 ? i % 2 === 0 : i === 2 || i === 4); });
      // a tall frame looks down on more of the floor: less of it
      amount.value = (s.quality > 1 ? 1 : 1.6) * (s.tall ? 0.55 : 1);
    },
    dispose() { fronts.dispose(); },
  };
}
