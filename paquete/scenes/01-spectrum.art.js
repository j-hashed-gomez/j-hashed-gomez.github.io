// What stage 1 draws: the tunnel of fat pixels that is the tape signal, the machine's screen
// at the far end, the cassette's volume control and the glass of the tube in front of it all.
import { RED, CYAN, BLUE, YELLOW, CELLS, BLOCK_BYTES, TEXT_BYTES, WINDOW, HOLD, COMMAND, tapeMap } from './01-spectrum.tape.js';
import { pieces, DOOR, REEL_KIND, TILE, BANK } from './01-spectrum.cabinets.js';
import { print } from './01-spectrum.font.js';
import { rng, smooth, clamp, lerp } from '../core/math.js';

// The machine's colours: normal (D7) and bright (FF).
export const INK = {
  black: '#000000', blue: '#0000d7', red: '#d70000', magenta: '#d700d7', green: '#00d700', cyan: '#00d7d7', yellow: '#d7d700', white: '#d7d7d7',
  brightBlue: '#0000ff', brightRed: '#ff0000', brightMagenta: '#ff00ff', brightGreen: '#00ff00', brightCyan: '#00ffff', brightYellow: '#ffff00', brightWhite: '#ffffff',
};
const STRIPES = [INK.red, INK.cyan, INK.blue, INK.yellow];

// The light that the final pass's tone curve turns back into a given screen colour.
export function emit(hex) {
  return [1, 3, 5].map((i) => {
    const y = Math.min(0.9, Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));
    const a = 2.43 * y - 2.51, b = 0.59 * y - 0.03, c = 0.14 * y;
    return Math.max(0, (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a)) / 1.05;
  });
}
const UNTONE = /* glsl */`
vec3 untone(vec3 s) {
  vec3 y = min(pow(s, vec3(2.2)), vec3(0.9));
  vec3 a = 2.43 * y - 2.51, b = 0.59 * y - 0.03, c = 0.14 * y;
  return max((-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a), 0.0) / 1.05;
}`;

export const Z0 = 13; // the nearest ring, behind the camera
const ROOM_PIECES = 280;
export const SYNC_RING = 20;
export const SPEED = { data: 2, pilot: 5 }; // cells per second: about one change a second anywhere

export function tube(portrait) {
  const cell = 0.4;
  const hw = portrait ? 4.4 : 7.6, hh = portrait ? 7.6 : 5.0, corner = portrait ? 2.0 : 2.2;
  const a = hw - corner, b = hh - corner;
  const length = 4 * a + 4 * b + 2 * Math.PI * corner;
  const around = Math.floor(length / cell);
  // a ring is shallower than a pixel is wide: more of the tape fits on the walls
  return { cell, deep: 0.24, hw, hh, corner, a, b, length, around, rings: 184 };
}

// Point and inward normal at distance s along the rounded rectangle, starting at the middle
// of the floor and going round through the right wall. Mirrored in the vertex shader.
export function onTube(t, s) {
  const { a, b, corner: R, hw, hh } = t;
  const arc = (Math.PI / 2) * R;
  const bend = (cx, cy, from, d) => { const g = from + d / R; return [cx + Math.cos(g) * R, cy + Math.sin(g) * R, -Math.cos(g), -Math.sin(g)]; };
  if (s < a) return [s, -hh, 0, 1];
  s -= a;
  if (s < arc) return bend(a, -b, -Math.PI / 2, s);
  s -= arc;
  if (s < 2 * b) return [hw, -b + s, -1, 0];
  s -= 2 * b;
  if (s < arc) return bend(a, b, 0, s);
  s -= arc;
  if (s < 2 * a) return [a - s, hh, 0, -1];
  s -= 2 * a;
  if (s < arc) return bend(-a, b, Math.PI / 2, s);
  s -= arc;
  if (s < 2 * b) return [-hw, b - s, 1, 0];
  s -= 2 * b;
  if (s < arc) return bend(-a, -b, Math.PI, s);
  s -= arc;
  return [-a + s, -hh, 0, 1];
}

// The colour code of the cell in ring r, column c, once the tape has loaded and stopped.
export function loadedCode(map, t, r) {
  const i = r - SYNC_RING + Math.floor(HOLD * SPEED.data);
  if (i >= 0 && i < map.cells.length) return map.cells[i];
  return Math.floor(r / CELLS.pilot) % 2 ? CYAN : RED;
}

// The tube is not straight: it turns on itself and bends away as it goes. Mirrored in the shader.
export function warp(x, y, z) {
  const turn = Math.max(0, 6 - z) * 0.0055;
  const k = smooth(0, 1, (-2 - z) / 44);
  return [x * Math.cos(turn) - y * Math.sin(turn) + 4.2 * k, x * Math.sin(turn) + y * Math.cos(turn) - 1.4 * k, turn];
}

// The blocks the walls come apart into: so many across the section, each so many rings deep.
export const BLOCK = { around: 24, rings: 8 }; // about as wide as they are deep: cubes

// The pixels of the tunnel that the next world is built from, as the shared matter's start:
// a few, standing on the joints between blocks.
export function pixelForm(form, portrait) {
  const t = tube(portrait);
  const rows = Math.floor(t.rings / BLOCK.rings);
  for (let row = 3; row < rows; row++) {
    for (let n = 0; n < BLOCK.around * 2; n++) {
      const [x, y, nx, ny] = onTube(t, ((n + 0.5) / (BLOCK.around * 2)) * t.length);
      const z = Z0 - row * BLOCK.rings * t.deep;
      const [px, py, turn] = warp(x + nx * 0.04, y + ny * 0.04, z);
      const k = depthFade(z);
      // already phosphor when it shows
      form.add([px, py, z], [t.cell * 0.8, 0.05, t.cell * 0.4], [0.004 * k, 0.06 * k, 0.016 * k], 0.5,
        [0, 0, 1, Math.atan2(ny, nx) - Math.PI / 2 + turn]);
    }
  }
  return form;
}
export const depthFade = (z) => Math.exp(-Math.max(0, 4 - z) * 0.052);

// Shared by the pixels of the walls and by the blocks they turn into, so that the swap between
// them cannot be seen.
const SIGNAL = /* glsl */`
precision highp float;
precision highp int;
uniform float uCell, uDeep, uStep, uA, uB, uR, uHw, uHh, uRoll, uDrift, uSource, uWave, uFrom, uTo, uPale, uRings, uTear, uDrop, uGain, uCard, uTall;
uniform highp sampler2D uMap;
uniform int uMapLength;
uniform vec3 uTone[4];
uniform vec3 uPacket, uSpill;

float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec4 bend(vec2 c, float from, float d) { float g = from + d / uR; vec2 v = vec2(cos(g), sin(g)); return vec4(c + v * uR, -v); }
vec4 onTube(float s) {
  float arc = 1.5707963 * uR;
  if (s < uA) return vec4(s, -uHh, 0.0, 1.0);
  s -= uA; if (s < arc) return bend(vec2(uA, -uB), -1.5707963, s);
  s -= arc; if (s < 2.0 * uB) return vec4(uHw, -uB + s, -1.0, 0.0);
  s -= 2.0 * uB; if (s < arc) return bend(vec2(uA, uB), 0.0, s);
  s -= arc; if (s < 2.0 * uA) return vec4(uA - s, uHh, 0.0, -1.0);
  s -= 2.0 * uA; if (s < arc) return bend(vec2(-uA, uB), 1.5707963, s);
  s -= arc; if (s < 2.0 * uB) return vec4(-uHw, uB - s, 1.0, 0.0);
  s -= 2.0 * uB; if (s < arc) return bend(vec2(-uA, -uB), 3.14159265, s);
  s -= arc; return vec4(-uA + s, -uHh, 0.0, 1.0);
}
// the tube turns on itself and bends away as it goes
mat2 spinAt(float z) { float turn = max(0.0, 6.0 - z) * 0.0055; return mat2(cos(turn), sin(turn), -sin(turn), cos(turn)); }
vec3 warp(vec2 wall, float z) { return vec3(spinAt(z) * wall + vec2(4.2, -1.4) * smoothstep(0.0, 1.0, (-2.0 - z) / 44.0), z); }

// the colour of the cell in ring r, column c, facing n
vec3 wallColour(float r, float c, vec2 n) {
  float z = ${Z0.toFixed(1)} - r * uDeep;
  float torn = floor((hash(c * 0.37 + floor(r / 8.0)) - 0.5) * uTear * 14.0 + 0.5);
  // inside the wave that last came out of the screen the walls carry the new stretch of tape
  float out_ = abs(r - uSource);
  float off = out_ < uWave ? uTo : uFrom;
  float at = r - ${SYNC_RING.toFixed(1)} + off + floor(uDrift) + torn;
  int code = mod(floor((r + floor(uRoll) + torn) / ${CELLS.pilot.toFixed(1)}), 2.0) < 0.5 ? ${RED} : ${CYAN};
  if (off >= 0.0 && at >= 0.0 && int(at) < uMapLength) {
    int i = int(at);
    code = int(texelFetch(uMap, ivec2(i % 256, i / 256), 0).r * 255.0 + 0.5);
  }
  vec3 col = uTone[code];
  // the front of the wave that starts the load
  col = mix(col, vec3(0.55, 0.55, 0.3), step(abs(out_ - uWave), 2.5) * uPale);
  // a weak signal loses pixels
  col *= 1.0 - step(hash(c * 3.71 + floor(r / 2.0) * 9.17 + 5.0), uDrop) * 0.9;
  float face = 1.0 - 0.3 * max(-n.y, 0.0) - 0.16 * max(n.y, 0.0);
  // the screen's own light falls on the rings that stand round it
  col = col * (1.0 + 0.5 * exp(-abs(r - uSource) / 16.0) * step(0.001, uSpill.r + uSpill.g + uSpill.b)) + uSpill * 0.16 * exp(-abs(r - uSource) / 11.0);
  // gone into the dark before the stripes are too thin to be drawn
  return col * uGain * face * exp(-max(0.0, 4.0 - z) * 0.052) * (1.0 - smoothstep(uRings * 0.5, uRings * 0.92, r));
}
// how much the wall steps back behind the packet and behind the card
float quiet(vec4 mv, vec4 clip) {
  vec3 packet = (viewMatrix * vec4(uPacket, 1.0)).xyz;
  float off = length(normalize(mv.xyz) - normalize(packet)) * length(packet);
  vec2 s = clip.xy / max(clip.w, 0.001);
  float card = smoothstep(0.2, -0.5, s.y) * mix(smoothstep(0.3, -0.4, s.x), 1.0, uTall);
  return mix(0.2, 1.0, smoothstep(1.3, 3.4, off)) * (1.0 - 0.8 * uCard * card);
}`;

const TUNNEL_VERT = /* glsl */`
${SIGNAL}
uniform int uAround;
varying vec3 vColor, vLocal;
varying float vNear;
void main() {
  float c = float(gl_InstanceID % uAround), r = float(gl_InstanceID / uAround);
  vec4 q = onTube((c + 0.5) * uStep);
  float z = ${Z0.toFixed(1)} - r * uDeep;
  vec3 p = warp(q.xy + q.zw * 0.015, z);
  vec2 n = spinAt(z) * q.zw;
  vec3 tangent = vec3(n.y, -n.x, 0.0), normal = vec3(n, 0.0);
  vec3 local = tangent * position.x * uStep + normal * position.y * 0.03 + vec3(0.0, 0.0, position.z * uDeep);
  vec4 mv = modelViewMatrix * vec4(p + local, 1.0);
  gl_Position = projectionMatrix * mv;
  vColor = wallColour(r, c, q.zw) * quiet(mv, gl_Position);
  vLocal = position;
  vNear = -mv.z;
}`;

// The seam between columns of pixels: soft, and gone where a column is only a few pixels wide on
// screen, where thin lines would shimmer as the camera moves.
const SEAM = /* glsl */`
float seam(float x, float per) {
  float w = max(per, 0.0001);
  return 1.0 - 0.45 * smoothstep(0.45 - w, 0.45 + w, abs(x)) * (1.0 - smoothstep(0.04, 0.09, w));
}`;

const TUNNEL_FRAG = /* glsl */`
precision highp float;
varying vec3 vColor, vLocal;
varying float vNear;
${SEAM}
void main() {
  gl_FragColor = vec4(vColor * seam(vLocal.x, fwidth(vLocal.x)), 1.0);
}`;

// Leaving: the walls come apart in rows of large blocks that still carry their stripes, lit.
// They gain volume, turn to phosphor, and go to build the machine room of the next stage: the
// fronts of its tape drives, their reels, the banks behind and the floor.
const BLOCK_VERT = /* glsl */`
${SIGNAL}
uniform float uT, uCalm, uIsRoom;
uniform int uRows;
uniform vec3 uRoom;
attribute vec4 aAt, aSize, aFace;
varying vec3 vLocal;
varying vec4 vFace;
varying vec2 vWall, vUv;
varying float vS, vRing, vStripes, vGreen, vNear, vQuiet, vLift, vKind, vSolid, vRow, vPlaced, vFresh;
void main() {
  int across = ${BLOCK.around};
  float c = float(gl_InstanceID % across), row = float(gl_InstanceID / across);
  float wide = (uA * 4.0 + uB * 4.0 + 6.2831853 * uR) / ${BLOCK.around.toFixed(1)};
  // the nearest rows first, where the change is seen best
  float delay = row / float(uRows - 1) * 0.8 * (1.0 - uCalm);
  float a = uT - delay;
  float lift = smoothstep(0.2, 0.55, a) * (1.0 - uCalm) * (1.0 - 0.6 * uTall);
  float turned = uCalm > 0.5 ? smoothstep(0.4, 1.4, uT) : smoothstep(1.1, 1.5, a);
  // nothing flies across the picture (that shimmers): a block folds away where it is, and the
  // machine room is built from the floor up, row by row
  float vanish = smoothstep(1.55, 1.95, a);
  // calm: each piece changes places at its own moment, so the picture is never empty
  float swap = 1.5 + 1.2 * (fract(float(gl_InstanceID) * 0.618034) - 0.5);
  float height = clamp((aAt.y + 3.5) / 13.0, 0.0, 1.0);
  float row_ = floor(height * 9.0) / 9.0;
  float born = 1.2 + row_ * 1.25 + clamp(-aAt.z, 0.0, 40.0) * 0.006;
  float grow = smoothstep(born, born + 0.25, uT);
  float fly = uIsRoom;
  float there = uCalm > 0.5 ? smoothstep(0.0, 0.25, uIsRoom > 0.5 ? uT - swap : swap - uT) : 1.0;

  float narrow = mix(1.0, 0.8, lift);
  float s = (c + 0.5 + position.x * narrow) * wide;
  float mid = row * ${BLOCK.rings.toFixed(1)} - 0.5 + ${(BLOCK.rings / 2).toFixed(1)};
  float ring = mid - position.z * ${BLOCK.rings.toFixed(1)} * narrow;
  vec4 q = onTube(clamp(s, 0.001, wide * ${BLOCK.around.toFixed(1)} - 0.001));
  float thick = mix(0.015, 1.4, lift);
  vec3 wall = warp(q.xy + q.zw * (0.015 + lift * 0.14 + (position.y + 0.5 * lift) * thick), ${Z0.toFixed(1)} - ring * uDeep);
  vec4 heart = onTube((c + 0.5) * wide);
  vec3 centre = warp(heart.xy + heart.zw * (0.015 + lift * 0.35), ${Z0.toFixed(1)} - mid * uDeep);

  float kind = aSize.w;
  float yaw = aAt.w;
  // a tile lies down; a reel is a disc; the rest stand with their front to the room
  vec3 stand = kind == ${TILE.toFixed(1)} ? position * aSize.xyz : vec3(position.x, position.z, position.y) * aSize.xyz;
  if (kind == ${REEL_KIND.toFixed(1)}) stand.y *= sqrt(max(0.0, 1.0 - 3.2 * position.x * position.x));
  stand.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * stand.xz;
  vec3 place = uRoom + aAt.xyz;
  // The next stage's own machines rise in these same places. A piece stands just inside the
  // one it is a sketch of (a floor tile just under the floor), so the real skin covers it as it
  // comes up; once it is covered, it draws in to nothing.
  if (kind == ${TILE.toFixed(1)}) place.y -= 0.12;
  else if (kind != ${REEL_KIND.toFixed(1)}) {
    // (no face of a sketch may lie on a face of the real thing: which of the two shows would
    // then depend on the order they were built in)
    vec2 front = vec2(-sin(yaw), cos(yaw));
    // Until the camera is in, the sketch stands just proud of the real thing and covers it,
    // so that the room stays lit; then it draws inside and the real skin comes through.
    float proud = 1.0 - smoothstep(3.1, 3.6, uT);
    stand.xz = (stand.xz * (1.0 + 0.035 * proud) - front * dot(front, stand.xz) * 0.12 * (1.0 - proud) + front * 0.06 * proud * step(0.0, position.y)) * (0.985 + 0.015 * proud);
    stand.y *= 0.992 + 0.012 * proud;
  }
  float gone = smoothstep(kind == ${REEL_KIND.toFixed(1)} ? 3.5 : 4.6, kind == ${REEL_KIND.toFixed(1)} ? 4.4 : 5.15, uT);
  stand *= 1.0 - gone;

  vec3 p = fly > 0.5 ? place + stand * there : centre + (wall - centre) * (1.0 - vanish * (1.0 - uCalm)) * there;
  // each row of pieces comes up into its place from just below it
  if (fly > 0.5 && uCalm < 0.5) p = place + stand * grow - vec3(0.0, (1.0 - grow) * 1.6, 0.0);
  vFresh = fly * grow * (1.0 - smoothstep(born + 0.3, born + 0.7, uT)) * (1.0 - uCalm);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  vLocal = position;
  vUv = aFace.xy + (position.xz + 0.5) * aFace.zw;
  vFace = aFace;
  vKind = kind;
  vWall = q.zw;
  vS = s;
  vRing = ring;
  // lit all the way: the stripes brighten as they gain volume, and change to phosphor at once
  vStripes = (1.0 - turned) * (1.0 + 0.2 * lift) * there;
  vGreen = turned * there;
  vNear = -mv.z;
  vQuiet = mix(quiet(mv, gl_Position), 1.0, max(lift, fly));
  vLift = max(lift, uCalm * turned);
  vPlaced = fly;
  // as it comes away, a block's fine stripes close up into one broad one: rows of yellow and
  // blue, which can move without shimmering
  vSolid = smoothstep(0.75, 1.15, a) * (1.0 - uCalm);
  vRow = row + c;
}`;

const BLOCK_FRAG = /* glsl */`
${SIGNAL}
uniform float uT, uCalm;
varying vec3 vLocal;
varying vec4 vFace;
varying vec2 vWall, vUv;
varying float vS, vRing, vStripes, vGreen, vNear, vQuiet, vLift, vKind, vSolid, vRow, vPlaced, vFresh;
${SEAM}
float line(float d, float w) { return 1.0 - smoothstep(w, w + max(fwidth(d), 0.001), d); }
// what is drawn on a piece of the machine room, as light on a dark green body
float drawn(float standing) {
  vec3 a = abs(vLocal) * 2.0;
  float edge = max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z)));
  float outline = smoothstep(0.86, 0.96, edge);
  // while it is still a block of wall it is drawn by its arrises; standing, only its front is
  // drawn, so that the slabs of one cabinet read as one
  if (standing < 0.5) return outline * 0.2;
  if (vLocal.y < 0.49) return 0.0;
  if (vKind == ${REEL_KIND.toFixed(1)}) {
    float r = length(vLocal.xz) * 2.0;
    float spokes = step(0.35, r) * step(r, 0.72) * step(0.5, cos(atan(vLocal.z, vLocal.x) * 3.0));
    return max(max(line(abs(r - 0.88), 0.07), line(r, 0.2)), spokes * 0.6);
  }
  if (vKind == ${TILE.toFixed(1)}) return outline * 0.5;
  if (vKind == ${BANK.toFixed(1)}) {
    vec2 g = fract(vUv * vec2(7.0, 24.0)) - 0.5;
    float lamp = step(0.78, hash(floor(vUv.x * 7.0) * 13.0 + floor(vUv.y * 24.0) + vFace.y * 97.0));
    return max(line(abs(abs(vUv.x - 0.5) - 0.44), 0.012), lamp * line(max(abs(g.x), abs(g.y)), 0.22) * 0.9);
  }
  // a cabinet: its frame, two doors with a long slot each, and the deck where the reels hang
  vec2 leaf = vec2(abs(vUv.x - 0.5) - 0.235, vUv.y - 0.34);
  float frame = line(abs(max(abs(leaf.x) - 0.19, abs(leaf.y) - 0.29)), 0.008);
  float slot = line(abs(length(vec2(leaf.x, max(abs(leaf.y) - 0.17, 0.0))) - 0.05), 0.009);
  float border = line(min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)), 0.018);
  float deck = line(abs(vUv.y - 0.68), 0.008);
  float lamps = step(abs(vUv.y - 0.655), 0.008) * step(abs(vUv.x - 0.3), 0.12) * step(0.5, fract(vUv.x * 26.0));
  return max(max(frame, slot), max(border, max(deck, lamps)));
}
void main() {
  float r = floor(vRing + 0.5), c = floor(vS / uStep);
  float x = fract(vS / uStep) - 0.5;
  // the sides of a block fall into shade, so that its volume reads
  float face = vLocal.y > 0.49 ? 1.0 : 0.3;
  float z = ${Z0.toFixed(1)} - r * uDeep;
  float depth = exp(-max(0.0, 4.0 - z) * 0.052) * (1.0 - smoothstep(uRings * 0.5, uRings * 0.92, r));
  vec3 broad = uTone[mod(vRow, 2.0) < 0.5 ? ${YELLOW} : ${BLUE}] * uGain * depth;
  vec3 stripes = wallColour(r, c, vWall) * seam(x, fwidth(vS / uStep));
  vec3 col = mix(stripes, broad, vSolid) * vStripes * vQuiet * mix(1.0, face, vLift);
  float standing = step(0.5, vPlaced);
  float ink = drawn(standing);
  // the room is lit while it is built and while the camera goes into it, and dims a little
  // before the real machines come up through it
  float bright = 1.0 - 0.3 * smoothstep(3.7, 4.3, uT) * (1.0 - uCalm);
  float lifted = smoothstep(1.6, 2.1, uT) * (1.0 - smoothstep(3.3, 3.8, uT)) * standing;
  vec3 phosphor = vec3(0.012, 0.12, 0.042) * face * (1.0 + 0.45 * lifted) + vec3(0.035, 0.34, 0.115) * ink * bright * (1.0 + 0.3 * lifted);
  // the row just set is the brightest thing in the room
  phosphor += vec3(0.02, 0.2, 0.07) * vFresh * (0.4 + ink);
  col += phosphor * vGreen * mix(1.0, exp(-max(0.0, vNear - 40.0) * 0.012), standing);
  gl_FragColor = vec4(col, 1.0);
}`;

function createTunnel(THREE, portrait, room) {
  const t = tube(portrait);
  const map = tapeMap(BLOCK_BYTES);
  const rows = Math.ceil(map.cells.length / 256);
  const texels = new Uint8Array(256 * rows);
  texels.set(map.cells);
  const texture = new THREE.DataTexture(texels, 256, rows, THREE.RedFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const instanced = (box, count, faces) => {
    const geo = new THREE.InstancedBufferGeometry();
    const index = Array.from(box.index.array);
    const size = index.length / 6;
    geo.setIndex(faces.flatMap((f) => index.slice(f * size, f * size + size)));
    geo.setAttribute('position', box.getAttribute('position'));
    geo.instanceCount = count;
    box.dispose();
    return geo;
  };
  const uniforms = {
    uCell: { value: t.cell }, uDeep: { value: t.deep }, uStep: { value: t.length / t.around }, uA: { value: t.a }, uB: { value: t.b }, uR: { value: t.corner },
    uHw: { value: t.hw }, uHh: { value: t.hh }, uAround: { value: t.around }, uRings: { value: t.rings }, uRows: { value: Math.floor(t.rings / BLOCK.rings) },
    uMap: { value: texture }, uMapLength: { value: map.cells.length },
    uTone: { value: STRIPES.map((h) => new THREE.Vector3(...emit(h))) },
    uRoll: { value: 0 }, uDrift: { value: 0 }, uTear: { value: 0 }, uDrop: { value: 0 },
    uSpill: { value: new THREE.Vector3() }, uSource: { value: 80 }, uWave: { value: 0 }, uFrom: { value: -1 }, uTo: { value: -1 }, uPale: { value: 0 },
    uRoom: { value: new THREE.Vector3(...room) },
    uGain: { value: 1 }, uCard: { value: 0 }, uTall: { value: portrait ? 1 : 0 }, uT: { value: 0 }, uCalm: { value: 0 }, uPacket: { value: new THREE.Vector3() },
  };
  // a wall pixel only ever shows the face turned into the tube
  const pixels = instanced(new THREE.BoxGeometry(1, 1, 1), t.around * t.rings, [2]);
  const mesh = new THREE.Mesh(pixels, new THREE.ShaderMaterial({ vertexShader: TUNNEL_VERT, fragmentShader: TUNNEL_FRAG, uniforms }));
  // a block follows the curve of the wall until it lifts off
  const slabs = instanced(new THREE.BoxGeometry(1, 1, 1, 8, 1, 1), BLOCK.around * uniforms.uRows.value, [0, 1, 2, 3, 4, 5]);
  // the machine room's pieces are drawn the same way, as a second set
  const built = instanced(new THREE.BoxGeometry(1, 1, 1, 8, 1, 1), ROOM_PIECES, [0, 1, 2, 3, 4, 5]);
  const list = pieces(portrait, ROOM_PIECES);
  const attribute = (name, of) => built.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(of)), 4));
  attribute('aAt', (m) => [...m.at, m.yaw]);
  attribute('aSize', (m) => [...m.size, m.kind]);
  attribute('aFace', (m) => m.face);
  for (const name of ['aAt', 'aSize', 'aFace']) slabs.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(slabs.instanceCount * 4), 4));
  const draw = (geo, isRoom) => new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: BLOCK_VERT, fragmentShader: BLOCK_FRAG, uniforms: { ...uniforms, uIsRoom: { value: isRoom } }, side: THREE.DoubleSide }));
  const blocks = draw(slabs, 0), room_ = draw(built, 1);
  mesh.frustumCulled = blocks.frustumCulled = room_.frustumCulled = false;
  blocks.visible = room_.visible = false;
  // drawn after the next stage's machines whichever scene was built first, so that an edge the
  // two share always shows the same one
  blocks.renderOrder = room_.renderOrder = 8;
  return { mesh, blocks, room: room_, uniforms, texture, count: t.around * t.rings, starts: map.starts };
}

// ---------- the first bytes, on their way into the walls ----------
export const FLYING = 24; // bytes, eight pixels each
const ALOFT = 0.95; // seconds from the screen to the wall

// Where pixel `bit` of byte `i` is `age` seconds after it was read, for a screen at
// [x, y, z, width]: off the edge of its border, forward and outwards, into the wall. Nothing
// crosses the picture, so that what it says stays readable.
export function pixelAt(i, bit, age, screen, portrait) {
  const t = tube(portrait);
  const k = clamp(age / ALOFT);
  const [sx, sy, sz, sw] = screen;
  // round the section by the golden angle, so that one byte after another fills the walls
  const s = (((i * 0.618034 + bit * 0.021) % 1) + 1) % 1 * t.length;
  const [x, y] = onTube(t, s);
  const z = sz + 1.5 + ((i * 7) % 5) * 1.3;
  const to = [...warp(x * 0.93, y * 0.93, z).slice(0, 2), z];
  // it starts on the rim of the screen, on the side that it is bound for
  const reach = 1.02 / Math.max(Math.abs(x) / (sw * 0.5), Math.abs(y) / (sw * 0.375));
  const from = [sx + x * reach, sy + y * reach, sz + 0.3];
  const out = 1 - (1 - k) * (1 - k);
  return [lerp(from[0], to[0], out), lerp(from[1], to[1], out), lerp(from[2], to[2], k) + Math.sin(k * Math.PI) * 1.6];
}

// The pixels of a load that works, placed for second u. A long one is a 1, a short one a 0.
export function flight(pixels, plan, u, screen, portrait) {
  const load = plan && (plan.ok ? plan.first : plan.second);
  const { mesh, place, size } = pixels;
  mesh.visible = !!load && u > load.data && u < load.data + FLYING * 0.07 + ALOFT;
  if (!mesh.visible) return;
  let n = 0;
  for (let i = 0; i < FLYING; i++) {
    const age = u - load.data - 0.05 - i * 0.07;
    const byte = TEXT_BYTES[i];
    for (let bit = 0; bit < 8; bit++, n++) {
      const one = (byte >> (7 - bit)) & 1;
      const own = age - bit * 0.012;
      const shown = own > 0 ? smooth(0, 0.12, own) * (1 - smooth(ALOFT - 0.15, ALOFT, own)) : 0;
      const side = shown * (one ? 0.4 : 0.25) * (0.7 + 0.5 * clamp(own / ALOFT));
      place.position.fromArray(pixelAt(i, bit, own, screen, portrait));
      place.rotation.set(own * 2.2 + bit, own * 1.7 + i, 0);
      place.scale.setScalar(side * size);
      place.updateMatrix();
      mesh.setMatrixAt(n, place.matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function createPixels(THREE, portrait, count = FLYING * 8) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  // each face its own shade, so that a pixel reads as a solid
  const shade = [0.55, 0.4, 1, 0.3, 0.8, 0.5];
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade.flatMap((v) => [v, v, v, v, v, v, v, v, v, v, v, v]), 3));
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }), count);
  const yellow = new THREE.Color(...emit(INK.brightYellow)), blue = new THREE.Color(...emit('#3fa9ff'));
  for (let n = 0; n < count; n++) mesh.setColorAt(n, (TEXT_BYTES[n >> 3] >> (7 - (n & 7))) & 1 ? yellow : blue);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, place: new THREE.Object3D(), size: portrait ? 0.9 : 1 };
}

// ---------- the bytes read, on their way back to the packet ----------
const HOMEWARD = 0.75; // seconds a byte takes

// Where byte `i` of the request is written on the screen, as a share of its width and height.
export function charAt(i) {
  let line = 0, column = 0;
  for (let k = 0; k < i; k++) { if (TEXT_BYTES[k] === 10) { line++; column = 0; } else column++; }
  return [0.1 + (0.8 * (Math.min(column, 31) * 8 + 4)) / SCREEN.w, 0.1 + (0.8 * ((3 + line * 2) * 8 + 4)) / SCREEN.h];
}

// When the bytes set off, and over how long: as soon as the load is done, all in before leaving.
export function homewards(plan) {
  if (!plan) return null;
  const from = (plan.ok ? plan.first : plan.second).end + 0.1;
  return { from, over: clamp(16 - from - HOMEWARD, 0.5, 1.6) };
}

// Place them for second u, from the screen [x, y, z, width] to the packet at `to`. Returns how
// much is arriving just now (0..1), for the packet to swell with it.
export function homing(returns, plan, u, screen, to) {
  const { mesh, place } = returns;
  const way = homewards(plan);
  mesh.visible = !!way && u > way.from && u < way.from + way.over + HOMEWARD;
  if (!mesh.visible) return 0;
  const [sx, sy, sz, sw] = screen;
  const count = TEXT_BYTES.length;
  for (let i = 0; i < count; i++) {
    const age = u - way.from - (i / count) * way.over;
    const k = clamp(age / HOMEWARD);
    const [a, b] = charAt(i);
    const from = [sx + (a - 0.5) * sw, sy + (0.5 - b) * sw * 0.75, sz + 0.4];
    const ease_ = k * k * (3 - 2 * k);
    const arc = Math.sin(k * Math.PI);
    place.position.set(
      lerp(from[0], to[0], ease_) + arc * (((i * 5) % 7) - 3) * 0.16,
      lerp(from[1], to[1], ease_) + arc * (0.35 + ((i * 7) % 5) * 0.16),
      lerp(from[2], to[2], ease_) + arc * 1.4,
    );
    place.rotation.set(k * 4 + i, k * 3 + i * 0.5, 0);
    place.scale.setScalar(age > 0 && k < 1 ? sw * 0.019 * smooth(0, 0.15, k) * (1 - 0.7 * smooth(0.75, 1, k)) : 0);
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return smooth(way.from + HOMEWARD * 0.7, way.from + HOMEWARD, u) * (1 - smooth(way.from + way.over + HOMEWARD * 0.6, way.from + way.over + HOMEWARD, u));
}

function createReturns(THREE) {
  const pixels = createPixels(THREE, false, TEXT_BYTES.length);
  const yellow = new THREE.Color(...emit(INK.brightYellow)), cyan = new THREE.Color(...emit(INK.brightCyan));
  TEXT_BYTES.forEach((byte, i) => pixels.mesh.setColorAt(i, i < 19 ? yellow : cyan));
  return pixels;
}

// ---------- the byte that becomes part of the machine room ----------
// It leaves the packet as the walls come apart and seats itself in the front of the first tape
// drive, where it stays alight until the real drive is up.
function createKeeper(THREE, portrait, room) {
  const pixels = createPixels(THREE, false, 1);
  pixels.mesh.setColorAt(0, new THREE.Color(...emit(INK.brightYellow)));
  const drive = portrait ? [-0.9, -4.4] : [-5.0, -2.6];
  const doors = pieces(portrait, ROOM_PIECES).filter((m) => m.kind === DOOR && Math.hypot(m.at[0] - drive[0], m.at[2] - drive[1]) < 2.2);
  doors.sort((a, b) => Math.abs(a.at[1] - 0.4) - Math.abs(b.at[1] - 0.4) || b.at[0] - a.at[0]);
  const door = doors[0];
  const front = [-Math.sin(door.yaw), Math.cos(door.yaw)];
  const seat = [room[0] + door.at[0] + front[0] * (door.size[2] / 2 + 0.25), room[1] + door.at[1], room[2] + door.at[2] + front[1] * (door.size[2] / 2 + 0.25)];
  return { ...pixels, home: seat, yaw: door.yaw };
}

export function seat(keeper, t, calm, from) {
  const { mesh, place, home, yaw } = keeper;
  mesh.visible = !calm && t > 0.5 && t < 4.4;
  if (!mesh.visible) return;
  const k = clamp((t - 0.5) / 2.0);
  const way = k * k * (3 - 2 * k);
  const arc = Math.sin(k * Math.PI);
  place.position.set(lerp(from[0], home[0], way) - arc * 2.2, lerp(from[1], home[1], way) - arc * 1.6, lerp(from[2], home[2], way) + arc * 1.5);
  // (turned a little even when home, so that it is a block and not a yellow square)
  place.rotation.set((1 - way) * 5 + 0.35 * way, (yaw + 0.6) * way + (1 - way) * 4, 0);
  // small as a byte on the way, a panel of the drive once it is in
  const seated = smooth(0.9, 1, k);
  place.scale.setScalar(lerp(0.75, 1.15, seated) * smooth(0.5, 0.8, t) * (1 - smooth(3.9, 4.4, t)));
  place.updateMatrix();
  mesh.setMatrixAt(0, place.matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

// ---------- the light the screen throws, and the cassette that is playing ----------
function createHalo(THREE) {
  const uniforms = { uColour: { value: new THREE.Vector3() } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.75), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vAt; void main(){ vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 uColour;
      varying vec2 vAt;
      void main() {
        // outside the screen's rectangle (1 x 0.75), fading with distance from it
        float d = length(max(abs(vAt) - vec2(0.48, 0.355), 0.0));
        gl_FragColor = vec4(uColour * exp(-d * 7.5) * (1.0 - smoothstep(0.3, 0.46, d)), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export const CASSETTE = { w: 160, h: 102, scale: 3 };
// An ordinary compact cassette, our own drawing: shell, label, window and two toothed hubs.
export function drawCassette(g, turn) {
  const k = CASSETTE.scale;
  const box = (x, y, w, h, colour) => { g.fillStyle = colour; g.fillRect(x * k, y * k, w * k, h * k); };
  g.clearRect(0, 0, CASSETTE.w * k, CASSETTE.h * k);
  box(0, 0, 160, 102, '#8f9bb8');
  box(2, 2, 156, 98, '#1b2030');
  box(12, 9, 136, 60, '#d7d7d7');
  [INK.red, INK.yellow, INK.cyan, INK.blue].forEach((c, i) => box(12, 14 + i * 4, 136, 4, c));
  box(30, 36, 100, 27, '#10131d');
  box(64, 42, 32, 15, '#3a2a1e');
  for (const x of [47, 113]) {
    g.save();
    g.translate(x * k, 49.5 * k);
    g.rotate(turn);
    g.strokeStyle = '#e8eefc';
    g.lineWidth = 3 * k;
    g.beginPath(); g.arc(0, 0, 9 * k, 0, 7); g.stroke();
    g.fillStyle = '#e8eefc';
    for (let n = 0; n < 6; n++) { g.rotate(Math.PI / 3); g.fillRect(-1.5 * k, 3 * k, 3 * k, 6 * k); }
    g.restore();
  }
  g.fillStyle = '#2c3348';
  g.beginPath(); g.moveTo(34 * k, 100 * k); g.lineTo(44 * k, 76 * k); g.lineTo(116 * k, 76 * k); g.lineTo(126 * k, 100 * k); g.fill();
  for (const x of [56, 74, 86, 104]) box(x - 3, 86, 6, 6, '#05060a');
  for (const [x, y] of [[5, 5], [151, 5], [5, 93], [151, 93]]) box(x, y, 4, 4, '#8f9bb8');
}

const LIT = { pilot: [0.1, 0.16, 0.2], rewind: [0.1, 0.16, 0.2], sync: [0.16, 0.16, 0.08], data: [0.22, 0.19, 0.06], done: [0.08, 0.17, 0.24], error: [0.2, 0.03, 0.04] };

// A black card across the far end of the tube.
function createShutter(THREE) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true }));
  mesh.position.set(4.2, -1.4, -31);
  mesh.renderOrder = -1;
  mesh.visible = false;
  return { mesh };
}

// ---------- the machine's screen ----------
export const SCREEN = { w: 256, h: 192, scale: 3 };

// The request as the screen shows it: one row per line.
export function typed(count) {
  return String.fromCharCode(...TEXT_BYTES.slice(0, count)).split('\r\n');
}

export function drawScreen(g, s) {
  const k = SCREEN.scale;
  const error = s.phase === 'error';
  const ink = INK.white;
  g.fillStyle = INK.black;
  g.fillRect(0, 0, SCREEN.w * k, SCREEN.h * k);
  const row = (text, line, colour = ink, column = 0) => print(g, text, column * 8, line * 8, k, colour);
  if (error) {
    // what got in stays on the screen, and where the tape failed it breaks into rubbish
    row('Bytes: GET /jose', 1, INK.brightWhite);
    const got = typed(s.bytes)[0] ?? '';
    row(got, 3, INK.brightYellow);
    const r = rng(1982);
    for (let line = 3; line < 20; line++) {
      for (let x = line === 3 ? got.length * 8 : 0; x < SCREEN.w;) {
        const w = 4 << Math.floor(r() * 3);
        if (r() < 0.62 - line * 0.028) {
          g.fillStyle = STRIPES[Math.floor(r() * 4)];
          g.fillRect(x * k, (line * 8 + Math.floor(r() * 3) * 2) * k, w * k, (2 + Math.floor(r() * 3) * 2) * k);
        }
        x += w;
      }
    }
    g.fillStyle = INK.white;
    g.fillRect(0, 168 * k, SCREEN.w * k, 24 * k);
    row('R Tape loading error, 0:1', 22, INK.black);
    return;
  }
  if (s.phase === 'pilot' || s.phase === 'rewind' || s.phase === 'sync') {
    // typed large, key by key, so that it is seen being asked for
    const text = COMMAND.slice(0, s.keys);
    const left = (SCREEN.w - COMMAND.length * 16) / 2;
    print(g, text, left / 2, 40, k * 2, INK.brightWhite);
    g.fillStyle = INK.brightWhite;
    if (s.keys) g.fillRect((left + text.length * 16) * k, 80 * k, 14 * k, 16 * k);
    if (s.phase === 'pilot' && !s.plan) return;
  }
  if (s.phase === 'data' || s.phase === 'done') row('Bytes: GET /jose', 1, INK.brightWhite);
  // while the tape winds back there is nothing to show
  if (s.phase === 'rewind') return;
  const lines = typed(s.bytes);
  lines.forEach((line, i) => row(line, 3 + i * 2, i === 0 ? INK.brightYellow : ink));
  // a cursor that does not blink
  if (s.phase === 'data') {
    g.fillStyle = INK.brightWhite;
    g.fillRect(lines[lines.length - 1].length * 8 * k, (3 + (lines.length - 1) * 2) * 8 * k, 8 * k, 8 * k);
  }
  // the byte coming off the tape, and the pulses that carried it: long for 1, short for 0
  if (s.bytes > 0 && (s.phase === 'data' || s.phase === 'done')) {
    const byte = TEXT_BYTES[s.bytes - 1];
    row(`${byte.toString(16).toUpperCase().padStart(2, '0')}  ${byte.toString(2).padStart(8, '0')}`, 15, INK.brightCyan);
    let x = 0;
    for (let bit = 7; bit >= 0; bit--) {
      const w = (byte >> bit) & 1 ? 12 : 6;
      // (looked at closer these fill the view and change with every byte: dimmer, or they flash)
      g.fillStyle = s.close ? '#868600' : INK.yellow;
      g.fillRect(x * k, 136 * k, w * k, 20 * k);
      g.fillStyle = INK.blue;
      g.fillRect((x + w) * k, 152 * k, w * k, 4 * k);
      x += w * 2;
    }
  }
  if (s.phase === 'done') row('0 OK, 0:1', 22, INK.brightWhite);
}

// ---------- the cassette's volume control ----------
export const METER = { w: 176, h: 40, scale: 4, steps: 20 };

export function drawMeter(g, s, lang) {
  const k = METER.scale;
  g.clearRect(0, 0, METER.w * k, METER.h * k);
  g.fillStyle = INK.black;
  g.fillRect(0, 0, METER.w * k, METER.h * k);
  g.fillStyle = INK.white;
  for (const y of [0, METER.h - 1]) g.fillRect(0, y * k, METER.w * k, k);
  for (const x of [0, METER.w - 1]) g.fillRect(x * k, 0, k, METER.h * k);
  print(g, lang === 'es' ? 'VOLUMEN' : 'VOLUME', 8, 5, k, INK.brightWhite);
  if (s.phase === 'rewind') print(g, `<< ${String(Math.floor(s.counter) % 1000).padStart(3, '0')}`, METER.w - 56, 5, k, INK.brightWhite);
  else print(g, `${String(s.level).padStart(3, ' ')}%`, METER.w - 40, 5, k, INK.white);
  const inside = (v) => v >= WINDOW[0] && v <= WINDOW[1];
  for (let i = 0; i < METER.steps; i++) {
    const v = ((i + 0.5) / METER.steps) * 100;
    const lit = v <= s.level + 2.5;
    const good = inside(s.level);
    g.fillStyle = lit ? (good ? INK.brightGreen : s.level < WINDOW[0] ? INK.cyan : INK.magenta) : INK.blue;
    g.fillRect((8 + i * 8) * k, 17 * k, 6 * k, 11 * k);
  }
  // where the wheel should stop
  const x0 = 8 + (WINDOW[0] / 100) * METER.steps * 8, x1 = 8 + (WINDOW[1] / 100) * METER.steps * 8 - 2;
  g.fillStyle = INK.brightGreen;
  g.fillRect(x0 * k, 32 * k, (x1 - x0) * k, 2 * k);
  g.fillRect(x0 * k, 30 * k, 2 * k, 4 * k);
  g.fillRect((x1 - 2) * k, 30 * k, 2 * k, 4 * k);
}

function panel(THREE, spec, extra = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.w * spec.scale;
  canvas.height = spec.h * spec.scale;
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const uniforms = { uSpill: { value: new THREE.Vector3() }, uMap: { value: texture }, uGain: { value: 1 }, uAlpha: { value: 1 }, uRound: { value: extra.round ?? 0 }, uAspect: { value: spec.w / spec.h }, uTube: { value: extra.bulge ? 1 : 0 }, uOff: { value: 0 } };
  const ratio = spec.h / spec.w;
  const shape = new THREE.PlaneGeometry(1, ratio, extra.bulge ? 24 : 1, extra.bulge ? 18 : 1);
  if (extra.bulge) {
    const at = shape.attributes.position;
    for (let i = 0; i < at.count; i++) at.setZ(i, extra.bulge * (1 - (2 * at.getX(i)) ** 2) * (1 - ((2 * at.getY(i)) / ratio) ** 2));
  }
  // the machine's border: the paper sits inside it, and the tape shows there line by line
  const border = extra.border;
  if (border) Object.assign(uniforms, border);
  const paper = border ? /* glsl */`
      uniform highp sampler2D uTape;
      uniform int uTapeLength;
      uniform vec3 uTone[4];
      uniform float uMode, uRoll, uDrift;
      vec3 picture(vec2 uv) {
        vec2 in_ = (uv - 0.1) / 0.8;
        if (in_.x >= 0.0 && in_.x < 1.0 && in_.y >= 0.0 && in_.y < 1.0) return untone(texture2D(uMap, in_).rgb);
        // two picture lines to a cell: the pulses keep the proportions they had on the machine
        float cell = floor((1.0 - uv.y) * 120.0);
        // (a still border is not one flat grey: it is lit from above)
        if (uMode > 1.5) return untone(vec3(0.843)) * (0.035 + 0.16 * uv.y * uv.y) * vec3(0.7, 0.95, 1.2);
        if (uMode < 0.5) return uTone[mod(floor((cell + floor(uRoll)) / ${CELLS.pilot.toFixed(1)}), 2.0) < 0.5 ? ${RED} : ${CYAN}];
        int i = int(mod(cell + floor(uDrift), float(uTapeLength)));
        return uTone[int(texelFetch(uTape, ivec2(i % 256, i / 256), 0).r * 255.0 + 0.5)];
      }` : 'vec3 picture(vec2 uv) { return untone(texture2D(uMap, uv).rgb); }';
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: !extra.front, depthTest: !extra.front,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      uniform float uGain, uAlpha, uRound, uAspect, uTube, uOff;
      uniform vec3 uSpill;
      varying vec2 vUv;
      ${UNTONE}
      ${paper}
      void main() {
        vec4 t = texture2D(uMap, vUv);
        vec2 d = max(abs(vUv - 0.5) * vec2(uAspect, 1.0) - (vec2(uAspect, 1.0) * 0.5 - uRound), 0.0);
        if (length(d) > uRound + 0.0001) discard;
        vec3 col = picture(vUv) * uGain;
        // a tube: dimmer towards its corners, a breath of light on the glass, a fine rim
        vec2 e = vUv * 2.0 - 1.0;
        col *= 1.0 - uTube * 0.34 * pow(max(abs(e.x), abs(e.y)), 4.0);
        col += uTube * vec3(0.012, 0.016, 0.026) * smoothstep(0.9, -0.2, distance(vUv, vec2(0.28, 0.86)));
        float inner = uRound - length(d);
        col += uTube * vec3(0.05, 0.09, 0.14) * (1.0 - smoothstep(0.0, 0.012, inner));
        // what the walls throw back onto the glass, strongest at its edges
        col += uTube * uSpill * (0.05 + 0.4 * pow(max(abs(e.x), abs(e.y)), 5.0));
        col = mix(col, vec3(0.3, 0.38, 0.34), uOff);
        gl_FragColor = vec4(col, t.a * uAlpha);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms, texture, g: canvas.getContext('2d'), key: '' };
}

// The glass in front: scan lines, the rounded face of the tube, its darkened corners.
function createGlass(THREE) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = { uSize: { value: new THREE.Vector2(1, 1) }, uStrength: { value: 1 } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec2 uSize;
      uniform float uStrength;
      void main() {
        vec2 uv = gl_FragCoord.xy / uSize;
        float pitch = max(3.0, floor(uSize.y / 250.0));
        float line = 0.5 - 0.5 * cos(6.2831853 * gl_FragCoord.y / pitch);
        float k = mix(1.0, 0.66 + 0.34 * line, uStrength) ;
        // the aperture mask, three phosphors wide
        float m = mod(floor(gl_FragCoord.x), 3.0);
        vec3 mask = mix(vec3(1.0), vec3(m == 0.0 ? 1.12 : 0.9, m == 1.0 ? 1.12 : 0.9, m == 2.0 ? 1.12 : 0.9), uStrength);
        vec2 p = uv * 2.0 - 1.0;
        float corner = pow(pow(abs(p.x), 6.0) + pow(abs(p.y), 6.0), 1.0 / 6.0);
        float tube = 1.0 - smoothstep(0.9, 1.08, corner) * uStrength * 0.92;
        gl_FragColor = vec4(mask * k * tube, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 900;
  return { mesh, uniforms };
}

export function createArt(THREE, { portrait, room }) {
  const tunnel = createTunnel(THREE, portrait, room);
  const signal = tunnel.uniforms;
  const screen = panel(THREE, SCREEN, {
    round: 0.07, bulge: 0.055,
    border: { uTape: signal.uMap, uTapeLength: signal.uMapLength, uTone: signal.uTone, uMode: { value: 2 }, uRoll: { value: 0 }, uDrift: { value: 0 } },
  });
  const meter = panel(THREE, METER, { round: 0.03, front: true });
  meter.mesh.renderOrder = 800;
  const glass = createGlass(THREE);
  const pixels = createPixels(THREE, portrait);
  const shutter = createShutter(THREE);
  const returns = createReturns(THREE);
  const keeper = createKeeper(THREE, portrait, room);
  const halo = createHalo(THREE);
  const cassette = panel(THREE, CASSETTE, { round: 0.04 });
  return {
    tunnel, screen, meter, glass, pixels, shutter, returns, keeper, halo, cassette,
    objects: [tunnel.mesh, tunnel.blocks, tunnel.room, shutter.mesh, halo.mesh, screen.mesh, cassette.mesh, pixels.mesh, returns.mesh, keeper.mesh, meter.mesh, glass.mesh],
    // Screen, walls and cassette for this instant: what lights what, and where the tape is.
    light(s, { shot, u, leaving, calm, px, portrait: tall, place: put }) {
      const on = (s.plan ? 1 : smooth(4.0, 4.6, u)) * (1 - smooth(0, 0.5, leaving));
      const lit = LIT[s.phase] ?? LIT.pilot;
      const spill = [0, 1, 2].map((i) => lit[i] * on);
      tunnel.uniforms.uSpill.value.set(...spill);
      screen.uniforms.uSpill.value.set(...spill.map((v) => v * 0.6));
      const [sx, sy, sz, sw] = shot.screen;
      halo.mesh.visible = screen.mesh.visible && on > 0.01;
      halo.mesh.position.set(sx, sy, sz - 0.4);
      halo.mesh.scale.set(sw, sw, 1);
      halo.uniforms.uColour.value.set(...spill.map((v) => v * 1.1));

      // the tape winds on while it is read and back while it is rewound
      const turn = Math.round((Math.min(u, HOLD) * 2.2 - s.rewinding * 9) * 4) / 4;
      if (cassette.key !== turn) { cassette.key = turn; drawCassette(cassette.g, turn); cassette.texture.needsUpdate = true; }
      const show = smooth(4.2, 4.8, u) * (1 - smooth(0, 0.45, leaving));
      cassette.mesh.visible = show > 0.01;
      cassette.uniforms.uAlpha.value = show;
      let at, wide;
      if (px) { const c = put(px.cassette.x, px.cassette.y, -3); at = c.at; wide = px.cassette.w / c.unit; }
      else { const small = tall && innerHeight < 740; at = [tall ? -3 : -2.35, small ? 5.85 : 6.4, -3]; wide = tall ? (small ? 1.25 : 1.35) : 2; }
      cassette.mesh.position.set(at[0], at[1], at[2]);
      cassette.mesh.scale.set(wide, wide, 1);
      cassette.mesh.rotation.set(calm ? 0 : Math.sin(u * 0.5) * 0.06, 0.32 + (calm ? 0 : Math.sin(u * 0.37) * 0.08), -0.06);
    },
    paint(s, lang) {
      const sk = `${s.phase}:${s.bytes}:${!!s.plan}:${s.keys}:${!!s.close}`;
      if (screen.key !== sk) { screen.key = sk; drawScreen(screen.g, s); screen.texture.needsUpdate = true; }
      const mk = `${s.level}:${Math.floor(s.counter)}:${s.phase === 'rewind'}:${lang}`;
      if (meter.key !== mk) { meter.key = mk; drawMeter(meter.g, s, lang); meter.texture.needsUpdate = true; }
    },
    dispose() {
      tunnel.texture.dispose();
      screen.texture.dispose();
      cassette.texture.dispose();
      meter.texture.dispose();
    },
  };
}
