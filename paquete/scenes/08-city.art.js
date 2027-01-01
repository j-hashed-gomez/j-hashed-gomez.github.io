// What the city is drawn with: its buildings (which later come apart into packets), the wet
// ground that mirrors them, the night sky, the requests in the streets and the dust of a
// building that goes down. Everything is set from uniforms and attributes each frame.
import { rng } from '../core/math.js';
import { GROUND, FLOOR, FAIL, STUMP, PITCH, TRIO_Z, HEAL_SPEED, trio } from './08-city.layout.js';

const f = (n) => n.toFixed(4);
export const CLUSTERS = 80; // the packets of the next world the city turns into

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
attribute float aInfoLane;
uniform float uU, uRebuild, uWakeAll, uMirror, uCalm;
uniform vec4 uClusters[${CLUSTERS}]; // where each is now, and how large (the lanes fade it at their ends)
uniform vec3 uNext;
uniform vec3 uCube, uCam;
varying vec3 vPos, vN, vLocal, vBox;
varying vec2 vUv;
varying vec4 vInfo;
varying float vPacket, vKind, vLane, vFloor, vHalf;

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
    float t = max(uU - ${f(FAIL + 0.45)}, 0.0);
    float rest = GROUND + 0.09 + floorAt * ${f(STUMP / 12)};
    float drop = 7.5 * t * t;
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

  // ---- leaving: the block shrinks to a solid packet and takes its place in a formation ----
  float d = clamp((uU - aGo.x) / 1.6, 0.0, 1.0);
  float k = d * d * d * (d * (d * 6.0 - 15.0) + 10.0);
  vPacket = 0.0;
  vLane = 0.0;
  if (d > 0.0) {
    int cluster = int(aGo.y + 0.5);
    vec3 cell = vec3(mod(aGo.z, 3.0), mod(floor(aGo.z / 3.0), 3.0), floor(aGo.z / 9.0)) - 1.0;
    float tight = smoothstep(uCalm > 0.5 ? 0.0 : 17.6, 19.0, uU);
    float pitch = mix(0.4, 0.118, tight);
    vec4 home = uClusters[cluster];
    float gather = smoothstep(17.5, 18.9, uU);
    // its place in the file: two abreast and two deep, marching down the lane
    float place = floor(aGo.w / 4.0);
    float zf = 15.0 - place * 0.56 - max(uU - 16.0, 0.0) * 2.4;
    vec3 file = uNext + vec3(aInfoLane * (1.3 + max(0.0, -zf) * 0.2), -2.3, zf)
      + vec3((mod(aGo.w, 2.0) - 0.5) * 0.52, (mod(floor(aGo.w / 2.0), 2.0) - 0.5) * 0.52, 0.0);
    float fade = mix(1.0, mix(smoothstep(-44.0, -34.0, zf), home.w, gather), smoothstep(0.5, 1.0, d));
    vec3 goal = mix(file, home.xyz + cell * pitch, gather);
    // up and across into its lane first, then along the lane in file: never a cloud
    float into = smoothstep(0.0, 0.5, d);
    float ahead = smoothstep(0.2, 1.0, d);
    float s = smoothstep(0.0, 0.5, d);
    vec3 body = mix(local * size, local * 0.46, s);
    vec3 way = vec3(mix(c.x, goal.x, into),
      mix(c.y, goal.y, into) + sin(3.14159265 * into) * (1.5 + 0.3 * aInfoLane),
      mix(c.z, goal.z, ahead));
    p = way + mix(body, local * mix(0.46, 0.12, tight) * fade, smoothstep(0.75, 1.0, d));
    n = normalize(mix(n, normal, s));
    vPacket = smoothstep(0.08, 0.45, d);
    vLane = aInfoLane + 2.0;
    // nothing through the packet, nothing in the lens
    vec3 away = p - uCube;
    float l = length(away);
    float room = 2.4 * smoothstep(0.0, 0.5, d) * (1.0 - tight);
    if (l < room) p += away / max(l, 0.001) * (room - l);
    p = mix(way, p, smoothstep(1.5, 6.0, distance(way, uCam)) * (1.0 - tight) + tight);
  }
  // cubes that have become one of the next packets give way to it
  if (uU > 19.06) p = uClusters[int(aGo.y + 0.5)].xyz;

  vBox = size;
  vLocal = position;
  vN = n;
  vKind = kind;
  vInfo = aInfo;
  vFloor = floorAt;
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
uniform float uU, uClock, uAlarm, uHeal, uMirror, uLand, uRebuild;
uniform vec3 uCam, uCube;
uniform vec2 uTargets;
varying vec3 vPos, vN, vLocal, vBox;
varying vec2 vUv;
varying vec4 vInfo;
varying float vPacket, vKind, vLane, vFloor, vHalf;

void main() {
  vec3 n = normalize(vN);
  vec3 to = uCam - vec3(vPos.x, uMirror > 0.5 ? 2.0 * GROUND - vPos.y : vPos.y, vPos.z);
  vec3 V = normalize(to);
  float seed = vInfo.x;
  // (derivatives are all taken here, outside any branch)
  vec2 grid = vec2(vUv.x / 0.5 + 0.5, vUv.y / ${f(FLOOR)});
  vec2 fw = fwidth(grid) * (uMirror > 0.5 ? vec2(1.6, 5.0) : vec2(1.0));
  vec3 d3 = (0.5 - abs(vLocal)) * vBox;
  float arris = d3.x + d3.y + d3.z - min(d3.x, min(d3.y, d3.z)) - max(d3.x, max(d3.y, d3.z));
  float af = max(0.012, fwidth(arris) * 1.2);

  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 R = reflect(-V, n);
  vec3 sky = mix(vec3(0.030, 0.045, 0.095), vec3(0.004, 0.010, 0.030), smoothstep(0.0, 0.6, R.y));
  float tower = step(1.5, vKind);

  // how things stand here: 0 serving, 1 waiting on the fallen one
  float dep = vInfo.z, dist = vInfo.y;
  float healed = smoothstep(dist - 10.0, dist + 80.0, uHeal);
  float reached = smoothstep(dist - 2.0, dist + 3.0, uAlarm) * (1.0 - healed);
  float hit = dep * reached;
  float slowed = (1.0 - dep) * reached;
  float pulse = 0.0; // only the replica that answers flashes up its floors
  // for a moment after the all clear every window is up, then it settles
  float since = (uHeal - dist) / ${f(HEAL_SPEED)};
  float alive = step(0.0, uHeal) * smoothstep(-0.2, 1.8, since);
  // the replicas themselves
  float dead = 0.0, born = 1.0;
  if (tower > 0.5) {
    hit = 0.0; pulse = 0.0; slowed = 0.0; alive = 0.0;
    if (vKind < 2.5) {
      born = clamp((uRebuild - vFloor * 0.11) / 0.3, 0.0, 1.0);
      dead = smoothstep(0.0, 0.14, uU - ${f(FAIL)} - (11.0 - vFloor) * 0.028) * (1.0 - step(0.001, born));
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
    col += vec3(0.022, 0.035, 0.070) * rim;
    col += RED * rim * hit * 0.16;
    col += vec3(0.3, 0.75, 1.0) * rim * pulse * 0.2;
  } else {
    vec2 cell = floor(grid);
    vec2 in_ = fract(grid);
    float far = smoothstep(0.15, 0.52, max(fw.x, fw.y));
    vec2 soft = max(fw, vec2(0.03));
    float margin = smoothstep(0.16, 0.16 + fw.x * 0.5, vHalf - abs(vUv.x));
    float win = smoothstep(0.1 - soft.x, 0.1 + soft.x, in_.x) * (1.0 - smoothstep(0.9 - soft.x, 0.9 + soft.x, in_.x))
      * smoothstep(0.2 - soft.y, 0.2 + soft.y, in_.y) * (1.0 - smoothstep(0.78 - soft.y, 0.78 + soft.y, in_.y));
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
    float power = (1.0 - hit * 0.95) * (1.0 - slowed * 0.6) * (1.0 - dead);
    // and more of them are at work than before
    lit = max(lit, alive * step(run, 0.66) * 0.55);
    // as the city empties into packets its lights go down
    power *= 1.0 - 0.85 * smoothstep(13.9, 15.3, uU);
    col += light * lit * win * power * (1.0 + alive * 0.1);
    col += RED * emergency * win * hit * 0.8;
    col += vec3(0.3, 0.75, 1.0) * win * pulse * 0.05;
    col += RED * win * dead * step(0.55, one) * (vKind < 2.5 ? 0.5 : 0.0);
    // the fallen one keeps a red edge, so that its fall can be followed
    if (tower > 0.5) col += RED * dead * (1.0 - smoothstep(0.03, 0.09, in_.y)) * 0.35 * margin;
    // the street below lights the first floors
    float low = exp(-max(vUv.y, 0.0) / 1.5);
    col += SODIUM * low * (0.045 - 0.03 * win) * (1.0 - hit * 0.6);
    col += mix(vec3(0.0), RED * 0.05, hit) * low;
  }
  // corners of the block against the night
  float line = 1.0 - smoothstep(0.0, af, arris);
  col += vec3(0.016, 0.028, 0.062) * line * (0.35 + diff) * (1.0 - dead * 0.6);
  col += vec3(0.25, 0.6, 1.0) * line * pulse * 0.08;
  // the packet lights what it passes
  vec3 toCube = uCube - vPos;
  float near = 1.0 / (1.0 + dot(toCube, toCube) * 0.09);
  col += vec3(0.05, 0.55, 0.85) * near * (0.022 + 0.05 * max(dot(n, normalize(toCube)), 0.0)) * (1.0 - uMirror);

  // on its way: solid, dark-bodied, its own edges lit
  if (vPacket > 0.0) {
    vec3 tint = mod(floor(vLane + 0.5), 2.0) > 0.5 ? vec3(0.25, 0.15, 1.0) : vec3(0.03, 0.85, 0.58);
    vec3 solid = tint * (0.04 + 0.13 * diff + 0.08 * fres) + vec3(0.004, 0.007, 0.012);
    solid += tint * line * 0.3;
    solid *= mix(0.45, 0.8, smoothstep(16.2, 18.0, uU));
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
uniform float uU, uAlarm, uHeal, uPresence, uDown;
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
  col += SODIUM * (pool * 0.034 * (0.5 + wet) + bulb * 0.7) * (1.0 - plaza) * city * working * (1.0 - smoothstep(14.6, 16.4, uU));

  // the alarm runs out through the streets, and later the all clear
  float far = abs(p.x) + abs(p.y - TRIO_Z);
  float front = exp(-pow((far - uAlarm) / 1.7, 2.0)) * step(0.01, uAlarm) * (1.0 - smoothstep(60.0, 100.0, uAlarm));
  float held = (1.0 - smoothstep(uAlarm - 6.0, uAlarm, far)) * step(0.01, uAlarm) * (1.0 - smoothstep(far - 3.0, far + 1.0, uHeal));
  float street = max(road, plaza * 0.35);
  col += RED * street * (front * 0.20 + held * 0.022 * exp(-far / 55.0));
  float clear_ = exp(-pow((far - uHeal) / 2.4, 2.0)) * step(0.01, uHeal) * (1.0 - smoothstep(110.0, 150.0, uHeal));
  col += vec3(0.18, 0.72, 1.0) * clear_ * (street * 0.2 + 0.012);
  // where the building went down
  float pit = exp(-dot(p - vec2(0.0, TRIO_Z), p - vec2(0.0, TRIO_Z)) * 0.18);
  col += RED * pit * uDown * 0.07;
  // the packet's own light on the wet paving
  vec2 c = p - uCube.xz;
  col += vec3(0.04, 0.5, 0.8) * exp(-dot(c, c) * 0.22) * 0.05 * exp(-max(uCube.y - ${f(GROUND)}, 0.0) / 9.0);

  col = haze(col, vPos, uCam);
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
uniform float uPresence, uAlarm, uHeal;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), el = d.y;
  vec3 col = mix(vec3(0.0055, 0.0115, 0.034), vec3(0.0010, 0.0022, 0.0085), smoothstep(0.0, 0.45, el));
  // the glow a city throws on its own low cloud
  float cloud = noise(vec2(az * 3.0, el * 11.0)) * 0.6 + noise(vec2(az * 9.0, el * 27.0)) * 0.4;
  col += vec3(0.055, 0.030, 0.026) * exp(-max(el + 0.02, 0.0) * 13.0) * (0.55 + cloud);
  col += vec3(0.012, 0.016, 0.038) * smoothstep(0.45, 0.85, cloud) * exp(-max(el, 0.0) * 5.0);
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
varying float vWait;
void main() {
  vec2 dir = aAt.zw;
  vec3 s = vec3(0.48, 0.36, 0.86) * aState.y;
  vec3 p = position * s;
  vec3 n = normal;
  mat2 turn = mat2(dir.y, -dir.x, dir.x, dir.y);
  p.xz = turn * p.xz;
  n.xz = turn * n.xz;
  p += vec3(aAt.x, ${f(GROUND)} + 0.22, aAt.y);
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
uniform float uMirror;
varying vec3 vN, vLocal, vPos;
varying float vWait;
void main() {
  vec3 c = stateColor(vWait);
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  vec3 col = c * (0.05 + 0.18 * diff);
  // lit from within: a window along its back, its nose and its tail
  float top = step(0.45, vLocal.y) * (1.0 - smoothstep(0.22, 0.32, abs(vLocal.x))) * (1.0 - smoothstep(0.28, 0.42, abs(vLocal.z)));
  float nose = step(0.49, vLocal.z), tail = step(vLocal.z, -0.49);
  col += mix(c, vec3(1.0), 0.35) * top * 1.15 + mix(c, vec3(1.0), 0.5) * nose * 1.3 + c * tail * (0.6 + vWait * 0.8);
  col = haze(col, vPos, uCam);
  if (uMirror > 0.5) col *= 0.5;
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
  float out_ = (1.0 - exp(-t * 2.2));
  vec3 c = aFrom.xyz + aGo.xyz * out_ + vec3(0.0, t * 0.22, 0.0);
  float size = (0.7 + aGo.w * (0.25 + 0.75 * out_)) * step(0.001, t);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * size * 2.0;
  vQ = position.xy * 2.0;
  vA = smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(1.0, 3.6, t)) * (1.0 - uCalm * 0.5);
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
  vec3 col = mix(vec3(0.016, 0.015, 0.022), vec3(0.075, 0.058, 0.055), n * exp(-max(vY - GROUND, 0.0) / 2.5));
  col += RED * 0.014 * (1.0 - n);
  gl_FragColor = vec4(col, a * 0.62);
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
  vec3 col = vec3(0.012, 0.016, 0.028) * (0.3 + 1.8 * diff) + RED * 0.018 * max(-n.y, 0.0) + SODIUM * 0.012 * max(n.x, 0.0);
  gl_FragColor = vec4(haze(col, vPos, uCam), 1.0);
}`;

// lanes: for each packet of the next world, which of its five lanes it runs in; next: where
// that world is, seen from this one.
export function createArt(THREE, { blocks, list, portrait, lanes, next }) {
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
    uClusters: { value: Array.from({ length: CLUSTERS }, () => new THREE.Vector4()) },
  };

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
  const rank = new Array(total);
  order.forEach(([, i], n) => { rank[i] = n; });
  const aLane = attr(cityGeo, 'aInfoLane', total, 1);
  const filed = [0, 0, 0, 0, 0];
  // in the order they leave, each takes the next place in its file
  for (const [, i] of order) {
    const cluster = (rank[i] * 37) % CLUSTERS;
    const lane = lanes[cluster];
    aLane.array[i] = lane;
    aGo.array[i * 4 + 3] = filed[lane + 2]++;
  }
  all.forEach((b, i) => {
    const plot = b.kind >= 2 ? null : list[b.b];
    const near = Math.hypot(b.x, b.z - TRIO_Z);
    aPos.array.set([b.x, b.y, b.z, b.kind], i * 4);
    // woken from the replicas outwards
    aSize.array.set([b.w, b.h, b.d, 1.18 + Math.min(1, near / 95) * 0.34], i * 4);
    aInfo.array.set([plot ? plot.seed : b.seed, plot ? plot.alarm : 0, plot && plot.dep ? 1 : 0, b.floor ?? 0], i * 4);
    const k = rank[i] / total;
    const cluster = (rank[i] * 37) % CLUSTERS;
    aGo.array.set([14.35 + k * 1.15, cluster, Math.floor(rank[i] / CLUSTERS) % 27], i * 4);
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
  const carU = (mirror) => ({ uCam: U.uCam, uMirror: { value: mirror } });
  const cars = add(new THREE.Mesh(carGeo, material({ vertexShader: CAR_VERT, fragmentShader: CAR_FRAG, uniforms: carU(0) })));
  const carsBelow = add(new THREE.Mesh(carGeo, material({ vertexShader: CAR_VERT, fragmentShader: CAR_FRAG, uniforms: carU(1), side: THREE.DoubleSide })));
  const poolGeo = instanced(quad, CARS);
  poolGeo.setAttribute('aAt', carAt);
  poolGeo.setAttribute('aState', carState);
  const pools = add(new THREE.Mesh(poolGeo, material({ vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, uniforms: {}, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), -2);

  // ---------- dust of the fall, and of the landing ----------
  const PUFFS = 90;
  const puffGeo = instanced(quad, PUFFS);
  const pFrom = attr(puffGeo, 'aFrom', PUFFS, 4), pGo = attr(puffGeo, 'aGo', PUFFS, 4);
  for (let i = 0; i < PUFFS; i++) {
    const a = r() * Math.PI * 2, far = r();
    // out along the ground, and a column where it stood
    const column = i < 22;
    pFrom.array.set([Math.cos(a) * towers[0].w * 0.45, GROUND + 0.5 + (column ? r() * 3.5 : r() * 0.6), TRIO_Z + Math.sin(a) * towers[0].d * 0.45,
      column ? r() * 0.7 : 0.5 + r() * 0.35], i * 4);
    pGo.array.set(column ? [Math.cos(a) * far * 1.2, r() * 2.2, Math.sin(a) * far, 0.9 + r() * 0.9]
      : [Math.cos(a) * (2 + far * (portrait ? 3 : 4.6)), r() * 0.6, Math.sin(a) * (2 + far * 3.6), 0.6 + r() * 1.0], i * 4);
  }
  const puffs = add(new THREE.Mesh(puffGeo, material({ vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, uniforms: U,
    transparent: true, depthWrite: false })), 2);

  // ---------- rubble ----------
  const ROCKS = 70;
  const rockMat = material({ vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG, uniforms: U });
  const rocks = add(new THREE.InstancedMesh(box, rockMat, ROCKS));
  const throws = Array.from({ length: ROCKS }, () => {
    const a = r() * Math.PI * 2, y = r();
    return { a, from: [Math.cos(a) * towers[0].w * 0.5, GROUND + 0.4 + y * 5, TRIO_Z + Math.sin(a) * towers[0].d * 0.5],
      v: [Math.cos(a) * (1 + r() * 4), 1 + r() * 3.5, Math.sin(a) * (1 + r() * 3.5)], delay: 0.45 + y * 0.5 + r() * 0.15,
      size: [0.14 + r() * 0.34, 0.07 + r() * 0.16, 0.12 + r() * 0.3], spin: [r() * 9 - 4.5, r() * 9 - 4.5, r() * 7] };
  });

  // ---------- the crown of each replica: ready, or not ----------
  const crownMat = material({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG });
  const crowns = add(new THREE.InstancedMesh(box, crownMat, 24));
  // calls into the dead address, and the touch down
  const ringMat = material({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const rings = add(new THREE.InstancedMesh(box, ringMat, 24), 3);

  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  // (the colours must exist before the shader is first compiled)
  for (const mesh of [crowns, rings]) for (let i = 0; i < 24; i++) mesh.setColorAt(i, colour.setRGB(0, 0, 0));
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
    city, cityBelow, sky, ground, cars, carsBelow, pools, puffs, rocks, crowns, rings,
    setTraffic(cars_) {
      const n = Math.min(cars_.length, CARS);
      for (let i = 0; i < n; i++) {
        const c = cars_[i];
        carAt.array.set([c.x, c.z, c.dx, c.dz], i * 4);
        carState.array.set([c.wait, c.scale, 0, 0], i * 4);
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
      for (let i = 0; i < 6; i++) {
        const q = next[i];
        if (q) frame(rings, i * 4, q.at[0], q.at[1], q.at[2], q.size, q.size, q.thick, q.thick * 0.6, q.colour, q.k);
        else for (let n = 0; n < 4; n++) put(rings, i * 4 + n, 0, -99, 0, 0, 0, 0);
      }
      done(rings);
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
