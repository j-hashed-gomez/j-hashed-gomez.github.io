// Sky, dust for depth, and the line of light the whole journey leaves behind.
import * as THREE from '../lib/three.module.min.js';
import { rng, smooth } from './math.js';
import { pointAt, journeyPoint, ANCHORS } from './path.js';
import { ERA_COLORS } from '../scenes/worlds.js';

export function createSky() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uBg: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1.6 }, uHorizon: { value: 0.5 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 uBg, uHaze;
      uniform vec2 uFocus;
      uniform float uAspect, uHorizon;
      varying vec2 vUv;
      void main() {
        vec2 d = (vUv - uFocus) * vec2(uAspect, 1.0);
        float halo = exp(-dot(d, d) * 3.2);
        float band = exp(-pow(abs((vUv.y - uHorizon) * 3.4), 2.0));
        gl_FragColor = vec4(uBg + uHaze * (halo * 0.9 + band * 0.45), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms: material.uniforms };
}

export function createDust() {
  const N = 4200;
  const r = rng(5150);
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = pointAt((i / N) * 9.3 - 0.2);
    pos.set([p[0] + (r() - 0.5) * 46, p[1] + (r() - 0.5) * 26, p[2] + (r() - 0.5) * 9], i * 3);
    size[i] = 0.02 + Math.pow(r(), 4) * 0.09;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color() }, uScale: { value: 800 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float size;
      uniform float uScale, uTime;
      varying float vA;
      void main() {
        vec3 p = position + vec3(sin(uTime * 0.13 + position.z), cos(uTime * 0.11 + position.x), 0.0) * 0.35;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = size * uScale / -mv.z;
        gl_PointSize = clamp(px, 1.0, 26.0);
        vA = smoothstep(1.0, 4.0, -mv.z) * (1.0 - smoothstep(25.0, 70.0, -mv.z)) * min(1.0, px) / (1.0 + px * 0.12);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor * smoothstep(0.5, 0.1, d) * vA, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return { mesh: points, uniforms: material.uniforms };
}

export function createJourney(vertical) {
  const curve = new THREE.Curve();
  curve.getPoint = (k, target = new THREE.Vector3()) => target.fromArray(journeyPoint(k * 9, vertical));
  const geo = new THREE.TubeGeometry(curve, 1200, 1.1, 8, false);
  const uv = geo.attributes.uv;
  const colors = new Float32Array(uv.count * 3);
  const a = new THREE.Color();
  const b = new THREE.Color();
  for (let i = 0; i < uv.count; i++) {
    const s = uv.getX(i) * 9;
    a.set(`#${ERA_COLORS[Math.floor(s)]}`).lerp(b.set(`#${ERA_COLORS[Math.min(9, Math.ceil(s))]}`), s % 1);
    colors.set([a.r, a.g, a.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexColors: true,
    uniforms: { uReveal: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vC; varying float vS; void main(){ vC = color; vS = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float uReveal, uTime;
      varying vec3 vC;
      varying float vS;
      void main() {
        // drawn from the far past towards the arrival
        float drawn = smoothstep(vS - 0.04, vS, uReveal * 1.05);
        float pulse = pow(fract(vS * 2.0 - uTime * 0.2), 14.0);
        gl_FragColor = vec4(vC * (0.85 + pulse * 2.4) * drawn * smoothstep(0.0, 0.15, uReveal), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms: material.uniforms };
}

// Each era leaves a ring on the line, where it happened. They only exist in the final view.
export function createRings(vertical) {
  const geo = new THREE.TorusGeometry(9, 0.8, 8, 64);
  const group = new THREE.Group();
  const rings = ANCHORS.map((anchor, i) => {
    const material = new THREE.MeshBasicMaterial({ color: `#${ERA_COLORS[i]}`, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(geo, material);
    ring.position.fromArray(journeyPoint(i, vertical));
    group.add(ring);
    return ring;
  });
  return {
    mesh: group,
    update(reveal, camera) {
      group.visible = reveal > 0.55;
      rings.forEach((ring, i) => {
        ring.quaternion.copy(camera.quaternion);
        ring.material.opacity = smooth(0.55 + i * 0.035, 0.7 + i * 0.035, reveal);
      });
    },
  };
}
