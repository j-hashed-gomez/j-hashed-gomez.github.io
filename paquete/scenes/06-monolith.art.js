// What the Monolith is drawn with: the stone and the cubes it breaks into, the black
// plain it stands on, its sky and mist, the dust, and the links between the services.
import { rng } from '../core/math.js';
import {
  BLOCK, GROUND, STRIKE, ORDER, NODE, SKEW, TRAVEL, STAGGER, BEAT, BURST, FIRST, SECOND, TIERS, ASK, EVERY, LEG, LAYER_TONES, FORM, LAY, LEAVE,
  PEEL, STEP, REBORN, LAYERS,
  snaps, replicas, asked, route, folds,
} from './06-monolith.layout.js';
import { CRACK_REACH } from './06-monolith.maps.js';
import { ANCHORS } from '../core/path.js';
import { FLOOR, INNER_Z, INNER } from './05-atos.plan.js';

// where stage 5 stands, seen from here
const PERIMETER = ANCHORS[4].map((v, n) => v - ANCHORS[5][n]);

const f = (n) => n.toFixed(4);
const NEXT = [10, 3, -70]; // the next stage's anchor, seen from this one
const linear = (hex, k = 1) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2) * k);
const lin = (hex, k) => linear(hex, k).map(f).join(', ');

const COMMON = /* glsl */`
#define GROUND ${f(GROUND)}
#define HALF_W ${f(BLOCK.w / 2)}
#define TALL ${f(BLOCK.h)}
#define FRONT ${f(BLOCK.front)}
#define BACK ${f(BLOCK.front - BLOCK.d)}
uniform sampler2D uNoise, uCrack, uFacet;
uniform float uTime, uGrow, uWidth, uHeat, uBlue, uPresence, uFloor, uPower, uRise;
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

// The one great program inside it: thousands of small lit windows, which are what say how
// big the stone is. at: across and up a face; the blows put them out from where they land
const WINDOWS = /* glsl */`
vec3 windows(vec2 at, float face) {
  vec2 cell = vec2(1.15, 1.55);
  vec2 q = (at - vec2(0.3, GROUND)) / cell;
  vec2 id = floor(q), in_ = fract(q) - 0.5;
  float h = fract(sin(dot(id + face * 31.0, vec2(127.1, 311.7))) * 43758.5453);
  // whole floors at work, whole floors asleep
  float floor_ = fract(sin(id.y * 91.7 + face * 7.0) * 4375.5);
  float lit = step(h, 0.07 + 0.42 * floor_ * floor_);
  vec2 w = fwidth(q) * 0.7 + 0.02;
  vec2 box = 1.0 - smoothstep(vec2(0.14, 0.2) - w, vec2(0.14, 0.2) + w, abs(in_));
  float fine = 1.0 - smoothstep(0.35, 0.9, max(fwidth(q.x), fwidth(q.y)));
  float k = mix(lit * 0.11, lit * box.x * box.y, fine);
  // they come on from the ground up, and go out from the blow outwards
  k *= smoothstep(0.0, 4.0, GROUND + uRise * (TALL + 8.0) - at.y);
  float far = length(at - vec2(0.0, 1.6)) + (h - 0.5) * 3.0;
  k *= smoothstep(uPower - 2.0, uPower + 0.5, far);
  vec3 tone = h * 53.0 - floor(h * 53.0) < 0.8 ? vec3(1.0, 0.58, 0.22) : vec3(0.55, 0.75, 1.0);
  return tone * k * (0.35 + 0.75 * fract(h * 17.0));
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
  float fres = 0.035 + 0.965 * pow(max(1.0 - max(dot(n, V), 0.0), 0.0), 5.0);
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
  float fog = 1.0 - exp(-pow(abs(d / 190.0), 2.0));
  return mix(col, skyColor(vec3(0.0, 0.06, -1.0)), fog);
}
`;

// how the face gives way under a blow, and rings
const DENT = /* glsl */`
uniform float uDent, uLive; // seconds since the strike as the stone feels them; 0 when calm
float struck(float since, vec2 at, float deep, float wide) {
  if (since < 0.0) return 0.0;
  float r = length(at - vec2(${f(STRIKE[0])}, ${f(STRIKE[1])}));
  float x = r - since * 26.0;
  return deep * exp(-r * r / wide) + uLive * 0.08 * sin(x * 1.5) * exp(-x * x / 16.0) * exp(-since * 3.0);
}
float dented(vec2 at) { return struck(uDent - ${f(FIRST)}, at, 1.1, 26.0) + struck(uDent - ${f(SECOND)}, at, 1.4, 48.0); }
`;

// ---------- the block while it is one ----------
const BLOCK_VERT = /* glsl */`
${DENT}
varying vec3 vPos, vN;
void main() {
  vN = normal;
  vec3 p = position;
  vec3 at = p + vec3(0.0, ${f(BLOCK.centre[1])}, ${f(BLOCK.centre[2])});
  if (normal.z > 0.5) p.z -= dented(at.xy);
  vPos = p + vec3(0.0, ${f(BLOCK.centre[1])}, ${f(BLOCK.centre[2])});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

// A cold light from behind that picks out the sides and the top of the mass while it lands
// and for a little after.
const RIM = /* glsl */`
uniform float uRimK;
vec3 rimLight(vec3 p, vec3 n, vec3 V) {
  float side = exp(-(${f(BLOCK.w / 2)} - abs(p.x)) * 0.9) + exp(-max(${f(GROUND + BLOCK.h)} - p.y, 0.0) * 0.9);
  float graze = pow(abs(1.0 - abs(dot(n, V))), 2.0);
  return vec3(0.16, 0.24, 0.52) * uRimK * (min(side, 1.0) * (0.35 + 0.65 * graze) + graze * 0.08);
}
`;

const BLOCK_FRAG = /* glsl */`
precision highp float;
${COMMON}
${STONE}
${RIM}
${DENT}
${WINDOWS}
varying vec3 vPos, vN;
void main() {
  vec3 n = vN;
  vec3 T = abs(n.z) > 0.5 ? vec3(1.0, 0.0, 0.0) : abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 B = abs(n.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  float d0 = 0.0;
  if (vN.z > 0.5 && uDent > ${f(FIRST)}) {
    d0 = dented(vPos.xy);
    n = normalize(vec3((dented(vPos.xy + vec2(0.3, 0.0)) - d0) / 0.3 * 1.8, (dented(vPos.xy + vec2(0.0, 0.3)) - d0) / 0.3 * 1.8, 1.0));
  }
  vec3 col = stone(vPos, vN, n, T, B, vPos);
  col += mix(vec3(0.085, 0.11, 0.17), vec3(0.2, 0.1, 0.05), vN.x * 0.5 + 0.5) * edgeLight(vPos, vN) * mix(1.0, 0.45, smoothstep(0.0, 34.0, vPos.y));
  // it stands on the ground, in its own shade
  col *= mix(0.3, 1.0, smoothstep(GROUND, GROUND + 7.0, vPos.y));
  if (vN.z > 0.5) {
    float rough = texture2D(uNoise, vPos.xy / 3.1).b;
    // where it was hit the skin is gone: broken stone, paler, in sharp flakes
    vec2 from = vPos.xy - vec2(${f(STRIKE[0])}, ${f(STRIKE[1])});
    float reach = step(${f(FIRST)}, uDent) * 3.4 + step(${f(SECOND)}, uDent) * 2.0;
    float scar = reach > 0.0 ? smoothstep(reach, reach * 0.6, length(from) + (rough - 0.5) * 5.0 + (texture2D(uNoise, from / 9.0).b - 0.5) * 5.0) : 0.0;
    if (scar > 0.0) {
      vec4 flake = texture2D(uFacet, vPos.xy / 14.0 + 0.21);
      vec3 m = normalize(n + vec3((flake.rg - 0.5) * 1.3, 0.0));
      float lit = max(dot(m, normalize(vec3(-0.62, 0.55, 0.56))), 0.0);
      vec3 broken = vec3(0.55, 0.62, 0.75) * (0.008 + lit * 0.075 * (0.5 + flake.a)) * (1.0 - flake.b * 0.75) * (0.7 + 0.6 * rough);
      col = mix(col, broken, scar);
    }
    // the inside of the dent is in shade on top and lit below
    col *= 1.0 - clamp(d0, 0.0, 2.0) * 0.12;
    col += windows(vPos.xy, 0.0) * (1.0 - scar);
    col = crackRelief(col, vPos.xy);
    vec3 V = normalize(uCam - vPos);
    col += crackLight(vPos.xy, rough, -V.xy * 0.22);
  }
  else if (abs(vN.x) > 0.5) col += windows(vPos.zy, sign(vN.x)) * 0.7;
  col += rimLight(vPos, n, normalize(uCam - vPos));
  gl_FragColor = vec4(haze(col, vPos), 1.0);
}`;

// ---------- the cubes ----------
const FLIGHT = /* glsl */`
#define GROUND ${f(GROUND)}
attribute vec4 aRest, aVel, aAxis, aSlot, aSvc;
uniform float uTime, uCalm;
uniform vec3 uCubePos;

// where a cube is, tb seconds after the burst: o is how far along its flight to its place
vec3 flight(float tb, out float o, out float e, out float freed, out float angle, out float size) {
  vec3 rest = aRest.xyz;
  float full = aRest.w, seed = aAxis.w;
  o = 0.0; e = 0.0; freed = 0.0; angle = 0.0;
  // a replica that did not exist: it comes out of its service
  if (full < 0.0) {
    float k = clamp((tb - aSlot.w) / 0.45, 0.0, 1.0);
    o = 1.0; e = 1.0;
    size = ${f(NODE)} * aSvc.x * smoothstep(0.0, 0.6, k);
    return mix(aVel.xyz, aSlot.xyz, 1.0 - pow(max(1.0 - k, 0.0), 3.0)) + vec3(0.0, sin(uTime * 0.7 + aSlot.x * 0.23 + aSlot.y * 0.11) * 0.14, 0.0);
  }
  size = full;
  if (tb <= 0.0) return rest;
  o = clamp((tb - ${f(ORDER)} - aSlot.w) / ${f(TRAVEL)}, 0.0, 1.0);
  e = o < 0.5 ? 4.0 * o * o * o : 1.0 - pow(max(2.0 - 2.0 * o, 0.0), 3.0) * 0.5;
  // it gives way from the blow outwards, not all at once
  float late = length(rest.xy - vec2(${f(STRIKE[0])}, ${f(STRIKE[1])})) * 0.0065 + fract(seed * 13.7) * 0.07;
  freed = max(tb - late * (1.0 - uCalm), 0.0);
  // thrown hard, braked by nothing you can see, never falling
  float gone = (1.0 - exp(-2.3 * freed)) / 2.3;
  // the calm version parts gently, but unevenly: never a tidy grid
  vec3 v = aVel.xyz * mix(1.0, 0.24, uCalm) + uCalm * 7.0 * vec3(sin(seed * 91.0), cos(seed * 57.0), sin(seed * 33.0));
  vec3 drift = rest + v * gone + vec3(sin(seed * 40.0 + tb * 0.7), cos(seed * 70.0 + tb * 0.6), sin(seed * 23.0 + tb * 0.5)) * 0.3 * smoothstep(0.4, 1.6, freed);
  drift.y = max(drift.y, GROUND + full * 0.5);
  // once the burst has been seen, nothing is left tumbling right in front of the lens
  float back = smoothstep(0.7, 1.8, tb);
  drift.z = mix(drift.z, min(drift.z, -19.0 + max(drift.z + 19.0, 0.0) * 0.08), back);
  float waiting = mix(full, min(full, 1.9), smoothstep(0.8, 2.0, tb));
  angle = (aVel.w * gone + 0.05 * freed) * mix(1.0, 0.15, uCalm) * (1.0 - smoothstep(0.0, 0.7, o));
  vec3 goal = aSlot.xyz + vec3(0.0, sin(uTime * 0.7 + aSlot.x * 0.23 + aSlot.y * 0.11) * 0.14, sin(uTime * 0.53 + aSlot.x * 0.17) * 0.25);
  vec3 p = mix(drift, goal, e);
  // each service flies as one stream, on its own arc towards the viewer
  float g = aSvc.z;
  vec3 arc = vec3(sin(g * 2.4) * 9.0, 5.0 + 6.0 * fract(g * 0.37), 3.0 + 3.0 * cos(g * 1.7)) + (seed - 0.5) * 0.8;
  p += arc * sin(e * 3.14159265) * (1.0 - uCalm);
  // it leaves room for the packet
  vec3 d = p - uCubePos;
  float l = length(d);
  float room = (2.6 + full * 0.7) * smoothstep(0.0, 0.35, freed);
  if (l < room) p = uCubePos + d / max(l, 0.001) * room;
  size = mix(waiting * (1.0 - 0.06 * smoothstep(0.0, 0.2, freed)), ${f(NODE)} * aSvc.x, smoothstep(0.0, 0.7, o));
  return p;
}
`;

const PIECE_VERT = /* glsl */`
precision highp float;
${FLIGHT}
attribute vec3 aBevel;
attribute vec4 aMove, aFold, aRank;
attribute float aGo;
uniform float uBurst, uArrive, uDepart, uGone, uMirror, uSpin, uDie;
uniform vec3 uCarry;
uniform vec2 uHit[12];
${DENT}
varying vec3 vPos, vN, vT, vB, vRest, vRestN, vLocal, vTone, vLay;
varying float vO, vSize, vSeed, vAct, vInner, vFold, vKind, vAway, vGoing, vHeat, vDead, vNew, vUpper, vSnap;

vec3 spinned(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }

// as in the layout module: where a corner of the unbroken stone really lies
vec2 skew(vec2 at) {
  float inside = clamp((${f(BLOCK.w / 2)} - abs(at.x)) / 1.5, 0.0, 1.0) * clamp((at.y - GROUND) / 1.5, 0.0, 1.0) * clamp((${f(GROUND + BLOCK.h)} - at.y) / 1.5, 0.0, 1.0);
  return vec2(sin(at.x * 1.37 + at.y * 2.11 + 0.5), sin(at.x * 2.71 - at.y * 1.13 + 2.0)) * ${f(SKEW)} * inside;
}

void main() {
  vec3 rest = aRest.xyz;
  float full = abs(aRest.w), seed = aAxis.w;
  float tb = max(uBurst, 0.0);
  float o, e, freed, angle, size;
  vec3 p = flight(uBurst > 0.0 ? tb : 0.0, o, e, freed, angle, size);
  if (uBurst <= 0.0 && aRest.w < 0.0) size = 0.0;

  vAway = 0.0;
  // coming from the perimeter: every beam of stage 5's inner wall gives its place to a rod of
  // this stone, as thin as it was. The rods thicken where they stand, cooling, then go ahead
  // and close ranks, from the middle outwards, into the block
  vec3 slim = vec3(1.0);
  vHeat = 0.0;
  if (uArrive < 1.6 && aRest.w > 0.0) {
    // the pieces of one column of the block, one rank deep, make one rod
    float col = clamp(floor((rest.x + ${f(BLOCK.w / 2)}) / 4.0), 0.0, ${f(INNER.cols - 1)});
    float rank = clamp(floor((${f(BLOCK.front)} - rest.z) / 4.0), 0.0, ${f(INNER.ranks - 1)});
    float outward = (abs(col - ${f((INNER.cols - 1) / 2)}) - 0.5) / 4.0;
    // they all come down together, the middle a breath ahead: one blow
    float lock = 0.55 + 0.1 * outward + rank * 0.02;
    vec3 from = vec3(
      ${f(PERIMETER[0])} + (col - ${f((INNER.cols - 1) / 2)}) * ${f(INNER.pitch)},
      ${f(PERIMETER[1] + FLOOR)} + (rest.y - GROUND) * ${f(INNER.height / BLOCK.h)},
      ${f(PERIMETER[2] + INNER_Z)} - rank * ${f(INNER.rankPitch)});
    float travel = smoothstep(-1.3 + outward * 0.3, lock - 0.1, uArrive);
    float close = pow(clamp((uArrive - lock + 1.0) / 1.0, 0.0, 1.0), 2.6);
    float born = step(-3.6, uArrive);
    float swell = smoothstep(-2.7 + outward * 0.4, -1.3 + outward * 0.4, uArrive);
    float wide = mix(mix(0.14, 1.75, swell) * born, full, close);
    // the joints between the columns close well after the blow, not with it
    wide *= 1.0 - 0.2 * close * (1.0 - smoothstep(lock, lock + 1.0, uArrive));
    float tall = mix(full * ${f(INNER.height / BLOCK.h)} * 1.02, full, close);
    p = vec3(mix(from.x, rest.x, close), mix(from.y, rest.y, close), mix(from.z, rest.z, travel));
    // lifted as they close ranks, and let fall
    float drop = clamp((uArrive - lock + 0.3) / 0.3, 0.0, 1.0);
    p.y += 1.3 * smoothstep(lock - 1.3, lock - 0.45, uArrive) * (1.0 - drop * drop);
    // it strikes its place, gives, and stays
    p.y -= sin(clamp((uArrive - lock) / 0.22, 0.0, 1.0) * 3.14159265) * 0.28;
    angle = 0.0;
    size = full;
    slim = vec3(wide, tall, wide) / full;
    // still hot from the beam it was, cooled by the time it moves
    vHeat = (1.0 - smoothstep(-2.8, -1.1 + outward * 0.4, uArrive)) * born;
    vAway = 1.0 - smoothstep(lock - 0.4, lock + 0.9, uArrive);
    if (uCalm > 0.5) {
      // with less movement nothing flies: each column grows where it belongs
      p = rest;
      float grow = smoothstep(-3.55 + outward * 0.9, -1.65 + outward * 0.9, uArrive);
      slim = vec3(grow, 1.0, grow);
      size = full * step(0.001, grow);
      vHeat *= 0.35;
    }
  }
  // the dent it took goes with the stone for an instant after it breaks
  if (uBurst > 0.0 && aRest.w > 0.0 && rest.z + full * 0.5 > ${f(BLOCK.front - 0.01)}) p.z -= dented(rest.xy) * exp(-tb * 7.0);

  // leaving: each service falls in, whole and smaller, to its place in a rank; the ranks
  // form round the packet and travel with it, then close into the next world's frames
  float g1 = clamp((uDepart - aRank.w) / ${f(FORM)}, 0.0, 1.0);
  float e1 = g1 * g1 * (3.0 - 2.0 * g1);
  float g2 = clamp((uDepart - aGo) / ${f(LAY)}, 0.0, 1.0);
  float e2 = g2 * g2 * (3.0 - 2.0 * g2);
  p = mix(p, aRank.xyz + uCarry, e1);
  // the next world's rings turn as its matter does (core/matter.js, motion 'orbit'): each
  // ring one way, and its boxes against it
  vec3 ring = vec3(${f(NEXT[0])}, ${f(NEXT[1])}, ${f(NEXT[2])});
  vec3 r = aFold.xyz - ring;
  float turned = uSpin * (mod(floor(r.y * 1.1), 2.0) < 0.5 ? 1.0 : -1.0);
  vec3 seat = ring + vec3(cos(turned) * r.x + sin(turned) * r.z, r.y, cos(turned) * r.z - sin(turned) * r.x);
  p = mix(p, seat + uCarry, e2);
  p.z += 2.5 * sin(e2 * 3.14159265);
  vec3 slab = aFold.w == 0.0 ? vec3(0.0) : aFold.w > 0.0 ? vec3(aFold.w, 0.12, 1.68) : vec3(1.68, 0.12, -aFold.w);
  // once it all runs, each kind of service takes its own shape (not in flight: it would flicker)
  float kind = aMove.y, shaped = smoothstep(${f(BEAT + 0.6)}, ${f(BEAT + 2.0)}, tb) * (1.0 - e1);
  vec3 form = kind < 0.5 ? vec3(1.0) : kind < 1.5 ? vec3(1.16, 0.5, 1.16) : kind < 2.5 ? vec3(0.34, 1.16, 1.12) : vec3(0.84, 0.84, 0.84);
  form = mix(vec3(1.0), form, shaped);
  // one of them dies: it sags and goes, and new replicas take its places one by one
  float died = aMove.z > 0.5 ? uDie : -9.0;
  float wait = ${f(REBORN)} + fract(aAxis.w * 3.71) * 0.8;
  float there = died < wait ? 1.0 - smoothstep(0.55, 1.0, died) : smoothstep(wait, wait + 0.22, died);
  there = mix(there, 1.0, e1);
  p.y -= 0.9 * smoothstep(0.35, 1.0, died) * step(died, wait) * (1.0 - e1);
  vec3 scale = mix(vec3(size) * slim * mix(1.0, aMove.x, e1) * form * there, slab, e2);
  // and each frame, once closed, gives one small start
  float shut = uDepart - aGo - ${f(LAY)};
  scale *= 1.0 + vec3(0.0, 1.6, 0.0) * step(0.0, shut) * exp(-max(shut, 0.0) * 11.0) * smoothstep(0.0, 0.05, shut) * step(0.5, e2);
  // once the engine draws the layers, ours narrow away inside its rows
  scale *= aFold.w > 0.0 ? vec3(1.0, 1.0 - uGone, 1.0 - uGone) : vec3(1.0 - uGone, 1.0 - uGone, 1.0);
  scale *= 1.0 - step(0.999, uGone);
  float bevel = min(size * 0.09, 0.1) * mix(1.0, aMove.x, e1) * smoothstep(0.0, 0.5, tb - 0.25) * step(0.0001, size) * (1.0 - e2);
  vec3 local = position * scale - aBevel * bevel;
  // the corner this vertex belongs to: irregular while it is stone
  vec3 corner = rest + sign(position) * 0.5 * full;
  // the arrises go off square only as the rods close into stone
  if (aRest.w > 0.0) local.xy += skew(corner.xy) * (1.0 - smoothstep(0.0, 0.6, o)) * smoothstep(0.8, 1.0, min(slim.x, 1.0));
  vec3 axis = aAxis.xyz;
  float yaw = mix(aSvc.w * e, 0.35, e1) * (1.0 - e2) + turned * e2;
  if (aRest.w < 0.0) angle = 0.0;
  if (kind > 2.5) yaw += 0.785 * shaped;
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
  if (aRest.w > 0.0) vRest.xy += skew(corner.xy);
  vRestN = face;
  vLocal = local / max(size * mix(1.0, aMove.x, e1), 0.001);
  vN = n;
  vPos = world;
  vO = o;
  vSize = size;
  vSeed = seed;
  vKind = fract(aSvc.z * 0.618);
  vFold = e2;
  vGoing = smoothstep(0.0, 0.3, uDepart - aRank.w) * (1.0 - e2);
  vDead = smoothstep(0.0, 0.3, died) * (1.0 - step(wait, died));
  vNew = step(wait, died) * exp(-max(died - wait, 0.0) * 2.2) * (1.0 - e1);
  // the ranks above the packet are lit a little harder while they wait their turn
  vUpper = smoothstep(${f(PEEL - 0.2)}, ${f(PEEL + 0.25)}, uDepart) * step(${f(NEXT[1])}, aRank.y) * (1.0 - e2) * smoothstep(0.0, 0.3, e1);
  vSnap = step(0.0, shut) * exp(-max(shut, 0.0) * 7.0) * smoothstep(0.0, 0.08, shut) * step(0.5, e2);
  // where this point lies in its frame: across the three rows, and along the side
  vec3 q = position * slab;
  float along = aFold.w > 0.0 ? aFold.x + q.x : aFold.z + q.z;
  float across = aFold.w > 0.0 ? q.z * sign(r.z + 0.6) : q.x * sign(r.x);
  vLay = vec3(along, across / 1.68 + 0.5, turned);
  vTone = aMove.w < 0.5 ? vec3(${lin(LAYER_TONES[0])}) : aMove.w < 1.5 ? vec3(${lin(LAYER_TONES[1])}) : aMove.w < 2.5 ? vec3(${lin(LAYER_TONES[2])}) : vec3(${lin(LAYER_TONES[3], 0.45)});
  // a face that was inside the block has never seen the light
  vec3 plane = rest + face * full * 0.5;
  bool skin = (face.z > 0.5 && plane.z > ${f(BLOCK.front - 0.01)}) || (face.z < -0.5 && plane.z < ${f(BLOCK.front - BLOCK.d + 0.01)})
    || (abs(face.x) > 0.5 && abs(plane.x) > ${f(BLOCK.w / 2 - 0.01)}) || (face.y > 0.5 && plane.y > ${f(GROUND + BLOCK.h - 0.01)});
  vInner = skin ? 0.0 : 1.0;
  // requests that reach this service, one replica of it taking each; and the click of arriving
  float act = 0.0;
  for (int i = 0; i < 12; i++) act += step(abs(uHit[i].x - aSvc.z), 0.5) * uHit[i].y;
  float mine = step(0.4, fract(seed * 7.31 + floor(uTime * 1.3) * 0.618));
  float docked = tb - ${f(ORDER + TRAVEL)} - aSlot.w;
  if (aRest.w < 0.0) docked = tb - aSlot.w - 0.45;
  // a replica that has just been added stays lit for a few seconds
  if (aRest.w < 0.0) act += step(0.0, docked) * exp(-max(docked, 0.0) * 0.45) * 1.1;
  // the beat: once all are in their places, the whole system lights at once
  float beat = tb - ${f(BEAT)};
  float together = step(0.0, beat) * smoothstep(0.0, 0.12, beat) * exp(-max(beat, 0.0) * 2.4) * step(0.001, uBurst);
  // and it lights again as it arrives in its layer
  float home = uDepart - aGo - ${f(LAY)};
  vAct = (min(act, 1.4) * (0.35 + 0.65 * mine) + step(0.0, docked) * exp(-max(docked, 0.0) * 4.0) * 0.9 + together * 1.2
    + step(0.0, home) * exp(-max(home, 0.0) * 4.0) * 0.8) * smoothstep(0.85, 1.0, o) * (1.0 - e2);
  gl_Position = projectionMatrix * viewMatrix * vec4(world + modelMatrix[3].xyz, 1.0);
}`;

// the arc each cube draws on its way. It is the whole path, drawn once and taken up from
// behind, not a short comet: a pixel it crosses lights once and goes out once
const TRAIL_VERT = /* glsl */`
precision highp float;
${FLIGHT}
uniform float uBurst, uPx, uDepart, uBright;
uniform vec3 uCam;
varying float vA, vSide;
void main() {
  float o, e, freed, angle, size;
  float tb = max(uBurst, 0.0);
  float since = tb - ${f(ORDER)} - aSlot.w;
  float long_ = ${f(TRAVEL)};
  // the point of the path it left this long after setting off
  float head = min(since, ${f(TRAVEL)}), tail = clamp(since - long_, 0.0, ${f(TRAVEL)});
  float at = mix(head, tail, position.x);
  float start = tb - since;
  vec3 p = flight(start + at, o, e, freed, angle, size);
  vec3 q = flight(start + at + 0.03, o, e, freed, angle, size);
  vec3 side = normalize(cross(q - p + vec3(1e-4), uCam - p));
  float d = length(uCam - p);
  p += side * position.y * max(0.22, d * uPx * 2.6) * (1.0 - position.x * 0.7);
  float on = step(0.0, aRest.w) * step(0.84, fract(aAxis.w * 5.17)) * step(0.0, since) * step(since, ${f(TRAVEL)} + long_);
  vA = on * smoothstep(0.0, 0.2, since) * (1.0 - smoothstep(${f(TRAVEL)}, ${f(TRAVEL)} + long_, since)) * (1.0 - position.x * 0.75)
    * (1.0 - uCalm) * step(uDepart, ${f(LEAVE)}) * (uBright > 0.9 ? 1.0 : 0.7);
  vSide = position.y * 2.0;
  gl_Position = vA > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const TRAIL_FRAG = /* glsl */`
precision highp float;
varying float vA, vSide;
void main() { gl_FragColor = vec4(vec3(0.027, 0.12, 0.32) * vA * (1.0 - abs(vSide)), 1.0); }`;

// a small light where each service lands, and once more for all of them together
const LAND_VERT = /* glsl */`
attribute vec2 aAt; // when it lands, seconds after the burst; how big
uniform float uBurst, uScale, uDepart;
varying float vA;
void main() {
  float t = uBurst - aAt.x;
  float beat = uBurst - ${f(BEAT)};
  vA = (step(0.0, t) * smoothstep(0.0, 0.1, t) * exp(-max(t, 0.0) * 4.5) * 0.5 + step(0.0, beat) * smoothstep(0.0, 0.12, beat) * exp(-max(beat, 0.0) * 3.0) * 0.28)
    * step(uDepart, ${f(LEAVE)});
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vA > 0.004 ? min(aAt.y * uScale / -mv.z, 160.0) : 0.0;
}`;

const LAND_FRAG = /* glsl */`
precision highp float;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vec3(0.25, 0.6, 1.0) * vA * max(1.0 - d, 0.0) * max(1.0 - d, 0.0), 1.0);
}`;

// the requests: points of light that leave the packet, cross the system and come back
const ASK_VERT = /* glsl */`
attribute vec4 aLit; // colour, size in world units
uniform float uScale;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = aLit.w * uScale / -mv.z;
  gl_PointSize = aLit.w > 0.0 ? clamp(px, 2.0, 40.0) : 0.0;
  vCol = aLit.rgb;
}`;

const ASK_FRAG = /* glsl */`
precision highp float;
varying vec3 vCol;
void main() {
  float d = length(gl_PointCoord - 0.5);
  gl_FragColor = vec4(vCol * (smoothstep(0.24, 0.05, d) + smoothstep(0.5, 0.0, d) * 0.22), 1.0);
}`;

// ---------- chips and dust at the blows ----------
const SHARD_VERT = /* glsl */`
attribute vec3 aFrom, aWay;
attribute vec4 aWhen; // start (seconds after the strike), life, size, seed
uniform float uDent;
uniform vec3 uCam;
varying vec3 vN, vPos;
vec3 spinned(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
void main() {
  float t = uDent - aWhen.x;
  float alive = step(0.0, t) * step(t, aWhen.y);
  vec3 c = aFrom + aWay * (1.0 - exp(-max(t, 0.0) * 1.2)) / 1.2 + vec3(0.0, -4.5 * t * t, 0.0);
  c.y = max(c.y, ${f(GROUND + 0.15)});
  vec3 axis = normalize(vec3(sin(aWhen.w * 40.0), cos(aWhen.w * 23.0), sin(aWhen.w * 71.0)) + 1e-3);
  float a = t * (4.0 + aWhen.w * 9.0);
  float size = aWhen.z * alive * smoothstep(2.0, 7.0, distance(c, uCam)) * (1.0 - smoothstep(aWhen.y * 0.7, aWhen.y, t));
  vec3 local = position * vec3(1.0, 0.55 + aWhen.w * 0.7, 0.45) * size;
  vPos = c + spinned(local, axis, a);
  vN = spinned(normal, axis, a);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
}`;

const SHARD_FRAG = /* glsl */`
precision highp float;
uniform float uHeat;
uniform vec3 uCam;
varying vec3 vN, vPos;
void main() {
  vec3 n = normalize(vN);
  float key = max(dot(n, normalize(vec3(-0.62, 0.55, 0.56))), 0.0);
  float back = max(dot(n, normalize(vec3(0.0, 1.6, -14.0) - vPos)), 0.0);
  float rim = pow(max(1.0 - abs(dot(n, normalize(uCam - vPos))), 0.0), 3.0);
  vec3 col = vec3(0.55, 0.62, 0.78) * (0.012 + key * key * 0.06) + vec3(1.0, 0.46, 0.13) * back * back * uHeat * 0.16 + vec3(0.025, 0.04, 0.07) * rim;
  gl_FragColor = vec4(col, 1.0);
}`;

const PUFF_VERT = /* glsl */`
attribute vec3 aFrom, aWay;
attribute vec4 aWhen; // start, life, size, clock: 0 the strike, 1 the arrival
uniform float uDent, uArrive;
varying float vA;
varying vec2 vUv, vShift;
void main() {
  float t = (aWhen.w < 0.5 ? uDent : uArrive) - aWhen.x;
  float alive = step(0.0, t) * step(t, aWhen.y);
  vec3 c = aFrom + aWay * (1.0 - exp(-max(t, 0.0) * 2.4)) / 2.4 + vec3(0.0, -0.35 * t * t, 0.0);
  float size = aWhen.z * (0.35 + 1.0 * (1.0 - exp(-max(t, 0.0) * 2.6))) * alive;
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * size;
  vUv = position.xy;
  vShift = fract(aFrom.xy * 0.173 + aWay.xy * 0.31);
  vA = alive * smoothstep(0.0, 0.05, t) * exp(-t * 1.25) * (1.0 - smoothstep(aWhen.y * 0.6, aWhen.y, t)) * smoothstep(1.0, 8.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const PUFF_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uNoise;
uniform float uHeat;
varying float vA;
varying vec2 vUv, vShift;
void main() {
  float n = texture2D(uNoise, vUv * 0.55 + vShift).b;
  float a = smoothstep(1.0, 0.1, length(vUv) + (n - 0.5) * 1.9) * vA * 0.52;
  vec3 col = vec3(0.06, 0.068, 0.092) * (0.4 + n * 1.3) + vec3(0.03, 0.012, 0.003) * min(uHeat, 1.5);
  gl_FragColor = vec4(col, a);
}`;

const PIECE_FRAG = /* glsl */`
precision highp float;
${COMMON}
${STONE}
${WINDOWS}
${RIM}
uniform float uBurst, uArrive, uMirror, uBright;
varying vec3 vPos, vN, vT, vB, vRest, vRestN, vLocal, vTone, vLay;
varying float vO, vSize, vSeed, vAct, vInner, vFold, vKind, vAway, vGoing, vHeat, vDead, vNew, vUpper, vSnap;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(uCam - vPos);
  float tb = max(uBurst, 0.0);
  vec3 col = stone(vRest, vRestN, n, vT, vB, vPos);
  if (vInner < 0.5) col += vec3(0.08, 0.11, 0.17) * edgeLight(vRest, vRestN) * (1.0 - smoothstep(0.0, 0.4, tb));
  if (vRestN.z > 0.5 && vInner < 0.5) col += crackLight(vRest.xy, texture2D(uNoise, vRest.xy / 3.1).b, -V.xy * 0.22) * exp(-tb * (2.2 + (1.0 - uBright) * 2.4));
  // while it is still whole, its windows are the block's own
  if (uBurst <= 0.0 && vInner < 0.5) {
    if (vRestN.z > 0.5) col += windows(vRest.xy, 0.0);
    else if (abs(vRestN.x) > 0.5) col += windows(vRest.zy, sign(vRestN.x)) * 0.7;
  }
  // there was light inside: it shows as the stone opens, strongest near the blow, then dies
  if (tb > 0.0) {
    vec3 heart = vec3(${f(STRIKE[0])}, ${f(STRIKE[1] + 4)}, ${f(STRIKE[2] - 6)});
    vec3 to = heart - vPos;
    float far = length(to);
    float glow = exp(-tb * 0.6) * smoothstep(0.0, 0.12, tb);
    float facing = max(dot(n, to / max(far, 0.01)), 0.0);
    col += vec3(0.06, 0.12, 0.24) * pow(max(1.0 - max(dot(n, V), 0.0), 0.0), 3.0) * smoothstep(0.3, 1.2, tb);
    col += WARM * facing * facing * glow * uBright * 1.4 / (1.0 + far * far * 0.022);
    if (vInner > 0.5) {
      vec2 uv = abs(vRestN.z) > 0.5 ? vRest.xy : abs(vRestN.x) > 0.5 ? vRest.zy : vRest.xz;
      float a = texture2D(uNoise, uv / 9.0).b, b = texture2D(uNoise, uv / 2.3 + 0.4).b;
      float vein = pow(max(1.0 - clamp(abs(a - 0.5) * 7.0, 0.0, 1.0), 0.0), 3.0) * (0.3 + b);
      col += WARM * vein * glow * uBright * uBright * 1.15 * exp(-length(vRest - heart) * 0.11);
    }
  }
  // while they are still finding one another, the seams between them glow
  vec3 a = abs(vLocal) * 2.0;
  float seam = a.x + a.y + a.z - min(a.x, min(a.y, a.z)) - max(a.x, max(a.y, a.z));
  float line = smoothstep(1.0 - max(0.075, fwidth(seam) * 1.4), 1.0, seam);
  // while they are on their way they are plain dark masses: the grain of the rock would
  // only be noise on something that thin and moving
  float side = max(dot(n, normalize(vec3(-0.75, 0.4, 0.5))), 0.0);
  vec3 plain = vec3(0.0025, 0.0033, 0.0062) + vec3(0.012, 0.016, 0.03) * side + vec3(0.035, 0.05, 0.095) * pow(max(1.0 - abs(dot(n, V)), 0.0), 3.0);
  // chiselled, in broad strokes
  plain *= 0.55 + 0.9 * texture2D(uNoise, vec2(vRest.x + vRest.z * 0.7, vRest.y * 0.55) / 11.0).b;
  col = mix(col, plain, vAway * 0.7);
  // the red of the beam, evenly, leaving the stone by its faces before its arrises
  col += vec3(1.0, 0.04, 0.085) * vHeat * (vHeat * vHeat * 0.3 + 0.07 * pow(abs(1.0 - abs(dot(n, V))), 2.0) + 0.01);
  col += rimLight(vPos, n, V);
  // those still waiting their turn fall back into the dark, so that the ones flying stand out
  col *= 1.0 - 0.25 * smoothstep(0.7, 1.7, tb) * (1.0 - smoothstep(0.0, 0.12, vO));
  float flying = sin(vO * 3.14159265) * step(0.001, uBurst);

  // what each one becomes: a small dark machine with its own light
  float order = smoothstep(0.25, 1.0, vO);
  // a cube only a few pixels across cannot hold thin lines: as it moves they would shimmer
  float fine = 1.0 - smoothstep(0.1, 0.25, fwidth(vLocal.x) + fwidth(vLocal.y) + fwidth(vLocal.z));
  if (tb > 0.0) {
    line = mix(0.13, line, fine);
    // a narrow family of blues: some nearer violet, some nearer teal
    vec3 cool = vKind < 0.5 ? mix(vec3(0.05, 0.3, 1.0), vec3(0.22, 0.17, 1.0), vKind * 2.0) : mix(vec3(0.05, 0.3, 1.0), vec3(0.02, 0.6, 0.72), vKind * 2.0 - 1.0);
    vec3 tone = mix(WARM, cool, smoothstep(0.35, 1.0, vO));
    col += tone * line * (0.035 + 0.3 * order) * smoothstep(0.05, 0.6, tb);
    vec3 R = reflect(-V, n);
    float fres = pow(abs(1.0 - max(dot(n, V), 0.0)), 4.0);
    float lit = max(dot(n, normalize(vec3(-0.5, 0.7, 0.5))), 0.0);
    vec3 body = vec3(0.006, 0.011, 0.026) + cool * (0.075 + lit * 0.15) + max(n.y, 0.0) * cool * 0.12
      + cool * fres * 0.3 + vec3(0.5, 0.7, 1.0) * pow(max(dot(R, normalize(vec3(-0.4, 0.5, 0.75))), 0.0), 30.0) * 0.5;
    // once it all runs, the machines hold a light of their own against the night
    body += cool * (0.035 + lit * 0.04) * smoothstep(${f(BEAT + 0.4)}, ${f(BEAT + 2.0)}, tb);
    // (on its way out of the system it is not lit any harder: dozens of bright blocks
    // crossing the frame would flicker; where it is small it is even a little quieter)
    body *= 1.0 - 0.1 * vGoing * (1.0 - step(0.9, uBright));
    body += cool * vGoing * 0.07 * step(0.9, uBright);
    body += (cool * 0.16 + vec3(0.02, 0.05, 0.09)) * vUpper;
    body += (cool * 0.35 + vec3(0.1, 0.35, 0.3)) * vNew;
    body = mix(body, vec3(0.16, 0.008, 0.012) * (0.5 + lit) + vec3(0.6, 0.03, 0.04) * line * 0.5, vDead);
    // the face turned to us has a lit window with a status light in it
    vec3 m = abs(vLocal);
    float onFace = step(0.45, m.z);
    vec2 w = vLocal.xy;
    float slot = smoothstep(0.02, 0.0, max(abs(w.x) - 0.24, abs(w.y + 0.17) - 0.028)) + smoothstep(0.02, 0.0, max(abs(w.x) - 0.24, abs(w.y + 0.03) - 0.028));
    float lamp = smoothstep(0.085, 0.045, length(w - vec2(-0.17, 0.2)));
    slot = mix(0.09, slot, fine);
    lamp = mix(0.012, lamp, fine);
    body += onFace * (cool * slot * 0.28 + vec3(0.1, 0.85, 0.7) * lamp * 0.8);
    body += tone * line * 0.28;
    vec3 work = mix(cool, vec3(0.8, 0.92, 1.0), 0.45);
    body += work * vAct * (line * 2.2 + onFace * (0.22 + slot * 1.6) + 0.09);
    // and small ones are quieter, so that a wall of them in motion does not flicker
    col = mix(col, body * mix(0.62, 1.0, fine), order);
    col *= 1.0 - 0.4 * flying * (1.0 - fine);
    col += cool * flying * (line * mix(0.3, 0.85, step(0.9, uBright)) + 0.025) * mix(0.4, 1.0, fine);
  }
  // lying down as a layer of the next world: drawn as its matter is, three rows of small
  // boxes with lit edges, the inner row brightest
  if (vFold > 0.0) {
    float lit = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
    float row = vLay.y * 3.0;
    float seam = min(abs(fract(row + 0.5) - 0.5) * 0.56, abs(fract(vLay.x / 0.25 + 0.5) - 0.5) * 0.25);
    float wide = max(fwidth(vLay.x), 0.012);
    float edge = (1.0 - smoothstep(wide, wide * 2.2, seam)) * clamp(0.05 / wide, 0.3, 1.0);
    float glow = row < 1.0 ? 0.3 : 0.02;
    // its boxes stand turned across the row, which leaves gaps between the rows
    float span = 0.25 * abs(sin(2.0 * vLay.z)) + 0.55 * abs(cos(2.0 * vLay.z));
    if (vFold > 0.85 && abs(fract(row) - 0.5) * 0.56 > span * 0.5) discard;
    vec3 layer = vTone * (0.1 + lit * 0.5) + vTone * glow * (1.0 + edge) + (vTone * 1.6 + vec3(0.035, 0.008, 0.008)) * edge * (0.35 + 0.65 * lit);
    col = mix(col, layer * (1.0 + 0.45 * vSnap), smoothstep(0.0, 0.8, vFold));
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
uniform float uSolid, uBurst;
varying vec3 vPos;
void main() {
  vec3 V = normalize(uCam - vPos);
  vec4 wet = texture2D(uNoise, vPos.xz / 61.0);
  vec4 fine = texture2D(uNoise, vPos.xz / 7.0 + 0.3);
  vec4 ripple = texture2D(uNoise, vec2(vPos.x / 4.3, vPos.z / 23.0) + 0.6);
  vec3 n = normalize(vec3((wet.r - 0.5) * 0.07 + (fine.r - 0.5) * 0.05, 1.0, (wet.g - 0.5) * 0.07 + (fine.g - 0.5) * 0.05 + (ripple.g - 0.5) * 0.09));
  vec3 R = reflect(-V, n);
  R.y = abs(R.y);
  float fres = 0.05 + 0.95 * pow(max(1.0 - clamp(V.y, 0.0, 1.0), 0.0), 5.0);
  float gloss = smoothstep(0.3, 0.7, wet.b);
  // the far warm line comes back broken by the water, never as a flat band
  vec3 refl = skyColor(vec3(R.x, R.y + 0.015 + abs(fine.b - 0.5) * 0.22, R.z));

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
  // standing water in patches: elsewhere the stone is dry and gives little back
  float pool = smoothstep(0.32, 0.68, wet.b * 0.6 + ripple.b * 0.4);
  refl *= vec3(0.72, 0.86, 1.0);
  vec3 col = vec3(0.0012, 0.0015, 0.0028) * (0.6 + wet.b) + refl * (fres * 0.9 + 0.1 * gloss + 0.04) * (0.18 + 0.82 * pool);
  // where the block meets the ground: shadow, and light leaking under its face
  vec2 q = abs(vPos.xz - vec2(0.0, (FRONT + BACK) * 0.5)) - vec2(HALF_W, (FRONT - BACK) * 0.5);
  float away = length(max(q, 0.0));
  // a cold light lies on the ground before it, and the block's own shade cuts it off
  col += vec3(0.022, 0.030, 0.052) * uSolid * exp(-away * 0.07) * (0.45 + fine.b * pool);
  col *= 1.0 - uSolid * 0.97 * exp(-away * 0.33);
  col += WARM * uHeat * uGrow * uWidth * 1.1 * exp(-away * 0.3) * step(FRONT - 0.2, vPos.z) * (0.4 + fine.b);
  vec3 d = uCubePos - vPos;
  col += CYAN * (0.55 / (1.0 + dot(d, d) * 0.16)) * (0.02 + fine.b * 0.028);
  float from = length(vPos.xz - vec2(0.0, FRONT - 6.0));
  float t1 = uBurst, t2 = uBurst - ${f(BEAT)};
  float wave = (from - t1 * 42.0) / (1.2 + t1 * 2.0);
  col += vec3(1.0, 0.55, 0.2) * step(0.0, t1) * exp(-wave * wave) * exp(-max(t1, 0.0) * 1.5) * 0.24;
  wave = (from - t2 * 30.0) / 2.2;
  col += vec3(0.1, 0.4, 1.0) * step(0.0, t2) * exp(-wave * wave) * exp(-max(t2, 0.0) * 1.4) * 0.16;
  float far = length(vPos.xz - uCam.xz);
  col = mix(col, skyColor(vec3(0.0, 0.05, -1.0)) * 0.7, smoothstep(50.0, 420.0, far));
  float solidness = mix(0.8, 1.0, smoothstep(30.0, 90.0, far));
  gl_FragColor = vec4(col, solidness * uPresence * uFloor);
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
  float back = max(dot(d, normalize(vec3(0.05, 0.08, -1.0))), 0.0);
  col += vec3(0.115, 0.052, 0.022) * (pow(back, 9.0) * 0.55 + pow(back, 40.0) * 0.5) * (1.0 - uBlue) * smoothstep(-0.02, 0.03, d.y);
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
  gl_FragColor = vec4(col, a * uPresence * uMist * uFloor);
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
uniform float uScale, uPresence, uFloor;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.16 * uScale / -mv.z;
  gl_PointSize = clamp(px * 2.6, 2.0, 20.0);
  vA = aTone * uPresence * uFloor * min(1.0, 0.35 + px * 0.5);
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
uniform float uBurst, uBright;
varying vec2 vUv;
void main() {
  float d = length(vUv) * 2.0;
  float tb = max(uBurst, 0.0);
  float k = smoothstep(0.0, 0.14, uBurst) * (exp(-tb * 1.5) + 0.2 * (1.0 - smoothstep(1.4, 3.2, tb)));
  // rays where it escapes between the pieces
  float a = atan(vUv.y, vUv.x);
  float rays = 0.65 + 0.35 * sin(a * 11.0 + sin(a * 5.0 + 1.7) * 2.0) * sin(a * 7.0 - tb * 0.6);
  vec3 col = vec3(1.0, 0.82, 0.55) * exp(-d * d * 30.0) * 2.6 + vec3(1.0, 0.45, 0.13) * (exp(-d * d * 7.0) * 0.55 + exp(-d * 3.0) * 0.3 * rays);
  gl_FragColor = vec4(col * k * uBright * 0.85 * (1.0 - smoothstep(0.7, 1.0, d)), 1.0);
}`;

// ---------- what is left, and what stands on it ----------
const RUIN_VERT = /* glsl */`
attribute vec3 aAt, aSize;
attribute float aSeed;
uniform float uBurst, uFloor;
varying vec3 vN, vPos;
vec3 spinned(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
void main() {
  vec3 axis = normalize(vec3(sin(aSeed * 40.0), cos(aSeed * 23.0), sin(aSeed * 71.0)) + 1e-3);
  float a = aSeed * 2.4 - 1.2;
  float k = smoothstep(0.0, 0.7, uBurst - aSeed * 0.35);
  vec3 p = aAt + spinned(position * aSize * k, axis, a);
  vN = spinned(normalize(normal / aSize), axis, a);
  vPos = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const RUIN_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uBurst;
varying vec3 vN, vPos;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(uCam - vPos);
  float tb = max(uBurst, 0.0);
  float key = max(dot(n, normalize(vec3(-0.62, 0.55, 0.56))), 0.0);
  float grain = texture2D(uNoise, (vPos.xz + vPos.y) / 5.0).b;
  vec3 col = vec3(0.55, 0.65, 0.9) * (0.004 + key * key * 0.04) * (0.4 + 1.2 * grain);
  // what the system above it casts down: order standing on ruin
  col += vec3(0.01, 0.05, 0.17) * max(n.y, 0.0) * uBlue;
  col += vec3(0.05, 0.16, 0.4) * pow(abs(1.0 - abs(dot(n, V))), 4.0) * 0.35 * uBlue;
  // and what was inside, still hot in the cracks of it
  float vein = pow(max(1.0 - clamp(abs(texture2D(uNoise, (vPos.xz * 1.3 + vPos.y) / 8.0).b - 0.5) * 8.0, 0.0, 1.0), 0.0), 3.0);
  col += WARM * vein * (0.12 + 0.9 * exp(-tb * 0.7)) * smoothstep(GROUND + 5.0, GROUND, vPos.y);
  col *= uFloor;
  gl_FragColor = vec4(col, 1.0);
}`;

const PAD_VERT = /* glsl */`
attribute vec4 aPad; // where, and half its width
attribute vec4 aWhen; // lands (after the burst), falls in (into the stage), its turn, the one that dies
uniform float uBurst, uDepart, uDie;
varying vec2 vUv;
varying float vA, vHot, vRed;
void main() {
  float t = uBurst - aWhen.x;
  vRed = aWhen.w * smoothstep(0.0, 0.3, uDie) * (1.0 - smoothstep(1.4, 2.0, uDie));
  float open = smoothstep(0.0, 0.25, t);
  vUv = position.xy;
  vec2 q = position.xy * aPad.w * (0.6 + 0.4 * open);
  float c = cos(aWhen.z), s = sin(aWhen.z);
  vec3 p = aPad.xyz + vec3(q.x * c + q.y * s, sin(uBurst * 0.7 + aPad.x * 0.23) * 0.1, q.y * c - q.x * s);
  vA = open * (1.0 - smoothstep(aWhen.y - 0.1, aWhen.y + 0.25, uDepart));
  vHot = step(0.0, t) * exp(-max(t, 0.0) * 3.5) + step(0.0, uBurst - ${f(BEAT)}) * exp(-max(uBurst - ${f(BEAT)}, 0.0) * 2.2);
  gl_Position = vA > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const PAD_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying float vA, vHot, vRed;
void main() {
  float d = max(abs(vUv.x), abs(vUv.y));
  float w = max(fwidth(d) * 1.2, 0.035);
  float rim = (1.0 - smoothstep(w, w * 2.0, abs(d - 0.86))) * min(1.0, 0.05 / fwidth(d) + 0.35);
  float fill = (1.0 - smoothstep(0.84, 0.9, d)) * (0.1 + 0.25 * d * d);
  vec3 col = vec3(0.04, 0.3, 0.75) * (rim * 0.9 + fill * 0.35) + vec3(0.3, 0.65, 1.0) * vHot * (rim * 0.45 + fill * 0.2);
  col = mix(col, vec3(0.55, 0.03, 0.05) * (rim * 0.9 + fill * 0.4), vRed);
  gl_FragColor = vec4(col * vA, 1.0);
}`;

// ---------- the links ----------
const LINK_VERT = /* glsl */`
attribute vec3 aA, aB;
attribute float aGo, aDead;
uniform float uDie;
attribute vec4 aInfo; // when it is drawn, phase, depth of the far end, 1 tree / 0.5 shortcut / 2 to the packet
uniform float uBurst, uPx, uDepart, uTime;
uniform vec3 uCubePos, uCam;
varying float vS, vGrow, vSide;
varying vec4 vInfo;
void main() {
  vec3 a = aInfo.w > 1.5 ? uCubePos + normalize(aB - uCubePos) * 1.5 : aA;
  vec3 b = aB;
  float grow = smoothstep(0.0, 1.0, (uBurst - aInfo.x) / 0.18);
  float s = position.x * grow;
  vec3 p = mix(a, b, s);
  // the same slow breathing as the groups they join
  p.y += sin(uTime * 0.7 + p.x * 0.23 + p.y * 0.11) * 0.14;
  p.z += sin(uTime * 0.53 + p.x * 0.17) * 0.25 - 0.25;
  vec3 side = normalize(cross(b - a, uCam - p));
  float d = length(uCam - p);
  float width = max(0.14, d * uPx * 2.4) * (aInfo.w > 1.75 ? 1.8 : aInfo.w > 1.25 ? 2.2 : aInfo.w > 0.75 ? 1.0 : 0.7);
  p += side * position.y * width;
  vS = s;
  vSide = position.y * 2.0;
  vGrow = step(0.001, grow) * (1.0 - smoothstep(aGo - 0.05, aGo + 0.3, uDepart));
  // cut while it is dead, and closed again to the one that takes its place
  vGrow *= 1.0 - 0.9 * aDead * smoothstep(0.1, 0.5, uDie) * (1.0 - smoothstep(1.8, 2.3, uDie));
  vInfo = aInfo;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const LINK_FRAG = /* glsl */`
precision highp float;
uniform float uTime, uBurst;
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
  vec3 col = vec3(0.015, 0.075, 0.23) * tree * (0.5 + core) * (vInfo.w > 1.75 ? 3.0 : vInfo.w > 1.25 ? 2.0 : 0.8);
  // the snap of closing
  float age = uBurst - vInfo.x;
  col += vec3(0.35, 0.65, 0.9) * step(0.0, age) * exp(-max(age, 0.0) * 6.0) * core;
  float beat = uBurst - ${f(BEAT)};
  col += vec3(0.2, 0.45, 0.75) * step(0.0, beat) * smoothstep(0.0, 0.12, beat) * exp(-max(beat, 0.0) * 2.4) * core;
  float p = pulse(fract(uTime * 0.42 - vInfo.z * 0.14 + vInfo.y), vS) * (vInfo.w < 0.75 ? 0.0 : 1.0);
  float p2 = pulse(fract(uTime * 0.27 - vInfo.z * 0.14 + vInfo.y * 2.7 + 0.5), vS);
  col += vec3(0.45, 0.8, 1.0) * p * core * 0.7 + vec3(0.1, 0.9, 0.65) * p2 * core * 0.4;
  gl_FragColor = vec4(col * vGrow * core, 1.0);
}`;

// ---------- names ----------
// A few services carry a short name, and each rank, before it closes, a digest of the layer
// it is about to be. Small flat type that always faces the viewer, drawn once into a canvas.
const LABEL_VERT = /* glsl */`
attribute vec4 aAt; // where; 1 if it travels with the ranks
attribute vec4 aWhen; // shows, hides (into the stage), row of the sheet, the one that dies
uniform float uBurst, uDepart, uPx, uDie, uRows, uNames;
uniform vec3 uCarry;
varying vec2 vUv;
varying float vA, vRed;
void main() {
  vec4 mv = modelViewMatrix * vec4(aAt.xyz + uCarry * aAt.w, 1.0);
  // about 17 css px, less on a low viewport
  float tall = 2.0 / (projectionMatrix[1][1] * uPx);
  float high = clamp(tall * 0.03, 8.0, aAt.w > 0.5 ? 16.0 : 18.0) * uPx * -mv.z;
  mv.xy += position.xy * vec2(high * 8.0, high);
  vUv = vec2(position.x + 0.5, 1.0 - (aWhen.z + 0.5 - position.y) / uRows);
  vA = smoothstep(aWhen.x, aWhen.x + 0.5, uDepart) * (1.0 - smoothstep(aWhen.y, aWhen.y + 0.25, uDepart))
    * (aAt.w > 0.5 ? step(0.001, uBurst) : uNames);
  float gone = aWhen.w * smoothstep(0.55, 1.0, uDie) * (1.0 - smoothstep(1.6, 2.2, uDie));
  vRed = aWhen.w * smoothstep(0.0, 0.3, uDie) * (1.0 - smoothstep(1.6, 2.2, uDie));
  vA *= 1.0 - 0.7 * gone;
  gl_Position = vA > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const LABEL_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSheet;
varying vec2 vUv;
varying float vA, vRed;
void main() {
  vec4 ink = texture2D(uSheet, vUv);
  vec3 col = mix(ink.rgb, ink.r * vec3(1.0, 0.25, 0.25), vRed);
  gl_FragColor = vec4(col, ink.a * vA * 0.92);
}`;

function createLabels(THREE, material, items) {
  const W = 384, H = 48;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H * items.length;
  const g = canvas.getContext('2d');
  g.font = '600 30px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  items.forEach(({ text }, i) => {
    // quiet on purpose, with no plate behind it: anything brighter that moves with the camera flickers
    g.fillStyle = '#7fa0c4';
    g.fillText(text, W / 2, i * H + H / 2 + 1);
  });
  const sheet = new THREE.CanvasTexture(canvas);
  sheet.generateMipmaps = false;
  sheet.minFilter = THREE.LinearFilter;
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(items.flatMap((l) => l.at)), 4));
  geo.setAttribute('aWhen', new THREE.InstancedBufferAttribute(new Float32Array(items.flatMap((l, i) => [l.from, l.to, i, +!!l.dies])), 4));
  geo.instanceCount = items.length;
  const out = new THREE.Mesh(geo, material(LABEL_VERT, LABEL_FRAG, { transparent: true, depthWrite: false, depthTest: false },
    { uSheet: { value: sheet }, uRows: { value: items.length } }));
  out.frustumCulled = false;
  out.renderOrder = 6;
  return { mesh: out, sheet };
}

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

export function createArt(THREE, { noise, rock, crack, list, throws, groups, places, net, dead, tags }) {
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
    uFacet: { value: facetMap }, uNoise: { value: grainMap }, uCrack: { value: crackMap }, uPower: { value: -10 }, uRise: { value: 0 }, uTime: { value: 0 }, uGrow: { value: 0 }, uWidth: { value: 0.03 },
    uHeat: { value: 0 }, uFloor: { value: 1 }, uBlue: { value: 0 }, uPresence: { value: 0 }, uCubePos: { value: new THREE.Vector3() },
    uCam: { value: new THREE.Vector3() }, uBurst: { value: -1 }, uArrive: { value: 9 }, uRimK: { value: 0 }, uDepart: { value: 0 }, uSpin: { value: 0 }, uCarry: { value: new THREE.Vector3() }, uGone: { value: 0 }, uCalm: { value: 0 }, uDie: { value: -9 }, uNames: { value: 0 },
    uSolid: { value: 1 }, uBright: { value: 1 }, uMist: { value: 1 }, uStrike: { value: -1 }, uDent: { value: -9 }, uLive: { value: 1 }, uScale: { value: 800 }, uPx: { value: 0.001 },
    uHit: { value: Array.from({ length: 12 }, () => new THREE.Vector2(-9, 0)) },
  };
  const material = (vertexShader, fragmentShader, extra = {}, own = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...own }, ...extra });
  const mesh = (geometry, mat, order = 0) => {
    const m = new THREE.Mesh(geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    return m;
  };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  // the face has enough vertices to be dented
  const block = mesh(new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d, 80, 112, 1), material(BLOCK_VERT, BLOCK_FRAG));
  block.position.fromArray(BLOCK.centre);

  // the cubes, and the replicas that are born later
  const born = replicas(groups, net.hubs);
  const targets = folds(groups, places);
  const count = list.length + born.length;
  const names = ['aRest', 'aVel', 'aAxis', 'aSlot', 'aSvc', 'aMove', 'aFold', 'aRank'];
  const goes = new Float32Array(count);
  const data = names.map(() => new Float32Array(count * 4));
  const next = NEXT;
  const stagger = rng(6906);
  // where a point of a service stands once it has fallen in: its place in its rank, shrunk
  // round the middle of the group and turned like all the rest
  const k = targets.shrink, cos = Math.cos(0.35), sin = Math.sin(0.35);
  const ranked = (p, s) => {
    const c = groups[s].c, [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const cy = Math.cos(0.35 - groups[s].yaw), sy = Math.sin(0.35 - groups[s].yaw);
    const at = targets.rank[s];
    return [next[0] + at[0] + (x * cy + z * sy) * k, next[1] + at[1] + y * k, next[2] + at[2] + (z * cy - x * sy) * k, targets.form[s]];
  };
  const tone = groups.map(() => 0);
  places.forEach((place, i) => { tone[place.service] = targets[i].tone; });
  const put = (i, values) => values.forEach((v, k) => data[k].set(v, i * 4));
  list.forEach((c, i) => {
    const t = throws[i], place = places[i], service = groups[place.service], to = targets[i];
    goes[i] = targets.go[place.service];
    put(i, [[...c.p, c.size], [...t.v, t.spin], [...t.axis, t.seed], [...place.p, service.delay + stagger() * STAGGER],
      [TIERS[service.tier], service.wave, place.service, place.yaw], [k, service.kind, +(place.service === dead), tone[place.service]],
      [next[0] + to.p[0], next[1] + to.p[1], next[2] + to.p[2], to.along], ranked(place.p, place.service)]);
  });
  born.forEach((b, i) => {
    const service = groups[b.service], at = ranked(b.p, b.service);
    goes[list.length + i] = targets.go[b.service];
    // a replica added while it ran folds away into the middle of its service
    const mid = ranked(service.c, b.service);
    put(list.length + i, [[...b.p, -1], [...b.from, 0], [0, 1, 0, stagger()], [...b.p, b.at],
      [TIERS[service.tier], service.wave, b.service, b.yaw], [k, service.kind, +(b.service === dead), tone[b.service]], [at[0], at[1], at[2], 0], at]);
  });
  const attributes = names.map((name, k) => [name, new THREE.InstancedBufferAttribute(data[k], 4)]);
  const goAttribute = new THREE.InstancedBufferAttribute(goes, 1);
  const instanced = (source) => {
    const geo = new THREE.InstancedBufferGeometry();
    for (const [name, value] of source) geo.setAttribute(name, value);
    for (const [name, value] of attributes) geo.setAttribute(name, value);
    geo.setAttribute('aGo', goAttribute);
    geo.instanceCount = count;
    return geo;
  };
  const shape = beveled(THREE);
  const cubeGeo = instanced([['position', new THREE.Float32BufferAttribute(shape.position, 3)], ['normal', new THREE.Float32BufferAttribute(shape.normal, 3)],
    ['aBevel', new THREE.Float32BufferAttribute(shape.bevel, 3)]]);
  const pieces = mesh(cubeGeo, material(PIECE_VERT, PIECE_FRAG, {}, { uMirror: { value: 0 } }));
  const mirror = mesh(cubeGeo, material(PIECE_VERT, PIECE_FRAG, { side: THREE.DoubleSide }, { uMirror: { value: 1 } }));

  const ribbon = new THREE.PlaneGeometry(1, 1, 14, 1).translate(0.5, 0, 0);
  const trailGeo = instanced([['position', ribbon.getAttribute('position')]]);
  trailGeo.index = ribbon.index;
  const trails = mesh(trailGeo, material(TRAIL_VERT, TRAIL_FRAG, { ...additive, side: THREE.DoubleSide }), 2);

  const ground = mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2).translate(0, GROUND, -200),
    material(GROUND_VERT, GROUND_FRAG, { transparent: true }), -3);

  const sky = mesh(new THREE.SphereGeometry(100, 32, 16), material(SKY_VERT, SKY_FRAG, { transparent: true, depthWrite: false, side: THREE.BackSide }), -5);

  // mist in bands across the face: what says how far away and how tall it is
  const mistGeo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  mistGeo.index = quad.index;
  mistGeo.setAttribute('position', quad.getAttribute('position'));
  const bands = new Float32Array([-4.4, -10.5, 3.0, 0.8, -3.6, -5, 2.0, 0.35, 8.0, -36.0, 7.0, 0.55, 24.0, -40.0, 9.0, 0.45, 40.0, -44.0, 10.0, 0.35]);
  mistGeo.setAttribute('aBand', new THREE.InstancedBufferAttribute(bands, 4));
  mistGeo.instanceCount = 5;
  const mist = mesh(mistGeo, material(MIST_VERT, MIST_FRAG, { transparent: true, depthWrite: false }), 3);

  const heart = mesh(new THREE.PlaneGeometry(1, 1), material(HEART_VERT, HEART_FRAG, additive), 1);

  const dust = createDust(THREE, material, list, throws);
  const shards = createShards(THREE, material);
  const puffs = createPuffs(THREE, material, quad);
  const lamps = createLamps(THREE, material);

  // the ruin: the stump and rubble of the block, all round its footing
  const ruinGeo = new THREE.InstancedBufferGeometry();
  {
    const r = rng(7006);
    const shape = new THREE.IcosahedronGeometry(1, 0);
    const at = shape.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const k = 0.6 + 0.7 * Math.abs(Math.sin(at.getX(i) * 12.3 + at.getY(i) * 45.6 + at.getZ(i) * 78.9));
      at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
    }
    shape.computeVertexNormals();
    const pos = [], size = [], seed = [];
    for (let i = 0; i < 420; i++) {
      // most of it along the edges of where it stood, jagged and tall; the rest strewn about
      const edge = i < 150;
      const side = Math.floor(r() * 3);
      const x = edge && side < 2 ? (side ? 1 : -1) * (BLOCK.w / 2 - r() * 3) : (r() - 0.5) * (edge ? BLOCK.w : BLOCK.w + 34);
      const z = edge && side === 2 ? BLOCK.front - BLOCK.d + r() * 3 : BLOCK.front + 4 - r() * (BLOCK.d + 8);
      const s = 0.25 + r() * r() * r() * (edge ? 2.4 : 1.6);
      const tall = edge ? 1 + r() * r() * 2.6 : 0.45 + r() * 0.5;
      pos.push(x, GROUND + s * tall * 0.35, z);
      size.push(s, s * tall, s);
      seed.push(r());
    }
    ruinGeo.setAttribute('position', shape.getAttribute('position'));
    ruinGeo.setAttribute('normal', shape.getAttribute('normal'));
    ruinGeo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    ruinGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 3));
    ruinGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
    ruinGeo.instanceCount = seed.length;
  }
  const ruin = mesh(ruinGeo, material(RUIN_VERT, RUIN_FRAG));

  // a landing pad under every service: what makes them things that are running somewhere
  const padGeo = new THREE.InstancedBufferGeometry();
  {
    const flat = new THREE.PlaneGeometry(2, 2);
    padGeo.index = flat.index;
    padGeo.setAttribute('position', flat.getAttribute('position'));
    const at = [], when = [];
    groups.forEach((g, s) => {
      const mine = places.filter((p) => p.service === s).map((p) => p.p);
      const low = Math.min(...mine.map((p) => p[1]));
      const wide = Math.max(...mine.map((p) => Math.hypot(p[0] - g.c[0], p[2] - g.c[2])));
      at.push(g.c[0], low - 0.75 * TIERS[g.tier], g.c[2], wide + 0.85 * TIERS[g.tier]);
      when.push(ORDER + g.delay + STAGGER + TRAVEL - 0.1, targets.form[s], g.yaw, +(s === dead));
    });
    padGeo.setAttribute('aPad', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    padGeo.setAttribute('aWhen', new THREE.InstancedBufferAttribute(new Float32Array(when), 4));
    padGeo.instanceCount = groups.length;
  }
  const pads = mesh(padGeo, material(PAD_VERT, PAD_FRAG, { ...additive, side: THREE.DoubleSide }), 2);

  // names over a few services, and a digest over each rank until it closes
  const items = tags.map(({ service, text }) => {
    const g = groups[service];
    const top = Math.max(...places.filter((p) => p.service === service).map((p) => p.p[1]));
    return { text, at: [g.c[0], top + 1.25 * TIERS[g.tier], g.c[2], 0], from: 0, to: LEAVE - 0.3, dies: service === dead };
  });
  const hex = rng(6926);
  LAYERS.forEach((_, l) => {
    const row = groups.map((__, s) => s).filter((s) => targets.go[s] === PEEL + l * STEP);
    const left = Math.min(...row.map((s) => targets.rank[s][0]));
    const digest = Array.from({ length: 6 }, () => Math.floor(hex() * 16).toString(16)).join('');
    items.push({ text: `sha256:${digest}…`, at: groups.every((g) => g.col < 5)
      ? [next[0] + left + 2.3, next[1] + targets.rank[row[0]][1] + 1.25, next[2] + 1, 1]
      : [next[0] + left - 3.4, next[1] + targets.rank[row[0]][1], next[2] + 1, 1], from: LEAVE + 0.5, to: PEEL + l * STEP });
  });
  const { mesh: labels, sheet } = createLabels(THREE, material, items);

  // links
  const linkGeo = new THREE.InstancedBufferGeometry();
  const strip = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  linkGeo.index = strip.index;
  linkGeo.setAttribute('position', strip.getAttribute('position'));
  const closes = snaps(groups, net.links);
  const kinds = { trunk: 1.5, tree: 1, extra: 0.5 };
  const all = [...net.links.map((l, i) => ({ a: groups[l.a].c, b: groups[l.b].c, child: groups[l.b], kind: kinds[l.kind], at: closes[i] })),
    { a: [0, 0, 0], b: groups[net.gate].c, child: groups[net.gate], kind: 2, at: ORDER + TRAVEL + 0.2 }];
  const lg = new Float32Array(all.length);
  const la = new Float32Array(all.length * 3), lb = new Float32Array(all.length * 3), li = new Float32Array(all.length * 4);
  all.forEach((l, i) => {
    la.set(l.a, i * 3);
    lb.set(l.b, i * 3);
    li.set([l.at, (i * 0.381966) % 1, l.child.depth, l.kind], i * 4);
    lg[i] = targets.form[groups.indexOf(l.child)];
  });
  linkGeo.setAttribute('aA', new THREE.InstancedBufferAttribute(la, 3));
  linkGeo.setAttribute('aB', new THREE.InstancedBufferAttribute(lb, 3));
  linkGeo.setAttribute('aDead', new THREE.InstancedBufferAttribute(new Float32Array(all.map((l) => +(l.child === groups[dead]))), 1));
  linkGeo.setAttribute('aGo', new THREE.InstancedBufferAttribute(lg, 1));
  linkGeo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(li, 4));
  linkGeo.instanceCount = all.length;
  const lines = mesh(linkGeo, material(LINK_VERT, LINK_FRAG, { ...additive, side: THREE.DoubleSide }), 2);

  // the lights of landing
  const landAt = new Float32Array(groups.length * 2);
  groups.forEach((g, i) => landAt.set([ORDER + g.delay + STAGGER + TRAVEL, 4.5 + g.n * 0.16], i * 2));
  const landGeo = new THREE.BufferGeometry();
  landGeo.setAttribute('position', new THREE.Float32BufferAttribute(groups.flatMap((g) => g.c), 3));
  landGeo.setAttribute('aAt', new THREE.BufferAttribute(landAt, 2));
  const lands = new THREE.Points(landGeo, material(LAND_VERT, LAND_FRAG, additive));
  lands.frustumCulled = false;
  lands.renderOrder = 3;

  // the requests
  const FLIGHTS = 10, TAIL = 30;
  const askPos = new Float32Array(FLIGHTS * TAIL * 3), askLit = new Float32Array(FLIGHTS * TAIL * 4);
  const askGeo = new THREE.BufferGeometry();
  askGeo.setAttribute('position', new THREE.BufferAttribute(askPos, 3).setUsage(THREE.DynamicDrawUsage));
  askGeo.setAttribute('aLit', new THREE.BufferAttribute(askLit, 4).setUsage(THREE.DynamicDrawUsage));
  const asks = new THREE.Points(askGeo, material(ASK_VERT, ASK_FRAG, additive));
  asks.frustumCulled = false;
  asks.renderOrder = 5;

  // Where every request is, tb seconds after the burst, and which services it lights.
  // pace slows them when the visitor asked for less movement.
  function ask(tb, pace = 1) {
    askLit.fill(0);
    const hits = new Map();
    const hit = (service, k) => { if (k > 0.02) hits.set(service, (hits.get(service) ?? 0) + k); };
    const latest = Math.floor((tb - ASK) / EVERY);
    for (let n = 0; n < FLIGHTS; n++) {
      const k = latest - n;
      if (k < 0) break;
      const to = asked(k, groups, net.hubs);
      const way = route(groups, to);
      const points = [u.uCubePos.value.toArray(), ...way.map((i) => [groups[i].c[0], groups[i].c[1], groups[i].c[2] + 2.4])];
      const along = [0];
      for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(...points[i].map((v, c) => v - points[i - 1][c])));
      const length = along[along.length - 1];
      const age = (tb - ASK - k * EVERY) * pace;
      way.forEach((service, i) => { const dt = age - (along[i + 1] / length) * LEG; if (dt > 0) hit(service, (i === way.length - 1 ? 1 : 0.4) * Math.exp(-dt * 5)); });
      for (let j = 0; j < TAIL; j++) {
        const at = age - j * 0.012;
        if (at < 0 || at > LEG * 2) continue;
        const back = at > LEG;
        const s = (back ? 2 - at / LEG : at / LEG) * length;
        let i = 1;
        while (i < along.length - 1 && along[i] < s) i++;
        const q = Math.min(1, Math.max(0, (s - along[i - 1]) / (along[i] - along[i - 1] || 1)));
        const p = points[i - 1].map((v, c) => v + (points[i][c] - v) * q);
        if (back) p[1] -= 0.55;
        askPos.set(p, (n * TAIL + j) * 3);
        const fade = Math.pow(1 - j / TAIL, 1.6);
        const colour = back ? [0.25, 1.1, 0.7] : [0.8, 1.15, 1.5];
        askLit.set([...colour.map((c) => c * fade * (j === 0 ? 1.4 : 0.4)), (j === 0 ? 2.1 : 1.15) * (0.35 + 0.65 * fade)], (n * TAIL + j) * 4);
      }
    }
    askGeo.attributes.position.needsUpdate = true;
    askGeo.attributes.aLit.needsUpdate = true;
    const loudest = [...hits].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    u.uHit.value.forEach((v, i) => (loudest[i] ? v.set(loudest[i][0], Math.min(1.4, loudest[i][1])) : v.set(-9, 0)));
  }

  return {
    uniforms: u, ask,
    block, pieces, mirror, ground, sky, mist, dust, shards, puffs, lines, trails, asks, lands, lamps, heart, ruin, pads, labels,
    objects: [sky, ground, block, pieces, mirror, mist, puffs, shards, dust, lines, trails, asks, lands, lamps, heart, ruin, pads, labels],
    // the group only frees geometries and materials; the textures are ours to free
    dispose() { grainMap.dispose(); facetMap.dispose(); crackMap.dispose(); sheet.dispose(); },
  };
}

// Stone torn off at each blow, thrown at the viewer.
function createShards(THREE, material) {
  const r = rng(6660);
  const from = [], way = [], when = [];
  [[FIRST, 75, 0.9], [SECOND, 140, 1.1]].forEach(([at, n, hard]) => {
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2, out = 0.6 + r() * 2.6;
      from.push(STRIKE[0] + Math.cos(a) * out, STRIKE[1] + Math.sin(a) * out, STRIKE[2] + 0.2);
      const speed = (7 + r() * r() * 30) * hard;
      way.push(Math.cos(a) * (3 + r() * 13) + speed * 0.28, Math.sin(a) * (3 + r() * 11) + 3, speed);
      when.push(at, (at < SECOND ? 1.6 : 0.75) + r() * (at < SECOND ? 1.4 : 0.4), 0.16 + Math.pow(r(), 3) * 0.85 * hard, r());
    }
  });
  // a lump with no two faces alike
  const shape = new THREE.IcosahedronGeometry(1, 0);
  const at = shape.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const k = 0.55 + 0.75 * Math.abs(Math.sin(at.getX(i) * 12.3 + at.getY(i) * 45.6 + at.getZ(i) * 78.9));
    at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
  }
  shape.computeVertexNormals();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', shape.getAttribute('position'));
  geo.setAttribute('normal', shape.getAttribute('normal'));
  geo.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
  geo.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 3));
  geo.setAttribute('aWhen', new THREE.InstancedBufferAttribute(new Float32Array(when), 4));
  geo.instanceCount = when.length / 4;
  const mesh = new THREE.Mesh(geo, material(SHARD_VERT, SHARD_FRAG, { side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

// Clouds of dust: from the point of contact at each blow, and from the foot as courses land.
function createPuffs(THREE, material, quad) {
  const r = rng(6670);
  const from = [], way = [], when = [];
  const add = (p, v, start, life, size, clock) => { from.push(...p); way.push(...v); when.push(start, life, size, clock); };
  [[FIRST, 44, 0.85], [SECOND, 70, 1.2]].forEach(([at, n, hard]) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.5, out = (6 + r() * 14) * hard;
      add([STRIKE[0] + Math.cos(a) * 1.4, STRIKE[1] + Math.sin(a) * 1.4, STRIKE[2] + 0.6 + r()],
        [Math.cos(a) * out, Math.sin(a) * out * 0.7, 1.5 + r() * r() * 14 * hard], at + r() * 0.06, 1.6 + r() * 1.4, (1.2 + r() * 2.6) * hard, 0);
    }
  });
  for (let k = 0; k < 66; k++) {
    const x = ((k + r()) / 66 - 0.5) * (BLOCK.w + 10);
    // thicker dust where and when the columns strike home: from the middle outwards
    add([x, GROUND + 0.6, BLOCK.front + 0.8 + r()], [(r() - 0.5) * 6, 1 + r() * 2.5, 2 + r() * 6], 0.62 + Math.abs(x / BLOCK.w) * 0.25 + r() * 0.12, 1.9 + r() * 0.8, 3.2 + r() * 4.2, 1);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
  geo.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 3));
  geo.setAttribute('aWhen', new THREE.InstancedBufferAttribute(new Float32Array(when), 4));
  geo.instanceCount = when.length / 4;
  const mesh = new THREE.Mesh(geo, material(PUFF_VERT, PUFF_FRAG, { transparent: true, depthWrite: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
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
