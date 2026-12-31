// What the Monolith is drawn with: the stone and the cubes it breaks into, the black
// plain it stands on, its sky and mist, the dust, and the links between the services.
import { rng } from '../core/math.js';
import { BLOCK, GROUND, STRIKE, ORDER, NODE } from './06-monolith.layout.js';
import { CRACK_REACH } from './06-monolith.maps.js';

const f = (n) => n.toFixed(4);

const COMMON = /* glsl */`
#define GROUND ${f(GROUND)}
#define HALF_W ${f(BLOCK.w / 2)}
#define TALL ${f(BLOCK.h)}
#define FRONT ${f(BLOCK.front)}
#define BACK ${f(BLOCK.front - BLOCK.d)}
uniform sampler2D uNoise, uCrack, uFacet;
uniform float uTime, uGrow, uWidth, uHeat, uRing, uBlue, uPresence;
uniform vec3 uCubePos, uCam;
const vec3 WARM = vec3(1.0, 0.46, 0.13);
const vec3 CYAN = vec3(0.05, 0.62, 0.9);

// the sky as anything polished sees it
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 low = mix(vec3(0.040, 0.050, 0.072), vec3(0.006, 0.018, 0.052), uBlue);
  vec3 col = vec3(0.0016, 0.0020, 0.0042) + low * exp(-h * 9.0) * 0.55 + low * exp(-h * 2.6) * 0.3;
  // one warm line far away, behind the block
  float behind = pow(max(-d.z, 0.0), 6.0);
  col += mix(vec3(0.20, 0.105, 0.045), vec3(0.004, 0.014, 0.045), uBlue) * exp(-h * 34.0) * (0.25 + 0.75 * behind);
  return col;
}

// the two lips of a split, seen even before any light comes through
vec3 crackRelief(vec3 col, vec2 at) {
  vec2 size = vec2(HALF_W * 2.0, TALL), uv = (at - vec2(-HALF_W, GROUND)) / size;
  vec2 c = texture2D(uCrack, uv).rg;
  float d = c.r * ${f(CRACK_REACH)};
  float reach = smoothstep(c.g - 0.008, c.g + 0.008, uGrow);
  if (reach <= 0.0 || d > 1.4) return col;
  float e = 0.08;
  float up = texture2D(uCrack, uv + vec2(0.0, e / size.y)).r - texture2D(uCrack, uv - vec2(0.0, e / size.y)).r;
  float side = texture2D(uCrack, uv + vec2(e / size.x, 0.0)).r - texture2D(uCrack, uv - vec2(e / size.x, 0.0)).r;
  vec2 away = normalize(vec2(side, up) + 1e-5);
  float lip = exp(-d / 0.26) * reach;
  // the upper lip catches the sky, the lower falls into shade
  col *= 1.0 - lip * 0.55 * max(-away.y, 0.0);
  col += vec3(0.020, 0.026, 0.042) * lip * max(away.y * 0.8 + away.x * -0.3, 0.0) * 1.6;
  return col * (1.0 - (1.0 - smoothstep(uWidth, uWidth * 2.2 + 0.02, d)) * reach * 0.85);
}

// light coming from inside, through the fracture, at a point of the front face
vec3 crackLight(vec2 at, float rough, vec2 look) {
  vec2 size = vec2(HALF_W * 2.0, TALL), low = vec2(-HALF_W, GROUND);
  vec2 c = texture2D(uCrack, (at - low) / size).rg;
  // the same split seen a little way down: it has depth, its walls hide part of the glow
  vec2 deep = texture2D(uCrack, (at + look - low) / size).rg;
  float d = c.r * ${f(CRACK_REACH)};
  float reach = smoothstep(c.g - 0.008, c.g + 0.008, uGrow);
  float pix = max(fwidth(at.x), fwidth(at.y)) * 0.8;
  float gap = texture2D(uNoise, at / 6.3).b;
  float w = uWidth * (1.0 - c.g * 0.7) * (0.3 + rough * 1.4) * (0.35 + 1.3 * gap);
  float mouth = (1.0 - smoothstep(max(w - pix, 0.0), w + pix, d)) * min(1.0, 0.45 + w / max(pix, 1e-4));
  float inside = 1.0 - smoothstep(w * 0.2, w * 0.95 + pix, deep.r * ${f(CRACK_REACH)});
  float lip = exp(-d / (w * 1.6 + 0.03)) * 0.16;
  float spill = exp(-d * 1.7) * 0.02 * smoothstep(0.03, 0.16, uWidth);
  float tip = exp(-max(uGrow - c.g, 0.0) * 30.0) * step(uGrow, 0.999);
  vec3 col = WARM * (mouth * (0.45 + inside * 2.1 * smoothstep(0.2, 0.65, gap) + tip * 2.5) + lip + spill * (0.5 + rough));
  col += vec3(1.0, 0.8, 0.5) * mouth * inside * inside * 0.7;
  return col * reach * uHeat;
}
`;

const STONE = /* glsl */`
// rest: where this point was in the whole block (so the grain stays with the stone)
vec3 stone(vec3 rest, vec3 restN, vec3 N, vec3 T, vec3 B, vec3 pos) {
  vec2 uv = abs(restN.z) > 0.5 ? rest.xy : abs(restN.x) > 0.5 ? rest.zy : rest.xz;
  vec4 big = texture2D(uNoise, uv / 37.0 + restN.xy * 0.31);
  vec4 mid = texture2D(uNoise, uv / 9.3 + 0.37);
  vec4 fine = texture2D(uNoise, uv / 2.1 + 0.71);
  // hewn: broad flat facets with a finer set inside them, meeting in sharp ridges
  vec4 hewn = texture2D(uFacet, uv / 41.0 + restN.zx * 0.4 + 0.13);
  vec4 chip = texture2D(uFacet, uv / 13.0 + 0.57);
  vec2 slope = (hewn.rg - 0.5) * 0.3 + (chip.rg - 0.5) * 0.14 + (big.rg - 0.5) * 0.18 + (mid.rg - 0.5) * 0.22 + (fine.rg - 0.5) * 0.2;
  vec3 n = normalize(N + T * slope.x + B * slope.y);
  vec3 V = normalize(uCam - pos);

  float albedo = mix(0.006, 0.012, hewn.a) * (0.8 + 0.4 * mid.b) * (0.75 + 0.5 * fine.b);
  // weather that has run down it for a very long time
  float streak = texture2D(uNoise, vec2(uv.x / 5.3, uv.y / 61.0)).b;
  albedo *= 0.7 + 0.65 * smoothstep(0.3, 0.75, streak);
  float ridge = hewn.b * smoothstep(0.35, 0.7, big.b) + chip.b * smoothstep(0.55, 0.75, mid.b) * 0.5;
  albedo += ridge * ridge * 0.011;
  // the beds it was laid down in, uneven and broken off here and there
  float bed = uv.y / 6.7 + (big.b - 0.5) * 0.55 + (mid.b - 0.5) * 0.12;
  float layer = fract(sin(floor(bed) * 91.7) * 4375.5);
  float joint = (1.0 - smoothstep(0.0, 0.02 + fwidth(bed) * 1.5, fract(bed))) * smoothstep(0.38, 0.62, big.b + (layer - 0.5) * 0.4);
  albedo *= (0.78 + 0.44 * layer) * (1.0 - joint * 0.6);
  n = normalize(n + B * (smoothstep(0.1, 0.0, fract(bed)) * -0.35 + smoothstep(0.86, 1.0, fract(bed)) * 0.25));
  // pale veins that wander through it
  float run = big.b + (mid.b - 0.5) * 0.5 + uv.x * 0.004 - uv.y * 0.009;
  float vein = smoothstep(0.022, 0.0, abs(fract(run * 1.7) - 0.5)) * smoothstep(0.35, 0.7, mid.b);
  albedo += vein * 0.008;
  float gloss = 0.35 + 0.65 * smoothstep(0.3, 0.75, mid.b);

  vec3 key = normalize(vec3(-0.62, 0.55, 0.56));
  vec3 col = vec3(0.72, 0.82, 1.0) * albedo * (max(dot(n, key), 0.0) * 2.1 + 0.2 + 0.2 * n.y + max(-n.x, 0.0) * 1.9);
  vec3 R = reflect(-V, n);
  float fres = 0.035 + 0.965 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  col += skyColor(vec3(R.x, abs(R.y), R.z)) * fres * gloss * 1.4;
  // a broad soft light beside the viewer: what makes a polished face read as a surface
  float soft = max(dot(R, normalize(vec3(-0.5, 0.34, 0.8))), 0.0);
  col += vec3(0.55, 0.66, 0.9) * (pow(soft, 14.0) * 0.022 + pow(soft, 90.0) * 0.03) * gloss;
  col += vec3(0.6, 0.7, 0.9) * smoothstep(0.93, 1.0, fine.a) * gloss * 0.010;
  // light pools low and dies towards the top
  col *= mix(1.15, 0.38, smoothstep(0.0, 30.0, pos.y));
  // the packet lights the stone near it
  vec3 toCube = uCubePos - pos;
  float near = 1.0 / (1.0 + dot(toCube, toCube) * 0.045);
  col += CYAN * near * (albedo * 4.5 * max(dot(n, normalize(toCube)), 0.0) + pow(max(dot(R, normalize(toCube)), 0.0), 30.0) * gloss * 0.35);
  return col;
}

// the edges of the block catch the light from behind, chipped and uneven
float edgeLight(vec3 rest, vec3 restN) {
  float side = HALF_W - abs(rest.x), top = GROUND + TALL - rest.y;
  float d = abs(restN.z) > 0.5 ? min(side, top) : abs(restN.x) > 0.5 ? min(rest.z - BACK, FRONT - rest.z) : min(side, FRONT - rest.z);
  float chip = texture2D(uNoise, vec2(rest.y + rest.x, rest.x - rest.y) / 11.0).b;
  float w = max(fwidth(d) * 1.4, 0.03 + chip * chip * 0.16);
  return (1.0 - smoothstep(0.0, w, d)) * (0.25 + chip);
}

vec3 haze(vec3 col, vec3 pos) {
  float d = length(uCam - pos);
  float fog = 1.0 - exp(-pow(d / 190.0, 2.0));
  return mix(col, skyColor(vec3(0.0, 0.06, -1.0)), fog);
}
`;

// ---------- the block while it is one ----------
const BLOCK_VERT = /* glsl */`
varying vec3 vPos, vN;
void main() {
  vN = normal;
  vPos = position + vec3(0.0, ${f(BLOCK.centre[1])}, ${f(BLOCK.centre[2])});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BLOCK_FRAG = /* glsl */`
precision highp float;
${COMMON}
${STONE}
varying vec3 vPos, vN;
void main() {
  vec3 n = vN;
  vec3 T = abs(n.z) > 0.5 ? vec3(1.0, 0.0, 0.0) : abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 B = abs(n.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 col = stone(vPos, n, n, T, B, vPos);
  col += mix(vec3(0.085, 0.11, 0.17), vec3(0.2, 0.1, 0.05), n.x * 0.5 + 0.5) * edgeLight(vPos, n) * mix(1.0, 0.45, smoothstep(0.0, 34.0, vPos.y));
  if (n.z > 0.5) {
    float rough = texture2D(uNoise, vPos.xy / 3.1).b;
    col = crackRelief(col, vPos.xy);
    vec3 V = normalize(uCam - vPos);
    col += crackLight(vPos.xy, rough, -V.xy * 0.22);
    // the shock of a blow runs across the face
    float r = length(vPos.xy - vec2(${f(STRIKE[0])}, ${f(STRIKE[1])}));
    float ring = exp(-pow((r - uRing * 30.0) * 0.8, 2.0)) * (1.0 - uRing) * step(0.001, uRing);
    col += vec3(0.5, 0.62, 0.85) * ring * (0.012 + rough * 0.03);
  }
  gl_FragColor = vec4(haze(col, vPos), 1.0);
}`;

// ---------- the cubes ----------
const PIECE_VERT = /* glsl */`
precision highp float;
#define GROUND ${f(GROUND)}
attribute vec3 aBevel;
attribute vec4 aRest, aVel, aAxis, aSlot, aSvc;
uniform float uBurst, uArrive, uLeave, uTime, uCalm, uMirror;
uniform vec3 uCubePos;
varying vec3 vPos, vN, vT, vB, vRest, vRestN, vLocal;
varying float vO, vSize, vSeed, vAct, vInner, vAway, vKind;

vec3 spinned(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }

void main() {
  vec3 rest = aRest.xyz;
  float full = aRest.w, seed = aAxis.w;
  vec3 p = rest;
  float angle = 0.0;
  float size = full;
  vAway = 0.0;

  // coming together as the engine's stones do (core/matter.js): course on course, from the ground up
  if (uArrive < 1.6) {
    float course = clamp((rest.y + 9.0) / 31.0, 0.0, 1.0);
    float k = clamp((uArrive + 2.6 - course * 1.8 - seed * 0.3) / 1.6, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - k, 3.0);
    vec3 heart = vec3(0.0, 6.0, -24.0);
    vec3 from = heart + (rest - heart) * vec3(1.45, 1.0, 1.45) + vec3((seed - 0.5) * 5.0, 7.0 + seed * 4.0, 0.0);
    p = mix(from, rest, e);
    angle = (1.0 - e) * aVel.w * 0.35;
    size = full * smoothstep(0.0, 0.35, k);
    vAway = 1.0 - e;
  }

  float tb = max(uBurst, 0.0);
  float o = clamp((tb - ${f(ORDER)} - aSlot.w) / 1.7, 0.0, 1.0);
  float e = o * o * o * (o * (o * 6.0 - 15.0) + 10.0);
  if (tb > 0.0) {
    // it gives way from the blow outwards, not all at once
    float late = length(rest.xy - vec2(${f(STRIKE[0])}, ${f(STRIKE[1])})) * 0.0065 + fract(seed * 13.7) * 0.07;
    float freed = max(tb - late * (1.0 - uCalm), 0.0);
    // thrown hard, braked by nothing you can see, never falling
    float gone = (1.0 - exp(-2.3 * freed)) / 2.3;
    // the calm version parts gently, but unevenly: never a tidy grid
    vec3 v = aVel.xyz * mix(1.0, 0.24, uCalm) + uCalm * 7.0 * vec3(sin(seed * 91.0), cos(seed * 57.0), sin(seed * 33.0));
    vec3 drift = rest + v * gone + vec3(sin(seed * 40.0 + tb * 0.7), cos(seed * 70.0 + tb * 0.6), sin(seed * 23.0 + tb * 0.5)) * 0.3 * smoothstep(0.4, 1.6, freed);
    drift.y = max(drift.y, GROUND + full * 0.5);
    angle = (aVel.w * gone + 0.05 * freed) * mix(1.0, 0.15, uCalm) * (1.0 - smoothstep(0.0, 0.55, o));
    vec3 goal = aSlot.xyz + vec3(0.0, sin(uTime * 0.7 + aSlot.x * 0.23 + aSlot.y * 0.11) * 0.14, sin(uTime * 0.53 + aSlot.x * 0.17) * 0.25);
    p = mix(drift, goal, e);
    p.z += sin(e * 3.14159) * (seed - 0.6) * 5.0 * (1.0 - uCalm);
    // it leaves room for the packet
    vec3 d = p - uCubePos;
    float l = length(d);
    float room = (2.6 + full * 0.7) * smoothstep(0.0, 0.35, freed);
    if (l < room) p = uCubePos + d / max(l, 0.001) * room;
    size = mix(full * (1.0 - 0.06 * smoothstep(0.0, 0.2, freed)), ${f(NODE)}, smoothstep(0.08, 0.9, o));
  }

  // leaving: flattened into the next world's layers
  float leave = smoothstep(0.0, 1.0, uLeave * 1.5 - seed * 0.5);
  vec3 scale = vec3(size) * vec3(1.0 + leave * 0.3, 1.0 - leave, 1.0 + leave * 0.3) * (1.0 - smoothstep(0.55, 1.0, leave));

  float bevel = min(size * 0.09, 0.1) * smoothstep(0.0, 0.5, tb - 0.25) * step(0.0001, size);
  vec3 local = position * scale - aBevel * bevel;
  vec3 axis = aAxis.xyz;
  float yaw = aSvc.w * e;
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 n = spinned(spinned(normal, axis, angle), up, yaw);
  vec3 face = abs(normal.z) > 0.55 ? vec3(0.0, 0.0, sign(normal.z)) : abs(normal.x) > 0.55 ? vec3(sign(normal.x), 0.0, 0.0) : vec3(0.0, sign(normal.y), 0.0);
  vec3 t = abs(face.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 b = abs(face.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vT = spinned(spinned(t, axis, angle), up, yaw);
  vB = spinned(spinned(b, axis, angle), up, yaw);
  vec3 world = p + spinned(spinned(local, axis, angle), up, yaw);
  if (uMirror > 0.5) { world.y = 2.0 * GROUND - world.y; n.y = -n.y; }

  vRest = rest + position * full;
  vRestN = face;
  vLocal = local / max(size, 0.001);
  vN = n;
  vPos = world;
  vO = o;
  vSize = size;
  vSeed = seed;
  vKind = fract(aSvc.z * 0.618);
  // a face that was inside the block has never seen the light
  vec3 plane = rest + face * full * 0.5;
  bool skin = (face.z > 0.5 && plane.z > ${f(BLOCK.front - 0.01)}) || (face.z < -0.5 && plane.z < ${f(BLOCK.front - BLOCK.d + 0.01)})
    || (abs(face.x) > 0.5 && abs(plane.x) > ${f(BLOCK.w / 2 - 0.01)}) || (face.y > 0.5 && plane.y > ${f(GROUND + BLOCK.h - 0.01)});
  vInner = skin ? 0.0 : 1.0;
  // the requests that reach this service (the same clock as the links)
  float q = fract(uTime * 0.42 - aSvc.x * 0.14 + aSvc.y);
  float q2 = fract(uTime * 0.27 - aSvc.x * 0.14 + aSvc.y * 2.7 + 0.5);
  float hit = step(0.14, q) * exp(-(q - 0.14) * 11.0) + 0.6 * step(0.14, q2) * exp(-(q2 - 0.14) * 11.0);
  // one replica of the group takes each request
  float mine = step(0.45, fract(seed * 7.31 + floor(uTime * 0.42 - aSvc.x * 0.14 + aSvc.y) * 0.618));
  vAct = hit * (0.25 + 0.75 * mine) * smoothstep(0.85, 1.0, o);
  gl_Position = projectionMatrix * viewMatrix * vec4(world + modelMatrix[3].xyz, 1.0);
}`;

const PIECE_FRAG = /* glsl */`
precision highp float;
${COMMON}
${STONE}
uniform float uBurst, uArrive, uMirror;
varying vec3 vPos, vN, vT, vB, vRest, vRestN, vLocal;
varying float vO, vSize, vSeed, vAct, vInner, vAway, vKind;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(uCam - vPos);
  float tb = max(uBurst, 0.0);
  vec3 col = stone(vRest, vRestN, n, vT, vB, vPos);
  if (vInner < 0.5) col += vec3(0.08, 0.11, 0.17) * edgeLight(vRest, vRestN) * (1.0 - smoothstep(0.0, 0.4, tb));
  if (vRestN.z > 0.5 && vInner < 0.5) col += crackLight(vRest.xy, texture2D(uNoise, vRest.xy / 3.1).b, -V.xy * 0.22) * exp(-tb * 2.2) * step(1.6, uArrive);
  // there was light inside: it shows as the stone opens, strongest near the blow, then dies
  if (tb > 0.0) {
    vec3 heart = vec3(${f(STRIKE[0])}, ${f(STRIKE[1] + 4)}, ${f(STRIKE[2] - 6)});
    vec3 to = heart - vPos;
    float far = length(to);
    float glow = exp(-tb * 0.85) * smoothstep(0.0, 0.12, tb);
    float facing = max(dot(n, to / max(far, 0.01)), 0.0);
    col += vec3(0.06, 0.12, 0.24) * pow(1.0 - max(dot(n, V), 0.0), 3.0) * smoothstep(0.3, 1.2, tb);
    col += WARM * facing * facing * glow * 1.5 / (1.0 + far * far * 0.022);
    if (vInner > 0.5) {
      vec2 uv = abs(vRestN.z) > 0.5 ? vRest.xy : abs(vRestN.x) > 0.5 ? vRest.zy : vRest.xz;
      float a = texture2D(uNoise, uv / 9.0).b, b = texture2D(uNoise, uv / 2.3 + 0.4).b;
      float vein = pow(1.0 - clamp(abs(a - 0.5) * 7.0, 0.0, 1.0), 3.0) * (0.3 + b);
      col += WARM * vein * glow * 1.3 * exp(-length(vRest - heart) * 0.11);
    }
  }
  // while they are still finding one another, the seams between them glow
  vec3 a = abs(vLocal) * 2.0;
  float seam = a.x + a.y + a.z - min(a.x, min(a.y, a.z)) - max(a.x, max(a.y, a.z));
  float line = smoothstep(1.0 - max(0.075, fwidth(seam) * 1.4), 1.0, seam);
  col += vec3(0.6, 0.07, 0.1) * line * smoothstep(0.0, 0.25, vAway);

  // what each one becomes: a small dark machine with its own light
  float order = smoothstep(0.25, 1.0, vO);
  if (tb > 0.0) {
    // a narrow family of blues: some nearer violet, some nearer teal
    vec3 cool = vKind < 0.5 ? mix(vec3(0.05, 0.3, 1.0), vec3(0.22, 0.17, 1.0), vKind * 2.0) : mix(vec3(0.05, 0.3, 1.0), vec3(0.02, 0.6, 0.72), vKind * 2.0 - 1.0);
    vec3 tone = mix(WARM, cool, smoothstep(0.35, 1.0, vO));
    col += tone * line * (0.035 + 0.3 * order) * smoothstep(0.05, 0.6, tb);
    vec3 R = reflect(-V, n);
    float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
    float lit = max(dot(n, normalize(vec3(-0.5, 0.7, 0.5))), 0.0);
    vec3 body = vec3(0.0025, 0.005, 0.012) + cool * lit * 0.03 + max(n.y, 0.0) * cool * 0.035
      + cool * fres * 0.2 + vec3(0.5, 0.7, 1.0) * pow(max(dot(R, normalize(vec3(-0.4, 0.5, 0.75))), 0.0), 30.0) * 0.5;
    // the face turned to us has a lit window with a status light in it
    vec3 m = abs(vLocal);
    float onFace = step(0.45, m.z);
    vec2 w = vLocal.xy;
    float slot = smoothstep(0.02, 0.0, max(abs(w.x) - 0.24, abs(w.y + 0.17) - 0.028)) + smoothstep(0.02, 0.0, max(abs(w.x) - 0.24, abs(w.y + 0.03) - 0.028));
    float lamp = smoothstep(0.085, 0.045, length(w - vec2(-0.17, 0.2)));
    body += onFace * (cool * slot * 0.28 + vec3(0.1, 0.85, 0.7) * lamp * 0.8);
    body += tone * line * 0.28;
    vec3 work = mix(cool, vec3(0.8, 0.92, 1.0), 0.45);
    body += work * vAct * (line * 2.2 + onFace * (0.22 + slot * 1.6) + 0.09);
    col = mix(col, body, order);
  }
  col = haze(col, vPos);
  if (uMirror > 0.5) col *= 0.75 * exp(-max(GROUND - vPos.y, 0.0) * 0.07);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- the plain ----------
const GROUND_VERT = /* glsl */`
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GROUND_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uSolid;
varying vec3 vPos;
void main() {
  vec3 V = normalize(uCam - vPos);
  vec4 wet = texture2D(uNoise, vPos.xz / 61.0);
  vec4 fine = texture2D(uNoise, vPos.xz / 7.0 + 0.3);
  vec3 n = normalize(vec3((wet.r - 0.5) * 0.05 + (fine.r - 0.5) * 0.03, 1.0, (wet.g - 0.5) * 0.05 + (fine.g - 0.5) * 0.03));
  vec3 R = reflect(-V, n);
  R.y = abs(R.y);
  float fres = 0.05 + 0.95 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
  float gloss = smoothstep(0.3, 0.7, wet.b);
  vec3 refl = skyColor(R);

  // the block in the wet stone: where the reflected ray meets it, and its cracks
  if (uSolid > 0.0) {
    vec3 lo = vec3(-HALF_W, GROUND, BACK), hi = vec3(HALF_W, GROUND + TALL, FRONT);
    vec3 inv = 1.0 / (R + vec3(1e-5));
    vec3 t0 = (lo - vPos) * inv, t1 = (hi - vPos) * inv;
    vec3 tn = min(t0, t1), tf = max(t0, t1);
    float near = max(max(tn.x, tn.y), tn.z), far = min(min(tf.x, tf.y), tf.z);
    if (far > max(near, 0.0)) {
      vec3 hit = vPos + R * max(near, 0.0);
      vec3 dark = vec3(0.0016, 0.0021, 0.0036);
      if (hit.z > FRONT - 0.05) dark += crackLight(hit.xy, 0.5, vec2(0.0)) * 0.7;
      refl = mix(refl, dark, uSolid);
    }
  }
  vec3 col = vec3(0.0012, 0.0015, 0.0028) * (0.6 + wet.b) + refl * (fres * 0.9 + 0.1 * gloss + 0.04);
  // where the block meets the ground: shadow, and light leaking under its face
  vec2 q = abs(vPos.xz - vec2(0.0, (FRONT + BACK) * 0.5)) - vec2(HALF_W, (FRONT - BACK) * 0.5);
  float away = length(max(q, 0.0));
  col *= 1.0 - uSolid * 0.85 * exp(-away * 0.55);
  col += WARM * uHeat * uGrow * uWidth * 1.1 * exp(-away * 0.3) * step(FRONT - 0.2, vPos.z) * (0.4 + fine.b);
  vec3 d = uCubePos - vPos;
  col += CYAN * (0.55 / (1.0 + dot(d, d) * 0.16)) * (0.02 + fine.b * 0.028);
  float far = length(vPos.xz - uCam.xz);
  col = mix(col, skyColor(vec3(0.0, 0.004, -1.0)) * 0.8, smoothstep(50.0, 420.0, far));
  float solidness = mix(0.8, 1.0, smoothstep(30.0, 90.0, far));
  gl_FragColor = vec4(col, solidness * uPresence);
}`;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
  gl_Position.z *= 0.99999;
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = d.y > 0.0 ? skyColor(d) : skyColor(vec3(d.x, 0.0, d.z)) * exp(d.y * 6.0);
  // long thin cloud, very high and very faint
  vec2 uv = vec2(atan(d.x, -d.z) * 0.32 + uTime * 0.0016, d.y * 1.9);
  float c = texture2D(uNoise, uv).b * 0.65 + texture2D(uNoise, uv * vec2(2.3, 3.1) + 0.2).b * 0.35;
  col += mix(vec3(0.016, 0.02, 0.032), vec3(0.01, 0.024, 0.06), uBlue) * smoothstep(0.45, 0.85, c) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.75, 0.25, d.y);
  gl_FragColor = vec4(col, uPresence);
}`;

const MIST_VERT = /* glsl */`
attribute vec4 aBand; // height, depth, half height, strength
varying vec3 vPos;
varying vec2 vUv;
varying vec4 vBand;
void main() {
  vec3 p = vec3(position.x * 70.0, aBand.x + position.y * aBand.z, aBand.y);
  vPos = p;
  vUv = position.xy;
  vBand = aBand;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const MIST_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uMist;
varying vec3 vPos;
varying vec2 vUv;
varying vec4 vBand;
void main() {
  vec2 uv = vec2(vPos.x / 46.0 + uTime * 0.006 * (1.0 + vBand.y * 0.02), vPos.y / 17.0);
  float c = texture2D(uNoise, uv).b * 0.7 + texture2D(uNoise, uv * 2.7 - uTime * 0.004).b * 0.3;
  float a = smoothstep(0.32, 0.72, c) * (1.0 - vUv.y * vUv.y) * (1.0 - vUv.x * vUv.x) * vBand.w;
  vec3 col = skyColor(vec3(0.0, 0.07, -1.0)) * 2.1 + crackLight(clamp(vPos.xy, vec2(-HALF_W, GROUND), vec2(HALF_W, GROUND + TALL)), 0.5, vec2(0.0)) * 0.03;
  vec3 d = uCubePos - vPos;
  col += CYAN * 0.25 / (1.0 + dot(d, d) * 0.1);
  gl_FragColor = vec4(col, a * uPresence * uMist);
}`;

// ---------- dust and grit ----------
const DUST_VERT = /* glsl */`
attribute vec3 aFrom, aWay;
attribute vec4 aWhen; // start (seconds after the strike), life, size, kind
uniform float uStrike, uScale, uCalm;
varying float vA, vKind;
void main() {
  float t = uStrike - aWhen.x;
  float alive = step(0.0, t) * step(t, aWhen.y);
  vec3 p = aFrom;
  if (aWhen.w < 0.5) {
    // dust shaken loose from high up, taking its time to come down
    p += aWay * (1.0 - exp(-t * 2.0)) * 0.5 + vec3(0.0, -t * 1.1 - t * t * 0.55, 0.0);
  } else {
    // grit thrown out by the burst, which also stops in the air
    p += aWay * (1.0 - exp(-t * 2.0)) * 0.5 + vec3(sin(t * 0.6 + aFrom.x), cos(t * 0.5 + aFrom.y), 0.0) * 0.25;
    p.y = max(p.y, ${f(GROUND + 0.1)});
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = aWhen.z * uScale / -mv.z;
  gl_PointSize = clamp(px, 1.0, 24.0) * alive;
  vA = alive * min(1.0, px) * smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(aWhen.y * 0.45, aWhen.y, t)) * smoothstep(1.0, 5.0, -mv.z);
  vKind = aWhen.w;
}`;

const DUST_FRAG = /* glsl */`
precision highp float;
uniform float uStrike;
varying float vA, vKind;
void main() {
  float d = length(gl_PointCoord - 0.5);
  vec3 col = vKind < 0.5 ? vec3(0.055, 0.062, 0.085) : mix(vec3(0.9, 0.4, 0.1), vec3(0.06, 0.16, 0.45), smoothstep(3.0, 7.0, uStrike));
  gl_FragColor = vec4(col * smoothstep(0.5, 0.08, d) * vA, 1.0);
}`;

const LAMP_VERT = /* glsl */`
attribute float aTone;
uniform float uScale, uPresence;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.16 * uScale / -mv.z;
  gl_PointSize = clamp(px * 2.6, 2.0, 20.0);
  vA = aTone * uPresence * min(1.0, 0.35 + px * 0.5);
}`;

const LAMP_FRAG = /* glsl */`
precision highp float;
uniform float uBlue;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  vec3 col = mix(vec3(1.0, 0.62, 0.28), vec3(0.2, 0.55, 1.0), uBlue);
  gl_FragColor = vec4(col * (smoothstep(0.18, 0.02, d) * 1.5 + smoothstep(0.5, 0.0, d) * 0.12) * vA, 1.0);
}`;

const HEART_VERT = /* glsl */`
uniform vec3 uCam;
varying vec2 vUv;
void main() {
  vUv = position.xy;
  vec3 at = vec3(${f(STRIKE[0])}, ${f(STRIKE[1] + 5)}, ${f(STRIKE[2] - 8)});
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  mv.xy += position.xy * 30.0;
  gl_Position = projectionMatrix * mv;
}`;

const HEART_FRAG = /* glsl */`
precision highp float;
uniform float uBurst;
varying vec2 vUv;
void main() {
  float d = length(vUv) * 2.0;
  float tb = max(uBurst, 0.0);
  float k = smoothstep(0.0, 0.14, uBurst) * exp(-tb * 1.5);
  // rays where it escapes between the pieces
  float a = atan(vUv.y, vUv.x);
  float rays = 0.65 + 0.35 * sin(a * 11.0 + sin(a * 5.0 + 1.7) * 2.0) * sin(a * 7.0 - tb * 0.6);
  vec3 col = vec3(1.0, 0.82, 0.55) * exp(-d * d * 30.0) * 2.6 + vec3(1.0, 0.45, 0.13) * (exp(-d * d * 7.0) * 0.55 + exp(-d * 3.0) * 0.3 * rays);
  gl_FragColor = vec4(col * k * (1.0 - smoothstep(0.7, 1.0, d)), 1.0);
}`;

// ---------- the links ----------
const LINK_VERT = /* glsl */`
attribute vec3 aA, aB;
attribute vec4 aInfo; // when it is drawn, phase, depth of the far end, 1 tree / 0.5 shortcut / 2 to the packet
uniform float uBurst, uPx, uLeave, uTime;
uniform vec3 uCubePos, uCam;
varying float vS, vGrow, vSide;
varying vec4 vInfo;
void main() {
  vec3 a = aInfo.w > 1.5 ? uCubePos + normalize(aB - uCubePos) * 1.5 : aA;
  vec3 b = aB;
  float grow = smoothstep(0.0, 1.0, (uBurst - aInfo.x) / 0.7);
  float s = position.x * grow;
  vec3 p = mix(a, b, s);
  // the same slow breathing as the groups they join
  p.y += sin(uTime * 0.7 + p.x * 0.23 + p.y * 0.11) * 0.14;
  p.z += sin(uTime * 0.53 + p.x * 0.17) * 0.25 - 0.25;
  vec3 side = normalize(cross(b - a, uCam - p));
  float d = length(uCam - p);
  float width = max(0.14, d * uPx * 2.4) * (aInfo.w > 1.5 ? 1.8 : 1.0);
  p += side * position.y * width;
  vS = s;
  vSide = position.y * 2.0;
  vGrow = step(0.001, grow) * (1.0 - smoothstep(0.0, 0.5, uLeave));
  vInfo = aInfo;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const LINK_FRAG = /* glsl */`
precision highp float;
uniform float uTime, uMirrorK;
varying float vS, vGrow, vSide;
varying vec4 vInfo;
float pulse(float q, float s) {
  float head = q / 0.14;
  float behind = head - s;
  return step(q, 0.17) * (behind > 0.0 ? exp(-behind * 4.5) : exp(behind * 30.0));
}
void main() {
  float core = 1.0 - abs(vSide);
  float tree = vInfo.w < 0.75 ? 0.45 : 1.0;
  vec3 col = vec3(0.022, 0.11, 0.34) * tree * (0.5 + core) * (vInfo.w > 1.5 ? 3.0 : 1.0);
  float p = pulse(fract(uTime * 0.42 - vInfo.z * 0.14 + vInfo.y), vS) * (vInfo.w < 0.75 ? 0.0 : 1.0);
  float p2 = pulse(fract(uTime * 0.27 - vInfo.z * 0.14 + vInfo.y * 2.7 + 0.5), vS);
  col += vec3(0.45, 0.8, 1.0) * p * core * 3.6 + vec3(0.1, 0.9, 0.65) * p2 * core * 1.8;
  gl_FragColor = vec4(col * vGrow * core, 1.0);
}`;

// A unit cube with its edges cut: 'aBevel' says which way each corner retreats.
function beveled(THREE) {
  const position = [], bevel = [], normal = [];
  const vert = (corner, axis) => ({ p: corner.map((s) => s * 0.5), b: corner.map((s, i) => (i === axis ? 0 : s)) });
  const push = (verts) => {
    const at = verts.map((v) => v.p.map((x, i) => x - v.b[i] * 0.06));
    const sub = (a, b) => a.map((x, i) => x - b[i]);
    const [e, g] = [sub(at[1], at[0]), sub(at[2], at[0])];
    let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    const out = at.reduce((a, p) => a.map((x, i) => x + p[i]), [0, 0, 0]);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { verts = [verts[0], verts[2], verts[1]]; n = n.map((x) => -x); }
    const len = Math.hypot(...n);
    for (const v of verts) { position.push(...v.p); bevel.push(...v.b); normal.push(...n.map((x) => x / len)); }
  };
  const quad = (a, b, c, d) => { push([a, b, c]); push([a, c, d]); };
  const signs = [-1, 1];
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const corner = (s, su, sv) => { const c = [0, 0, 0]; c[axis] = s; c[u] = su; c[v] = sv; return c; };
    // the face across this axis
    for (const s of signs) quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => vert(corner(s, su, sv), axis)));
    // the edges that run along this axis
    for (const su of signs) {
      for (const sv of signs) {
        const [lo, hi] = [corner(-1, su, sv), corner(1, su, sv)];
        quad(vert(lo, u), vert(hi, u), vert(hi, v), vert(lo, v));
      }
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) push([0, 1, 2].map((axis) => vert([x, y, z], axis)));
  return { position, bevel, normal };
}

// Small lamps standing on the plain round the foot of the block: what says how big it is.
function createLamps(THREE, material) {
  const r = rng(6706);
  const at = [], tone = [];
  const lamp = (x, z, k) => { at.push(x, GROUND + 0.12, z); tone.push(k); };
  // a single row along its base, and a scatter far behind, towards the horizon
  for (let x = -BLOCK.w / 2; x <= BLOCK.w / 2; x += 1.6) lamp(x + (r() - 0.5) * 0.3, BLOCK.front + 0.7, 0.55 + r() * 0.45);
  for (let z = BLOCK.front; z >= BLOCK.front - BLOCK.d; z -= 1.6) for (const side of [-1, 1]) lamp(side * (BLOCK.w / 2 + 0.7), z, 0.5 + r() * 0.4);
  for (let k = 0; k < 260; k++) {
    const x = (r() - 0.5) * 520;
    if (Math.abs(x) < 26) continue;
    lamp(x, -60 - r() * r() * 320, 0.25 + r() * 0.6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1));
  const points = new THREE.Points(geo, material(LAMP_VERT, LAMP_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  return points;
}

export function createArt(THREE, { noise, rock, crack, list, throws, slots, places, links, portrait }) {
  const grainMap = new THREE.DataTexture(noise.data, noise.size, noise.size, THREE.RGBAFormat);
  grainMap.wrapS = grainMap.wrapT = THREE.RepeatWrapping;
  grainMap.magFilter = THREE.LinearFilter;
  grainMap.minFilter = THREE.LinearMipmapLinearFilter;
  grainMap.generateMipmaps = true;
  grainMap.anisotropy = 4;
  grainMap.needsUpdate = true;
  const crackMap = new THREE.DataTexture(crack.data, crack.width, crack.height, THREE.RGFormat);
  crackMap.magFilter = crackMap.minFilter = THREE.LinearFilter;
  crackMap.needsUpdate = true;

  const facetMap = new THREE.DataTexture(rock.data, rock.size, rock.size, THREE.RGBAFormat);
  facetMap.wrapS = facetMap.wrapT = THREE.RepeatWrapping;
  facetMap.magFilter = THREE.LinearFilter;
  facetMap.minFilter = THREE.LinearMipmapLinearFilter;
  facetMap.generateMipmaps = true;
  facetMap.anisotropy = 4;
  facetMap.needsUpdate = true;

  const u = {
    uFacet: { value: facetMap }, uNoise: { value: grainMap }, uCrack: { value: crackMap }, uTime: { value: 0 }, uGrow: { value: 0 }, uWidth: { value: 0.03 },
    uHeat: { value: 0 }, uRing: { value: 0 }, uBlue: { value: 0 }, uPresence: { value: 0 }, uCubePos: { value: new THREE.Vector3() },
    uCam: { value: new THREE.Vector3() }, uBurst: { value: -1 }, uArrive: { value: 9 }, uLeave: { value: 0 }, uCalm: { value: 0 },
    uSolid: { value: 1 }, uMist: { value: 1 }, uStrike: { value: -1 }, uScale: { value: 800 }, uPx: { value: 0.001 },
  };
  const material = (vertexShader, fragmentShader, extra = {}, own = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...own }, ...extra });
  const mesh = (geometry, mat, order = 0) => {
    const m = new THREE.Mesh(geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    return m;
  };

  const block = mesh(new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d), material(BLOCK_VERT, BLOCK_FRAG));
  block.position.fromArray(BLOCK.centre);

  // the cubes
  const shape = beveled(THREE);
  const cubeGeo = new THREE.InstancedBufferGeometry();
  cubeGeo.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
  cubeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normal, 3));
  cubeGeo.setAttribute('aBevel', new THREE.Float32BufferAttribute(shape.bevel, 3));
  const count = list.length;
  const data = ['aRest', 'aVel', 'aAxis', 'aSlot', 'aSvc'].map(() => new Float32Array(count * 4));
  list.forEach((c, i) => {
    const t = throws[i], place = places[i], service = slots[place.service];
    data[0].set([...c.p, c.size], i * 4);
    data[1].set([...t.v, t.spin], i * 4);
    data[2].set([...t.axis, t.seed], i * 4);
    data[3].set([...place.p, service.delay], i * 4);
    data[4].set([service.depth, service.phase, place.service, place.yaw], i * 4);
  });
  ['aRest', 'aVel', 'aAxis', 'aSlot', 'aSvc'].forEach((name, k) => cubeGeo.setAttribute(name, new THREE.InstancedBufferAttribute(data[k], 4)));
  cubeGeo.instanceCount = count;
  const pieces = mesh(cubeGeo, material(PIECE_VERT, PIECE_FRAG, {}, { uMirror: { value: 0 } }));
  const mirror = mesh(cubeGeo, material(PIECE_VERT, PIECE_FRAG, { side: THREE.DoubleSide }, { uMirror: { value: 1 } }));

  const ground = mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2).translate(0, GROUND, -200),
    material(GROUND_VERT, GROUND_FRAG, { transparent: true }), -3);

  const sky = mesh(new THREE.SphereGeometry(100, 32, 16), material(SKY_VERT, SKY_FRAG, { transparent: true, depthWrite: false, side: THREE.BackSide }), -5);

  // mist in bands across the face: what says how far away and how tall it is
  const mistGeo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  mistGeo.index = quad.index;
  mistGeo.setAttribute('position', quad.getAttribute('position'));
  const bands = new Float32Array([-4.4, -10.5, 3.6, 0.85, -3.0, -5, 2.6, 0.4, 9.5, -12.4, 2.2, 0.22]);
  mistGeo.setAttribute('aBand', new THREE.InstancedBufferAttribute(bands, 4));
  mistGeo.instanceCount = 3;
  const mist = mesh(mistGeo, material(MIST_VERT, MIST_FRAG, { transparent: true, depthWrite: false }), 3);

  const heart = mesh(new THREE.PlaneGeometry(1, 1), material(HEART_VERT, HEART_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 1);

  const dust = createDust(THREE, material, list, throws);
  const lamps = createLamps(THREE, material);

  // links
  const linkGeo = new THREE.InstancedBufferGeometry();
  const strip = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  linkGeo.index = strip.index;
  linkGeo.setAttribute('position', strip.getAttribute('position'));
  const all = [...links.links.map((l) => ({ a: slots[l.a].c, b: slots[l.b].c, child: slots[l.b], kind: l.tree ? 1 : 0.5 })),
    { a: [0, 0, 0], b: slots[links.gate].c, child: slots[links.gate], kind: 2 }];
  const la = new Float32Array(all.length * 3), lb = new Float32Array(all.length * 3), li = new Float32Array(all.length * 4);
  all.forEach((l, i) => {
    la.set(l.a, i * 3);
    lb.set(l.b, i * 3);
    // drawn once both ends have arrived
    li.set([ORDER + l.child.delay + 1.35, l.child.phase, l.child.depth, l.kind], i * 4);
  });
  linkGeo.setAttribute('aA', new THREE.InstancedBufferAttribute(la, 3));
  linkGeo.setAttribute('aB', new THREE.InstancedBufferAttribute(lb, 3));
  linkGeo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(li, 4));
  linkGeo.instanceCount = all.length;
  const lines = mesh(linkGeo, material(LINK_VERT, LINK_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 2);

  return {
    uniforms: u,
    block, pieces, mirror, ground, sky, mist, dust, lines, lamps, heart,
    objects: [sky, ground, block, pieces, mirror, mist, dust, lines, lamps, heart],
    // the group only frees geometries and materials; the textures are ours to free
    dispose() { grainMap.dispose(); facetMap.dispose(); crackMap.dispose(); },
  };
}

function createDust(THREE, material, list, throws) {
  const r = rng(6606);
  const from = [], way = [], when = [];
  const add = (p, v, start, life, size, kind) => { from.push(...p); way.push(...v); when.push(start, life, size, kind); };
  // two blows shake dust off the face, mostly from ledges high up
  [[0.78, 260], [2.08, 520]].forEach(([at, n]) => {
    for (let k = 0; k < n; k++) {
      const stream = Math.floor(r() * 16);
      const high = r() < 0.75;
      const x = high ? ((stream * 0.618) % 1 - 0.5) * 30 + (r() - 0.5) * 0.7 : STRIKE[0] + (r() - 0.5) * 9;
      const y = high ? 8 + ((stream * 0.377) % 1) * 24 + r() * 0.6 : STRIKE[1] + (r() - 0.5) * 7;
      add([x, y, BLOCK.front + 0.1], [(r() - 0.5) * 1.6, (r() - 0.5), 0.3 + r() * (high ? 1 : 5)], at + r() * (high ? 0.9 : 0.15), 2.2 + r() * 2, 0.05 + r() * r() * 0.2, 0);
    }
  });
  // grit that leaves with the cubes
  for (let k = 0; k < 900; k++) {
    const i = Math.floor(r() * list.length);
    const p = list[i].p, v = throws[i].v;
    add([p[0] + (r() - 0.5) * list[i].size, p[1] + (r() - 0.5) * list[i].size, p[2] + list[i].size / 2],
      [v[0] * (0.5 + r()) + (r() - 0.5) * 9, v[1] * (0.5 + r()) + (r() - 0.5) * 9, Math.abs(v[2]) * r() * 0.7], 3.2 + r() * 0.08, 3 + r() * 5, 0.04 + r() * r() * 0.16, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(from, 3));
  geo.setAttribute('aFrom', geo.getAttribute('position'));
  geo.setAttribute('aWay', new THREE.Float32BufferAttribute(way, 3));
  geo.setAttribute('aWhen', new THREE.Float32BufferAttribute(when, 4));
  const points = new THREE.Points(geo, material(DUST_VERT, DUST_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}
