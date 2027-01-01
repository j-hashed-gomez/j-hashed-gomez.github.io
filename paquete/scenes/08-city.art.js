// What the city is drawn with: its buildings (which later come apart into packets), the wet
// ground that mirrors them, the night sky, the requests in the streets and the dust of a
// building that goes down. Everything is set from uniforms and attributes each frame.
import { rng } from '../core/math.js';
import {
  GROUND, FLOOR, FAIL, CUT, DROP, IMPACT, ALERT, HOP, TRAVEL, STUMP, PITCH, TRIO_Z, HEAL_SPEED, trio, dependencies,
} from './08-city.layout.js';

const f = (n) => n.toFixed(4);
export const CLUSTERS = 80; // the packets of the next world, which share the pieces out

const COMMON = /* glsl */`
#define GROUND ${f(GROUND)}
#define TRIO_Z ${f(TRIO_Z)}
const vec3 NIGHT = vec3(0.0030, 0.0075, 0.022);
const vec3 SODIUM = vec3(1.0, 0.42, 0.10);
const vec3 RED = vec3(1.0, 0.035, 0.02);
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), k.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), k.x), k.y);
}
vec3 haze(vec3 col, vec3 pos, vec3 cam) {
  float d = length(cam - pos);
  float k = 1.0 - exp(-pow(d / 175.0, 1.7));
  float low = exp(-max(pos.y - GROUND, 0.0) / 5.0);
  col += vec3(0.010, 0.008, 0.012) * low * smoothstep(15.0, 90.0, d);
  return mix(col, NIGHT * (1.0 + low * 0.5), k);
}
`;

// ---------- buildings, and the packets they become ----------
const CITY_VERT = /* glsl */`
precision highp float;
${COMMON}
attribute vec4 aPos, aSize, aInfo, aGo;
attribute vec2 aInfoLane; // the lane, and the middle of this piece's clump along it
uniform float uU, uRebuild, uWakeAll, uMirror, uCalm, uFrom;
uniform vec3 uNext;
uniform vec4 uClusters[${CLUSTERS}]; // where each packet of the next world is now, and how large
uniform float uSpread;
varying float vBit;
uniform vec3 uCube, uCam;
varying vec3 vPos, vN, vLocal, vBox;
varying vec2 vUv;
varying vec4 vInfo;
varying float vPacket, vKind, vLane, vFloor, vHalf, vDist;

void main() {
  vec3 size = aSize.xyz;
  vec3 c = aPos.xyz;
  float kind = aPos.w, floorAt = aInfo.w, seed = aInfo.x;
  vec3 local = position;
  vec3 n = normal;
  float up = c.y + local.y * size.y - GROUND; // storeys stay with the block wherever it goes

  // the woken city: a block is there once its column has risen out of the world before
  float wake = clamp((uWakeAll - aSize.w) / 0.12, 0.0, 1.0);
  size *= step(0.001, wake) * (1.0 + 0.015 * (1.0 - step(0.999, wake)));

  // the replica that goes down: its storeys drop one onto another
  if (kind > 1.5 && kind < 2.5) {
    float t = max(uU - ${f(DROP)}, 0.0);
    float rest = GROUND + 0.09 + floorAt * ${f(STUMP / 12)};
    float drop = 30.0 * t * t;
    float y = max(rest, c.y - drop);
    float landed = clamp((drop - (c.y - rest)) * 1.5, 0.0, 1.0);
    float q = clamp((c.y - y) / max(c.y - rest, 0.001), 0.0, 1.0);
    float a = seed * 40.0 + floorAt * 2.4;
    // thrown out of the stack as they are crushed
    c.x += sin(a) * 0.75 * landed + floorAt * 0.022 * min(drop, 4.0) * (1.0 - landed);
    c.z += cos(a * 1.7) * 0.55 * landed;
    float h = size.y * mix(1.0, 0.4, landed);
    // tipped a little, each its own way; the top leans as it comes
    float tilt = sin(a * 3.1) * 0.2 * landed - 0.06 * floorAt / 11.0 * min(drop, 2.0);
    float turn = cos(a * 2.3) * 0.34 * landed;
    mat2 yaw = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    vec3 p = local * vec3(size.x, h, size.z);
    p.xz = yaw * p.xz;
    p.y += p.x * tilt;
    n.xz = yaw * n.xz;
    c.y = y;
    // and then a new one is raised on the same spot
    float r = clamp((uRebuild - floorAt * 0.11) / 0.3, 0.0, 1.0);
    if (r > 0.0) {
      float e = 1.0 - (1.0 - r) * (1.0 - r);
      c = vec3(aPos.x, aPos.y - (1.0 - e) * 0.9, aPos.z);
      p = local * size * vec3(0.4 + 0.6 * e, e, 0.4 + 0.6 * e);
      n = normal;
    }
    local = p / max(size, vec3(0.001));
  }
  vec3 p = c + local * size;

  // ---- leaving: what stands out of the way stays while the rest files past it, then goes down;
  // the rest breaks into pieces that fly, part into clumps and close into the next world's packets
  float d = clamp((uU - aGo.x) / 1.1, 0.0, 1.0);
  vPacket = 0.0;
  vLane = 0.0;
  vBit = 0.0;
  if (aInfo.y > 0.5) {
    float sink = smoothstep(17.3, 18.6, uU);
    // (down and in to nothing: a flat roof left on the ground would read as a black tile)
    p.xz = mix(p.xz, c.xz, sink * sink);
    p.y = mix(p.y, GROUND, sink);
    if (uU > 18.6) p = vec3(0.0, -99.0, 0.0);
  } else if (d > 0.0) {
    float lane = aInfoLane.x, idx = aGo.z;
    float h1 = hash(vec2(aGo.w * 0.73, lane + 5.0)), h2 = hash(vec2(aGo.w * 1.91, lane + 11.0)), h3 = hash(vec2(lane + 3.0, aGo.w * 2.37));
    // its place in a loose file, two abreast and two deep, flying on ahead
    float place = floor(aGo.w / 4.0);
    float gone = max(uU - 15.9, 0.0) * 1.6;
    // (it begins just ahead of the eye, and stays ahead of it as the eye flies on)
    float front = min(-2.0, uCam.z - 9.0) - gone;
    float z = front - place * 0.82 - (h3 - 0.5) * 0.24;
    // the file parts into the clumps that will be the packets
    float split = smoothstep(17.0, 17.8, uU);
    float mid = front - aInfoLane.y * 0.82;
    z = mix(z, mid + (z - mid) * 0.42, split);
    // the lanes are centred on the cube: they lie in the upright plane through the eye and it
    float reach = max(uCam.z - z, 0.0) / max(uCam.z - uCube.z, 3.0);
    float middle = mix(uCube.x, uCam.x + (uCube.x - uCam.x) * reach, smoothstep(14.8, 15.8, uU));
    float on = smoothstep(-6.0, uNext.z + 14.0, z);
    float two = mod(aGo.w, 2.0) - 0.5, deep = mod(floor(aGo.w / 2.0), 2.0) - 0.5;
    vec3 file = vec3(middle + lane * uSpread + two * 0.66 + (h1 - 0.5) * 0.2 * (1.0 - split),
      mix(-4.6, uNext.y - 2.3, on) + deep * 0.5 + (h2 - 0.5) * 0.26 * (1.0 - split), z);
    // and each clump closes into its packet of the next world
    vec4 home = uClusters[int(aGo.y + 0.5)];
    float turnIn = fract(aGo.y * 0.618);
    float gather = smoothstep(17.6 + turnIn * 0.4, 18.5 + turnIn * 0.55, uU);
    float tight = smoothstep(17.8, 19.0, uU);
    vec3 cell = vec3(mod(idx, 3.0), mod(floor(idx / 3.0), 3.0), mod(floor(idx / 9.0), 3.0)) - 1.0;
    vec3 goal = mix(file, home.xyz + cell * mix(0.3, 0.115, tight), gather);
    // up and across into its lane first, then along it: never a cloud
    float into = smoothstep(0.0, 0.55, d);
    float ahead = smoothstep(0.2, 1.0, d);
    float s = smoothstep(0.0, 0.5, d);
    vec3 bit = vec3(0.32 + 0.3 * h1, 0.16 + 0.4 * h2 * h2, 0.3 + 0.32 * h3);
    float big = uSpread > 2.0 ? 1.25 : 1.0;
    bit = mix(bit * big, vec3(0.105) * step(0.02, home.w), tight);
    vec3 body = mix(local * size, local * bit * 1.5, s);
    vec3 way = vec3(mix(c.x, goal.x, into),
      mix(c.y, goal.y, into) + sin(3.14159265 * into) * (1.5 + 0.3 * lane),
      mix(c.z, goal.z, ahead));
    vec3 own = mix(body, local * bit, smoothstep(0.7, 1.0, d));
    // each turned its own way, and still turning
    float yaw = ((h1 - 0.5) * 0.9 + sin(uU * 1.3 + h2 * 6.283) * 0.25) * (1.0 - tight) * s;
    float roll = ((h2 - 0.5) * 0.7 + sin(uU * 1.1 + h3 * 6.283) * 0.2) * (1.0 - tight) * s;
    mat2 ry = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)), rz = mat2(cos(roll), sin(roll), -sin(roll), cos(roll));
    own.xy = rz * own.xy;
    own.xz = ry * own.xz;
    n = normalize(mix(n, normal, s));
    n.xy = rz * n.xy;
    n.xz = ry * n.xz;
    p = way + own;
    vPacket = smoothstep(0.08, 0.45, d);
    vLane = lane + 2.0;
    vBit = h1 * 31.0 + h3 * 7.0;
    // nothing through the cube, nothing in the lens
    vec3 away = p - uCube;
    float l = length(away);
    float room = 2.0 * smoothstep(0.0, 0.5, d) * (1.0 - gather);
    if (l < room) p += away / max(l, 0.001) * (room - l);
    p = mix(way, p, smoothstep(1.5, 5.0, distance(way, uCam)));
    // the next world's own packets are there by now
    if (uU > 19.2) p = vec3(0.0, -99.0, 0.0);
  }

  vBox = size;
  vLocal = position;
  vN = n;
  vKind = kind;
  vInfo = aInfo;
  vFloor = floorAt;
  vDist = abs(aPos.x - uFrom) + abs(aPos.z - TRIO_Z);
  vec3 axis = abs(normal.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  float across = dot(position * aSize.xyz, axis);
  vHalf = 0.5 * dot(aSize.xyz, axis);
  vUv = abs(normal.y) > 0.5 ? position.xz * aSize.xz : vec2(across, up);
  if (uMirror > 0.5) p.y = 2.0 * GROUND - p.y;
  vPos = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const CITY_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uU, uClock, uAlarm, uHeal, uMirror, uLand, uRebuild, uHush;
varying float vBit;
uniform vec3 uCam, uCube;
uniform vec2 uTargets;
varying vec3 vPos, vN, vLocal, vBox;
varying vec2 vUv;
varying vec4 vInfo;
varying float vPacket, vKind, vLane, vFloor, vHalf, vDist;

void main() {
  // the pieces in flight have no reflection: it would be a black hole once the ground fades
  if (uMirror > 0.5 && vPacket > 0.3) discard;
  vec3 n = normalize(vN);
  vec3 to = uCam - vec3(vPos.x, uMirror > 0.5 ? 2.0 * GROUND - vPos.y : vPos.y, vPos.z);
  vec3 V = normalize(to);
  float seed = vInfo.x;
  // (derivatives are all taken here, outside any branch)
  // not every building is glazed alike: narrow bays, wide ones, ribbons of glass
  float style = fract(seed * 7.31);
  float tower = step(1.5, vKind);
  float bay = mix(style < 0.3 ? 0.44 : style < 0.72 ? 0.5 : 0.78, 0.5, tower);
  vec2 grid = vec2(vUv.x / bay + 0.5, vUv.y / ${f(FLOOR)});
  vec2 flat_ = fwidth(vUv);
  vec2 fw = fwidth(grid) * (uMirror > 0.5 ? vec2(1.6, 5.0) : vec2(1.0));
  vec3 d3 = (0.5 - abs(vLocal)) * vBox;
  float arris = d3.x + d3.y + d3.z - min(d3.x, min(d3.y, d3.z)) - max(d3.x, max(d3.y, d3.z));
  float af = max(0.012, fwidth(arris) * 1.2);

  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 R = reflect(-V, n);
  vec3 sky = mix(vec3(0.030, 0.045, 0.095), vec3(0.004, 0.010, 0.030), smoothstep(0.0, 0.6, R.y));

  // how things stand here: one that calls the fallen service, directly or through others,
  // goes dark when the alarm reaches it along its link and comes back when the link does
  float hop = vInfo.z, dist = vDist;
  float arrives = ${f(ALERT + TRAVEL)} + (hop - 1.0) * ${f(HOP)};
  float mends = uLand + 0.5 + (hop - 1.0) * 0.22;
  float depends = step(0.5, hop);
  float hit = depends * smoothstep(arrives - 0.04, arrives + 0.16, uU) * (1.0 - smoothstep(mends, mends + 0.3, uU));
  float mended = depends * smoothstep(mends, mends + 0.3, uU) * step(arrives, uLand + 3.0);
  float pulse = 0.0; // only the replica that answers flashes up its floors
  // the all clear runs out from the roof it landed on: every window comes up as it passes
  float since = (uHeal - dist) / ${f(HEAL_SPEED)};
  float alive = step(0.0, uHeal) * smoothstep(-0.12, 0.45, since);
  float crest = alive * (1.0 - 0.6 * smoothstep(0.9, 2.6, since));
  // the replicas themselves
  float dead = 0.0, born = 1.0;
  if (tower > 0.5) {
    hit = 0.0; mended = 0.0; pulse = 0.0; alive = 0.0; crest = 0.0;
    if (vKind < 2.5) {
      born = clamp((uRebuild - vFloor * 0.11) / 0.3, 0.0, 1.0);
      dead = smoothstep(0.0, 0.07, uU - ${f(FAIL)} - (11.0 - vFloor) * ${f(CUT)}) * (1.0 - step(0.001, born));
    }
    float mine = vKind < 3.5 ? uTargets.x : uTargets.y;
    if (vKind > 2.5 && mine > 0.5) pulse = exp(-pow((uU - uLand - (11.0 - vFloor) * 0.035 - 0.1) / 0.18, 2.0)) * step(uLand, uU);
  }

  vec3 col;
  if (abs(vLocal.y) > 0.497 && abs(n.y) > 0.5) {
    // a roof: felt, a parapet that catches the sky, and red along it while it waits
    vec2 edge = vBox.xz * 0.5 - abs(vUv);
    float rim = 1.0 - smoothstep(0.08, 0.08 + max(fw.x * 0.5, 0.02), min(edge.x, edge.y));
    col = vec3(0.0042, 0.0062, 0.0125) * (0.6 + 0.8 * noise(vUv * 2.3 + seed * 20.0)) * (0.5 + diff);
    // what is up there differs: plant, panels, a lit skylight, a painted pad or only gravel
    float what = fract(seed * 13.7);
    vec2 q = vUv / max(vBox.xz, vec2(0.01));
    vec2 aa = flat_ / max(vBox.xz, vec2(0.01)) + 0.004;
    float seen = 1.0 - smoothstep(0.012, 0.05, max(aa.x, aa.y));
    if (what < 0.26) {
      vec2 a = abs(q - vec2(-0.18, 0.12)) - vec2(0.13, 0.17), b = abs(q - vec2(0.2, -0.16)) - vec2(0.15, 0.1);
      float unit = 1.0 - smoothstep(-aa.x, aa.x, min(max(a.x, a.y), max(b.x, b.y)));
      col = mix(col, vec3(0.012, 0.017, 0.030) * (0.5 + diff), unit * seen);
    } else if (what < 0.46) {
      float rows = smoothstep(0.25, 0.4, abs(fract(q.y * 5.0) - 0.5)) * step(max(abs(q.x), abs(q.y)), 0.34);
      col += vec3(0.004, 0.016, 0.045) * (1.0 - rows) * step(max(abs(q.x), abs(q.y)), 0.34) * seen;
    } else if (what < 0.62) {
      vec2 w = abs(q - vec2(0.12, 0.08)) - vec2(0.12, 0.2);
      float glass_ = 1.0 - smoothstep(-aa.x, aa.x, max(w.x, w.y));
      col += vec3(0.45, 0.28, 0.12) * glass_ * 0.22 * (1.0 - hit);
    } else if (what < 0.74) {
      float pad = 1.0 - smoothstep(0.012, 0.012 + aa.x, abs(length(q) - 0.26));
      col += vec3(0.05, 0.07, 0.11) * pad * seen;
    }
    col += vec3(0.022, 0.035, 0.070) * rim * (what > 0.8 ? 2.0 : 1.0);
    col = mix(col, RED * 0.05, hit * 0.7);
    col += RED * rim * hit * 0.95;
    col += vec3(0.08, 0.85, 0.62) * rim * mended * 0.34 * (1.0 - smoothstep(13.9, 15.3, uU));
    col += vec3(0.25, 0.75, 1.0) * rim * (alive * 0.05 + crest * 0.22) * (1.0 - smoothstep(13.9, 15.3, uU));
    col += vec3(0.3, 0.75, 1.0) * rim * pulse * 0.2;
  } else {
    vec2 cell = floor(grid);
    vec2 in_ = fract(grid);
    float far = smoothstep(0.15, 0.52, max(fw.x, fw.y));
    vec2 soft = max(fw, vec2(0.03));
    float margin = smoothstep(0.16, 0.16 + fw.x * 0.5, vHalf - abs(vUv.x));
    float glazing = fract(seed * 3.77);
    float side = glazing > 0.78 && tower < 0.5 ? 0.015 : glazing < 0.25 ? 0.2 : 0.1;
    float sill = glazing < 0.25 ? 0.1 : glazing > 0.78 ? 0.32 : 0.2;
    float win = smoothstep(side - soft.x, side + soft.x, in_.x) * (1.0 - smoothstep(1.0 - side - soft.x, 1.0 - side + soft.x, in_.x))
      * smoothstep(sill - soft.y, sill + soft.y, in_.y) * (1.0 - smoothstep(0.8 - soft.y, 0.8 + soft.y, in_.y));
    win = mix(win, 0.46, far) * margin;

    // windows are lit the way offices are: by the run, floor by floor
    float face = floor(vLocal.x * 1.9) + 3.0 * floor(vLocal.z * 1.9);
    float s = seed * 317.0;
    float floorUse = hash(vec2(cell.y, s));
    float run = hash(vec2(floor((cell.x + floorUse * 7.0) / 3.0) + face * 5.0, cell.y * 7.0 + s));
    float one = hash(cell + vec2(s + face * 13.0, 3.0));
    float use = mix(0.16, 0.62, smoothstep(0.35, 0.95, floorUse)) + tower * 0.18;
    float lit = step(run, use) * step(one, 0.86);
    // a few go on and off as the night's work moves
    if (one > 0.93) lit = smoothstep(0.35, 0.65, noise(vec2(uClock * 0.16 + one * 90.0, run * 40.0)));
    lit = mix(lit, use * 0.86, far);
    float warm = hash(vec2(s, 9.0));
    vec3 light = warm > 0.74 ? vec3(0.55, 0.76, 1.0) : mix(vec3(1.0, 0.55, 0.20), vec3(1.0, 0.76, 0.46), fract(warm * 5.0));
    if (tower > 0.5) light = vec3(0.50, 0.86, 1.0);
    light *= 0.30 + 0.62 * mix(hash(vec2(run * 91.0, cell.y)), 0.5, far) + tower * 0.2;
    // brighter near the ceiling, where the lamps are
    light *= 0.55 + 0.75 * mix(smoothstep(0.25, 0.75, in_.y), 0.55, far);

    float emergency = mix(step(0.955, one), 0.045, far);
    vec3 glass = vec3(0.0016, 0.0028, 0.0065) + sky * fres * 1.25;
    vec3 wall = vec3(0.0065, 0.0095, 0.0180) * (0.35 + 1.6 * diff) + vec3(0.002, 0.003, 0.006);
    // stone or concrete, uneven, with a darker band at each floor slab
    wall *= 0.8 + 0.4 * noise(vUv * vec2(0.7, 0.35) + seed * 30.0);
    wall *= 1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.09, in_.y)) * (1.0 - far);
    col = mix(wall, glass, win);
    float power = (1.0 - hit * 0.97) * (1.0 - dead);
    // and more of them are at work than before
    lit = max(lit, alive * step(run, 0.74) * 0.8);
    // as the city empties into packets its lights go down
    // (what stays standing keeps most of them, so that the city is there to be left)
    power *= 1.0 - (0.85 - 0.6 * vInfo.y) * smoothstep(13.4, 15.4, uU);
    col += light * lit * win * power * (1.0 + alive * 0.15 + crest * 0.75);
    col += RED * mix(step(0.72, one), 0.28, far) * win * hit * 0.75;
    col += vec3(0.3, 0.75, 1.0) * win * pulse * 0.05;
    col += RED * win * dead * step(0.8, one) * (vKind < 2.5 ? 0.14 : 0.0);
    // the fallen one keeps a red edge, so that its fall can be followed
    if (tower > 0.5) col += RED * dead * (1.0 - smoothstep(0.03, 0.09, in_.y)) * 0.35 * margin;
    // the street below lights the first floors
    float low = exp(-max(vUv.y, 0.0) / 1.5);
    col += SODIUM * low * (0.045 - 0.03 * win) * (1.0 - hit * 0.6);
    col += mix(vec3(0.0), RED * 0.08, hit) * low;
  }
  // corners of the block against the night
  float line = 1.0 - smoothstep(0.0, af, arris);
  col += vec3(0.016, 0.028, 0.062) * line * (0.35 + diff) * (1.0 - dead * 0.6);
  col += RED * line * hit * 0.4;
  col += vec3(0.25, 0.6, 1.0) * line * pulse * 0.08;
  // the packet lights what it passes
  vec3 toCube = uCube - vPos;
  float near = 1.0 / (1.0 + dot(toCube, toCube) * 0.09);
  col += vec3(0.05, 0.55, 0.85) * near * (0.022 + 0.05 * max(dot(n, normalize(toCube)), 0.0)) * (1.0 - uMirror);

  // the blow: for a moment the street round it is lit by what bursts out of it
  float since_ = uU - ${f(IMPACT)};
  float blow = step(0.0, since_) * smoothstep(0.0, 0.07, since_) * exp(-since_ * 3.5);
  vec2 from_ = vPos.xz - vec2(0.0, TRIO_Z);
  col += vec3(1.0, 0.42, 0.2) * blow * 0.22 / (1.0 + dot(from_, from_) * 0.018) * (1.0 - uMirror);

  // while the packet is in the air the city holds its breath
  col *= 1.0 - uHush * 0.8 * (1.0 - tower) * (1.0 - alive);

  // what stood to the sides goes dark as it goes down
  col *= 1.0 - 0.5 * vInfo.y * smoothstep(17.4, 18.4, uU);

  // on its way it is still a piece of the city: dark stone, a few windows, an edge in the
  // colour of the lane it goes to, each face lit its own way and less the farther off it is
  if (vPacket > 0.0) {
    vec3 tint = mod(floor(vLane + 0.5), 2.0) > 0.5 ? vec3(0.25, 0.15, 1.0) : vec3(0.03, 0.85, 0.58);
    vec3 a_ = abs(vLocal);
    vec2 q = a_.y > 0.499 ? vLocal.xz : a_.x > 0.499 ? vLocal.zy : vLocal.xy;
    vec2 at_ = (q + 0.5) * 3.0, in2 = fract(at_);
    float pane = step(0.18, in2.x) * step(in2.x, 0.82) * step(0.2, in2.y) * step(in2.y, 0.78)
      * step(0.58, hash(floor(at_) + vBit)) * step(a_.y, 0.499);
    float edge = smoothstep(0.38, 0.47, max(abs(q.x), abs(q.y)));
    float tight = smoothstep(17.8, 19.0, uU);
    vec3 solid = tint * (0.018 + 0.26 * diff * diff + 0.05 * fres) + vec3(0.004, 0.007, 0.012) * (0.4 + diff);
    solid += tint * edge * (0.24 + 0.3 * tight);
    solid += mix(vec3(1.0, 0.7, 0.36), tint * 1.4, step(0.6, fract(vBit * 0.37))) * pane * 0.85 * (1.0 - tight);
    solid *= mix(1.0, 0.16, smoothstep(11.0, 60.0, length(uCam - vPos)) * (1.0 - tight));
    col = mix(col, solid, vPacket);
  }

  col = haze(col, vec3(vPos.x, uMirror > 0.5 ? 2.0 * GROUND - vPos.y : vPos.y, vPos.z), uCam);
  if (uMirror > 0.5) col *= 0.55 * exp(-max(GROUND - vPos.y, 0.0) / 7.0) * (1.0 - smoothstep(0.0, 0.3, vPacket));
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- the ground ----------
const GROUND_VERT = /* glsl */`
varying vec3 vPos;
void main() {
  vPos = vec3(position.x, ${f(GROUND)}, -position.y - 40.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
}`;

const GROUND_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uU, uHeal, uPresence, uDown, uFrom, uHush;
uniform vec3 uCam, uCube;
varying vec3 vPos;
void main() {
  vec2 p = vPos.xz;
  // metres from the middle of the nearest street, each way
  float dx = abs(mod(p.x, ${f(PITCH)}) - ${f(PITCH / 2)});
  float dz = abs(mod(p.y + 5.0 + ${f(PITCH / 2)}, ${f(PITCH)}) - ${f(PITCH / 2)});
  float plaza = step(abs(p.x), 10.4) * step(-15.6, p.y) * step(p.y, -6.4);
  float boulevard = step(abs(p.x), 2.6) * step(-5.0, p.y);
  float aa = max(fwidth(p.x), fwidth(p.y)) + 0.02;
  float road = max(max(1.0 - smoothstep(0.75, 0.75 + aa, dx), 1.0 - smoothstep(0.75, 0.75 + aa, dz)), boulevard) * (1.0 - plaza);
  float wet = noise(p * 0.23) * 0.65 + noise(p * 0.9) * 0.35;

  vec3 col = mix(vec3(0.0030, 0.0042, 0.0085), vec3(0.0016, 0.0022, 0.0048), road);
  col *= 0.7 + 0.6 * noise(p * 3.1);
  // paving of the plaza, and the kerbs
  float slab = max(1.0 - smoothstep(0.0, aa, abs(fract(p.x / 1.6) - 0.5) * 1.6), 1.0 - smoothstep(0.0, aa, abs(fract(p.y / 1.6) - 0.5) * 1.6));
  col += vec3(0.004, 0.007, 0.014) * slab * plaza;
  float kerb = max(1.0 - smoothstep(0.0, aa, abs(dx - 0.8)), 1.0 - smoothstep(0.0, aa, abs(dz - 0.8))) * (1.0 - plaza) * (1.0 - boulevard);
  col += vec3(0.008, 0.012, 0.022) * kerb;

  // street lamps: a pool of sodium every few doors
  vec2 q = vec2(mod(p.x, ${f(PITCH)}) - ${f(PITCH / 2)}, mod(p.y + 5.0 + ${f(PITCH / 2)}, ${f(PITCH)}) - ${f(PITCH / 2)});
  vec2 lamp = abs(q) - vec2(0.72);
  float pool = exp(-dot(lamp, lamp) * 0.9);
  float bulb = 1.0 - smoothstep(0.05, 0.08 + aa, length(lamp));
  float city = 1.0 - smoothstep(55.0, 75.0, abs(p.x));
  float which = hash(floor(p / ${f(PITCH)}) * 7.0 + step(0.0, q) * 3.0);
  float working = step(0.3, which) * (0.45 + which * 0.75) * (1.0 - smoothstep(25.0, 85.0, length(uCam.xz - p)) * 0.75);
  col += SODIUM * (1.0 + 0.7 * smoothstep(0.0, 40.0, uHeal)) * (pool * 0.034 * (0.5 + wet) + bulb * 0.7) * (1.0 - plaza) * city * working * (1.0 - smoothstep(17.0, 18.5, uU));

  // the all clear runs through the streets from under the roof it landed on, and stays
  float far = abs(p.x - uFrom) + abs(p.y - TRIO_Z);
  float street = max(road, plaza * 0.35);
  float going = step(0.01, uHeal) * (1.0 - smoothstep(13.9, 15.3, uU));
  float clear_ = exp(-pow((far - uHeal) / 3.0, 2.0)) * going * (1.0 - smoothstep(100.0, 140.0, uHeal));
  col += vec3(0.18, 0.72, 1.0) * clear_ * (street * 0.3 + 0.014);
  col += vec3(0.03, 0.5, 0.75) * street * going * (1.0 - smoothstep(uHeal - 8.0, uHeal, far)) * exp(-far / 45.0) * 0.07;
  // the blow
  float since_ = uU - ${f(IMPACT)};
  float blow = step(0.0, since_) * smoothstep(0.0, 0.07, since_) * exp(-since_ * 3.5);
  vec2 hit_ = p - vec2(0.0, TRIO_Z);
  col += vec3(1.0, 0.4, 0.18) * blow * 0.2 / (1.0 + dot(hit_, hit_) * 0.03);
  // where the building went down
  float pit = exp(-dot(p - vec2(0.0, TRIO_Z), p - vec2(0.0, TRIO_Z)) * 0.18);
  col += RED * pit * uDown * 0.07;
  // the packet's own light on the wet paving
  vec2 c = p - uCube.xz;
  col += vec3(0.04, 0.5, 0.8) * exp(-dot(c, c) * 0.22) * 0.05 * exp(-max(uCube.y - ${f(GROUND)}, 0.0) / 9.0);

  col = haze(col * (1.0 - uHush * 0.75 * (1.0 - smoothstep(uHeal - 6.0, uHeal, far))), vPos, uCam);
  // what is not opaque lets the mirrored city through: more where it is wet
  vec3 V = normalize(uCam - vPos);
  float mirror = mix(0.22, 0.75, smoothstep(0.32, 0.72, wet)) * mix(0.6, 1.0, road) * mix(1.0, 0.45, pow(max(V.y, 0.0), 0.8));
  float edge = 1.0 - smoothstep(130.0, 190.0, length(p - vec2(0.0, -40.0)));
  gl_FragColor = vec4(col, (1.0 - mirror) * uPresence * edge);
}`;

// ---------- the sky, with the rest of the city far away ----------
const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uPresence, uHeal, uU;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), el = d.y;
  vec3 col = mix(vec3(0.0055, 0.0115, 0.034), vec3(0.0010, 0.0022, 0.0085), smoothstep(0.0, 0.45, el));
  // the glow a city throws on its own low cloud
  float cloud = noise(vec2(az * 3.0, el * 11.0)) * 0.6 + noise(vec2(az * 9.0, el * 27.0)) * 0.4;
  col += vec3(0.055, 0.030, 0.026) * exp(-max(el + 0.02, 0.0) * 13.0) * (0.55 + cloud);
  col += vec3(0.012, 0.016, 0.038) * smoothstep(0.45, 0.85, cloud) * exp(-max(el, 0.0) * 5.0);
  col += vec3(0.006, 0.030, 0.045) * smoothstep(0.0, 70.0, uHeal) * exp(-max(el, 0.0) * 7.0) * (1.0 - smoothstep(13.9, 15.3, uU));
  // two ranks of towers on the horizon
  for (int i = 0; i < 2; i++) {
    float rank = float(i);
    float wide = 34.0 + rank * 31.0;
    float at = az * wide + rank * 7.3;
    float h = hash(vec2(floor(at), rank + 2.0));
    float top = -0.06 + rank * 0.012 + h * h * (0.10 - rank * 0.045);
    float inside = step(el, top) * step(0.07, fract(at)) * step(fract(at), 0.93);
    vec2 cell = vec2(floor(at * 7.0), floor(el * 190.0));
    float lit = step(0.87, hash(cell + rank * 31.0));
    vec2 in_ = fract(vec2(at * 7.0, el * 190.0));
    float dot_ = smoothstep(0.5, 0.15, length(in_ - 0.5));
    vec3 body = NIGHT * (0.75 - rank * 0.2) + vec3(0.004, 0.002, 0.002);
    body += mix(SODIUM, vec3(0.4, 0.6, 1.0), step(0.75, hash(cell.yx))) * lit * dot_ * (0.10 - rank * 0.035);
    col = mix(col, body, inside);
  }
  gl_FragColor = vec4(col, uPresence);
}`;

// ---------- requests ----------
const CAR_VERT = /* glsl */`
precision highp float;
attribute vec4 aAt, aState;
uniform float uMirror;
varying vec3 vN, vLocal, vPos;
varying float vWait, vKind;
void main() {
  vec2 dir = aAt.zw;
  float k = aState.z;
  vKind = k;
  // saloon, van, small one, low long one
  vec3 s = (k < 0.5 ? vec3(0.48, 0.36, 0.86) : k < 1.5 ? vec3(0.56, 0.6, 0.98) : k < 2.5 ? vec3(0.4, 0.3, 0.58) : vec3(0.46, 0.24, 1.0)) * aState.y;
  vec3 p = position * s;
  vec3 n = normal;
  mat2 turn = mat2(dir.y, -dir.x, dir.x, dir.y);
  p.xz = turn * p.xz;
  n.xz = turn * n.xz;
  p += vec3(aAt.x, ${f(GROUND)} + 0.04 + s.y * 0.5, aAt.y);
  if (uMirror > 0.5) p.y = 2.0 * ${f(GROUND)} - p.y;
  vPos = p; vN = n; vLocal = position; vWait = aState.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const STATE = /* glsl */`
vec3 stateColor(float wait) {
  vec3 flow = vec3(0.16, 0.74, 1.0), slow = vec3(1.0, 0.46, 0.06), stop = vec3(1.0, 0.035, 0.02);
  return wait < 0.5 ? mix(flow, slow, wait * 2.0) : mix(slow, stop, wait * 2.0 - 1.0);
}`;
const CAR_FRAG = /* glsl */`
precision highp float;
${COMMON}
${STATE}
uniform vec3 uCam;
uniform float uMirror, uHush;
varying vec3 vN, vLocal, vPos;
varying float vWait, vKind;
void main() {
  vec3 c = stateColor(vWait);
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  vec3 col = c * (0.05 + 0.18 * diff);
  // lit from within: a window along its back, its nose and its tail
  float top = step(0.45, vLocal.y) * (1.0 - smoothstep(0.22, 0.32, abs(vLocal.x))) * (1.0 - smoothstep(0.28, 0.42, abs(vLocal.z)));
  if (vKind > 0.5 && vKind < 1.5) top *= 0.35 + 0.65 * step(0.12, vLocal.z); // a van: glass only at the front
  if (vKind > 2.5) top *= step(0.1, abs(vLocal.x)); // two strips
  float nose = step(0.49, vLocal.z), tail = step(vLocal.z, -0.49);
  col += mix(c, vec3(1.0), 0.35) * top * 1.15 + mix(c, vec3(1.0), 0.5) * nose * 1.3 + c * tail * (0.6 + vWait * 0.8);
  col = haze(col, vPos, uCam);
  if (uMirror > 0.5) col *= 0.5;
  col *= 1.0 - uHush * 0.7;
  gl_FragColor = vec4(col, 1.0);
}`;
const POOL_VERT = /* glsl */`
precision highp float;
attribute vec4 aAt, aState;
varying vec2 vQ;
varying float vWait, vK;
void main() {
  vec2 dir = aAt.zw;
  vec2 q = position.xy;
  vec2 across = vec2(dir.y, -dir.x);
  vec2 xz = aAt.xy + (across * q.x * 1.2 + dir * q.y * 2.3) * aState.y;
  vQ = q * 2.0; vWait = aState.x; vK = aState.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, ${f(GROUND)} + 0.03, xz.y, 1.0);
}`;
const POOL_FRAG = /* glsl */`
precision highp float;
${STATE}
varying vec2 vQ;
varying float vWait, vK;
void main() {
  float d = dot(vQ, vQ);
  gl_FragColor = vec4(stateColor(vWait) * exp(-d * 3.5) * (1.0 - smoothstep(0.7, 1.0, d)) * 0.11 * vK, 1.0);
}`;

// ---------- dust ----------
const PUFF_VERT = /* glsl */`
precision highp float;
attribute vec4 aFrom, aGo;
uniform float uSince, uCalm;
varying vec2 vQ;
varying float vA, vSeed, vY;
void main() {
  float t = max(uSince - aFrom.w, 0.0);
  float out_ = (1.0 - exp(-t * 3.4));
  vec3 c = aFrom.xyz + aGo.xyz * out_ + vec3(0.0, t * 0.22, 0.0);
  float size = (0.7 + aGo.w * (0.25 + 0.75 * out_)) * step(0.001, t);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * size * 2.0;
  vQ = position.xy * 2.0;
  vA = smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(1.2, 4.0, t)) * (1.0 - uCalm * 0.5);
  vSeed = fract(aGo.w * 13.7 + aFrom.x);
  vY = c.y + position.y * size * 2.0;
  gl_Position = projectionMatrix * mv;
}`;
const PUFF_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec2 vQ;
varying float vA, vSeed, vY;
void main() {
  float r = length(vQ);
  float n = noise(vQ * 2.1 + vSeed * 40.0) * 0.6 + noise(vQ * 5.3 + vSeed * 11.0) * 0.4;
  float a = (1.0 - smoothstep(0.35, 1.0, r + (n - 0.5) * 0.7)) * vA * smoothstep(GROUND - 0.2, GROUND + 0.9, vY);
  vec3 col = mix(vec3(0.05, 0.045, 0.06), vec3(0.36, 0.24, 0.18), n * exp(-max(vY - GROUND, 0.0) / 3.2));
  col += RED * 0.014 * (1.0 - n);
  gl_FragColor = vec4(col, a * 0.78);
}`;

// ---------- rubble, crowns and rings ----------
const GLOW_VERT = 'varying vec3 vC; void main(){ vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }';
const GLOW_FRAG = 'precision highp float; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';
const ROCK_VERT = /* glsl */`
varying vec3 vN, vPos;
void main() {
  mat4 m = instanceMatrix;
  vN = normalize(mat3(m) * normal);
  vec4 p = m * vec4(position, 1.0);
  vPos = p.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const ROCK_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform vec3 uCam;
varying vec3 vN, vPos;
void main() {
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  vec3 col = vec3(0.04, 0.05, 0.085) * (0.3 + 1.8 * diff) + RED * 0.12 * max(-n.y, 0.0) + SODIUM * 0.07 * max(n.x, 0.0);
  gl_FragColor = vec4(haze(col, vPos, uCam), 1.0);
}`;

// ---------- who calls whom ----------
const STRIPS = 16; // pieces to a link
const LINK_VERT = /* glsl */`
precision highp float;
attribute vec4 aA, aB;
attribute float aRoot;
uniform float uU, uLand, uSwitch, uHush;
uniform vec3 uRoot, uTarget;
varying vec3 vC;
void main() {
  vec3 a = aRoot > 0.5 ? mix(uRoot, uTarget, uSwitch) : aA.xyz;
  vec3 b = aB.xyz;
  float hop = aA.w;
  vec3 mid = (a + b) * 0.5 + vec3(0.0, 1.1 + distance(a, b) * 0.12, 0.0);
  float t0 = aB.w / ${f(STRIPS)}, t1 = (aB.w + 1.0) / ${f(STRIPS)}, t = (t0 + t1) * 0.5;
  vec3 p0 = mix(mix(a, mid, t0), mix(mid, b, t0), t0);
  vec3 p1 = mix(mix(a, mid, t1), mix(mid, b, t1), t1);
  vec3 along = normalize(p1 - p0);
  vec3 side = normalize(cross(along, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, along);
  // drawn outwards from the service, level by level
  float drawn = step(t, (uU - 3.5 - (hop - 1.0) * 0.22) / 0.35);
  // the alarm: a head running down the link, red behind it
  float q = (uU - ${f(ALERT)} - (hop - 1.0) * ${f(HOP)}) / ${f(TRAVEL)};
  float bad = step(t, q);
  float head = exp(-pow((t - q) * 7.0, 2.0)) * step(0.0, q) * step(q, 1.15);
  // and the same way back once something answers
  float h = (uU - uLand - 0.25 - (hop - 1.0) * 0.22) / 0.3;
  float good = step(t, h);
  float front = exp(-pow((t - h) * 6.0, 2.0)) * step(0.0, h) * step(h, 1.15);
  vec3 col = mix(vec3(0.05, 0.34, 0.6) * 0.3, vec3(1.0, 0.05, 0.025) * 0.5, bad);
  col = mix(col, vec3(0.12, 0.85, 0.62) * 0.5, good);
  col += vec3(1.0, 0.35, 0.2) * head * 1.2 * (1.0 - good) + vec3(0.6, 1.0, 0.9) * front * 0.45;
  float width = (0.06 + 0.07 * max(bad, good) + 0.17 * max(head, front)) * drawn;
  float fade = (1.0 - smoothstep(13.9, 14.5, uU)) * (1.0 - uHush * 0.78) * (1.0 - 0.55 * smoothstep(uLand + 1.4, uLand + 2.8, uU));
  vC = col * fade;
  vec3 p = mix(p0, p1, position.z + 0.5) + side * position.x * width + up * position.y * width;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const HALO_VERT = /* glsl */`
uniform vec3 uCube;
varying vec2 vQ;
void main() {
  vQ = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(uCube, 1.0);
  mv.xy += position.xy * 5.0;
  gl_Position = projectionMatrix * mv;
}`;
const HALO_FRAG = /* glsl */`
precision highp float;
uniform float uHalo;
varying vec2 vQ;
void main() {
  float d = dot(vQ, vQ);
  gl_FragColor = vec4(vec3(0.08, 0.6, 0.95) * uHalo * exp(-d * 7.0) * (1.0 - smoothstep(0.6, 1.0, d)), 1.0);
}`;

// lanes: for each packet of the next world, which of its five lanes it runs in; next: where
// that world is, seen from this one.
export function createArt(THREE, { blocks, list, portrait, lanes, depth, next }) {
  const towers = trio(portrait);
  const geos = [], mats = [], objects = [];
  const keep = (g) => { geos.push(g); return g; };
  const material = (params) => { const m = new THREE.ShaderMaterial(params); mats.push(m); return m; };
  const add = (mesh, order = 0) => { mesh.frustumCulled = false; mesh.renderOrder = order; objects.push(mesh); return mesh; };
  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const quad = keep(new THREE.PlaneGeometry(1, 1));
  const instanced = (base, count) => {
    const g = keep(new THREE.InstancedBufferGeometry());
    g.index = base.index;
    for (const name of ['position', 'normal']) g.setAttribute(name, base.getAttribute(name));
    g.instanceCount = count;
    return g;
  };
  const attr = (g, name, count, width, dynamic) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(count * width), width);
    if (dynamic) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };

  const U = {
    uU: { value: 0 }, uClock: { value: 0 }, uAlarm: { value: -1 }, uHeal: { value: -1 }, uLand: { value: 1000 },
    uRebuild: { value: -1 }, uWakeAll: { value: 2 }, uCalm: { value: 0 }, uPresence: { value: 1 }, uDown: { value: 0 },
    uSince: { value: -1 }, uNext: { value: new THREE.Vector3(...next) }, uCam: { value: new THREE.Vector3() }, uCube: { value: new THREE.Vector3() },
    uTargets: { value: new THREE.Vector2() },
    uClusters: { value: Array.from({ length: CLUSTERS }, () => new THREE.Vector4()) }, uSpread: { value: portrait ? 1.5 : 2.9 },
    uHush: { value: 0 }, uFrom: { value: 0 }, uSwitch: { value: 0 }, uRoot: { value: new THREE.Vector3() }, uTarget: { value: new THREE.Vector3() }, uHalo: { value: 0 },
  };

  const links = dependencies(list);
  const hops = new Map(links.map((l) => [l.to, l.hop]));

  // ---------- every block of the city, the three replicas included ----------
  const floors = towers.flatMap((t) => Array.from({ length: t.floors }, (_, i) => ({
    x: t.x, y: GROUND + (i + 0.5) * FLOOR, z: t.z, w: t.w, h: FLOOR - 0.04, d: t.d, kind: 1 + t.id, floor: i, seed: 0.31 + t.id * 0.002,
  })));
  const total = blocks.length + floors.length;
  const cityGeo = instanced(box, total);
  const aPos = attr(cityGeo, 'aPos', total, 4), aSize = attr(cityGeo, 'aSize', total, 4);
  const aInfo = attr(cityGeo, 'aInfo', total, 4), aGo = attr(cityGeo, 'aGo', total, 4);
  const r = rng(8088);
  // what leaves first is what stands nearest the way on; each goes to one packet of the next world
  const all = [...floors, ...blocks];
  const order = all.map((b, i) => [Math.hypot(b.x - 4, (b.z + 12) * 0.8) + (GROUND + 30 - b.y) * 0.35, i]).sort((a, b) => a[0] - b[0]);
  const aLane = attr(cityGeo, 'aInfoLane', total, 2);
  // what is well to either side of the way on stays standing while the rest leaves past it
  const stays = (b) => b.kind < 0.5 && b.z < 6 && Math.abs(b.x - 13 * Math.min(1, Math.max(0, (-b.z - 10) / 60))) > 11;
  const movers = order.map(([, i]) => i).filter((i) => !stays(all[i]));
  // the movers are dealt among the lanes by how many packets each has; along a lane the file
  // is cut into one run for each of them, the nearest run for the packet that will be nearest
  const mine = [0, 1, 2, 3, 4].map((n) => Array.from({ length: CLUSTERS }, (_, c) => c).filter((c) => lanes[c] === n - 2).sort((a, b) => depth[b] - depth[a]));
  const queue = [[], [], [], [], []];
  movers.forEach((i, n) => queue[lanes[(n * 37) % CLUSTERS] + 2].push([i, n]));
  queue.forEach((list_, l) => {
    const per = list_.length / Math.max(1, mine[l].length);
    list_.forEach(([i, n], place) => {
      const run = Math.min(mine[l].length - 1, Math.floor(place / per));
      aLane.array.set([l - 2, (run + 0.5) * per / 4], i * 2);
      aGo.array.set([14.2 + (n / movers.length) * 0.6, mine[l][run], Math.floor(place - run * per), place], i * 4);
    });
  });
  all.forEach((b, i) => {
    const plot = b.kind >= 2 ? null : list[b.b];
    const near = Math.hypot(b.x, b.z - TRIO_Z);
    aPos.array.set([b.x, b.y, b.z, b.kind], i * 4);
    // woken from the replicas outwards
    aSize.array.set([b.w, b.h, b.d, 1.18 + Math.min(1, near / 95) * 0.34], i * 4);
    aInfo.array.set([plot ? plot.seed : b.seed, stays(b) ? 1 : 0, plot ? hops.get(b.b) ?? 0 : 0, b.floor ?? 0], i * 4);
  });
  const cityUniforms = (mirror) => ({ ...U, uMirror: { value: mirror } });
  const city = add(new THREE.Mesh(cityGeo, material({ vertexShader: CITY_VERT, fragmentShader: CITY_FRAG, uniforms: cityUniforms(0) })));
  const cityBelow = add(new THREE.Mesh(cityGeo, material({ vertexShader: CITY_VERT, fragmentShader: CITY_FRAG, uniforms: cityUniforms(1), side: THREE.DoubleSide })));

  const sky = add(new THREE.Mesh(keep(new THREE.SphereGeometry(900, 48, 24)), material({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: U,
    side: THREE.BackSide, transparent: true, depthWrite: false })), -6);
  const ground = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(400, 400)), material({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: U,
    transparent: true, depthWrite: false, side: THREE.DoubleSide })), -4);

  // ---------- requests ----------
  const CARS = 420;
  const carGeo = instanced(box, CARS);
  const carAt = attr(carGeo, 'aAt', CARS, 4, true), carState = attr(carGeo, 'aState', CARS, 4, true);
  const carU = (mirror) => ({ uCam: U.uCam, uHush: U.uHush, uMirror: { value: mirror } });
  const cars = add(new THREE.Mesh(carGeo, material({ vertexShader: CAR_VERT, fragmentShader: CAR_FRAG, uniforms: carU(0) })));
  const carsBelow = add(new THREE.Mesh(carGeo, material({ vertexShader: CAR_VERT, fragmentShader: CAR_FRAG, uniforms: carU(1), side: THREE.DoubleSide })));
  const poolGeo = instanced(quad, CARS);
  poolGeo.setAttribute('aAt', carAt);
  poolGeo.setAttribute('aState', carState);
  const pools = add(new THREE.Mesh(poolGeo, material({ vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, uniforms: {}, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), -2);

  // ---------- dust of the fall, and of the landing ----------
  const PUFFS = 150;
  const puffGeo = instanced(quad, PUFFS);
  const pFrom = attr(puffGeo, 'aFrom', PUFFS, 4), pGo = attr(puffGeo, 'aGo', PUFFS, 4);
  for (let i = 0; i < PUFFS; i++) {
    const a = r() * Math.PI * 2, far = r();
    // out along the ground, and a column where it stood
    const column = i < 46;
    pFrom.array.set([Math.cos(a) * towers[0].w * 0.45, GROUND + 0.6 + (column ? r() * 4.5 : r() * 0.8), TRIO_Z + Math.sin(a) * towers[0].d * 0.45,
      column ? r() * 0.7 : 0.5 + r() * 0.35], i * 4);
    pGo.array.set(column ? [Math.cos(a) * far * 1.2, r() * 2.2, Math.sin(a) * far, 0.9 + r() * 0.9]
      : [Math.cos(a) * (2.5 + far * (portrait ? 3.6 : 6.5)), r() * 0.9, Math.sin(a) * (2.5 + far * 5), 0.8 + r() * 1.3], i * 4);
  }
  const puffs = add(new THREE.Mesh(puffGeo, material({ vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, uniforms: U,
    transparent: true, depthWrite: false })), 2);

  // ---------- rubble ----------
  const ROCKS = 120;
  const rockMat = material({ vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG, uniforms: U });
  const rocks = add(new THREE.InstancedMesh(box, rockMat, ROCKS));
  const throws = Array.from({ length: ROCKS }, () => {
    const a = r() * Math.PI * 2, y = r();
    return { a, from: [Math.cos(a) * towers[0].w * 0.5, GROUND + 0.4 + y * 5, TRIO_Z + Math.sin(a) * towers[0].d * 0.5],
      v: [Math.cos(a) * (2 + r() * 6), 2 + r() * 6, Math.sin(a) * (2 + r() * 5)], delay: 0.34 + y * 0.12 + r() * 0.08,
      size: [0.14 + r() * 0.34, 0.07 + r() * 0.16, 0.12 + r() * 0.3], spin: [r() * 9 - 4.5, r() * 9 - 4.5, r() * 7] };
  });

  // ---------- the crown of each replica: ready, or not ----------
  const crownMat = material({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG });
  const crowns = add(new THREE.InstancedMesh(box, crownMat, 24));
  // calls into the dead address, and the touch down
  const ringMat = material({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const rings = add(new THREE.InstancedMesh(box, ringMat, 32), 3);

  // ---------- the links: what calls the replica, and what calls that ----------
  const strips = instanced(box, links.length * STRIPS);
  const la = attr(strips, 'aA', links.length * STRIPS, 4), lb = attr(strips, 'aB', links.length * STRIPS, 4), lr = attr(strips, 'aRoot', links.length * STRIPS, 1);
  const roof = (i) => [list[i].x, GROUND + list[i].floors * FLOOR + 0.15, list[i].z];
  links.forEach((l, n) => {
    const a = l.from < 0 ? [0, 0, TRIO_Z] : roof(l.from);
    for (let k = 0; k < STRIPS; k++) {
      const i = n * STRIPS + k;
      la.array.set([...a, l.hop], i * 4);
      lb.array.set([...roof(l.to), k], i * 4);
      lr.array[i] = l.from < 0 ? 1 : 0;
    }
  });
  const web = add(new THREE.Mesh(strips, material({ vertexShader: LINK_VERT, fragmentShader: GLOW_FRAG, uniforms: U, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false })), 3);
  const halo = add(new THREE.Mesh(quad, material({ vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, uniforms: U, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })), 5);
  // where it has just been, as it crosses
  const TAIL = 30;
  const tail = add(new THREE.InstancedMesh(box, material({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false }), TAIL), 4);

  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  // (the colours must exist before the shader is first compiled)
  for (const mesh of [crowns, rings, tail]) for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, colour.setRGB(0, 0, 0));
  const put = (mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  const tint = (mesh, i, c, k) => mesh.setColorAt(i, colour.setRGB(c[0] * k, c[1] * k, c[2] * k));
  const done = (mesh) => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  // a square frame of four bars, used for crowns and rings
  const frame = (mesh, at, x, y, z, w, d, thick, high, c, k) => {
    [[0, -d / 2, w + thick, thick], [0, d / 2, w + thick, thick], [-w / 2, 0, thick, d - thick], [w / 2, 0, thick, d - thick]].forEach(([dx, dz, sx, sz], n) => {
      put(mesh, at + n, x + dx, y, z + dz, sx, high, sz);
      tint(mesh, at + n, c, k);
    });
  };

  return {
    objects,
    uniforms: U,
    towers,
    city, cityBelow, sky, ground, cars, carsBelow, pools, puffs, rocks, crowns, rings, web, halo, tail,
    setTraffic(cars_) {
      const n = Math.min(cars_.length, CARS);
      for (let i = 0; i < n; i++) {
        const c = cars_[i];
        carAt.array.set([c.x, c.z, c.dx, c.dz], i * 4);
        carState.array.set([c.wait, c.scale, c.kind, 0], i * 4);
      }
      carGeo.instanceCount = poolGeo.instanceCount = n;
      carAt.needsUpdate = carState.needsUpdate = true;
    },
    // tops: for each replica, [colour, strength, height]
    setCrowns(tops) {
      towers.forEach((t, i) => {
        const [c, k, y] = tops[i];
        frame(crowns, i * 8, t.x, y + 0.06, t.z, t.w + 0.08, t.d + 0.08, 0.09, 0.09, c, k);
        frame(crowns, i * 8 + 4, t.x, y + 0.03, t.z, t.w * 0.55, t.d * 0.55, 0.06, 0.04, c, k * 0.5);
      });
      done(crowns);
    },
    // list of { at: [x,y,z], size, k, colour } square rings
    setRings(next) {
      for (let i = 0; i < 8; i++) {
        const q = next[i];
        if (q) frame(rings, i * 4, q.at[0], q.at[1], q.at[2], q.size, q.size, q.thick, q.thick * 0.6, q.colour, q.k);
        else for (let n = 0; n < 4; n++) put(rings, i * 4 + n, 0, -99, 0, 0, 0, 0);
      }
      done(rings);
    },
    // points: where it was, newest first; k: how bright
    setTail(points, k) {
      for (let i = 0; i < TAIL; i++) {
        const a = points[i], b = points[i + 1];
        const len = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
        if (len < 0.01) { put(tail, i, 0, -99, 0, 0, 0, 0); tint(tail, i, [0, 0, 0], 0); continue; }
        const fade = (1 - i / TAIL) ** 1.6;
        dummy.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        dummy.lookAt(a[0], a[1], a[2]);
        dummy.scale.set(0.75 * fade + 0.05, 0.75 * fade + 0.05, len * 1.05);
        dummy.updateMatrix();
        tail.setMatrixAt(i, dummy.matrix);
        tint(tail, i, [0.08, 0.62, 1.0], fade * 0.85 * k);
      }
      done(tail);
    },
    setRocks(since) {
      throws.forEach((q, i) => {
        const t = Math.max(0, since - q.delay);
        const fallTime = (q.v[1] + Math.sqrt(q.v[1] * q.v[1] + 18 * Math.max(0, q.from[1] - GROUND - 0.08))) / 9;
        const a = Math.min(t, fallTime);
        const on = since > q.delay ? 1 : 0;
        put(rocks, i, q.from[0] + q.v[0] * a, Math.max(GROUND + 0.08, q.from[1] + q.v[1] * a - 4.5 * a * a), q.from[2] + q.v[2] * a,
          q.size[0] * on, q.size[1] * on, q.size[2] * on, q.spin[0] * a, q.spin[2] * a, q.spin[1] * a * (a < fallTime ? 1 : 0));
      });
      done(rocks);
    },
    dispose() {
      for (const o of objects) o.isInstancedMesh && o.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
