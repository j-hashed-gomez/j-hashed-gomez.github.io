// The shared matter: one instanced mesh whose two vertex states are the old and new worlds.
import * as THREE from '../lib/three.module.min.js';
import { rng } from './math.js';
import { MATTER } from './form.js';

const VERT = /* glsl */`
precision highp float;
attribute vec3 aPA, aSA, aPB, aSB;
attribute vec4 aQA, aCA, aQB, aCB, aSeed;
uniform float uMix, uTime, uCalm;
uniform int uMotionA, uMotionB;
uniform vec3 uOriginA, uOriginB;
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vMotion, vSeed;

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

void main() {
  vec3 pa = aPA, sa = aSA, pb = aPB, sb = aSB;
  vec4 qa = aQA, ca = aCA, qb = aQB, cb = aCB;
  move(uMotionA, uOriginA, pa, sa, qa, ca);
  move(uMotionB, uOriginB, pb, sb, qb, cb);

  float k = clamp(uMix * 1.7 - aSeed.x * 0.7, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  float mid = sin(k * 3.14159265);
  vec3 p = mix(pa, pb, k);
  vec3 s = mix(sa, sb, k);
  vec4 q = normalize(mix(qa, dot(qa, qb) < 0.0 ? -qb : qb, k));
  vec4 c = mix(ca, cb, k);

  if (uCalm < 0.5 && mid > 0.0) {
    vec3 axis = mix(uOriginA, uOriginB, k);
    vec2 out2 = p.xy - axis.xy;
    float ang = aSeed.y * 6.2832 + k * 2.6;
    p.xy += normalize(out2 + 0.001) * mid * (1.6 + aSeed.z * 3.0) + vec2(cos(ang), sin(ang)) * mid * 1.4;
    s = mix(s, vec3(min(s.x, 0.16), min(s.y, 0.16), max(s.z, 0.5 + aSeed.z)), mid * 0.75);
    c.a += mid * aSeed.w * aSeed.w * 0.6;
    c.rgb *= 1.0 - mid * 0.45 * smoothstep(0.5, 1.0, dot(c.rgb, vec3(0.33)));
    s *= mix(1.0, smoothstep(2.0, 9.0, distance(p, cameraPosition)), mid);
    q = normalize(mix(q, vec4(0.0, 0.0, 0.0, 1.0), mid));
  }

  vec3 local = turn(q, position * s);
  vec4 world = vec4(p + local, 1.0);
  vNormal = turn(q, normal);
  vWorld = world.xyz;
  vLocal = position;
  vSize = s;
  vColor = c;
  vSeed = aSeed.w;
  vMotion = float(k < 0.5 ? uMotionA : uMotionB);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uTime, uDensity;
uniform vec3 uKey, uRim, uFog;
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vMotion, vSeed;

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
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  vec3 col = base * (0.10 + uKey * diff * 0.55) + uRim * (fres * 0.05 + spec * 0.18);
  col += (base * 1.6 + uRim * 0.035) * edge * (0.35 + 0.65 * diff);
  col += base * vColor.a * (1.0 + edge);

  int motion = int(vMotion + 0.5);
  if (motion == 6 && abs(n.y) < 0.5) {
    // lit windows
    vec2 g = vec2(dot(vLocal.xz * vSize.xz, vec2(abs(n.z), abs(n.x))), vLocal.y * vSize.y);
    vec2 cell = floor(g * vec2(5.0, 6.0) + 0.5);
    vec2 f = abs(fract(g * vec2(5.0, 6.0) + 0.5) - 0.5);
    float h = fract(sin(dot(cell + floor(vWorld.xz * 0.6), vec2(12.9898, 78.233)) + vSeed * 17.0) * 43758.5453);
    float lit = step(0.72, h) * step(f.x, 0.26) * step(f.y, 0.22);
    col += mix(vec3(1.0, 0.55, 0.18), vec3(0.2, 0.75, 1.0), step(0.91, h)) * lit * 0.85;
  }
  if (motion == 2 && n.y > 0.5) {
    // the flap of an envelope
    float line = abs(vLocal.z + 0.5 - abs(vLocal.x) * 1.1 - 0.05);
    col += base * (1.0 - smoothstep(0.0, max(0.05, fwidth(line) * 1.5), line)) * 1.8;
  }

  float f = 1.0 - exp(-pow(dist * uDensity, 1.6));
  col = mix(col, uFog, f);
  gl_FragColor = vec4(col, 1.0);
}`;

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
      uMix: { value: 0 }, uTime: { value: 0 }, uCalm: { value: 0 }, uDensity: { value: 0.03 },
      uMotionA: { value: 0 }, uMotionB: { value: 0 },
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
