// The shared matter: one instanced mesh whose two vertex states are the old and new worlds.
import * as THREE from '../lib/three.module.min.js';
import { rng } from './math.js';
import { MATTER } from './form.js';

const VERT = /* glsl */`
precision highp float;
attribute vec3 aPA, aSA, aPB, aSB;
attribute vec4 aQA, aCA, aQB, aCB, aSeed;
uniform float uMix, uTime, uCalm, uResY;
uniform int uMotionA, uMotionB, uGrammar;
uniform vec3 uCube;
uniform vec3 uOriginA, uOriginB;
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vMotion, vSeed, vDim, vTransit, vPx, vPaper;

vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

void move(int motion, vec3 O, inout vec3 p, inout vec3 s, inout vec4 q, inout vec4 c) {
  vec3 r = p - O;
  if (motion == 1) {
    c.a *= 0.3 + 0.7 * smoothstep(0.3, 0.7, 0.5 + 0.5 * sin((r.z * 0.1 + uTime * 0.4) * 6.2832));
  } else if (motion == 2) {
    float z = 24.0 - mod(24.0 - r.z + uTime * 1.7, 80.0);
    p.x += 3.0 * (sin(z * 0.09) - sin(r.z * 0.09));
    p.z = O.z + z;
    p.y += sin(z * 0.45 + uTime * 0.9 + aSeed.y * 2.0) * 0.18;
    s *= smoothstep(-56.0, -46.0, z) * (1.0 - smoothstep(16.0, 24.0, z));
  } else if (motion == 3) {
    c.a *= 0.45 + 0.55 * smoothstep(-0.2, 0.2, sin(uTime * (0.7 + aSeed.z * 2.2) + aSeed.y * 40.0));
  } else if (motion == 4) {
    if (length(r.xz) < 3.3 && abs(r.y) < 0.05) {
      p.y += 1.45 * sin(uTime * 1.3);
      return;
    }
    float sweep = 6.0 * sin(uTime * 0.55);
    float d = (r.y - sweep) * 1.1;
    c.a *= 0.55 + 2.6 * exp(-d * d);
  } else if (motion == 5) {
    c.a *= 0.65 + 0.35 * sin(uTime * 0.8 - r.y * 0.55);
  } else if (motion == 7) {
    float a = uTime * 0.035 * (mod(floor(r.y * 1.1), 2.0) < 0.5 ? 1.0 : -1.0);
    mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a));
    p.xz = O.xz + m * r.xz;
    vec4 y = vec4(0.0, sin(-a * 0.5), 0.0, cos(a * 0.5));
    q = vec4(y.w * q.xyz + q.w * y.xyz + cross(y.xyz, q.xyz), y.w * q.w - dot(y.xyz, q.xyz));
  } else if (motion == 8) {
    float z = 12.0 - mod(12.0 - r.z + uTime * (1.6 + aSeed.z * 0.3), 56.0);
    float was = 1.3 + max(0.0, -r.z) * 0.2;
    float will = 1.3 + max(0.0, -z) * 0.2;
    p.x = O.x + r.x / was * will;
    p.z = O.z + z;
    s *= smoothstep(-44.0, -34.0, z) * (1.0 - smoothstep(6.0, 12.0, z));
  } else if (motion == 9) {
    c.a *= 0.55 + 2.2 * pow(fract(p.z * 0.006 + uTime * 0.16), 10.0);
  }
}

// Each boundary has its own way of turning one world into the next (see SCRIPT.txt).
// Matter leaves A, passes through a shape W of its own, and settles into B.
vec4 about(vec3 axis, float a) { return vec4(axis * sin(a * 0.5), cos(a * 0.5)); }
float ease3(float a, float b, float x) { return smoothstep(a, b, x); }

void main() {
  vec3 pa = aPA, sa = aSA, pb = aPB, sb = aSB;
  vec4 qa = aQA, ca = aCA, qb = aQB, cb = aCB;
  move(uMotionA, uOriginA, pa, sa, qa, ca);
  move(uMotionB, uOriginB, pb, sb, qb, cb);
  vec3 A = uOriginA, B = uOriginB;
  int g = uCalm > 0.5 ? -1 : uGrammar;

  vec3 W = mix(pa, pb, 0.5), Ws = mix(sa, sb, 0.5);
  vec4 Wq = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 tint = mix(ca.rgb, cb.rgb, 0.5);
  float glow = mix(ca.a, cb.a, 0.5);
  float order = aSeed.x, spread = 0.7;

  if (g == 0) {
    // pixels gain depth, turn phosphor and stack, from the floor up, into columns: each keeps
    // to its own side and its own height, so no two paths cross
    float side = pa.x < A.x ? -1.0 : 1.0;
    float col = floor(fract(aSeed.z * 7.31) * 2.0);
    float row = floor(aSeed.y * 15.0);
    float level = floor(clamp((pa.y - A.y + 7.0) / 14.0, 0.0, 0.999) * 14.0);
    W = vec3(B.x + side * (4.8 + col * 2.6), B.y - 4.6 + level * 0.66, B.z + 34.0 - row * 3.4);
    Ws = vec3(0.6, 0.5, 2.4);
    tint = vec3(0.022, 0.24, 0.072) * (0.7 + 0.6 * step(0.5, fract(level * 0.5))); glow = 0.25;
    order = level / 14.0 * 0.9 + aSeed.y * 0.1; spread = 0.3;
  } else if (g == 1) {
    // panels drop off their hinges flat into envelopes, in a domino run, take the air and
    // pour down into a river that bends away towards the next world
    // (late enough that the doors are seen to leave first)
    order = 0.2 + 0.8 * clamp((A.z + 10.0 - pa.z) / 44.0 + aSeed.y * 0.08, 0.0, 1.0); spread = 0.9;
    float along = mix(min(pa.z, A.z - 1.0), pb.z, 0.45);
    float bend = sin(along * 0.085) * 3.2;
    float lane = (aSeed.z - 0.5) * (aSeed.z - 0.5) * sign(aSeed.z - 0.5) * 22.0;
    W = vec3(mix(A.x, B.x, 0.45) + bend + lane, mix(A.y, B.y, 0.45) - 2.7 + abs(lane) * 0.14 + aSeed.w * 0.5, along);
    // (fewer, larger and quieter envelopes: hundreds of tiny bright ones fizz as they move)
    Ws = vec3(0.86, 0.035, 0.56) * (0.75 + 0.5 * aSeed.y) * (fract(aSeed.y * 13.7 + aSeed.w * 7.3) < 0.5 ? 0.0 : 1.4);
    Wq = about(vec3(0.0, 1.0, 0.0), (aSeed.w - 0.5) * 0.9 + cos(along * 0.085) * 0.27);
    tint = mix(vec3(0.34, 0.22, 0.09), vec3(0.5, 0.42, 0.3), step(0.8, aSeed.w)) * 0.75; glow = 0.18;
  } else if (g == 2) {
    // envelopes stand on edge and slide, unit after unit, into their slots
    float lane = pb.x < B.x ? -1.0 : 1.0;
    float unit = floor(aSeed.y * 14.0);
    W = vec3(B.x + lane * 3.1, B.y - 3.6 + floor(aSeed.z * 9.0) * 0.8, mix(A.z - 12.0, B.z + 8.0, unit / 13.0));
    Ws = vec3(0.07, 0.62, 1.7);
    Wq = vec4(0.0, 0.0, 0.0, 1.0);
    tint = mix(vec3(0.5, 0.2, 0.03), vec3(0.02, 0.3, 0.55), aSeed.w) * 0.55; glow = 0.7;
    order = aSeed.z * 0.75 + aSeed.y * 0.25; spread = 0.65;
  } else if (g == 3) {
    // units thin into wires of light the camera flies along, then the wires string a wall
    // two flat beds of parallel wires, above and below, like trunking
    float lane = floor(aSeed.z * 30.0);
    float deck = mod(lane, 2.0) < 0.5 ? -1.0 : 1.0;
    float across = floor(lane * 0.5) - 7.0;
    W = vec3(B.x + across * 1.15, B.y + deck * (3.3 + abs(across) * 0.12), mix(A.z - 4.0, B.z + 8.0, floor(aSeed.y * 9.0) / 8.0));
    Ws = vec3(0.028, 0.028, 6.4);
    tint = across < 0.0 ? vec3(0.02, 0.45, 0.85) : vec3(0.95, 0.04, 0.09); glow = 0.3;
    order = aSeed.x; spread = 0.3;
  } else if (g == 4) {
    // beams shorten into stones that close ranks, all at once, into one block
    vec3 heart = B + vec3(0.0, 6.0, -24.0);
    W = heart + (pb - heart) * vec3(1.3, 1.0, 1.3) + vec3(0.0, 4.5, 0.0);
    Ws = sb * 0.86; Wq = qb;
    // the beams have gone out: what flies in is stone already, heavy and unlit
    tint = vec3(0.03, 0.037, 0.056) * (0.6 + aSeed.w * 0.9); glow = 0.2;
    order = clamp((pb.y - B.y + 9.0) / 31.0, 0.0, 1.0) * 0.85 + aSeed.y * 0.15; spread = 1.1;
  } else if (g == 5) {
    // stones flatten into wide sheets that settle above and below, then draw in
    W = vec3(B.x + (pb.x - B.x) * 1.7, pb.y, B.z + (pb.z - B.z) * 1.7);
    Ws = vec3(sb.x * 1.6, 0.03, sb.z * 1.6); Wq = qb;
    tint = cb.rgb * 1.4; glow = cb.a * 0.6 + 0.1;
    order = clamp(abs(pb.y - B.y) / 7.0, 0.0, 1.0); spread = 0.9;
  } else if (g == 6) {
    // layers drop to the ground as floor plates and the city rises column by column, bottom up
    float street = fract(sin(dot(floor(pb.xz * 0.45), vec2(12.9898, 78.233))) * 43758.5453);
    float storey = clamp((pb.y - B.y + 7.0) / 9.0, 0.0, 1.0);
    W = vec3(pb.x, B.y - 7.0 + (pb.y - B.y + 7.0) * 0.22, pb.z);
    Ws = vec3(sb.x, sb.y * 0.4, sb.z);
    tint = mix(vec3(0.08, 0.22, 0.6), vec3(0.1, 0.5, 0.75), street); glow = 0.8;
    order = street * 0.8 + storey * 0.2; spread = 1.5;
  } else if (g == 7) {
    // towers come apart into small packets that file into their lanes
    W = vec3(pb.x, mix(pa.y, pb.y, 0.5) + 1.2, pa.z);
    Ws = vec3(0.2); glow = 1.0; tint = cb.rgb;
    order = 1.0 - clamp((pa.y - A.y + 7.0) / 10.0, 0.0, 1.0) * 0.8 - aSeed.y * 0.2; spread = 1.0;
  } else if (g == 8) {
    // five lanes twist round one another and close into a single strand
    float strand = floor(aSeed.z * 5.0);
    float len = aSeed.y * 44.0;
    float r = 3.6 * smoothstep(1.0, 20.0, len);
    float ph = strand * 1.2566 + len * 0.3 - uTime * 0.7;
    vec3 dir = normalize(vec3(-1.0, 0.36, 0.0));
    vec3 side = vec3(-dir.y, dir.x, 0.0);
    W = B + dir * len + side * cos(ph) * r + vec3(0.0, 0.0, sin(ph) * r);
    Ws = vec3(1.1, 0.075, 0.075);
    Wq = about(vec3(0.0, 0.0, 1.0), atan(dir.y, dir.x));
    tint = mod(strand, 2.0) < 0.5 ? vec3(0.02, 0.8, 0.55) : vec3(0.28, 0.14, 1.0); glow = 0.8;
    order = aSeed.x; spread = 0.35;
  }

  // what is already where it is going stays there, without passing through the shape between
  if (distance(pa, pb) < 0.01 && distance(sa, sb) < 0.01) { W = pa; Ws = sa; Wq = qb; tint = ca.rgb; glow = ca.a; }

  float k = clamp(uMix * (1.0 + spread) - order * spread, 0.0, 1.0);
  // there, a hold in which the intermediate shape can be seen, and on
  float h1 = ease3(0.0, 0.4, k), h2 = ease3(0.62, 1.0, k);
  if (g == 6) { h1 = ease3(0.0, 0.26, k); h2 = ease3(0.3, 0.72, k); } // the towers need time to stand
  float mid = sin(k * 3.14159265);
  vec3 p; vec3 s; vec4 q; vec4 c;
  if (g < 0) {
    float e = k * k * (3.0 - 2.0 * k);
    p = mix(pa, pb, e); s = mix(sa, sb, e);
    q = normalize(mix(qa, dot(qa, qb) < 0.0 ? -qb : qb, e));
    c = mix(ca, cb, e);
    // the machine room's panels pass close to the lens: none of them may fill it
    if (uGrammar == 1) s *= mix(1.0, smoothstep(2.5, 10.0, distance(p, cameraPosition)), sin(k * 3.14159265));
  } else {
    // two eased legs that overlap, so nothing stops dead in the middle
    p = mix(mix(pa, W, h1), pb, h2);
    s = mix(mix(sa, Ws, h1), sb, h2);
    vec4 q1 = normalize(mix(qa, dot(qa, Wq) < 0.0 ? -Wq : Wq, h1));
    q = normalize(mix(q1, dot(q1, qb) < 0.0 ? -qb : qb, h2));
    c = mix(mix(ca, vec4(tint, glow), h1), cb, h2);
    if (g == 1) {
      // first off the hinge, then up into the air before the fall to the river
      p.y += sin(h1 * 3.14159265) * (1.2 + aSeed.y * 2.0) - (1.0 - smoothstep(0.0, 0.2, k)) * smoothstep(0.0, 0.08, k) * 0.25;
      p.z += smoothstep(0.0, 0.1, k) * (1.0 - h1) * 0.7;
      p.y += sin(h2 * 3.14159265) * 0.5;
      // paper, not yet any world's colour until it has folded
      c = mix(ca, mix(vec4(tint, glow), cb, h2), smoothstep(0.04, 0.3, k));
      // the tile is not there until it starts to move: the machines wear their own skin till then
      s *= smoothstep(0.0, 0.04, k);
    }
    if (g == 7) p.y += sin(h2 * 3.14159265) * 0.8;
    if (g == 6) {
      // each column shoots up past its height and settles
      float over = 1.0 + 0.9 * sin(ease3(0.3, 1.0, k) * 3.14159265);
      p.y = mix(p.y, B.y - 7.0 + (p.y - B.y + 7.0) * over, h2);
      s.y = mix(s.y, s.y * over, h2);
    }
    // keep the way clear: nothing through the cube, nothing in the lens
    vec3 d = p - uCube;
    float l = length(d);
    if (l < 3.2) p = uCube + d / max(l, 0.001) * mix(l, 3.2, mid);
    s *= mix(1.0, smoothstep(1.5, 8.0, distance(p, cameraPosition)), mid);
  }
  // the first scene builds the next room out of its own blocks, so none of these are shown there
  if (uGrammar == 0) s *= 0.0;
  c.rgb *= 1.0 - mid * 0.35 * smoothstep(0.5, 1.0, dot(c.rgb, vec3(0.33)));
  // beams that start to travel go dim first, and with less movement stay dimmer
  if (uMotionA == 4) c *= 1.0 - (g < 0 ? 0.82 : 0.6) * smoothstep(0.0, 0.14, uMix) * (1.0 - smoothstep(0.8, 1.0, uMix));
  // the camera flies between the pieces here: near faces stay dim so they cannot strobe,
  // and their edges stay lit (see the fragment shader)
  float transit = smoothstep(0.0, 0.12, uMix) * (1.0 - smoothstep(0.88, 1.0, uMix));
  float away = distance(p, cameraPosition);
  vDim = mix(1.0, 0.14 + 0.86 * smoothstep(9.0, 28.0, away), transit);
  vTransit = transit;
  // and whatever crosses behind or before the cube steps back, so it stays legible
  vec3 toCube = uCube - cameraPosition, toPiece = p - cameraPosition;
  float off = length(normalize(toPiece) - normalize(toCube)) * length(toCube);
  float near = 1.0 - smoothstep(1.3, g == 3 ? 4.5 : 3.0, off);
  c.rgb *= 1.0 - transit * 0.75 * near;
  if (g == 3) s.xy *= 1.0 - mid * 0.8 * near;
  // a piece thinner than a couple of pixels shimmers: widen it and give out less light
  vPx = 100.0;
  if (s.x > 0.0) {
    float unit = away / (projectionMatrix[1][1] * uResY * 0.5); // one pixel, in world units
    float middle = s.x + s.y + s.z - max(s.x, max(s.y, s.z)) - min(s.x, min(s.y, s.z));
    s = max(s, vec3(unit * 2.0));
    float wide = max(middle, unit * 2.0);
    c.rgb *= mix(1.0, max(middle / wide, 0.4), 0.8);
    vPx = wide / unit;
  }

  // a thin panel seen edge on is a stray dash: while it is leaving its machine, it is not drawn so
  if (g == 1) s *= mix(smoothstep(0.12, 0.45, abs(dot(turn(q, vec3(0.0, 1.0, 0.0)), normalize(cameraPosition - p)))), 1.0, h2);
  vec3 local = turn(q, position * s);
  vec4 world = vec4(p + local, 1.0);
  vNormal = turn(q, normal);
  vWorld = world.xyz;
  vLocal = position;
  vSize = s;
  vColor = c;
  vSeed = aSeed.w;
  vMotion = float(k < 0.5 ? uMotionA : uMotionB);
  // how much of an envelope it is, for its flap (grammar 1 only)
  vPaper = g == 1 ? smoothstep(0.08, 0.3, k) * (1.0 - smoothstep(0.7, 0.95, k)) : 0.0;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uTime, uDensity;
uniform vec3 uKey, uRim, uFog;
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vMotion, vSeed, vDim, vTransit, vPx, vPaper;

void main() {
  vec3 n = normalize(vNormal);
  vec3 view = cameraPosition - vWorld;
  float dist = length(view);
  vec3 v = view / dist;

  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float w = max(0.012, fwidth(mid) * 1.3);
  float edge = 1.0 - smoothstep(0.0, w, mid);

  float diff = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, v)), 0.0), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  // tiny pieces would be all edge: fade the line instead of letting it sparkle
  edge *= mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
  edge *= 1.0 - 0.7 * vPaper; // paper has no lit arrises
  vec3 col = (base * (0.10 + uKey * diff * 0.55) + uRim * (fres * 0.05 + spec * 0.18)) * vDim;
  float line = mix(vDim, 1.0, 0.75) * (1.0 + vTransit * 1.1);
  col += (base * 1.6 + uRim * (0.035 + 0.11 * vTransit)) * edge * (0.35 + 0.65 * diff) * line;
  col += base * vColor.a * (vDim + edge * line);

  int motion = int(vMotion + 0.5);
  if (motion == 6 && abs(n.y) < 0.5) {
    // lit windows
    vec2 g = vec2(dot(vLocal.xz * vSize.xz, vec2(abs(n.z), abs(n.x))), vLocal.y * vSize.y);
    vec2 cell = floor(g * vec2(5.0, 6.0) + 0.5);
    vec2 f = abs(fract(g * vec2(5.0, 6.0) + 0.5) - 0.5);
    float h = fract(sin(dot(cell + floor(vWorld.xz * 0.6), vec2(12.9898, 78.233)) + vSeed * 17.0) * 43758.5453);
    float lit = step(0.72, h) * step(f.x, 0.26) * step(f.y, 0.22);
    col += mix(vec3(1.0, 0.55, 0.18), vec3(0.2, 0.75, 1.0), step(0.91, h)) * lit * 1.5;
  }
  if (motion == 5 && vColor.a < 0.6) {
    // stone: a cool light from one side and the warm one inside catching the arrises
    float flank = max(dot(n, normalize(vec3(-0.85, 0.35, 0.4))), 0.0);
    col += (base * flank * 1.5 + vec3(0.02, 0.028, 0.055) * flank) * vDim;
    // solid lumps: no outlines, which read as empty frames as they go
    col = mix(col, base * (0.3 + uKey * diff * 0.6) * vDim + vec3(0.012, 0.016, 0.03) * (diff + fres), 0.85);
  }
  if (motion == 2 && n.y > 0.5) {
    // the flap of an envelope
    float line = abs(vLocal.z + 0.5 - abs(vLocal.x) * 1.1 - 0.05);
    col += base * (1.0 - smoothstep(0.0, max(0.05, fwidth(line) * 1.5), line)) * 1.8;
  }

  // the folds: the flap and the two seams under it (derivative taken outside the branch)
  float flap = abs(vLocal.z + 0.5 - (0.62 - abs(vLocal.x) * 1.15));
  float aa = max(0.012, fwidth(flap) * 1.2);
  if (vPaper > 0.0 && abs(vLocal.y) > 0.49) {
    float seam = abs(vLocal.z - 0.5 + (0.5 - abs(vLocal.x)) * 0.75);
    float fold = max(1.0 - smoothstep(0.0, aa, flap), (1.0 - smoothstep(0.0, aa, seam)) * 0.5 * step(0.2, abs(vLocal.x)));
    col = mix(col, col * 0.35, fold * vPaper * smoothstep(5.0, 14.0, vPx));
  }

  float f = 1.0 - exp(-pow(dist * uDensity, 1.6));
  col = mix(col, uFog, f);
  gl_FragColor = vec4(col, 1.0);
}`;

// (uGrammar is -1, no world's, until the engine sets it: a scene's own second draw of the matter
// must not be taken for the first world, whose shared pieces are left out)
export function createMatter() {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.getAttribute('position'));
  geo.setAttribute('normal', box.getAttribute('normal'));
  const attr = (name, width) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MATTER * width), width);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const sides = ['A', 'B'].map((s) => ({ pos: attr(`aP${s}`, 3), scale: attr(`aS${s}`, 3), quat: attr(`aQ${s}`, 4), color: attr(`aC${s}`, 4) }));
  const seed = attr('aSeed', 4);
  const r = rng(424242);
  for (let i = 0; i < seed.array.length; i++) seed.array[i] = r();
  geo.instanceCount = MATTER;

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uMix: { value: 0 }, uResY: { value: 800 }, uTime: { value: 0 }, uCalm: { value: 0 }, uDensity: { value: 0.03 },
      uMotionA: { value: 0 }, uMotionB: { value: 0 }, uGrammar: { value: -1 }, uCube: { value: new THREE.Vector3() },
      uOriginA: { value: new THREE.Vector3() }, uOriginB: { value: new THREE.Vector3() },
      uKey: { value: new THREE.Color() }, uRim: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    },
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const held = [null, null];
  return {
    mesh,
    uniforms: material.uniforms,
    set(side, form) {
      if (held[side] === form) return;
      held[side] = form;
      for (const k of ['pos', 'scale', 'quat', 'color']) {
        sides[side][k].array.set(form[k]);
        sides[side][k].needsUpdate = true;
      }
      const u = material.uniforms;
      (side ? u.uMotionB : u.uMotionA).value = form.motion;
      (side ? u.uOriginB : u.uOriginA).value.fromArray(form.origin);
    },
    limit(fraction) { geo.instanceCount = Math.round(MATTER * fraction); },
    forget() { held[0] = held[1] = null; },
  };
}
