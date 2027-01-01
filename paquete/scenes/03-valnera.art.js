// What stage 3 is drawn with: a sunset, black water, the envelopes, and across the river
// the bridge of lit arches that is the mail server, with its shutter and its stamp.
import { clamp, smooth } from '../core/math.js';
import { SPLASH, GATE_Z, SHUTTER_Z, WATER } from './03-valnera.plan.js';
import { HEAD, LENGTH, SIZE, HOMED } from './03-valnera.river.js';
import { atlas, notice, refusal, plate } from './03-valnera.paint.js';

const f = (n) => n.toFixed(4);
const ARCH = { half: 2.8, spring: 0.7, top: 5.5 };
const ARCHES = [-32, -24, -16, -8, 0, 8, 16, 24, 32];
const LAMP_Y = 3.95;

const COMMON = /* glsl */`
#define GATE ${f(GATE_Z)}
#define WATER ${f(WATER)}
uniform float uTime, uPresence, uLampI, uDusk, uWarm, uBuild, uPass;
uniform vec3 uCube, uLamp, uAt;
uniform float uVeil;
const vec3 SUN_DIR = normalize(vec3(-0.11, 0.035, -1.0));
const vec3 SUN = vec3(1.0, 0.45, 0.13);
const vec3 AMBER = vec3(1.0, 0.52, 0.16);
const vec3 CYAN = vec3(0.06, 0.62, 0.85);
const vec3 GOLD = vec3(1.0, 0.62, 0.22);

// the evening: a thin hot line, plum above it, then night
vec3 skyColor(vec3 d, float disc) {
  float h = d.y;
  float up = max(h, 0.0);
  float toSun = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(SUN_DIR.x, 0.0, SUN_DIR.z))), 0.0), 3.0);
  vec3 col = vec3(0.0012, 0.0016, 0.0062);
  col += vec3(0.020, 0.006, 0.020) * exp(-up * 4.5);
  col += vec3(0.17, 0.038, 0.009) * exp(-up * 16.0) * (0.2 + 0.8 * toSun);
  col += vec3(0.50, 0.22, 0.05) * exp(-up * 70.0) * toSun;
  float dist = acos(clamp(dot(d, SUN_DIR), -1.0, 1.0));
  // sharp in the sky, soft and broken on the water
  col += SUN * (mix(smoothstep(0.09, 0.01, dist) * 0.45, smoothstep(0.024, 0.020, dist) * 1.8, disc) + exp(-dist * 24.0) * 0.22) * step(0.0, h);
  // long thin clouds, lit from below
  float band = sin(h * 95.0 + sin(d.x * 7.0) * 2.2 + sin(d.x * 2.3 + 1.7) * 3.0);
  float cloud = smoothstep(0.35, 1.0, band) * smoothstep(0.02, 0.06, h) * (1.0 - smoothstep(0.12, 0.24, h));
  col = mix(col, vec3(0.018, 0.006, 0.016) + vec3(0.16, 0.036, 0.018) * toSun * exp(-h * 9.0), cloud * 0.75);
  // taken in: the last of the sun comes back up and swells
  col += uWarm * (vec3(0.11, 0.045, 0.012) * exp(-up * 9.0) * (0.3 + 0.7 * toSun) + SUN * exp(-dist * 11.0) * 0.08 * step(0.0, h));
  if (h < 0.0) col = mix(col, vec3(0.006, 0.003, 0.004), smoothstep(0.0, -0.05, h));
  return col * (1.0 - uDusk);
}

vec3 haze(vec3 col, vec3 world, float density) {
  vec3 v = world - cameraPosition;
  float d = length(v);
  vec3 dir = v / d;
  float k = 1.0 - exp(-pow(d * density, 1.6));
  // near air is dim and violet; the far distance melts into the horizon, with no seam
  vec3 sky = skyColor(normalize(vec3(dir.x, 0.012, dir.z)), 0.0);
  vec3 air = mix(mix(sky * 0.25, vec3(0.010, 0.005, 0.016), 0.4), sky * 0.8, smoothstep(55.0, 190.0, d));
  return mix(col, air, k);
}

// the lantern over each arch; yours changes its mind
vec3 lampColor(float arch) { return (abs(arch) < 1.0 ? uLamp * uLampI : AMBER * 0.85) * smoothstep(0.8, 1.0, uBuild); }
vec3 lampLight(vec3 p) {
  float arch = 8.0 * floor(p.x / 8.0 + 0.5);
  vec3 d = vec3(arch, ${f(LAMP_Y)}, GATE + 1.15) - p;
  return lampColor(arch) / (1.0 + dot(d, d) * 0.55);
}
// what lies behind the cube is dimmed a little, so that it reads against any light
float veil(vec3 world) {
  vec3 ray = world - cameraPosition;
  float far = length(ray);
  vec3 c = uCube + uAt - cameraPosition;
  float along = dot(ray / far, c);
  float off2 = max(dot(c, c) - along * along, 0.0);
  return 1.0 - uVeil * smoothstep(along - 0.6, along + 0.9, far) * exp(-off2 / 1.5);
}
// the warm light that spreads from your arch once it lets you in
float welcome(vec3 p) {
  float d = distance(p.xz, vec2(0.0, GATE - 1.0));
  return uWarm * (1.0 - smoothstep(uWarm * 34.0 - 9.0, uWarm * 34.0 + 3.0, d)) / (1.0 + d * d * 0.006);
}
`;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDir = transpose(mat3(viewMatrix)) * (v.xyz / v.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;
const SKY_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d, 1.0);
  // below the horizon, past the water's last metre: the same air the far water melts into
  if (d.y < 0.0) col = mix(col, skyColor(normalize(vec3(d.x, 0.012, d.z)), 0.0) * 0.8, smoothstep(0.0, -0.006, d.y));
  gl_FragColor = vec4(col * veil(cameraPosition + d * 1000.0), uPresence);
}`;

const WORLD_VERT = /* glsl */`
varying vec3 vWorld, vN;
void main() {
  #ifdef USE_INSTANCING
  vec4 local = instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  #else
  vec4 local = vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  #endif
  vec4 world = modelMatrix * local;
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WATER_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform vec4 uSplash[3];
vec4 rand4(vec2 id) { return fract(sin(vec4(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(113.5, 271.9)), dot(id, vec2(246.1, 124.6)))) * 43758.5453); }
// mail seen from far off: small envelopes, each turned its own way, with the crease of its flap
vec4 mail(vec2 at, float soft) {
  vec2 cell = at * vec2(1.05, 1.3), id = floor(cell);
  float edge = soft * 0.55 + 0.01;
  vec4 sum = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 n = id + vec2(float(i), float(j));
    vec4 h = rand4(n);
    vec2 d = (cell - n - 0.5 - (h.xy - 0.5) * 0.8) / vec2(1.05, 1.3);
    float a = (h.z - 0.5) * 2.4;
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
    vec2 half_ = vec2(0.47, 0.30) * (0.8 + 0.4 * h.w);
    vec2 q = abs(d) - half_;
    float inside = (1.0 - smoothstep(-edge, edge, max(q.x, q.y))) * step(0.08, fract(h.w * 5.0));
    float kind = fract(h.w * 13.0);
    vec3 paper = kind < 0.2 ? vec3(0.16, 0.012, 0.016) : kind < 0.55 ? vec3(0.055, 0.062, 0.085) : kind < 0.8 ? vec3(0.15, 0.085, 0.038) : vec3(0.052, 0.032, 0.014);
    float flap = 1.0 - smoothstep(0.012, 0.03 + edge, abs(d.y - half_.y + (half_.x - abs(d.x)) * 0.75));
    paper *= (1.0 - 0.45 * flap) * (0.75 + 0.5 * h.x);
    sum = vec4(mix(sum.rgb, paper, inside), max(sum.a, inside));
  }
  return sum;
}
varying vec3 vWorld;
void main() {
  vec3 p = vWorld - uAt;
  vec3 v = normalize(cameraPosition - vWorld);
  vec2 q = p.xz;
  float t = uTime;
  vec2 slope = vec2(
    cos(q.x * 1.7 + q.y * 0.6 + t * 1.3) * 0.055 + cos(q.x * 4.1 - q.y * 2.9 - t * 2.2) * 0.038,
    cos(q.y * 2.3 - q.x * 0.4 + t * 1.9) * 0.065 + cos(q.y * 5.3 + q.x * 3.1 + t * 2.7) * 0.034);
  // far off the ripples run together and scatter the sun into a broad path
  slope += vec2(sin(q.x * 0.9 + q.y * 0.37 - t), sin(q.y * 0.71 - q.x * 0.53 + t * 0.8)) * 0.05 * smoothstep(12.0, 60.0, distance(vWorld, cameraPosition));
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  float fres = 0.04 + 0.96 * pow(max(1.0 - max(dot(n, v), 0.0), 0.0), 5.0);
  vec3 col = vec3(0.0016, 0.0016, 0.0034) + skyColor(r, 0.0) * fres * 0.32;
  // the bridge stands between the water just in front of it and the sky
  if (p.z > GATE && r.z < 0.0) {
    float reach = (GATE + 0.7 - p.z) / r.z;
    vec3 hit = p + r * reach;
    float arch = 8.0 * floor(hit.x / 8.0 + 0.5);
    float open = step(length(vec2(hit.x - arch, max(hit.y - ${f(ARCH.spring)}, 0.0))), ${f(ARCH.half)});
    if (hit.y < mix(WATER, ${f(ARCH.top)}, uBuild)) col = mix(vec3(0.006, 0.004, 0.005), col, open);
    // the lanterns lie on the water in broken streaks
    vec3 lamp = vec3(arch, ${f(LAMP_Y)}, GATE + 1.1);
    vec3 to = normalize(lamp - p);
    vec2 miss = vec2((r.x - to.x) * 30.0, (r.y - to.y) * 5.0);
    col += lampColor(arch) * exp(-dot(miss, miss) * 3.0) * 0.3;
  }
  vec3 d = uCube - p;
  col += CYAN * 0.09 / (1.0 + dot(d, d) * 0.22);
  // a road of gold on the water, out of the open arch
  float road = exp(-pow(abs(p.x / (2.0 + max(p.z - GATE, 0.0) * 0.22)), 2.0)) * step(GATE - 2.0, p.z);
  col += GOLD * welcome(p) * (0.006 + road * (0.03 + 1.4 * max(slope.y, 0.0)));
  col = haze(col, vWorld, 0.012);
  // more mail than can be counted, far up and down the river: flecks that blur into one band
  float beyond = max(1.0 - smoothstep(-48.0, -30.0, p.z), smoothstep(18.0, 30.0, p.z));
  if (beyond > 0.0) {
    float mid = p.x - 2.0 * (sin(p.z * 0.07 + 1.3) - sin(GATE * 0.07 + 1.3));
    float bank = 1.0 - smoothstep(9.0, 19.0, abs(mid));
    vec2 at = vec2(mid, p.z + uTime * 1.2);
    float soft = clamp(length(fwidth(at)), 0.0, 1.0);
    // near: one by one; too small to tell apart: their average
    float blur = smoothstep(0.3, 0.75, soft);
    vec4 near = blur < 1.0 ? mail(at, soft) : vec4(0.0);
    vec3 ink = mix(near.rgb, vec3(0.05, 0.024, 0.012), blur);
    float cover = mix(near.a, 0.62, blur);
    // thinner haze than the water's, so the band is still there where the water has melted
    col = mix(col, haze(ink * (1.0 - uDusk), vWorld, mix(0.009, 0.0042, blur)), cover * bank * beyond);
  }
  for (int i = 0; i < 3; i++) {
    vec4 drop = uSplash[i];
    if (drop.w <= 0.0) continue;
    float r = length((p.xz - drop.xy) * vec2(1.0, 1.15));
    float ring = exp(-pow(abs((r - 0.25 - drop.z * 1.7) * 7.0), 2.0)) + 0.6 * exp(-pow(abs((r - drop.z * 0.9) * 8.0), 2.0));
    col += vec3(0.42, 0.25, 0.13) * ring * drop.w;
  }
  col *= veil(vWorld);
  gl_FragColor = vec4(col, uPresence);
}`;

const STONE_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uShade;
varying vec3 vWorld, vN;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 p = vWorld - uAt;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 a = abs(n);
  vec2 uv = a.z > 0.5 ? p.xy : a.x > a.y ? vec2(p.z * 1.7, p.y) : p.xz;
  float row = floor(uv.y / 0.46);
  vec2 cell = vec2(uv.x / 1.15 + mod(row, 2.0) * 0.5 + hash(vec2(row, 3.0)) * 0.3, uv.y / 0.46);
  vec2 g = abs(fract(cell) - 0.5);
  vec2 aa = fwidth(cell) * 1.2;
  float mortar = max(smoothstep(0.47 - aa.x, 0.49, g.x), smoothstep(0.43 - aa.y, 0.48, g.y));
  float tone = 0.65 + 0.7 * hash(floor(cell));
  float grain = hash(floor(uv * 17.0)) * 0.22 + 0.89;
  vec3 base = vec3(0.050, 0.042, 0.044) * tone * grain * (1.0 - mortar * 0.6);
  // damp and dark where the river touches it
  base *= 0.3 + 0.7 * smoothstep(WATER + 0.1, WATER + 1.3, p.y + hash(floor(uv * 3.0)) * 0.25);
  float sun = max(dot(n, SUN_DIR), 0.0);
  vec3 col = base * (vec3(0.10, 0.10, 0.20) * (0.6 + 0.4 * n.y) + SUN * sun * 1.2);
  col += base * lampLight(p) * 6.0;
  col += SUN * pow(abs(1.0 - abs(dot(n, v))), 4.0) * 0.05;
  vec3 d = uCube - p;
  col += base * CYAN * max(dot(n, normalize(d)), 0.0) * 7.0 / (1.0 + dot(d, d) * 0.3);
  col += base * GOLD * welcome(p) * 2.2;
  col *= uShade;
  // stone sweeping past close to the lens stays dim: lit, it would flicker
  col *= 1.0 - 0.7 * uPass * (1.0 - smoothstep(5.0, 20.0, distance(cameraPosition, vWorld)));
  // the bridge is laid stone by stone, from the water up, as the river forms
  float order = clamp((p.y - WATER) / (${f(ARCH.top)} - WATER), 0.0, 1.0) * 0.76 + hash(floor(cell) + 7.0) * 0.24;
  float laid = uBuild * 1.1 - order;
  if (laid < 0.0) discard;
  col += AMBER * 0.35 * (1.0 - smoothstep(0.0, 0.09, laid)) * (1.0 - step(0.999, uBuild));
  col = haze(col, vWorld, 0.011) * veil(vWorld);
  gl_FragColor = vec4(col, 1.0);
}`;

const GLOW_VERT = /* glsl */`
attribute float aArch;
varying vec2 vUv;
varying float vArch;
uniform float uSize;
void main() {
  vUv = position.xy;
  vArch = aArch;
  vec4 mv = modelViewMatrix * vec4(aArch, ${f(LAMP_Y)}, GATE_Z_V, 1.0);
  mv.xy += position.xy * uSize;
  mv.z += 0.6;
  gl_Position = projectionMatrix * mv;
}`.replace('GATE_Z_V', f(GATE_Z + 1.15));
const GLOW_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec2 vUv;
varying float vArch;
void main() {
  float d = length(vUv);
  float g = exp(-d * d * 14.0) * 0.55 + exp(-d * 30.0) * 2.0;
  gl_FragColor = vec4(lampColor(vArch) * g * smoothstep(1.0, 0.7, d) * uPresence, 1.0);
}`;

const DOOR_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec3 vWorld;
void main() {
  vec3 p = vWorld - uAt;
  vec2 c = vec2(p.x, p.y + 0.9);
  float r = length(c * vec2(0.8, 1.0));
  float rays = 0.75 + 0.25 * sin(atan(c.x, c.y) * 11.0 + uTime * 0.5) * sin(atan(c.x, c.y) * 5.0 - uTime * 0.3);
  float glow = exp(-r * r * 0.14) * 0.16 + exp(-r * r * 0.8) * 0.04;
  gl_FragColor = vec4(mix(GOLD, vec3(1.0, 0.86, 0.6), exp(-r * r * 0.4)) * glow * rays * uWarm * uPresence * veil(vWorld), 1.0);
}`;

const SHUTTER_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform sampler2D tNotice;
uniform float uDown, uDelay, uOk;
varying vec3 vWorld;
void main() {
  vec3 p = vWorld - uAt;
  float edge = mix(${f(ARCH.spring + ARCH.half + 0.2)}, WATER - 0.5, uDown);
  if (p.y < edge || length(vec2(p.x, max(p.y - ${f(ARCH.spring)}, 0.0))) > ${f(ARCH.half + 0.04)}) discard;
  // slats that travel with the shutter
  float h = p.y - edge;
  float s = fract(h / 0.3);
  float round = sin(s * 3.14159);
  vec3 base = vec3(0.030, 0.040, 0.052) * (0.55 + 0.8 * round) * (1.0 - 0.7 * smoothstep(0.9, 1.0, s));
  float brush = 0.9 + 0.1 * sin(p.x * 61.0 + sin(floor(h / 0.3) * 17.0) * 9.0);
  vec3 col = base * brush * (1.0 + lampLight(p) * 14.0) + lampLight(p) * pow(round, 12.0) * 0.06;
  col += vec3(0.14, 0.10, 0.06) * smoothstep(0.14, 0.05, h);
  // guide rails
  col *= 1.0 - 0.6 * smoothstep(2.55, 2.75, abs(p.x));
  vec2 at = vec2((p.x + 0.05) / 3.0 + 0.5, (h - (WATER_GAP + 2.75)) / 1.5);
  if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
    vec4 t = texture2D(tNotice, at);
    col = mix(col, t.rgb * (0.16 + lampLight(p) * 0.9), t.a);
  }
  // the greylisting delay: a station clock, its minute hand sweeping once
  vec2 c = vec2(p.x + 1.62, h - (WATER_GAP + 4.85));
  float r = length(c);
  if (r < 0.62) {
    float angle = atan(c.x, c.y);
    float turn = fract(angle / 6.2832);
    vec3 full = mix(AMBER, vec3(0.45, 1.0, 0.62), uOk);
    vec3 face = vec3(0.50, 0.43, 0.30) * (0.55 + lampLight(p) * 0.7);
    // the wedge of time already waited
    face = mix(face, face * 0.45 + full * 0.35, step(turn, uDelay) * step(r, 0.40));
    float hour = abs(fract(turn * 12.0 + 0.5) - 0.5) * r * 6.2832 / 12.0;
    float quarter = abs(fract(turn * 4.0 + 0.5) - 0.5) * r * 6.2832 / 4.0;
    float marks = max(smoothstep(0.022, 0.012, hour) * step(0.41, r), smoothstep(0.04, 0.025, quarter) * step(0.36, r)) * step(r, 0.50);
    face = mix(face, vec3(0.012, 0.008, 0.006), marks);
    float a = uDelay * 6.2832;
    vec2 minute = vec2(sin(a), cos(a));
    float a2 = 2.35 + uDelay * 0.5236;
    vec2 short_ = vec2(sin(a2), cos(a2));
    float m1 = length(c - minute * clamp(dot(c, minute), -0.07, 0.45));
    float m2 = length(c - short_ * clamp(dot(c, short_), -0.05, 0.27));
    face = mix(face, vec3(0.012, 0.008, 0.006), max(smoothstep(0.032, 0.02, m1), smoothstep(0.045, 0.032, m2)));
    face = mix(face, vec3(0.35, 0.02, 0.02), smoothstep(0.055, 0.04, r));
    // its brass case
    face = mix(face, mix(vec3(0.12, 0.075, 0.025), full * 0.8, uOk) * (1.0 + lampLight(p) * 3.0), smoothstep(0.50, 0.52, r));
    col = mix(col, face, smoothstep(0.62, 0.60, r));
  }
  col = haze(col, vWorld, 0.011);
  gl_FragColor = vec4(col, 1.0);
}`.replace(/WATER_GAP/g, f(0.5));

const CARD_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tMap;
uniform float uOpacity, uGain;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(tMap, vUv);
  gl_FragColor = vec4(t.rgb * uGain, t.a * uOpacity);
}`;
const CARD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// ---------- envelopes ----------
const ENV_VERT = /* glsl */`
precision highp float;
${COMMON}
#ifdef HERO
uniform vec4 uLook;
#else
attribute vec4 aRiver, aLook, aHome, aSize, aTint;
attribute vec3 aTilt;
attribute float aSlot;
uniform float uIn, uOut, uShut, uGrow, uKeep, uDepT, uRate, uSpread, uTall;
#endif
varying vec3 vN, vWorld, vLocal, vSize, vTint;
varying vec2 vUv;
varying float vFace, vKind, vUnit, vGlow, vLayer;

vec4 qmul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
vec4 about(vec3 axis, float a) { return vec4(axis * sin(a * 0.5), cos(a * 0.5)); }
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 nmix(vec4 a, vec4 b, float k) { return normalize(mix(a, dot(a, b) < 0.0 ? -b : b, k)); }

void main() {
  vec3 pos = position;
  vec3 nrm = normal;
#ifdef HERO
  vec4 look = uLook;
  float bend = 0.07;
#else
  vec4 look = aLook;
  float bend = 0.085 * sin(aLook.w * 7.0);
#endif
  // paper is never quite flat
  float unitness = 0.0;
  vec3 p;
  vec4 q = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 size = vec3(${SIZE.map(f).join(', ')}) * look.z;
  vTint = vec3(0.0);
  vGlow = 0.0;
  vLayer = 0.0;
#ifdef HERO
  p = vec3(0.0);
#else
  float i = float(gl_InstanceID);
  // only real mail goes on to the next world: aHome.w < 0 for the rest
  float homed = aHome.w >= 0.0 ? 1.0 : 0.0;
  float chance = fract(sin(i * 12.9898) * 43758.5453);
  float order = mix(chance, aHome.w, homed);
  // first they all fall into ranks, then the ranks file into the racks
  float k1 = clamp((uOut - order * 0.2) / 0.36, 0.0, 1.0);
  float k2 = clamp((uOut - 0.52 - order * 0.2) / 0.28, 0.0, 1.0);
  // picked out of the current: from then on it no longer drifts
  float t = uOut > order * 0.2 ? uDepT + order * 0.2 * 5.1 * uRate : uTime;
  float z = ${f(HEAD)} - mod(${f(HEAD)} - aRiver.y + aRiver.w * t, ${f(LENGTH)});
  float lane = aRiver.x;
  float x = lane + 2.0 * (sin(z * 0.07 + 1.3) - sin(GATE * 0.07 + 1.3));
  float arch = 8.0 * floor(lane / 8.0 + 0.5);
  float off = lane - arch;
  float funnel = 1.0 - smoothstep(0.6, 10.0, abs(z - GATE));
  float through = arch + off * 0.56;
  if (arch == 0.0) through = mix(through, (lane < 0.0 ? -8.0 : 8.0) + off * 0.56, uShut * smoothstep(GATE - 0.2, GATE + 0.9, z));
  x = mix(x, through, funnel);
  float wa = z * 0.55 + t * 1.5 + x * 0.35;
  float wb = x * 0.85 - t * 1.1 + z * 0.23;
  float y = WATER + aRiver.z + 0.3 * sin(wa) + 0.18 * sin(wb) + funnel * 0.22 * sin(aLook.w * 3.0 + t * 2.0);
  p = vec3(x, y, z);
  // the river parts around the packet
  vec2 d = p.xz - uCube.xz;
  float len = max(length(d), 0.001);
  float push = 1.7 * exp(-len * len / 3.2) * (1.0 - smoothstep(-0.6, 0.6, uCube.y));
  p.xz += d / len * push;
  p.y += push * 0.12;
  float yaw = aTilt.x + 0.25 * sin(t * 0.5 + aLook.w);
  float pitch = aTilt.y - 0.16 * cos(wa) - 0.03 * cos(wb);
  float roll = aTilt.z + 0.10 * cos(wa) + 0.15 * cos(wb);
  q = qmul(about(vec3(0.0, 1.0, 0.0), yaw), qmul(about(vec3(1.0, 0.0, 0.0), pitch), about(vec3(0.0, 0.0, 1.0), roll)));
  // the river's two ends are out of sight
  size *= smoothstep(${f(HEAD - LENGTH)}, ${f(HEAD - LENGTH + 9)}, z) * (1.0 - smoothstep(${f(HEAD - 5)}, ${f(HEAD)}, z));
  if (i >= ${f(HOMED)}) size *= smoothstep(0.0, 1.0, uGrow * 1.6 - chance * 0.6);
  else size *= smoothstep(0.0, 1.0, uIn * 1.5 - chance * 0.5);
  vLayer = aRiver.z;

  if (k1 > 0.0) {
    float e1 = k1 * k1 * (3.0 - 2.0 * k1), e2 = k2 * k2 * (3.0 - 2.0 * k2);
    if (homed > 0.5) {
      // the ranks: the aisle to come, upright letters, set out on this side of the bridge
      // on a tall screen the aisle of ranks follows the line of sight, with the packet between
      // its walls: a wall straight ahead would strobe as its rows went by
      float axis = mix(4.5, 0.4 - (aHome.z + 43.0) * 0.14, uTall);
      vec3 rank = vec3(axis + (aHome.x - 13.0) * uSpread, mix(-1.3, -3.9, uTall) + (aHome.y + 1.7) * mix(1.3, 1.75, uTall), aHome.z + 43.0);
      vec3 go = mix(p, rank, e1);
      go.y += sin(e1 * 3.14159) * (0.6 + chance * 0.9);
      p = mix(go, aHome.xyz, e2);
      vec4 upright = about(vec3(1.0, 0.0, 0.0), 1.5708);
      q = nmix(nmix(q, upright, e1), about(vec3(1.0, 0.0, 0.0), aSize.w), e2);
      // lights and cables travel as small slips between the letters
      vec3 standing = aSize.x > 0.5 ? vec3(1.12, 0.035, 0.34) : vec3(0.2, 0.02, 0.08);
      size = mix(mix(size, standing, e1), aSize.xyz, e2);
      bend *= 1.0 - e1;
      if (aSlot >= uKeep) size *= 1.0 - e2;
      unitness = smoothstep(0.1, 0.9, k2);
      vTint = aTint.rgb;
      vGlow = aTint.a;
      vLayer = mix(vLayer, 0.25, e1);
    } else {
      // the rest goes under; on a tall screen much later, so the river still fills the foot of it
      float gone = mix(k1, smoothstep(0.62, 0.9, uOut), uTall);
      p.y -= gone * (1.0 + chance);
      size *= 1.0 - smoothstep(0.1, 0.8, gone);
    }
    // nothing in the lens while it flies
    float away = distance((modelMatrix * vec4(p, 1.0)).xyz, cameraPosition);
    size *= mix(1.0, smoothstep(2.0, 7.0, away), sin(clamp(uOut, 0.0, 1.0) * 3.14159));
  }
#endif
  float curl = bend * (1.0 - unitness);
  vec3 local = pos * size;
  local.y += curl * (4.0 * pos.x * pos.x - 0.33) * size.x;
  if (abs(nrm.y) > 0.5) nrm = normalize(vec3(-8.0 * curl * pos.x * sign(nrm.y), sign(nrm.y), 0.0));
#ifdef HERO
  vec4 world = modelMatrix * vec4(local, 1.0);
  vN = normalize(mat3(modelMatrix) * nrm);
#else
  vec4 world = modelMatrix * vec4(p + turn(q, local), 1.0);
  vN = turn(q, nrm);
#endif
  vWorld = world.xyz;
  vLocal = position;
  vSize = size;
  vKind = look.y;
  vFace = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? -1.0 : 0.0;
  float cell = look.x;
  // the underside of anything is its back
  if (vFace < -0.5) cell = 8.0 + mod(cell, 4.0);
  vec2 face = vec2(position.x + 0.5, 0.5 - position.z);
  if (vFace < -0.5) face.y = 1.0 - face.y;
  vUv = vec2((mod(cell, 4.0) + 0.004 + face.x * 0.992) / 4.0, 1.0 - (floor(cell / 4.0) + 0.004 + (1.0 - face.y) * 0.992) / 6.0);
  vUnit = unitness;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const ENV_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform sampler2D tAtlas;
uniform vec3 uNextKey, uNextRim, uNextFog;
uniform float uTall, uOut;
varying vec3 vN, vWorld, vLocal, vSize, vTint;
varying vec2 vUv;
varying float vFace, vKind, vUnit, vGlow, vLayer;
void main() {
  vec3 p = vWorld - uAt;
  vec3 n = normalize(vN);
  vec3 view = cameraPosition - vWorld;
  float dist = length(view);
  vec3 v = view / dist;
  if (dot(n, v) < 0.0) n = -n;

  vec3 tex = texture2D(tAtlas, vUv).rgb;
  vec3 albedo = abs(vFace) > 0.5 ? tex : vec3(0.42, 0.33, 0.22);
  float junk = step(1.5, vKind);
  // the last of the sun comes in low, straight at us: it grazes the paper and shines through it
  float diff = max(dot(n, SUN_DIR), 0.0);
  vec3 light = SUN * (0.045 + diff * 0.8);
  light += mix(vec3(0.045, 0.026, 0.026), vec3(0.075, 0.082, 0.135), n.y * 0.5 + 0.5);
  float glance = pow(max(1.0 - clamp(dot(n, v), 0.0, 1.0), 0.0), 3.0);
  light += SUN * glance * pow(max(dot(-v, SUN_DIR), 0.0), 6.0) * 1.0;
  // its own lantern: whatever passes near the packet is lit by it
  vec3 d = uCube - p;
  light += CYAN * (0.25 + 0.75 * max(dot(n, normalize(d)), 0.0)) * 1.9 / (1.0 + dot(d, d) * 0.42);
  light += lampLight(p) * 2.2;
  light += GOLD * welcome(p) * 0.4;
  // the lower layers of the pile are in the shade of the upper ones
  light *= mix(0.34, 1.12, smoothstep(-0.28, 0.34, vLayer));
  vec3 col = albedo * light;
  // junk is printed to shout, and does
  col += junk * tex * tex * vec3(0.30, 0.17, 0.17) * step(0.5, abs(vFace));
  // a fine shadow line round each one tells them apart
  vec2 e = (0.5 - abs(vLocal.xz)) * vSize.xz;
  float edge = 1.0 - smoothstep(0.0, max(0.022, fwidth(e.x) + fwidth(e.y)), min(e.x, e.y));
  col *= 1.0 - edge * 0.55;
  col = haze(col, vWorld, 0.009);
  // paper rushing past close to the lens stays dim, for the same reason
  col *= 1.0 - uTall * smoothstep(0.0, 0.2, uOut) * (0.08 + 0.42 * (1.0 - smoothstep(6.0, 30.0, dist)));
  col *= 1.0 - (1.0 - uTall) * 0.35 * smoothstep(0.0, 0.2, uOut) * (1.0 - smoothstep(5.0, 18.0, dist));
  // in flight the paper takes some of the colour of the air behind it: less to flicker
  col = mix(col, skyColor(normalize(vec3(-v.x, 0.012, -v.z)), 0.0) * 0.5, mix(0.35, 0.5, uTall) * smoothstep(0.0, 0.08, uOut) * (1.0 - smoothstep(0.45, 0.8, uOut)) * (1.0 - vUnit));
  // and the loud red of the junk comes just short of saturated: large in a zoomed view, it flashed
  col.gb = mix(col.gb, max(col.gb, vec2(col.r * 0.17)), junk * smoothstep(0.0, 0.08, uOut) * (1.0 - vUnit));

  if (vUnit > 0.0) {
    // as the next world draws its boxes, so that the hand-over shows no seam
    vec3 d3 = (0.5 - abs(vLocal)) * vSize;
    float mid = d3.x + d3.y + d3.z - min(d3.x, min(d3.y, d3.z)) - max(d3.x, max(d3.y, d3.z));
    float w = max(0.012, fwidth(mid) * 1.3);
    float line = 1.0 - smoothstep(0.0, w, mid);
    float df = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
    float fres = pow(max(1.0 - abs(dot(n, v)), 0.0), 3.0);
    float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
    vec3 box = vTint * (0.10 + uNextKey * df * 0.55) + uNextRim * (fres * 0.05 + spec * 0.18);
    box += (vTint * 1.6 + uNextRim * 0.035) * line * (0.35 + 0.65 * df);
    box += vTint * vGlow * (1.0 + line);
    box = mix(box, uNextFog, 1.0 - exp(-pow(dist * 0.034, 1.6)));
    col = mix(col, box, vUnit);
  }
#ifndef HERO
  col *= veil(vWorld);
#endif
  gl_FragColor = vec4(col, 1.0);
}`;

export function createArt(THREE, { set, home }) {
  const textures = [];
  const texture = (canvas, repeat = false) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    textures.push(t);
    return t;
  };
  const shared = {
    uTime: { value: 0 }, uPresence: { value: 0 }, uLampI: { value: 1 }, uCube: { value: new THREE.Vector3() },
    uLamp: { value: new THREE.Color() }, uAt: { value: new THREE.Vector3() }, uDusk: { value: 0 }, uWarm: { value: 0 }, uBuild: { value: 1 }, uPass: { value: 0 }, uVeil: { value: 0 },
  };
  const over = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const material = (vertexShader, fragmentShader, uniforms = {}, extra = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, ...uniforms }, ...extra });
  const mesh = (geo, mat, order = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    return m;
  };

  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const sky = mesh(full, material(SKY_VERT, SKY_FRAG, {}, { ...over, depthTest: false, depthWrite: false }), -9);

  const plane = new THREE.PlaneGeometry(5000, 5000);
  plane.rotateX(-Math.PI / 2);
  plane.translate(0, WATER - 0.55, -60);
  const splash = [0, 1, 2].map(() => new THREE.Vector4());
  const water = mesh(plane, material(WORLD_VERT, WATER_FRAG, { uSplash: { value: splash } }, { ...over }), -1);

  // ---------- the bridge ----------
  const wall = new THREE.Shape();
  wall.moveTo(-70, WATER - 2);
  wall.lineTo(70, WATER - 2);
  wall.lineTo(70, ARCH.top);
  wall.lineTo(-70, ARCH.top);
  for (const c of ARCHES) {
    const hole = new THREE.Path();
    hole.moveTo(c - ARCH.half, WATER - 1.5);
    hole.lineTo(c - ARCH.half, ARCH.spring);
    hole.absarc(c, ARCH.spring, ARCH.half, Math.PI, 0, true);
    hole.lineTo(c + ARCH.half, WATER - 1.5);
    wall.holes.push(hole);
  }
  const wallGeo = new THREE.ExtrudeGeometry(wall, { depth: 1.4, bevelEnabled: false, curveSegments: 22 });
  wallGeo.translate(0, 0, GATE_Z - 0.7);
  const stone = (uniforms = {}) => material(WORLD_VERT, STONE_FRAG, { uShade: { value: 1 }, ...uniforms });
  const bridge = new THREE.Group();
  bridge.add(mesh(wallGeo, stone()));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const instanced = (geo, mat, places) => {
    const m = new THREE.InstancedMesh(geo, mat, places.length);
    places.forEach(([x, y, z, rz = 0, ry = 0, sx = 1], i) => {
      q.setFromEuler(new THREE.Euler(0, ry, rz));
      m.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q, one.set(sx, 1, 1)));
    });
    m.frustumCulled = false;
    return m;
  };
  // the wedge stones of each arch, one by one
  const wedges = [];
  for (const c of ARCHES) {
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI;
      wedges.push([c + Math.cos(a) * (ARCH.half + 0.24), ARCH.spring + Math.sin(a) * (ARCH.half + 0.24), GATE_Z + 0.74, a, 0, k === 7 ? 1.25 : 1]);
    }
  }
  bridge.add(instanced(new THREE.BoxGeometry(0.55, 0.6, 0.2), stone({ uShade: { value: 1.35 } }), wedges));
  const piers = ARCHES.slice(0, -1).map((c) => c + 4);
  const cut = new THREE.CylinderGeometry(0.95, 1.05, 3.3, 3, 1);
  bridge.add(instanced(cut, stone(), piers.map((x) => [x, WATER + 0.6, GATE_Z + 0.95])));
  bridge.add(instanced(new THREE.ConeGeometry(1.02, 0.7, 3), stone(), piers.map((x) => [x, WATER + 2.6, GATE_Z + 0.95])));
  const cornice = new THREE.BoxGeometry(140, 0.34, 1.9);
  cornice.translate(0, ARCH.top + 0.1, GATE_Z);
  bridge.add(mesh(cornice, stone({ uShade: { value: 1.2 } })));
  const parapet = new THREE.BoxGeometry(100, 0.62, 0.42);
  parapet.translate(0, ARCH.top + 0.55, GATE_Z + 0.7);
  bridge.add(mesh(parapet, stone({ uShade: { value: 1.1 } })));

  // lanterns: an iron cap, and the light itself
  const caps = ARCHES.map((x) => [x, LAMP_Y + 0.27, GATE_Z + 1.12]);
  const hats = instanced(new THREE.ConeGeometry(0.26, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0x050403 }), caps);
  bridge.add(hats);
  const bulbs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.09, 0.3, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), ARCHES.length);
  const amber = new THREE.Color(1.0, 0.55, 0.18).multiplyScalar(1.5);
  ARCHES.forEach((x, i) => {
    bulbs.setMatrixAt(i, m4.compose(new THREE.Vector3(x, LAMP_Y, GATE_Z + 1.12), q.identity(), one.set(1, 1, 1)));
    bulbs.setColorAt(i, amber);
  });
  bulbs.frustumCulled = false;
  bridge.add(bulbs);
  const quad = new THREE.PlaneGeometry(2, 2);
  const glowGeo = new THREE.InstancedBufferGeometry();
  glowGeo.index = quad.index;
  glowGeo.setAttribute('position', quad.getAttribute('position'));
  glowGeo.setAttribute('aArch', new THREE.InstancedBufferAttribute(new Float32Array(ARCHES), 1));
  glowGeo.instanceCount = ARCHES.length;
  const glows = mesh(glowGeo, material(GLOW_VERT, GLOW_FRAG, { uSize: { value: 2.4 } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 2);

  bridge.add(glows);

  // ---------- your arch ----------
  const tNotice = { value: null };
  const shutterGeo = new THREE.PlaneGeometry(ARCH.half * 2 + 0.1, ARCH.spring + ARCH.half - WATER + 0.8);
  shutterGeo.translate(0, (ARCH.spring + ARCH.half + WATER - 0.6) / 2 + 0.1, SHUTTER_Z);
  const shutterMat = material(WORLD_VERT, SHUTTER_FRAG, { tNotice, uDown: { value: 0 }, uDelay: { value: 0 }, uOk: { value: 0 } });
  const shutter = mesh(shutterGeo, shutterMat);

  const card = (map, w, h, gain) => {
    const mat = new THREE.ShaderMaterial({ vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true, depthWrite: false,
      uniforms: { tMap: { value: map }, uOpacity: { value: 1 }, uGain: { value: gain } } });
    return mesh(new THREE.PlaneGeometry(w, h), mat, 3);
  };
  const seal = texture(refusal());
  const stamps = [card(seal, 2.9, 1.81, 1.25), card(seal, 2.1, 1.31, 1.1)];
  const name = card(texture(plate()), 3.4, 0.64, 0.5);
  name.position.set(0, ARCH.top - 0.62, GATE_Z + 0.9);

  // what lies beyond the arch: light
  const doorGeo = new THREE.PlaneGeometry(14, 11);
  doorGeo.translate(0, 0.6, GATE_Z - 1.1);
  const door = mesh(doorGeo, material(WORLD_VERT, DOOR_FRAG, {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 1);

  // ---------- envelopes ----------
  const box = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.getAttribute('position'));
  geo.setAttribute('normal', box.getAttribute('normal'));
  const attr = (label, width, fill) => {
    const a = new Float32Array(set.count * width);
    fill(a);
    geo.setAttribute(label, new THREE.InstancedBufferAttribute(a, width));
  };
  attr('aRiver', 4, (a) => a.set(set.river));
  attr('aLook', 4, (a) => a.set(set.look));
  attr('aTilt', 3, (a) => a.set(set.tilt));
  attr('aHome', 4, (a) => { for (let i = 3; i < a.length; i += 4) a[i] = -1; home.forEach((s, i) => s && a.set([...s.pos, s.order], i * 4)); });
  attr('aSize', 4, (a) => home.forEach((s, i) => s && a.set([...s.size, s.slope], i * 4)));
  attr('aTint', 4, (a) => home.forEach((s, i) => s && a.set(s.color, i * 4)));
  attr('aSlot', 1, (a) => home.forEach((s, i) => { if (s) a[i] = s.slot; }));
  geo.instanceCount = set.count;
  const tAtlas = { value: null };
  const next = { uNextKey: { value: new THREE.Color('#bfe4ff') }, uNextRim: { value: new THREE.Color('#29c7ff') }, uNextFog: { value: new THREE.Color('#05202c').multiplyScalar(0.55) } };
  const envMat = material(ENV_VERT, ENV_FRAG, { tAtlas, ...next, uIn: { value: 0 }, uOut: { value: 0 }, uShut: { value: 0 }, uGrow: { value: 0 }, uKeep: { value: HOMED }, uDepT: { value: 0 }, uRate: { value: 1 }, uSpread: { value: 1 }, uTall: { value: 0 } },
    {});
  const envelopes = mesh(geo, envMat);

  // the junk that tries your shutter and never comes back
  const strays = [[14, -1.2], [17, 1.3], [12, 0.2]].map(([cell, x]) => {
    const mat = material(ENV_VERT, ENV_FRAG, { tAtlas, ...next, uLook: { value: new THREE.Vector4(cell, 2, 1.35, 0) } }, { defines: { HERO: 1 } });
    const m = mesh(box, mat);
    return { m, x };
  });

  let lang = null;
  function speak(next) {
    if (next === lang) return;
    lang = next;
    tNotice.value?.dispose();
    tAtlas.value?.dispose();
    tNotice.value = texture(notice(lang));
    tAtlas.value = texture(atlas(lang));
  }

  const lampAmber = new THREE.Color(1.0, 0.55, 0.18);
  const lampRed = new THREE.Color(1.0, 0.04, 0.03);
  const lampGreen = new THREE.Color(1.0, 0.84, 0.44);
  const tone = new THREE.Color();

  return {
    objects: [sky, water, bridge, door, shutter, ...stamps, name, envelopes, ...strays.map((s) => s.m)],
    speak,
    // state: everything that moves, already worked out by the scene
    update(s) {
      shared.uTime.value = s.time;
      shared.uPresence.value = s.presence;
      shared.uCube.value.fromArray(s.cube);
      shared.uVeil.value = s.veil;
      shared.uAt.value.fromArray(s.anchor);
      // your lantern: amber, red at the refusal, green once it lets you in
      tone.copy(lampAmber).lerp(lampRed, s.red).lerp(lampGreen, s.green);
      shared.uLamp.value.copy(tone);
      shared.uLampI.value = 1 + 0.15 * s.red - 0.3 * s.green - s.dim * 0.5;
      bulbs.setColorAt(ARCHES.indexOf(0), tone.multiplyScalar(1.7));
      bulbs.instanceColor.needsUpdate = true;

      const U = envMat.uniforms;
      U.uIn.value = s.arrive;
      U.uOut.value = s.out;
      U.uShut.value = s.diverted;
      U.uGrow.value = s.grow;
      U.uKeep.value = s.keep;
      U.uDepT.value = s.departTime;
      U.uRate.value = s.rate;
      U.uSpread.value = s.tall ? 0.62 : 1;
      U.uTall.value = s.tall ? 1 : 0;
      // and night falls sooner there, so that the swarm does not flicker against the sunset
      shared.uDusk.value = s.tall ? 0.5 * smooth(0, 0.22, s.out) : 0;
      geo.instanceCount = s.count;
      envelopes.visible = s.envelopes;

      sky.visible = water.visible = s.presence > 0;
      shared.uWarm.value = s.warm;
      shared.uBuild.value = s.build;
      shared.uPass.value = smooth(12.8, 13.8, s.u);
      door.visible = s.warm > 0.001;
      // the bridge is built as the river forms, and is left behind
      bridge.visible = s.build > 0 && s.u < 16.4;
      bulbs.visible = hats.visible = s.build > 0.85;
      glows.material.uniforms.uSize.value = 2.4 * smooth(0.8, 1, s.build) * (1 + 0.5 * s.warm);
      name.visible = bridge.visible && s.build > 0.98;
      shutter.visible = s.down > 0.001;
      shutterMat.uniforms.uDown.value = s.down;
      shutterMat.uniforms.uDelay.value = s.delay;
      shutterMat.uniforms.uOk.value = smooth(0.985, 1, s.delay);

      const lift = (1 - s.down) * (ARCH.spring + ARCH.half - WATER + 0.7);
      stamps.forEach((st, i) => {
        const at = s.stamps[i];
        const since = at === null ? -1 : s.u - at;
        st.visible = since >= 0 && s.down > 0.02 && lift < 3.4 && s.warm < 0.4;
        if (!st.visible) return;
        const slam = s.calm ? 1 : 1 + 1.5 * Math.pow(1 - clamp(since / 0.14), 2);
        // on a short screen the stamp is smaller and lower, clear of the header
        st.scale.setScalar(slam * (s.short ? 0.74 : 1));
        st.position.set(i ? -1.1 : 0.8, (i ? -0.3 : s.short ? 1.85 : 2.2) + lift, SHUTTER_Z + 0.05 + i * 0.02);
        st.rotation.z = i ? 0.17 : -0.13;
        st.material.uniforms.uOpacity.value = clamp(since / 0.08) * (1 - smooth(0.3, 0.8, lift));
      });

      // the three of them take turns, as long as junk keeps coming
      strays.forEach(({ m, x }, j) => {
        const hit = s.junk.filter((h, n) => n % 3 === j && h - 0.9 <= s.u).pop();
        const t = hit === undefined ? 9 : s.u - hit;
        m.visible = !s.calm && t < SPLASH + 0.25 && s.presence > 0;
        const ring = t - SPLASH;
        const z = SHUTTER_Z + 0.35;
        splash[j].set(x * (1 + SPLASH * 0.5), z + 2.0 * SPLASH, ring, !s.calm && ring > 0 && ring < 0.9 ? Math.min(ring * 8, 1) * (1 - ring / 0.9) : 0);
        if (!m.visible) return;
        if (t < 0) {
          const k = 1 + t / 0.9;
          m.position.set(x * (1.5 - 0.5 * k), WATER + 0.2 + k * k * 1.9, z + (1 - k) * 8);
          m.rotation.set(0.5 + k * 0.9, x * 0.5 + t * 2, t * 1.5);
        } else {
          // bonk, and down it goes
          m.position.set(x * (1 + t * 0.5), WATER + 2.1 + 2.0 * t - 3.6 * t * t, z + 2.0 * t);
          m.rotation.set(1.4 - t * 3.6, x * 0.5 - t * 1.7, t * 2.6);
        }
      });
    },
    dispose() {
      for (const t of textures) t.dispose();
      bridge.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      tNotice.value = tAtlas.value = null;
    },
  };
}
