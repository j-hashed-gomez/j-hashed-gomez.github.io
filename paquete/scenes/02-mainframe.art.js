// What scene 2 is drawn with: the cabinets and their fronts, the reels, the raised floor that
// mirrors them, the tape that carries the bytes and the haze of a machine room at night.
import { rng, clamp, smooth, lerp } from '../core/math.js';
import { FLOOR, DRIVE, drives, banks, windowsOf, spin, loopAt, unhinge, tapeAt, ASCII, EBCDIC, LINES, parity, startOf, LAST_BYTE, OWN, SLOW, BYTE_TIMES, STATION, station, loading } from './02-mainframe.plan.js';

const f = (n) => n.toFixed(4);
// On a tall screen the cube rises this much, to leave the tape in the clear below it.
export const PORTRAIT_LIFT = 1.75;
export const REEL = { r: 0.73, x: 0.79, y: 6.72 }; // on a drive's front, y from the floor
// The lamp wall at the end of the nave: top row (above the floor), pitch of lines and columns.
export const WALL = { z: -32, top: 16.4, line: 3.1, column: 0.66 };
// On a wide screen the cube rises too while the tape is read, so that no byte hides behind it.
export const WIDE_LIFT = 1.2;

const LIGHT = /* glsl */`
#define FLOOR ${f(FLOOR)}
uniform float uTime, uMix, uWave, uArrive;
uniform vec3 uCam, uCube, uFog, uHero, uDesk, uBusy;
uniform float uBusyGlow, uDeskGlow, uWake;
const vec3 GREEN = vec3(0.09, 1.0, 0.34);
const vec3 AMBER = vec3(1.0, 0.5, 0.06);
const vec3 CYAN = vec3(0.05, 0.6, 0.9);
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), k.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), k.x), k.y);
}
// what a polished surface finds to reflect: two tall cold strips and a dim ceiling
vec3 room(vec3 r) {
  float a = atan(r.x, r.z);
  float strip = exp(-pow((a - 0.75) * 7.0, 2.0)) + 0.6 * exp(-pow((a + 1.15) * 10.0, 2.0));
  return vec3(0.10, 0.20, 0.17) * strip * smoothstep(-0.5, 0.2, r.y) * smoothstep(1.0, 0.45, r.y)
    + vec3(0.010, 0.030, 0.022) * smoothstep(0.0, 0.9, r.y) + vec3(0.02, 0.09, 0.05) * pow(max(-r.z, 0.0), 6.0) * exp(-abs(r.y) * 5.0);
}
vec3 point(vec3 at, vec3 colour, float reach, vec3 p, vec3 n) {
  vec3 d = at - p;
  float q = dot(d, d);
  return colour * max(dot(n, d / sqrt(q + 1e-4)) * 0.85 + 0.15, 0.0) / (1.0 + q / (reach * reach));
}
vec3 lit(vec3 albedo, vec3 n, vec3 p, float gloss) {
  vec3 V = normalize(uCam - p);
  // a cold light high at the far end rims everything; a weak one from the viewer's side models it
  vec3 light = vec3(0.10, 0.62, 0.34) * pow(max(dot(n, normalize(vec3(0.0, 0.45, -1.0))), 0.0), 1.5);
  light += vec3(0.20, 0.34, 0.32) * max(dot(n, normalize(vec3(0.42, 0.55, 0.72))), 0.0);
  light += vec3(0.015, 0.035, 0.028) * (0.6 + 0.4 * n.y);
  light *= mix(1.0, 0.22, smoothstep(0.5, 9.0, p.y)) * (0.68 + 0.6 * uWake);
  light += point(uCube, CYAN * 1.4, 2.4, p, n) + point(uDesk, GREEN * uDeskGlow, 2.2, p, n) + point(uBusy, AMBER * 0.7 * uBusyGlow, 2.6, p, n);
  vec3 col = albedo * light * 2.2;
  vec3 R = reflect(-V, n);
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
  col += room(R) * gloss * (0.35 + fres * 2.2);
  col += CYAN * pow(max(dot(R, normalize(uCube - p)), 0.0), 40.0) * gloss * 0.35 / (1.0 + dot(uCube - p, uCube - p) * 0.05);
  return col;
}
vec3 fogged(vec3 col, vec3 p) {
  float d = length(p - uCam);
  float k = 1.0 - exp(-pow(d * 0.026, 1.7));
  // the haze lies along the floor and thins upwards
  vec3 air = uFog * mix(1.5, 0.25, smoothstep(FLOOR, 9.0, p.y));
  return mix(col, air, k);
}
`;

// A box with rounded arrises, any size: position holds the corner it belongs to, normal the
// direction it bulges out from there.
function roundedUnit(THREE) {
  const box = new THREE.BoxGeometry(2, 2, 2, 5, 5, 5);
  const p = box.attributes.position;
  const corner = new Float32Array(p.count * 3), bulge = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const off = v.map((x) => Math.sign(x) * (Math.abs(x) < 0.4 ? 0 : Math.abs(x) < 0.8 ? 0.5 : 1));
    const l = Math.hypot(...off) || 1;
    for (let k = 0; k < 3; k++) { corner[i * 3 + k] = Math.sign(v[k]); bulge[i * 3 + k] = off[k] / l; }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', new THREE.BufferAttribute(corner, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(bulge, 3));
  return geo;
}

function instanced(THREE, geo, list, names) {
  for (const [name, width] of names) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, list.length) * width), width);
    geo.setAttribute(name, a);
    list.forEach((item, i) => a.array.set([].concat(item[name]), i * width));
  }
  geo.instanceCount = list.length;
  return geo;
}

const CABINET_VERT = /* glsl */`
#define FLOOR ${f(FLOOR)}
attribute vec3 iPos, iSize;
attribute vec4 iLook, iData, iLoop; // look: yaw, type, radius, tilt. data: seed, order, activity, own. loop: two loops, scale
uniform float uMix, uMirror, uArrive;
varying vec3 vP, vN, vL, vLN, vSize;
varying vec4 vData, vLoop;
varying float vType, vApart;
void main() {
  float r = iLook.z, c = cos(iLook.x), s = sin(iLook.x);
  vec3 p = position * (iSize * 0.5 - r) + normal * r;
  vec3 n = normal;
  float ct = cos(iLook.w), st = sin(iLook.w);
  mat3 tilt = mat3(1.0, 0.0, 0.0, 0.0, ct, st, 0.0, -st, ct);
  mat3 yaw = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vL = p; vLN = n; vSize = iSize;
  float big = iLoop.z;
  vec3 w = yaw * (tilt * p * big) + iPos;
  vN = yaw * (tilt * n);
  float k = clamp(uMix * 1.9 - iData.y * 0.9, 0.0, 1.0);
  vApart = k;
  // they come up out of the floor as you arrive; once its skin has gone, what is left sinks back
  float risen = smoothstep(-2.2 + iData.y * 1.2, 0.2 + iData.y * 1.2, uArrive);
  // leaving, it stays whole while its doors fly, then goes down into the floor it came from
  // (the desk and what stands beside the lens go first: the camera is about to fly there)
  // (the trays overhead lift away instead: going down they would cross the view)
  float lifts = step(1.5, iLoop.w);
  float sunk = mix(smoothstep(0.34 + iData.y * 0.14, 0.6 + iData.y * 0.08, uMix), smoothstep(0.2, 0.4, uMix), min(iLoop.w, 1.0)) * (1.0 - lifts);
  w.y -= max(1.0 - risen, sunk) * (iPos.y + iSize.y * big * 0.5 - FLOOR + 0.3);
  w.y += lifts * smoothstep(0.03, 0.34, uMix) * 24.0;
  vP = w;
  if (uMirror < 0.0) { w.y = 2.0 * FLOOR - w.y; }
  vData = iData; vLoop = iLoop; vType = iLook.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;

const CABINET_FRAG = /* glsl */`
precision highp float;
${LIGHT}
uniform float uMirror;
uniform sampler2D uBits;
varying vec3 vP, vN, vL, vLN, vSize;
varying vec4 vData, vLoop;
varying float vType, vApart;
uniform sampler2D uGlyphs;

float boxd(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// the width of a pixel on this face, taken once at the top: a derivative asked for inside a
// branch, or after a discard, is undefined, and the picture then differs from draw to draw
float aa;
float fill(float d) { return 1.0 - smoothstep(-aa, aa, d); }

// a grid of small square lamps; each keeps its own slow time (never above 1.5 changes a second)
vec3 lamps(vec2 p, vec2 pitch, vec2 size, float seed, float busy) {
  vec2 cell = floor(p / pitch), q = (fract(p / pitch) - 0.5) * pitch;
  float id = hash(cell + seed * 37.0);
  float rate = 0.25 + 1.1 * hash(cell.yx + seed);
  float on = step(1.0 - mix(0.13, 0.62, busy), hash(cell + floor(uTime * rate + id * 9.0) * 0.17 + seed));
  vec3 colour = id < 0.14 ? AMBER : GREEN;
  float d = boxd(q, size * 0.5, size.x * 0.2);
  vec3 col = colour * (fill(d) * (0.05 + on * (1.5 + busy * 1.6)));
  col += colour * on * exp(-max(d, 0.0) / (size.x * 0.7)) * (0.07 + 0.1 * busy);
  return col;
}

void main() {
  aa = max(fwidth(vL.x) + fwidth(vL.z), fwidth(vL.y)) + 1e-4;
  if (vP.y < FLOOR - 0.001) discard;
  vec3 n = normalize(vN);
  int type = int(vType + 0.5);
  float Y = vL.y + vSize.y * 0.5; // height above the machine's foot
  float x = vL.x;
  bool front = vLN.z > 0.9;
  float grain = noise(vec2(vL.x + vL.z, vL.y) * 38.0 + vData.x * 71.0);
  float wear = noise(vec2(vL.x + vL.z, vL.y * 0.3) * 2.3 + vData.x * 13.0);
  // painted steel: almost black, a little green in it
  vec3 albedo = vec3(0.016, 0.027, 0.024) * (0.8 + 0.4 * wear) * (0.9 + 0.2 * grain);
  if (type == 3) albedo = vec3(0.040, 0.047, 0.043) * (0.85 + 0.3 * grain);
  float gloss = 0.5 + 0.35 * wear;
  vec3 glow = vec3(0.0);
  vec3 nn = n;
  float busy = vData.z * 0.9 - 0.1 + 0.1 * uWake;
  // the wave that runs through the hall when your job starts
  float wave = 0.0;
  if (uWave >= 0.0) {
    float far = length(vP - uHero);
    wave = exp(-pow((far - uWave * 17.0) / 3.2, 2.0));
    busy = max(busy, smoothstep(0.0, 6.0, uWave * 17.0 - far) * 0.55);
  }

  if (type == 0 && front) {
    float half_ = vSize.x * 0.5;
    // the doors and panels, cut by fine dark gaps with a lit lower lip
    float gap = 0.0;
    for (int i = 0; i < 4; i++) {
      float at = i == 0 ? 0.52 : i == 1 ? 2.62 : i == 2 ? 5.12 : 5.62;
      gap = max(gap, fill(abs(Y - at) - 0.014));
      glow += vec3(0.010, 0.040, 0.024) * fill(abs(Y - at + 0.03) - 0.008);
    }
    gap = max(gap, fill(abs(abs(x) - half_ + 0.14) - 0.008) * step(0.52, Y));
    albedo *= 1.0 - 0.85 * gap; gloss *= 1.0 - gap;
    // louvres low down
    float lv = boxd(vec2(x, Y - 1.55), vec2(half_ - 0.45, 0.72), 0.06);
    if (lv < 0.0) {
      float s = fract(Y * 9.0);
      albedo *= 0.25 + 0.9 * smoothstep(0.35, 0.8, s);
      nn = normalize(n + vec3(0.0, (s - 0.5) * 1.1, 0.0));
    }
    // two vacuum columns: the tape hangs in them as a loop that bounces when a reel starts
    for (int side = 0; side < 2; side++) {
      float cx = side == 0 ? -0.56 : 0.56;
      vec2 q = vec2(x - cx, Y - 3.86);
      float d = boxd(q, vec2(0.34, 1.12), 0.1);
      float frame = fill(abs(d - 0.045) - 0.03);
      albedo = mix(albedo, vec3(0.16, 0.19, 0.18), frame); gloss = mix(gloss, 1.0, frame);
      if (d < 0.0) {
        albedo = vec3(0.002, 0.004, 0.004);
        glow += GREEN * (0.004 + 0.012 * smoothstep(-0.6, -1.1, q.y)) * (1.0 + busy * 3.0);
        float depth = -0.15 - (side == 0 ? vLoop.x : vLoop.y) * 0.5;
        vec2 t = vec2(q.x, q.y - depth);
        float loop = t.y > 0.0 ? abs(abs(t.x) - 0.23) : abs(length(t) - 0.23);
        float tape = fill(loop - 0.028);
        albedo = mix(albedo, vec3(0.085, 0.045, 0.022), tape);
        glow += tape * (vec3(0.040, 0.050, 0.030) + vec3(0.05, 0.22, 0.11) * smoothstep(0.02, -0.02, t.x) * smoothstep(0.3, -0.2, t.y)) * (1.0 + busy);
        // the slot the column draws its air through
        glow += GREEN * 0.05 * fill(abs(q.y + 0.98) - 0.008) * fill(abs(q.x) - 0.24);
      }
    }
    // the lamp strip
    float ls = boxd(vec2(x, Y - 5.37), vec2(half_ - 0.32, 0.17), 0.03);
    if (ls < 0.0) { albedo *= 0.3; glow += lamps(vec2(x + 4.0, Y - 5.37 + 0.085), vec2(0.21, 0.17), vec2(0.085, 0.062), vData.x, busy) * (1.0 + wave * 2.0); }
    // the window over the reels, sunk into the front, with the head between and below them
    vec2 w = vec2(x, Y - 6.62);
    float d = boxd(w, vec2(half_ - 0.04, 0.93), 0.16);
    float bezel = fill(abs(d - 0.02) - 0.035);
    albedo = mix(albedo, vec3(0.19, 0.22, 0.21), bezel); gloss = mix(gloss, 1.0, bezel);
    if (d < 0.0) {
      float sink = smoothstep(0.0, -0.3, d);
      albedo = vec3(0.006, 0.010, 0.009) * sink;
      gloss = 0.15;
      glow += vec3(0.004, 0.022, 0.012) * smoothstep(0.93, -0.6, -w.y) * (1.0 + busy * 4.0 + wave * 5.0);
      // shadows the reels throw on the back of the recess
      for (int side = 0; side < 2; side++) {
        float cx = side == 0 ? -${f(REEL.x)} : ${f(REEL.x)};
        albedo *= smoothstep(${f(REEL.r - 0.05)}, ${f(REEL.r + 0.18)}, length(vec2(x - cx + 0.05, Y - ${f(REEL.y - 0.09)})));
        // the tape, from each reel down to the head
        vec2 a = vec2(cx * 1.55, ${f(REEL.y - 0.2)}), b = vec2(cx * 0.22, 5.86);
        vec2 pa = vec2(x, Y) - a, ba = b - a;
        float line = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
        glow += vec3(0.030, 0.045, 0.028) * fill(line - 0.016);
        // guide rollers
        float roll = length(vec2(x - cx * 0.55, Y - 5.92));
        albedo = mix(albedo, vec3(0.3, 0.34, 0.32), fill(roll - 0.085));
        glow -= vec3(0.01) * fill(roll - 0.03);
      }
      float head = boxd(vec2(x, Y - 5.84), vec2(0.17, 0.13), 0.03);
      albedo = mix(albedo, vec3(0.22, 0.26, 0.25), fill(head));
      glow += GREEN * fill(abs(Y - 5.84) - 0.012) * fill(abs(x) - 0.11) * (0.25 + busy * 2.5);
    }
    // the lamp that says which machine is working
    float bar = boxd(vec2(x, Y - 7.88), vec2(half_ - 0.5, 0.055), 0.04);
    albedo *= 1.0 - 0.7 * fill(bar - 0.03);
    glow += mix(GREEN * 0.015, AMBER * 2.6, smoothstep(0.55, 1.0, vData.z)) * fill(bar);
    glow += AMBER * smoothstep(0.55, 1.0, vData.z) * exp(-max(bar, 0.0) * 7.0) * 0.12;
    float working = smoothstep(0.75, 1.0, vData.z);
    glow += AMBER * working * (0.1 * smoothstep(0.0, 6.0, Y) + 0.1 * fill(abs(abs(x) - half_ + 0.09) - 0.05));
  }

  // behind a door that has come off: the inside of the machine, cards on their shelves
  if (type == 0 && front && vData.w > 0.5) {
    float k = clamp((uMix - 0.03) * 1.5 - (vData.w - 1.0) * 0.36, 0.0, 1.0);
    float inside = smoothstep(0.0, 0.05, k) * fill(boxd(vec2(x, Y - 3.05), vec2(vSize.x * 0.5 - 0.1, 2.55), 0.04));
    float shelf = fill(abs(fract(Y / 0.85) - 0.5) * 0.85 - 0.04);
    float card = step(0.42, hash(vec2(floor(x * 7.0), floor(Y / 0.85)) + vData.x * 23.0)) * fill(abs(fract(x * 7.0) - 0.5) / 7.0 - 0.04) * (1.0 - shelf);
    vec3 within = vec3(0.001, 0.003, 0.002) + vec3(0.008, 0.05, 0.028) * card + vec3(0.02, 0.09, 0.05) * shelf;
    within += AMBER * 0.5 * card * step(0.93, hash(vec2(floor(x * 7.0), floor(Y / 0.85)))) * fill(abs(fract(Y / 0.85) - 0.3) * 0.85 - 0.03);
    albedo *= 1.0 - inside;
    gloss *= 1.0 - inside;
    glow = mix(glow, within, inside);
  }

  if (type == 1 && front) {
    float half_ = vSize.x * 0.5;
    float column = fill(abs(fract((x + half_) / (vSize.x / 3.0)) - 0.5) * (vSize.x / 3.0) - (vSize.x / 6.0 - 0.05));
    albedo *= 0.25 + 0.75 * column;
    float panel = step(0.62, hash(vec2(floor((x + half_) / (vSize.x / 3.0)), floor(Y / 1.3)) + vData.x * 9.0));
    if (panel > 0.0 && abs(fract(Y / 1.3) - 0.5) < 0.3) {
      albedo *= 0.4;
      glow += lamps(vec2(x + 5.0, Y), vec2(0.17, 0.155), vec2(0.06, 0.045), vData.x, busy * 0.7) * column * (0.55 + wave * 2.5);
    }
    albedo *= 1.0 - 0.8 * fill(abs(fract(Y / 1.3) - 0.02) * 1.3 - 0.015);
  }

  if (type == 2 && front) {
    // The far wall: a front panel as tall as the nave. Dark lamps wait until your job runs;
    // then it shows the request itself, a column of lamps for every byte of it (the eight
    // bits, the lowest at the foot, and above them the parity), one row of columns per line.
    float line = floor((${f(WALL.top)} - Y) / ${f(WALL.line)});
    float inLine = (${f(WALL.top)} - Y) / ${f(WALL.line)} - line;
    float column = floor(x / ${f(WALL.column)} + 15.5);
    float cell = fract(x / ${f(WALL.column)} + 15.5) - 0.5;
    float rows = (1.0 - inLine) * 13.2; // nine lamps from the foot, the character above them
    float bit = floor(rows);
    float cellY = fract(rows) - 0.5;
    albedo *= 0.3;
    // (the calm version has no wave: the whole panel just comes up)
    float woken = uWave >= 0.0 ? uWave : uWake > 0.0 ? 1.79 : -1.0;
    float shown = uWave >= 0.0 ? 1.0 : uWake;
    if (line >= 0.0 && line < 5.0 && column >= 0.0 && column < 31.0 && bit < 14.0) {
      float length_ = line < 0.5 ? ${f(LINES[0].length)} : line < 1.5 ? ${f(LINES[1].length)} : line < 2.5 ? ${f(LINES[2].length)} : line < 3.5 ? ${f(LINES[3].length)} : ${f(LINES[4].length)};
      vec2 at_ = vec2(cell * ${f(WALL.column)}, cellY * ${f(WALL.line / 13.2)});
      float shape = fill(boxd(at_, vec2(${f(WALL.column)} * 0.31, ${f(WALL.line)} * 0.027), 0.03));
      float byte = column < length_ ? floor(texture2D(uBits, vec2((column + 0.5) / 32.0, (line + 0.5) / 5.0)).r * 255.0 + 0.5) : -1.0;
      // the bytes are read in order: the columns come on one after another
      float order = column + line * 21.0;
      float read = woken < 0.0 ? 0.0 : smoothstep(0.0, 6.0, woken * 74.0 - order) * shown;
      // and then read again and again, more gently
      float again = 0.0;
      float fresh = uWave < 0.0 ? 0.0 : exp(-pow((woken * 74.0 - order - 4.0) / 4.0, 2.0)) + again;
      float on = 0.0;
      if (byte >= 0.0) {
        if (bit < 8.0) on = mod(floor(byte / pow(2.0, bit)), 2.0);
        else { float ones = 0.0; for (int k = 0; k < 8; k++) ones += mod(floor(byte / pow(2.0, float(k))), 2.0); on = 1.0 - mod(ones, 2.0); }
      }
      vec3 lamp = bit < 8.0 ? GREEN : AMBER;
      float low = step(bit, 8.5);
      glow += low * lamp * shape * (0.022 + on * read * 1.5 + on * fresh * 2.4 + (byte >= 0.0 ? read * 0.035 : 0.0));
      glow += low * lamp * on * (read + fresh) * 0.07 * exp(-boxd(at_, vec2(${f(WALL.column)} * 0.31, ${f(WALL.line)} * 0.027), 0.03) * 11.0);
      // the character itself, so that the wall says what the lamps count: your request
      float ch = column < length_ ? floor(texture2D(uBits, vec2((column + 0.5) / 32.0, (line + 0.5) / 5.0)).g * 255.0 + 0.5) : 0.0;
      vec2 g = vec2(cell * ${f(WALL.column)} / 0.74, (rows - 11.1) * ${f(WALL.line / 13.2)} / 0.86) + 0.5;
      if (ch > 32.5 && g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0) {
        vec2 uv = vec2((mod(ch, 16.0) + g.x) / 16.0, 1.0 - (16.0 + floor(ch / 16.0) + 1.0 - g.y) / ${f(16 + 8)});
        float ink = textureGrad(uGlyphs, uv, vec2(aa / (0.74 * 16.0), 0.0), vec2(0.0, aa / (0.86 * 24.0))).a;
        glow += vec3(0.5, 1.0, 0.65) * ink * (0.04 + read * 1.7 + fresh * 0.5);
      }
    } else {
      // either side of the panel, the ordinary blinking racks
      float bay = fill(abs(fract(x / 2.6 + 0.5) - 0.5) * 2.6 - 1.12) * step(10.9, abs(x)) * step(1.2, Y) * step(Y, 17.0) * step(0.3, fract(Y / 1.45));
      glow += lamps(vec2(x, Y), vec2(0.22, 0.2), vec2(0.075, 0.06), vData.x, 0.18 + (woken >= 0.0 ? 0.5 : 0.0)) * bay * 0.4;
    }
    glow += GREEN * 0.012 * exp(-length(vec2(x, (Y - 9.0) * 1.2)) * 0.11) * (1.0 + uWake * 3.0);
  }

  if (type == 4) {
    // a data cartridge: a squat square shell of dark plastic, a paper label, a ridged grip
    albedo = vec3(0.075, 0.085, 0.09) * (0.9 + 0.2 * grain);
    gloss = 0.7;
    vec2 q = vLN.y > 0.9 ? vec2(vL.x, vL.z) : vec2(vL.x + vL.z, vL.y);
    if (vLN.y > 0.9) {
      float label_ = fill(boxd(q - vec2(0.0, 0.08), vec2(vSize.x * 0.34, vSize.z * 0.24), 0.03));
      albedo = mix(albedo, vec3(0.42, 0.36, 0.22), label_);
      albedo *= 1.0 - 0.8 * label_ * fill(abs(q.y - 0.08) - 0.02) * step(abs(q.x), vSize.x * 0.26);
      albedo *= 1.0 - 0.6 * fill(abs(fract(q.y * 12.0) - 0.5) / 12.0 - 0.015) * step(vSize.z * 0.24, -q.y);
    } else if (vLN.z > 0.9) {
      float label_ = fill(boxd(vec2(vL.x, vL.y), vec2(vSize.x * 0.36, vSize.y * 0.28), 0.02));
      albedo = mix(albedo, vec3(0.42, 0.36, 0.22), label_);
      glow += vec3(0.03, 0.025, 0.012) * label_;
    }
    glow += GREEN * 0.05 * smoothstep(0.02, 0.3, 1.0 - max(abs(vLN.x), max(abs(vLN.y), abs(vLN.z))));
  }

  if (type == 5 && front) {
    // the cartridge drive: a slot with its lip lit, two lamps
    float slot_ = boxd(vec2(vL.x, vL.y + 0.04), vec2(0.56, 0.15), 0.04);
    albedo = mix(albedo, vec3(0.24, 0.27, 0.26), fill(slot_ - 0.07));
    albedo = mix(albedo, vec3(0.001), fill(slot_));
    glow += mix(GREEN * 0.25, AMBER * 1.6, vData.z) * fill(abs(slot_ - 0.035) - 0.012);
    glow += GREEN * 0.9 * fill(length(vec2(vL.x + 0.7, vL.y - 0.24)) - 0.045);
    glow += AMBER * (0.1 + 1.6 * vData.z) * fill(length(vec2(vL.x + 0.56, vL.y - 0.24)) - 0.045);
    for (int k = 0; k < 4; k++) albedo *= 1.0 - 0.7 * fill(abs(vL.y + 0.25 + float(k) * 0.045) - 0.008) * step(abs(vL.x), 0.7);
  }

  // leaving, the lamps and the wall go down: what flies is paper, not a thousand small lights
  float dusk = 1.0 - 0.88 * smoothstep(0.0, 0.3, uMix);
  glow *= dusk;
  vec3 col = lit(albedo, nn, vP, gloss * dusk) + glow;
  // rim: the arrises catch a faint green line, as far as the light reaches
  float arris = 1.0 - max(abs(vLN.x), max(abs(vLN.y), abs(vLN.z)));
  col += vec3(0.010, 0.075, 0.040) * smoothstep(0.02, 0.3, arris) * mix(1.0, 0.35, smoothstep(1.0, 9.0, vP.y)) * (1.0 + wave * 3.0);
  // shedding its skin: what is left goes dark, with its seams still alight
  float gone = smoothstep(0.0, 0.16, vApart);
  col = mix(col, col * 0.4 + vec3(0.012, 0.09, 0.045) * smoothstep(0.02, 0.3, arris), gone);
  col += vec3(0.2, 0.13, 0.05) * gone * (1.0 - smoothstep(0.16, 0.4, vApart)) * smoothstep(0.05, 0.3, arris);
  col = type == 2 ? mix(fogged(col, vP), col, 0.8) : fogged(col, vP);
  if (uMirror < 0.0) col *= exp(-(vP.y - FLOOR) * 0.42);
  gl_FragColor = vec4(col, 1.0);
}`;

const REEL_VERT = /* glsl */`
#define FLOOR ${f(FLOOR)}
attribute vec4 iAt, iTurn; // at: centre and yaw. turn: angle, speed, how full, order
attribute float iHot, iBig, iEarly;
uniform float uMix, uMirror, uArrive;
varying vec2 vUv;
varying vec3 vP, vN;
varying vec4 vTurn;
varying float vHot;
void main() {
  float c = cos(iAt.w), s = sin(iAt.w);
  float k = clamp(uMix * 1.9 - iTurn.w * 0.9, 0.0, 1.0);
  vec3 w = iAt.xyz + (vec3(c, 0.0, -s) * position.x + vec3(0.0, position.y, 0.0)) * ${f(REEL.r)} * iBig;
  float risen = smoothstep(-2.2 + iTurn.w * 1.2, 0.2 + iTurn.w * 1.2, uArrive);
  float sunk = mix(smoothstep(0.34 + iTurn.w * 0.14, 0.6 + iTurn.w * 0.08, uMix), smoothstep(0.2, 0.4, uMix), iEarly);
  w.y -= max(1.0 - risen, sunk) * 20.0;
  vN = vec3(s, 0.0, c);
  vUv = position.xy; vP = w; vTurn = vec4(iTurn.xyz, k); vHot = iHot;
  if (uMirror < 0.0) w.y = 2.0 * FLOOR - w.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;

const REEL_FRAG = /* glsl */`
precision highp float;
${LIGHT}
uniform float uMirror;
varying vec2 vUv;
varying vec3 vP, vN;
varying vec4 vTurn;
varying float vHot;
void main() {
  float r = length(vUv);
  float px = fwidth(r) * 1.2 + 1e-4;
  if (r > 1.0 || vP.y < FLOOR) discard;
  float ang = atan(vUv.y, vUv.x);
  float a = ang - vTurn.x;
  float blur = clamp(abs(vTurn.y) * 0.016, 0.0, 0.16);
  vec3 n = normalize(vN);
  vec3 right = vec3(n.z, 0.0, -n.x);
  // brushed aluminium: the highlight stays put while the reel turns under it
  float conic = pow(abs(cos(ang - 2.2)), 14.0) * 0.8 + pow(abs(cos(ang - 0.7)), 40.0) * 0.5;
  vec3 metal = vec3(0.17, 0.215, 0.20) * (0.85 + 0.3 * noise(vec2(r * 90.0, 3.0)));
  vec3 col = lit(metal, normalize(n + (right * vUv.x + vec3(0.0, vUv.y, 0.0)) * 0.22), vP, 0.9);
  col += vec3(0.05, 0.12, 0.09) * conic * smoothstep(0.28, 0.5, r);
  // three openings show the tape wound on the hub
  float sector = abs(fract(a / 2.0944) - 0.5) * 2.0944; // angle from the middle of an opening
  float opening = max(max(sector - 0.74 + 0.09 / max(r, 0.2), 0.40 - r), r - 0.84);
  float open_ = 1.0 - smoothstep(-blur - px, blur + px, opening);
  float pack = mix(0.42, 0.9, vTurn.z);
  vec3 inside = vec3(0.0015, 0.003, 0.0025);
  if (r < pack) {
    vec3 tape = lit(vec3(0.030, 0.018, 0.012), n, vP, 0.5) * (0.8 + 0.4 * noise(vec2(r * 150.0, 1.0)));
    tape += vec3(0.05, 0.085, 0.055) * conic * (0.6 + 0.8 * noise(vec2(r * 60.0, 7.0)));
    tape += vec3(0.03, 0.12, 0.07) * smoothstep(px * 2.0, 0.0, abs(r - pack + 0.015));
    inside = tape;
  }
  col = mix(col, inside, open_);
  col += vec3(0.07, 0.17, 0.12) * (1.0 - smoothstep(0.0, 0.03, abs(opening) - 0.004)) * (1.0 - blur * 3.0);
  // a paper tab, so that the eye can follow it round
  float tab = max(abs(fract((a - 1.0472) / 6.2832 + 0.5) - 0.5) * 6.2832 * r - 0.07 - blur * r, abs(r - 0.66) - 0.14);
  col = mix(col, lit(vec3(0.6, 0.45, 0.2), n, vP, 0.2) + vec3(0.10, 0.06, 0.015), (1.0 - smoothstep(-px, px, tab)) / (1.0 + blur * 5.0));
  // the hub, its three keys and the knob that locks it
  if (r < 0.3) {
    col = lit(vec3(0.05, 0.065, 0.06), n, vP, 1.0) + vec3(0.04, 0.10, 0.07) * conic;
    float key = max(abs(fract(a / 2.0944 + 0.5) - 0.5) * 2.0944 * r - 0.035, abs(r - 0.19) - 0.065);
    col = mix(col, lit(vec3(0.34, 0.4, 0.38), n, vP, 0.6), 1.0 - smoothstep(-px, px + blur * r, key));
    col = mix(col, lit(vec3(0.22, 0.26, 0.25), n, vP, 1.0) + vec3(0.1, 0.22, 0.16) * conic, 1.0 - smoothstep(0.085 - px, 0.085 + px, r));
  }
  col += vec3(0.07, 0.19, 0.13) * smoothstep(px * 2.0, 0.0, abs(r - 0.30));
  // the rolled rim, and the glass in front of it all
  col += (vec3(0.10, 0.24, 0.17) * (0.35 + 0.65 * conic) + AMBER * vHot * 0.35) * smoothstep(0.035, 0.0, abs(r - 0.965));
  col += AMBER * vHot * smoothstep(0.2, 0.0, abs(r - 0.93)) * 0.1;
  float glass = smoothstep(0.16, 0.0, abs(vUv.x * 0.55 + vUv.y * 0.35 - 0.34 + (uCam.x - vP.x) * 0.03));
  col += vec3(0.02, 0.055, 0.04) * glass;
  col = fogged(col, vP);
  if (uMirror < 0.0) col *= exp(-(vP.y - FLOOR) * 0.42);
  float alpha = 1.0 - smoothstep(1.0 - px * 1.5, 1.0, r);
  gl_FragColor = vec4(col, alpha);
}`;

const FLOOR_FRAG = /* glsl */`
precision highp float;
${LIGHT}
varying vec3 vP;
void main() {
  vec2 p = vP.xz / 1.3 + 0.5;
  vec2 cell = floor(p), q = fract(p) - 0.5;
  vec2 w = fwidth(p) + 1e-5;
  vec2 edge = smoothstep(vec2(0.5) - w * 1.5 - 0.012, vec2(0.5) - 0.008, abs(q));
  float seam = max(edge.x, edge.y);
  float wear = noise(vP.xz * 1.7) * 0.6 + noise(vP.xz * 0.23) * 0.4;
  vec3 albedo = vec3(0.012, 0.019, 0.017) * (0.7 + 0.6 * hash(cell)) * (0.75 + 0.5 * wear);
  vec3 col = lit(albedo, vec3(0.0, 1.0, 0.0), vP, 0.12);
  col *= 1.0 - seam * 0.75;
  // the light lies along the joints
  col += vec3(0.004, 0.028, 0.015) * seam * exp(-length(vP.xz - vec2(0.0, -8.0)) * 0.08) * (1.0 - smoothstep(0.0, 0.3, uMix));
  // a few perforated tiles let the cold air up
  if (hash(cell * 1.7 + 3.0) < 0.11 && abs(vP.x) > 1.5) {
    vec2 hole = abs(fract(q * 7.0) - 0.5);
    float h = (1.0 - smoothstep(0.16, 0.28, length(hole))) * step(max(abs(q.x), abs(q.y)), 0.38) * (1.0 - smoothstep(0.08, 0.2, max(w.x, w.y)));
    col += GREEN * h * 0.03;
  }
  // pools of light under what glows
  col += GREEN * uDeskGlow * 0.035 / (1.0 + dot(vP.xz - uDesk.xz, vP.xz - uDesk.xz) * 0.35);
  col += AMBER * uBusyGlow * 0.05 / (1.0 + dot(vP.xz - uBusy.xz, vP.xz - uBusy.xz) * 0.3);
  col += CYAN * 0.045 / (1.0 + dot(vP.xz - uCube.xz, vP.xz - uCube.xz) * 0.9);
  if (uWave >= 0.0) col += GREEN * exp(-pow((length(vP - uHero) - uWave * 17.0) / 1.6, 2.0)) * (seam * 0.35 + 0.012) * exp(-uWave * 1.2);
  // the panel's light lies down the nave towards you
  col += GREEN * uWake * 0.05 * exp(-abs(vP.x) * 0.3) * smoothstep(-3.0, -24.0, vP.z);
  col = fogged(col, vP);
  // polished: it gives back what stands on it, more the flatter you look
  vec3 V = normalize(uCam - vP);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
  float mirror = clamp(0.16 + fres * 0.45 + (wear - 0.5) * 0.14, 0.0, 0.6) * (1.0 - seam);
  float away = smoothstep(55.0, 38.0, length(vP.xz - vec2(0.0, -10.0))) * (1.0 - smoothstep(0.5, 0.74, uMix));
  gl_FragColor = vec4(col, (1.0 - mirror * (1.0 - smoothstep(0.0, 0.5, uMix) * 0.5)) * away);
}`;

// ---------- the doors that come off ----------
const DOOR_VERT = /* glsl */`
attribute vec4 iHinge, iDoor; // hinge: position and yaw. door: width, height, side, order
uniform float uMix, uCalm;
varying vec2 vUv;
varying vec3 vP;
varying vec3 vState; // folded, gone, pixel fade
varying vec2 vSize;
void main() {
  float w = iDoor.x, h = iDoor.y, side = iDoor.z, order = iDoor.w;
  float k = clamp((uMix - 0.03) * 1.5 - order * 0.36, 0.0, 1.0);
  float c = cos(iHinge.w), s = sin(iHinge.w);
  mat3 yaw = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  float open_ = smoothstep(0.02, 0.3, k) * 1.9 * (1.0 - uCalm);
  float along = position.x + 0.5;
  vec3 home = iHinge.xyz + yaw * vec3(-side * w * along * cos(open_), position.y * h, w * along * sin(open_));
  vec3 middle = iHinge.xyz + yaw * vec3(-side * w * 0.5 * cos(open_), 0.0, w * 0.5 * sin(open_));
  vec4 seen = modelViewMatrix * vec4(home, 1.0);
  vec4 heart = modelViewMatrix * vec4(middle, 1.0);
  float fly = smoothstep(0.24, 0.68, k) * (1.0 - uCalm);
  float fold = smoothstep(0.34, 0.6, k) * (1.0 - uCalm);
  float away = smoothstep(0.7, 1.0, k);
  // past the lens at either edge, then down and off towards the river
  float near = 6.5 + order * 2.0;
  vec3 lens = vec3(side * near / projectionMatrix[0][0] * (0.62 + 0.28 * fract(order * 7.3)), (fract(order * 3.7) - 0.45) * near / projectionMatrix[1][1] * 1.3, -near);
  vec3 river = vec3(side * 3.0, -5.0, -34.0);
  vec3 at = mix(mix(heart.xyz, lens, fly), river, away * away);
  // folded to an envelope, turning gently in the air
  float a = (fract(order * 11.0) - 0.5) * 1.2 * fold + side * away;
  vec2 env = vec2(position.x * side, position.y) * vec2(1.55, 1.0);
  vec3 flat_ = vec3(env.x * cos(a) - env.y * sin(a), env.x * sin(a) + env.y * cos(a), env.x * 0.25 * side);
  // (smaller as it comes to the lens, and smaller still on a narrow screen: none of them fills it)
  float room_ = clamp(2.4 / projectionMatrix[0][0], 0.5, 1.0);
  vec3 p = at + mix((seen.xyz - heart.xyz) * mix(1.0, 0.45 * room_, fly), flat_ * room_, fold) * (1.0 - away * 0.6);
  vUv = vec2(position.x + 0.5, position.y + 0.5);
  vP = home;
  vState = vec3(fold, away, uCalm * smoothstep(0.0, 0.4, k));
  vSize = vec2(w, h);
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`;
const DOOR_FRAG = /* glsl */`
precision highp float;
${LIGHT}
varying vec2 vUv;
varying vec3 vP, vState;
varying vec2 vSize;
void main() {
  vec2 p = (vUv - 0.5) * vSize;
  vec2 px = fwidth(vUv) + 1e-4;
  float edge = min(min(vUv.x, 1.0 - vUv.x) / px.x, min(vUv.y, 1.0 - vUv.y) / px.y);
  float rim = 1.0 - smoothstep(1.0, 3.5, edge);
  float fold = vState.x;
  // steel with its louvres, turning to manila with its flaps
  float slats = smoothstep(0.35, 0.8, fract(p.y * 5.0)) * step(abs(vUv.y - 0.3), 0.14) * step(abs(vUv.x - 0.5), 0.34);
  float inner = 1.0 - smoothstep(0.0, 0.03, abs(max(abs(p.x) - vSize.x * 0.5 + 0.2, abs(p.y) - vSize.y * 0.5 + 0.2)));
  vec3 steel = lit(vec3(0.055, 0.082, 0.072) * (1.0 + slats * 1.6), vec3(0.0, 0.0, 1.0), vP, 0.5) + vec3(0.02, 0.13, 0.065) * inner + vec3(0.004, 0.02, 0.012);
  float v = abs(vUv.y - (1.0 - min(vUv.x, 1.0 - vUv.x) * 1.1));
  float low = abs(vUv.y - min(vUv.x, 1.0 - vUv.x) * 0.9);
  float flap = max(1.0 - smoothstep(0.008, 0.03, v), (1.0 - smoothstep(0.006, 0.025, low)) * 0.6);
  vec3 paper = vec3(0.20, 0.135, 0.055) * (0.8 + 0.25 * vUv.y) * (1.0 - flap * 0.6);
  vec3 col = mix(fogged(steel, vP), paper, fold);
  col += mix(vec3(0.08, 0.6, 0.27), vec3(0.34, 0.24, 0.1), fold) * rim;
  gl_FragColor = vec4(col, (1.0 - smoothstep(0.75, 1.0, vState.y)) * (1.0 - vState.z));
}`;

// ---------- the tape and its bytes ----------
const CHAR_ROWS = 8;
export function byteAtlas(THREE) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 64 * (16 + CHAR_ROWS);
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  const at = (i, row0) => [(i % 16) * 64 + 32, (row0 + Math.floor(i / 16)) * 64 + 34];
  g.font = '600 36px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  for (let b = 0; b < 256; b++) g.fillText(b.toString(16).padStart(2, '0').toUpperCase(), ...at(b, 0));
  for (let ch = 0; ch < 128; ch++) {
    const word = ch === 32 ? 'SP' : ch === 13 ? 'CR' : ch === 10 ? 'LF' : ch > 32 && ch < 127 ? String.fromCharCode(ch) : '';
    if (!word) continue;
    g.font = `600 ${word.length > 1 ? 28 : 50}px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace`;
    g.fillText(word, ...at(ch, 16));
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export const PITCH = 0.62;
export const TAPE_WIDTH = 1.16;
// The way the tape runs, from inside the cube, under the head, into your drive.
export function tapePath(THREE, portrait, drive) {
  const c = Math.cos(drive.yaw), s = Math.sin(drive.yaw);
  const out = (DRIVE.d / 2 + 0.06) * drive.s;
  const door = [drive.x + s * out, FLOOR + 5.84 * drive.s, drive.z + c * out];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const head = portrait ? v(-0.3, -0.66, 0.55) : v(-3.05, -0.02, 0.7);
  const before = portrait ? [v(0, PORTRAIT_LIFT - 0.3, 0), v(1.8, -0.2, 0.4), v(1.15, -0.66, 0.55)] : [v(0, WIDE_LIFT - 0.7, 0), v(-0.3, 0.12, 0.25), v(-1.3, -0.03, 0.62)];
  const after = portrait
    ? [v(-2.1, -0.66, 0.5), v(-2.75, -0.15, 0.0), v(-2.4, 1.0, -2.0), v(...door)]
    : [v(-4.0, -0.02, 0.68), v(-4.9, 0.08, 0.35), v(-5.5, 0.9, -0.7), v(...door)];
  const curve = new THREE.CatmullRomCurve3([...before, head, ...after], false, 'centripetal');
  const points = curve.getSpacedPoints(240);
  let index = 0, best = Infinity;
  points.forEach((p, i) => { const d = p.distanceToSquared(head); if (d < best) { best = d; index = i; } });
  const step = curve.getLength() / 240;
  return { points, step, head: index * step, length: curve.getLength() };
}
// Where a distance along the tape falls, and which way the tape runs there.
export function alongTape(path, d) {
  const k = clamp(d / path.step, 0, path.points.length - 1.001);
  const i = Math.floor(k), t = k - i;
  const a = path.points[i], b = path.points[i + 1];
  return { p: [lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)], dir: [b.x - a.x, b.y - a.y, b.z - a.z] };
}

const CELL_VERT = /* glsl */`
attribute vec3 iPos, iDir;
attribute vec4 iByte; // ascii, ebcdic, parity, flip (0 ascii, 1 ebcdic)
attribute vec2 iShow;  // visible, under the head
varying vec2 vUv;
varying vec4 vByte;
varying vec2 vShow;
void main() {
  vec3 along = normalize(iDir);
  // text reads left to right: the tape runs leftwards, so "right" is against its motion
  vec3 right = -along;
  vec3 up = normalize(cross(vec3(0.0, 0.0, 1.0), right));
  if (up.y < 0.0) up = -up;
  float turn = abs(cos(iByte.w * 3.14159265));
  vec3 p = iPos + right * position.x * ${f(PITCH)} * (1.0 + iShow.y * 0.12) + up * position.y * ${f(TAPE_WIDTH)} * max(turn, 0.06) * (1.0 + iShow.y * 0.12);
  p.z += 0.02 + iShow.y * 0.05;
  vUv = position.xy + 0.5;
  vByte = iByte; vShow = iShow;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const CELL_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tAtlas;
uniform float uFade;
varying vec2 vUv;
varying vec4 vByte;
varying vec2 vShow;
float glyph(float code, float row0, vec2 at) {
  // looked up in every pixel and masked after: the mip level needs its neighbours
  float inside = step(0.0, at.x) * step(at.x, 1.0) * step(0.0, at.y) * step(at.y, 1.0);
  vec2 uv = vec2((mod(code, 16.0) + at.x) / 16.0, 1.0 - (row0 + floor(code / 16.0) + 1.0 - at.y) / ${f(16 + CHAR_ROWS)});
  return texture2D(tAtlas, uv).a * inside;
}
void main() {
  bool done = vByte.w > 0.5;
  // whole numbers again after interpolation, or a byte like 0x40 flickers between two glyphs
  float byte = floor((done ? vByte.y : vByte.x) + 0.5);
  vec3 ink = done ? vec3(0.22, 1.0, 0.42) : vec3(0.55, 0.82, 1.0);
  // the character stays; the number that stands for it changes
  float ch = glyph(floor(vByte.x + 0.5), 16.0, (vUv - vec2(0.5, 0.775)) / vec2(0.94, 0.44) + 0.5);
  float hx = glyph(byte, 0.0, (vUv - vec2(0.5, 0.455)) / vec2(1.1, 0.34) + 0.5);
  vec3 col = ink * (ch * (done ? 1.15 : 0.9) + hx * (done ? 1.5 : 0.85));
  // nine tracks: the eight bits of the byte written there, and parity
  float row = floor((vUv.y - 0.02) / 0.028);
  if (row >= 0.0 && row < 9.0 && abs(vUv.x - 0.5) < 0.22) {
    float bit = row < 0.5 ? (done ? vByte.z : -1.0) : mod(floor(byte / pow(2.0, row - 1.0)), 2.0);
    float mark = 1.0 - smoothstep(0.34, 0.5, abs(fract((vUv.y - 0.02) / 0.028) - 0.5));
    float wide = 1.0 - smoothstep(0.17, 0.21, abs(vUv.x - 0.5));
    if (bit >= 0.0) col += ink * wide * mark * (bit > 0.5 ? 0.9 : 0.07);
  }
  // the cell's own gap on the tape
  col += vec3(0.02, 0.09, 0.05) * smoothstep(0.035, 0.0, abs(vUv.x - 0.015));
  col *= 1.0 + vShow.y * 0.8 + sin(vByte.w * 3.14159265) * 1.5;
  gl_FragColor = vec4(col * vShow.x * uFade, 1.0);
}`;

export function createArt(THREE, { portrait }) {
  const list = drives(portrait);
  const tall = banks(portrait);
  const objects = [];
  const textures = [];
  const shared = {
    uTime: { value: 0 }, uMix: { value: 0 }, uWave: { value: -1 }, uArrive: { value: 0 }, uCam: { value: new THREE.Vector3() }, uCube: { value: new THREE.Vector3() },
    uFog: { value: new THREE.Color(0.0025, 0.016, 0.0085) }, uHero: { value: new THREE.Vector3(list[0].x, 0, list[0].z) },
    uDesk: { value: new THREE.Vector3(0, -2, 3) }, uDeskGlow: { value: 0.3 }, uBusy: { value: new THREE.Vector3() }, uBusyGlow: { value: 0 }, uWake: { value: 0 },
  };
  const add = (mesh, order = 0) => { mesh.frustumCulled = false; mesh.renderOrder = order; objects.push(mesh); return mesh; };

  // ---------- cabinets: drives, banks, the far wall, and the plain solids of the desk ----------
  const solids = [];
  const solid = (pos, size, { yaw = 0, type = 3, radius = 0.06, tilt = 0, seed = 0, z = pos[2], big = 1, early = z > -1 ? 1 : 0 } = {}) => {
    const item = { iPos: pos, iSize: size, iLook: [yaw, type, radius, tilt], iData: [seed, unhinge(z), 0, 0], iLoop: [0, 0, big, early] };
    solids.push(item);
    return item;
  };
  const cabinetList = list.map((d) => solid([d.x, FLOOR + (DRIVE.h * d.s) / 2, d.z], [DRIVE.w, DRIVE.h, DRIVE.d], { yaw: d.yaw, type: 0, radius: 0.09, seed: (d.n * 0.137) % 1, big: d.s, early: d.z > -1 || d.job === OWN ? 1 : 0 }));
  const r = rng(77);
  for (const b of tall) solid([b.x, FLOOR + b.h / 2, b.z], [b.w, b.h, b.d], { yaw: b.yaw, type: 1, radius: 0.12, seed: r() });
  const farWall = solid([0, FLOOR + 13, WALL.z], [46, 26, 1], { type: 2, radius: 0.1, seed: 0.4 });
  // cable trays that cross the nave overhead, like the ribs of a vault
  for (let k = 0; k < 7; k++) solid([0, 15.5 + (k % 2) * 0.25, -7 - k * 6.2], [36, 0.3, 0.8], { type: 3, radius: 0.05, seed: r(), early: 2 });

  // ---------- your desk: the terminal and the read head on its arm ----------
  // ---------- the cartridge station beside your drive ----------
  const st = station(list[0], portrait);
  const sc = Math.cos(st.yaw), ss = Math.sin(st.yaw);
  const onStation = (x, y, z) => [st.x + sc * x + ss * z, FLOOR + y, st.z - ss * x + sc * z];
  solid(onStation(0, 1.33, 0), [STATION.w, 2.66, STATION.d], { early: 1, yaw: st.yaw, radius: 0.08 });
  const drive5 = solid(onStation(0, STATION.slot, 0), [STATION.w - 0.1, 0.76, STATION.d - 0.1], { early: 1, yaw: st.yaw, type: 5, radius: 0.07 });
  // the rack: four cartridges shelved, the top one is the one that goes in
  const CARTRIDGE = [1.0, 0.23, 1.0];
  const shelf = STATION.slot + 0.5;
  const rack = [0, 1, 2, 3].map((k) => solid(onStation(0.36 + (k % 2) * 0.04, shelf + k * 0.25, -0.1), CARTRIDGE, { early: 1, yaw: st.yaw + (k % 3 - 1) * 0.05, type: 4, radius: 0.04 }));
  for (let k = 0; k < 5; k++) solid(onStation(-0.78 + k * 0.17, shelf + 0.4, -0.35), [0.13, 1.0, 1.0], { early: 1, yaw: st.yaw, type: 4, radius: 0.03 });
  const flying = rack[3];
  const flyingAt = solids.indexOf(flying);
  // up off the stack, round to the front, down to the slot and in
  const route = [flying.iPos, onStation(0.3, shelf + 1.35, 0.2), onStation(0, STATION.slot + 0.25, 1.75), onStation(0, STATION.slot - 0.04, 1.35), onStation(0, STATION.slot - 0.04, 0.05)];

  const console_ = portrait
    ? { pos: [0.0, -2.92, 4.2], w: 3.05, h: 2.6, yaw: 0, tilt: -0.2 }
    : { pos: [-3.05, -2.1, 3.1], w: 4.1, h: 2.36, yaw: 0.22, tilt: -0.14 };
  const [cx, cy, cz] = console_.pos;
  const cyaw = console_.yaw, ct = console_.tilt;
  // a point given in the screen's own frame
  const onDesk = (x, y, z) => {
    const py = y * Math.cos(ct) - z * Math.sin(ct), pz = y * Math.sin(ct) + z * Math.cos(ct);
    return [cx + x * Math.cos(cyaw) + pz * Math.sin(cyaw), cy + py, cz - x * Math.sin(cyaw) + pz * Math.cos(cyaw)];
  };
  solid(onDesk(0, -0.04, -0.34), [console_.w + 0.34, console_.h + 0.42, 0.62], { yaw: cyaw, tilt: ct, radius: 0.16, z: 3 });
  solid(onDesk(0, 0, -0.85), [console_.w * 0.7, console_.h * 0.75, 0.7], { yaw: cyaw, tilt: ct, radius: 0.28, z: 3 });
  const foot = cy - console_.h / 2 - 0.34;
  solid([cx, (foot + FLOOR) / 2, cz - 0.55], [console_.w * 0.34, Math.max(0.1, foot - FLOOR), 0.5], { yaw: cyaw, radius: 0.08, z: 3 });
  solid([cx, foot + 0.05, cz - 0.15], [console_.w + 0.9, 0.14, 1.7], { yaw: cyaw, radius: 0.05, z: 3 });
  solid(onDesk(0, -console_.h / 2 - 0.27, 0.42), [console_.w * 0.86, 0.11, 0.62], { yaw: cyaw, tilt: 0.1, radius: 0.04, z: 3 });

  const path = tapePath(THREE, portrait, list[0]);
  const headAt = alongTape(path, path.head).p;
  for (const s of [-1, 1]) solid([headAt[0], headAt[1] + s * (TAPE_WIDTH / 2 + 0.17), headAt[2] + 0.04], [0.42, 0.26, 0.34], { radius: 0.07, z: 3 });
  solid([headAt[0], (headAt[1] - TAPE_WIDTH / 2 - 0.3 + FLOOR) / 2, headAt[2] - 0.2], [0.16, headAt[1] - TAPE_WIDTH / 2 - 0.3 - FLOOR, 0.16], { radius: 0.05, z: 3 });

  // ---------- doors: two leaves on each of the machines near you ----------
  const leaves = [];
  const doored = [0, 10, 1, 6, 11, 2, 7];
  doored.forEach((i, rank) => {
    const d = list[i];
    const c = Math.cos(d.yaw), s = Math.sin(d.yaw), out = (DRIVE.d / 2 + 0.04) * d.s, half = (DRIVE.w / 2 - 0.1) * d.s;
    for (const side of [-1, 1]) {
      leaves.push({ iHinge: [d.x + c * side * half + s * out, FLOOR + 3.05 * d.s, d.z - s * side * half + c * out, d.yaw],
        iDoor: [half, 5.1 * d.s, side, (rank + (side > 0 ? 0.5 : 0)) / 7] });
      cabinetList[i].iData[3] = 1 + rank / 7;
    }
  });
  const boxGeo = instanced(THREE, roundedUnit(THREE), solids, [['iPos', 3], ['iSize', 3], ['iLook', 4], ['iData', 4], ['iLoop', 4]]);
  const mat = (vertexShader, fragmentShader, extra = {}, uniforms = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, uMirror: { value: 1 }, ...uniforms }, ...extra });
  // red: the byte as the mainframe holds it; green: the character it stands for
  const bits = new Uint8Array(32 * 5 * 4);
  let written = 0;
  LINES.forEach((l, j) => l.forEach((b, i) => { bits[(j * 32 + i) * 4] = b; bits[(j * 32 + i) * 4 + 1] = ASCII[written++]; }));
  const bitsTexture = new THREE.DataTexture(bits, 32, 5);
  bitsTexture.needsUpdate = true;
  textures.push(bitsTexture);
  shared.uBits = { value: bitsTexture };
  const atlas = byteAtlas(THREE);
  textures.push(atlas);
  shared.uGlyphs = { value: atlas };
  const cabinets = add(new THREE.Mesh(boxGeo, mat(CABINET_VERT, CABINET_FRAG)), 0);
  const cabinetsMirror = add(new THREE.Mesh(boxGeo, mat(CABINET_VERT, CABINET_FRAG, { side: THREE.DoubleSide }, { uMirror: { value: -1 } })), -3);

  // ---------- reels ----------
  const reels = [];
  list.forEach((d, i) => {
    const c = Math.cos(d.yaw), s = Math.sin(d.yaw), out = (DRIVE.d / 2 + 0.05) * d.s, x = REEL.x * d.s;
    for (const side of [-1, 1]) {
      reels.push({ drive: i, side, iAt: [d.x + c * side * x + s * out, FLOOR + REEL.y * d.s, d.z - s * side * x + c * out, d.yaw], iTurn: [0, 0, 0.5, unhinge(d.z)], iHot: 0, iBig: d.s, iEarly: d.z > -1 || d.job === OWN ? 1 : 0 });
    }
  });
  const quad = new THREE.PlaneGeometry(2, 2);
  const quadGeo = () => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    return g;
  };
  const reelGeo = instanced(THREE, quadGeo(), reels, [['iAt', 4], ['iTurn', 4], ['iHot', 1], ['iBig', 1], ['iEarly', 1]]);
  const reelMesh = add(new THREE.Mesh(reelGeo, mat(REEL_VERT, REEL_FRAG, { transparent: true })), 1);
  const reelMirror = add(new THREE.Mesh(reelGeo, mat(REEL_VERT, REEL_FRAG, { side: THREE.DoubleSide, transparent: false }, { uMirror: { value: -1 } })), -2);

  const doorPlane = new THREE.PlaneGeometry(1, 1, 1, 1);
  const doorGeo = new THREE.InstancedBufferGeometry();
  doorGeo.index = doorPlane.index;
  doorGeo.setAttribute('position', doorPlane.getAttribute('position'));
  instanced(THREE, doorGeo, leaves, [['iHinge', 4], ['iDoor', 4]]);
  const doors = add(new THREE.Mesh(doorGeo, mat(DOOR_VERT, DOOR_FRAG, { side: THREE.DoubleSide, transparent: true }, { uCalm: { value: 0 } })), 3);

  // ---------- floor ----------
  const floorGeo = new THREE.PlaneGeometry(90, 100);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(0, FLOOR, -28);
  add(new THREE.Mesh(floorGeo, mat('varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    FLOOR_FRAG, { transparent: true, depthWrite: false })), -1);

  // ---------- light standing in the air ----------
  const shaftList = [];
  for (let k = 0; k < 6; k++) shaftList.push({ iPos: [(k % 2 ? 1 : -1) * (2.6 + r() * 2.5), 3.5, -9 - k * 5.5], iSize: [2.6 + r() * 2.2, 17, r()] });
  const shaftGeo = instanced(THREE, quadGeo(), shaftList, [['iPos', 3], ['iSize', 3]]);
  const shafts = add(new THREE.Mesh(shaftGeo, mat(/* glsl */`
    attribute vec3 iPos, iSize; varying vec2 vUv; varying float vSeed; varying vec3 vP;
    void main() { vUv = position.xy; vSeed = iSize.z; vP = iPos + vec3(position.x * iSize.x, position.y * iSize.y * 0.5, 0.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`,
  /* glsl */`
    ${LIGHT}
    uniform float uStrength; varying vec2 vUv; varying float vSeed; varying vec3 vP;
    void main() {
      float across = pow(max(1.0 - vUv.x * vUv.x, 0.0), 3.0) * (0.6 + 0.4 * noise(vec2(vUv.x * 9.0 + vSeed * 20.0, 0.5)));
      float down = smoothstep(1.0, 0.2, vUv.y) * (0.25 + 0.75 * smoothstep(-1.0, 0.9, vUv.y));
      float drift = 0.65 + 0.7 * noise(vec2(vUv.x * 3.0 + vSeed * 9.0, vUv.y * 1.3 - uTime * 0.05));
      gl_FragColor = vec4(vec3(0.006, 0.042, 0.023) * across * down * drift * uStrength * smoothstep(4.0, 12.0, length(vP - uCam)), 1.0);
    }`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, { uStrength: { value: 1 } })), 2);

  // ---------- the tape ----------
  const bandPos = [], bandUv = [], bandIndex = [];
  path.points.forEach((p, i) => {
    const q = path.points[Math.min(path.points.length - 1, i + 1)], o = path.points[Math.max(0, i - 1)];
    const dx = q.x - o.x, dy = q.y - o.y, l = Math.hypot(dx, dy) || 1;
    for (const s of [-1, 1]) {
      bandPos.push(p.x + (-dy / l) * s * TAPE_WIDTH / 2, p.y + (dx / l) * s * TAPE_WIDTH / 2, p.z);
      bandUv.push(i * path.step, s);
    }
    if (i) bandIndex.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(bandPos, 3));
  bandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bandUv, 2));
  bandGeo.setIndex(bandIndex);
  const band = add(new THREE.Mesh(bandGeo, mat(
    'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    /* glsl */`
    ${LIGHT}
    uniform float uHeadAt, uRun, uReach, uFade, uLength; varying vec2 vUv; varying vec3 vP;
    void main() {
      // uv.x: distance from the cube along the tape
      if (vUv.x > uReach) discard;
      float e = abs(vUv.y);
      vec3 col = vec3(0.0028, 0.0035, 0.0030) + vec3(0.012, 0.010, 0.006) * noise(vec2((vUv.x - uRun) * 3.0, vUv.y * 9.0));
      col += vec3(0.02, 0.13, 0.07) * smoothstep(0.86, 0.95, e) * (1.0 - smoothstep(0.95, 1.0, e));
      // gloss that lies across it and moves as you do
      col += vec3(0.010, 0.035, 0.025) * exp(-pow((vUv.y - 0.45 - (uCam.y + 1.0) * 0.08) * 4.0, 2.0));
      // the head's light on it
      float h = vUv.x - uHeadAt;
      col += GREEN * exp(-h * h * 9.0) * 0.07;
      float ends = smoothstep(0.55, 1.25, vUv.x) * (1.0 - 0.75 * smoothstep(uHeadAt + 2.6, uHeadAt + 5.0, vUv.x)) * smoothstep(uLength, uLength - 0.6, vUv.x);
      gl_FragColor = vec4(fogged(col, vP), (1.0 - smoothstep(0.95, 1.0, e)) * 0.94 * ends * uFade);
    }`, { transparent: true, depthWrite: false, side: THREE.DoubleSide }, { uHeadAt: { value: path.head }, uRun: { value: 0 }, uReach: { value: 0 }, uFade: { value: 1 }, uLength: { value: path.length } })), 3);

  const cells = ASCII.map((a, n) => ({ iPos: [0, 0, 0], iDir: [-1, 0, 0], iByte: [a, EBCDIC[n], parity(EBCDIC[n]), 0], iShow: [0, 0] }));
  const cellGeo = instanced(THREE, (() => { const p = new THREE.PlaneGeometry(1, 1); const g = new THREE.InstancedBufferGeometry(); g.index = p.index; g.setAttribute('position', p.getAttribute('position')); return g; })(),
    cells, [['iPos', 3], ['iDir', 3], ['iByte', 4], ['iShow', 2]]);
  const cellMesh = add(new THREE.Mesh(cellGeo, mat(CELL_VERT, CELL_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, { tAtlas: { value: atlas }, uFade: { value: 1 } })), 4);
  // the slot of the head, where the change happens
  const slotGeo = new THREE.PlaneGeometry(0.11, TAPE_WIDTH + 0.14);
  const slot = add(new THREE.Mesh(slotGeo, mat('varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    'uniform float uGlow; varying vec2 vUv; void main(){ float a = exp(-pow((vUv.x - 0.5) * 5.0, 2.0)) * (0.25 + 0.75 * smoothstep(0.0, 0.3, abs(vUv.y - 0.5))); gl_FragColor = vec4(vec3(0.15, 1.0, 0.45) * a * uGlow, 1.0); }',
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, { uGlow: { value: 0 } })), 5);
  slot.position.set(headAt[0], headAt[1], headAt[2] + 0.03);

  return {
    objects, list, console: console_, onDesk, shared, path, head: headAt,
    solids: solids.length,

    // The instant u: machines turn, hang their loops and light up; the tape carries the bytes.
    update({ u, choice, at, quality, calm, mix, wave, fade }) {
      let busy = 0;
      const data = boxGeo.attributes.iData, loop = boxGeo.attributes.iLoop;
      list.forEach((d, i) => {
        const windows = windowsOf(d, choice, at);
        if (choice !== null && !calm && d.job !== OWN) {
          const reached = startOf(choice, at) + Math.hypot(d.x - list[0].x, d.z - list[0].z) / 17;
          windows.push([reached, Infinity, d.n % 2 ? 7 : -7]);
        }
        if (d.job === OWN) windows.push([1.6, LAST_BYTE + 0.3, 1.7]);
        const job = d.job ? windowsOf(d, choice, at) : null;
        // (a job still running has no end yet)
        const running = job ? Math.max(0, ...job.map(([a, b]) => smooth(a, a + 0.25, u) * (Number.isFinite(b) ? 1 - smooth(b - 0.1, b + 0.25, u) : 1))) : 0;
        const turning = spin(windows, u);
        data.array[i * 4 + 2] = d.job ? running : clamp(Math.abs(turning.speed) / 8);
        // the calm version: the reels only drift
        const angle = calm ? turning.angle * 0.25 : turning.angle;
        const speed = calm ? turning.speed * 0.25 : turning.speed;
        loop.array[i * 4] = calm ? 0 : loopAt(windows, u, 0);
        loop.array[i * 4 + 1] = calm ? 0 : loopAt(windows, u, 1);
        // tape passes from one reel to the other
        const moved = clamp(Math.abs(turning.angle) / 260);
        for (const k of [0, 1]) {
          const n = i * 2 + k;
          const t = reelGeo.attributes.iTurn.array;
          t[n * 4] = -angle - k * 1.3;
          t[n * 4 + 1] = speed;
          t[n * 4 + 2] = k === 0 ? 0.25 + moved * 0.6 + (i % 3) * 0.05 : 0.85 - moved * 0.6 - (i % 3) * 0.05;
          reelGeo.attributes.iHot.array[n] = running;
        }
        if (running > busy) {
          busy = running;
          shared.uBusy.value.set(d.x + Math.sin(d.yaw) * 1.6, 1.4, d.z + Math.cos(d.yaw) * 1.6);
        }
      });
      // the cartridge goes in as your job starts
      const start = choice === null ? null : startOf(choice, at);
      const gone = loading(u, start) * (route.length - 1);
      const leg = Math.min(route.length - 2, Math.floor(gone)), part = smooth(0, 1, gone - leg);
      const pos = boxGeo.attributes.iPos;
      for (let k = 0; k < 3; k++) pos.array[flyingAt * 3 + k] = lerp(route[leg][k], route[leg + 1][k], calm ? 0 : part);
      pos.needsUpdate = true;
      data.array[solids.indexOf(drive5) * 4 + 2] = start === null ? 0 : smooth(start + 1.0, start + 1.4, u);

      // (and the calm version's slow path runs on towards the far wall: it goes first)
      loop.array[solids.indexOf(farWall) * 4 + 3] = calm ? 1 : 0;

      data.needsUpdate = loop.needsUpdate = true;
      reelGeo.attributes.iTurn.needsUpdate = reelGeo.attributes.iHot.needsUpdate = true;
      shared.uBusyGlow.value = busy;
      // (the calm version has no flight: the room holds longer while the paper takes over)
      shared.uMix.value = calm ? mix * 0.68 : mix;
      shared.uWake.value = choice === null ? 0 : smooth(startOf(choice, at), startOf(choice, at) + 1.4, u);
      shared.uArrive.value = u;
      shared.uWave.value = wave;

      // the tape and what is written on it
      const s = tapeAt(u);
      // past the first line it runs too fast to read: the cells dim to a streak and stop pulsing
      const fast = smooth(BYTE_TIMES[SLOW - 2], BYTE_TIMES[SLOW + 4], u);
      const attrs = cellGeo.attributes;
      for (let n = 0; n < cells.length; n++) {
        const past = (s - n - 0.5) * PITCH;
        const d = path.head + past;
        const inside = d < 0.75 || d > path.length - 0.15;
        let show = 0;
        if (!inside) show = smooth(0.75, 1.35, d) * smooth(path.head + 4.2, path.head + 2.4, d);
        const where = alongTape(path, d);
        attrs.iPos.array.set(where.p, n * 3);
        attrs.iDir.array.set(where.dir, n * 3);
        attrs.iByte.array[n * 4 + 3] = calm ? (s - n >= 0.5 ? 1 : 0) : clamp((s - n - 0.5) * 2.4 + 0.5);
        attrs.iShow.array[n * 2] = show * (1 - 0.55 * fast);
        attrs.iShow.array[n * 2 + 1] = Math.exp(-((s - n - 0.5) ** 2) * 5) * smooth(1.1, 1.6, u) * (1 - fast);
      }
      attrs.iPos.needsUpdate = attrs.iDir.needsUpdate = attrs.iByte.needsUpdate = attrs.iShow.needsUpdate = true;
      const alive = fade * (1 - smooth(0.02, 0.22, mix)) * (1 - smooth(LAST_BYTE + 0.1, LAST_BYTE + 0.8, u));
      cellMesh.material.uniforms.uFade.value = alive;
      const bu = band.material.uniforms;
      bu.uRun.value = Math.min(s, SLOW + 6) * PITCH;
      bu.uReach.value = smooth(0.3, 1.5, u) * path.length;
      bu.uFade.value = alive;
      slot.material.uniforms.uGlow.value = 0.35 * smooth(1.0, 1.6, u) * alive * (1 + 0.5 * (1 - fast) * Math.exp(-((((s % 1) + 1) % 1 - 0.5) ** 2) * 30));
      cellMesh.visible = band.visible = slot.visible = alive > 0.002;

      reelMirror.visible = cabinetsMirror.visible = quality > 0 && mix < (calm ? 0.97 : 0.74);
      shafts.visible = mix < 0.4;
      shafts.material.uniforms.uStrength.value = fade * (1 - smooth(0, 0.4, mix)) * (0.35 + 0.65 * shared.uWake.value + (wave >= 0 ? 1.2 * Math.exp(-Math.pow((wave - 0.7) * 1.6, 2)) : 0));
      shafts.geometry.instanceCount = quality > 0 ? shaftList.length : 3;
      cabinets.visible = reelMesh.visible = mix < (calm ? 0.99 : 0.77);
      doors.visible = mix > 0.001;
      doors.material.uniforms.uCalm.value = calm ? 1 : 0;
    },

    dispose() {
      textures.forEach((t) => t.dispose());
      quad.dispose();
    },
  };
}
