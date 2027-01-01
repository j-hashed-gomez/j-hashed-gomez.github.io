// As the inner beams give way to the rods of the next stage, each front rod keeps a seam
// of the beam's red in it that cools on its way down, and catches a cold light along its
// two edges. It is drawn here, over the other scene's stone, and follows the same path
// (06-monolith.art.js, the arrival); it is gone before the blow.
import { FLOOR, INNER_Z, INNER, innerRod } from './05-atos.plan.js';
import { ANCHORS } from '../core/path.js';
import { BLOCK } from './06-monolith.layout.js';
import { clamp, lerp, smooth } from '../core/math.js';

const VERT = /* glsl */`
precision highp float;
attribute vec4 aAt;   // x, y of the foot, z, width
attribute vec4 aHue;  // colour, strength
attribute float aHigh;
varying vec2 vUv;
varying vec4 vHue;
varying float vY;
void main() {
  vUv = uv;
  vHue = aHue;
  vec3 p = vec3(aAt.x + (uv.x - 0.5) * aAt.w, aAt.y + uv.y * aHigh, aAt.z);
  vY = uv.y * aHigh;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */`
precision highp float;
uniform float uTime;
varying vec2 vUv;
varying vec4 vHue;
varying float vY;
void main() {
  // the seam is a crack: it wanders as it climbs. The edges of the slab run straight
  float wander = vHue.r > vHue.b ? (sin(vY * 2.3 + vHue.g * 40.0) * 0.5 + sin(vY * 5.9) * 0.25 + sin(vY * 0.8) * 0.25) * 0.2 : 0.0;
  float x = abs(vUv.x - 0.5 - wander) * (vHue.r > vHue.b ? 4.0 : 2.0);
  float core = exp(-x * x * 14.0) * 0.75 + exp(-x * x * 2.6) * 0.25;
  // uneven, like something cooling, and slow enough never to flicker
  float n = 0.72 + 0.28 * sin(vY * 1.7 + vUv.x * 2.0 - uTime * 0.9) * sin(vY * 0.53 + uTime * 0.4);
  float ends = smoothstep(0.0, 0.03, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  gl_FragColor = vec4(vHue.rgb * vHue.a * core * n * ends, 1.0);
}`;

const D = ANCHORS[5].map((v, n) => v - ANCHORS[4][n]);
const SPAN = 3 * INNER.cols;

// The side of each slab: the cold light across its left half, its own shade on the right
// (premultiplied: what it adds, and how much of the stone behind it takes away)
const BODY = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec4 vHue;
void main() {
  float ends = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
  float lit = 1.0 - smoothstep(0.0, 0.6, vUv.x);
  float dark = smoothstep(0.42, 0.9, vUv.x) * (1.0 - 0.3 * smoothstep(0.93, 1.0, vUv.x));
  gl_FragColor = vec4(vec3(0.028, 0.048, 0.125) * lit * lit * vHue.a * ends, 0.7 * dark * vHue.a * ends);
}`;

export function createSeams(THREE) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const attr = (name, w) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(SPAN * w), w);
    geo.setAttribute(name, a);
    return a;
  };
  const at = attr('aAt', 4), hue = attr('aHue', 4), high = attr('aHigh', 1);
  geo.instanceCount = SPAN;
  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;

  const sides = new THREE.InstancedBufferGeometry();
  sides.index = quad.index;
  sides.setAttribute('position', quad.getAttribute('position'));
  sides.setAttribute('uv', quad.getAttribute('uv'));
  const make = (name, w) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(INNER.cols * w), w);
    sides.setAttribute(name, a);
    return a;
  };
  const sideAt = make('aAt', 4), sideHue = make('aHue', 4), sideHigh = make('aHigh', 1);
  sides.instanceCount = INNER.cols;
  const shade = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BODY, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const body = new THREE.Mesh(sides, shade);
  body.frustumCulled = false;
  body.renderOrder = 5;
  mesh.add(body);

  // u: seconds into stage 5; the next stage's clock is 18 behind
  function draw(u, dur, time, calm) {
    const v = u - dur;
    mesh.visible = v > -3.4 && v < -0.05 && !calm;
    if (!mesh.visible) return;
    uniforms.uTime.value = time;
    // hot as it comes out of the beam, and cooling all the way down
    const heat = smooth(-3.4, -2.7, v) * (1 - 0.85 * smooth(-2.1, -0.4, v)) * (1 - smooth(-0.5, -0.05, v));
    const rim = smooth(-2.6, -1.4, v) * (1 - smooth(-0.6, -0.1, v));
    const solid = smooth(-2.4, -1.5, v) * (1 - smooth(-0.35, -0.05, v));
    let n = 0;
    for (let col = 0; col < INNER.cols; col++) {
      const outward = (Math.abs(col - (INNER.cols - 1) / 2) - 0.5) / 4;
      const lock = 0.55 + 0.1 * outward;
      const travel = smooth(-1.3 + outward * 0.3, lock - 0.1, v);
      const close = Math.pow(clamp(v - lock + 1), 2.6);
      const swell = smooth(-2.7 + outward * 0.4, -1.3 + outward * 0.4, v);
      const wide = lerp(lerp(0.14, 1.75, swell), BLOCK.w / INNER.cols, close);
      const x = lerp(innerRod(col, 0)[0], D[0] - BLOCK.w / 2 + (col + 0.5) * (BLOCK.w / INNER.cols), close);
      const z = lerp(INNER_Z, D[2] + BLOCK.front - BLOCK.w / INNER.cols / 2, travel) + wide / 2 + 0.06;
      const y = FLOOR + 1.3 * smooth(lock - 1.3, lock - 0.45, v);
      const strip = (dx, width, colour, strength, tall) => {
        at.array.set([x + dx, y, z, width], n * 4);
        hue.array.set([...colour, strength], n * 4);
        high.array[n] = tall;
        n++;
      };
      sideAt.array.set([x, y, z - 0.01, wide], col * 4);
      sideHue.array.set([0, 0, 0, solid], col * 4);
      sideHigh.array[col] = INNER.height * 0.8;
      // the seam: a little off the middle, each in its own place
      strip((((col * 7) % 5) / 5 - 0.4) * wide * 0.35, 0.4 + 0.4 * heat, [1.0, 0.02 + 0.09 * heat * heat, 0.03], 0.85 * heat, 15 + ((col * 3) % 5) * 1.6);
      // the light from the left is the stronger: it gives each slab a side
      strip(-wide / 2 + 0.06, 0.2, [0.22, 0.38, 1.0], 0.75 * rim, INNER.height * 0.8);
      strip(wide / 2 - 0.05, 0.12, [0.16, 0.24, 0.75], 0.25 * rim, INNER.height * 0.8);
    }
    at.needsUpdate = hue.needsUpdate = high.needsUpdate = true;
    sideAt.needsUpdate = sideHue.needsUpdate = sideHigh.needsUpdate = true;
  }

  return { mesh, draw, dispose() { quad.dispose(); geo.dispose(); sides.dispose(); material.dispose(); shade.dispose(); } };
}
