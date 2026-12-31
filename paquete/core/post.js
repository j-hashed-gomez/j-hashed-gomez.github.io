// World → glass cube over it → bloom → tone map, vignette and film grain.
import * as THREE from '../lib/three.module.min.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createPost(renderer) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(geo);
  quad.frustumCulled = false;
  const cam = new THREE.Camera();
  const pass = (fragmentShader, uniforms, extra = {}) =>
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

  const copy = pass('uniform sampler2D tMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tMap, vUv); }', { tMap: { value: null } });
  const down = pass(/* glsl */`
    uniform sampler2D tMap; uniform vec2 uTexel; uniform float uCut; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tMap, vUv).rgb * 4.0;
      c += texture2D(tMap, vUv + uTexel * vec2(1.0, 1.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
      c += texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
      c /= 8.0;
      float l = max(c.r, max(c.g, c.b));
      c *= max(0.0, l - uCut) / max(l, 1e-4);
      gl_FragColor = vec4(min(c, vec3(12.0)), 1.0);
    }`, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uCut: { value: 0 } });
  const up = pass(/* glsl */`
    uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tMap, vUv).rgb * 4.0;
      c += (texture2D(tMap, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(tMap, vUv - uTexel * vec2(1.0, 0.0)).rgb
          + texture2D(tMap, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(tMap, vUv - uTexel * vec2(0.0, 1.0)).rgb) * 2.0;
      c += texture2D(tMap, vUv + uTexel).rgb + texture2D(tMap, vUv - uTexel).rgb
         + texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tMap, vUv - uTexel * vec2(1.0, -1.0)).rgb;
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const final = pass(/* glsl */`
    uniform sampler2D tMap, tBloom; uniform float uSeed, uAberr, uStrength; varying vec2 vUv;
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec2 d = vUv - 0.5;
      vec2 off = d * dot(d, d) * uAberr;
      vec3 c = vec3(texture2D(tMap, vUv - off).r, texture2D(tMap, vUv).g, texture2D(tMap, vUv + off).b);
      c += texture2D(tBloom, vUv).rgb * uStrength;
      c *= 1.0 - smoothstep(0.18, 0.75, dot(d, d)) * 0.72;
      c = pow(aces(c * 1.05), vec3(1.0 / 2.2));
      float n = fract(sin(dot(gl_FragCoord.xy + uSeed * 17.31, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(c + (n - 0.5) / 128.0, 1.0);
    }`, { tMap: { value: null }, tBloom: { value: null }, uSeed: { value: 0 }, uAberr: { value: 0 }, uStrength: { value: 0.75 } });

  let world = null;
  let main = null;
  let mips = [];
  const target = (w, h, samples) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true });

  function draw(material, to, clear = true) {
    quad.material = material;
    renderer.setRenderTarget(to);
    if (clear) renderer.clear();
    renderer.render(quad, cam);
  }

  return {
    resize(width, height, samples) {
      [world, main, ...mips].forEach((t) => t && t.dispose());
      world = target(width, height, samples);
      main = target(width, height, samples);
      mips = [];
      for (let i = 1; i <= 6; i++) {
        mips.push(new THREE.WebGLRenderTarget(Math.max(1, width >> i), Math.max(1, height >> i), { type: THREE.HalfFloatType, depthBuffer: false }));
      }
    },
    get background() { return world.texture; },
    render(worldScene, cubeScene, camera, { seed, aberration, bloom }) {
      renderer.autoClear = false;
      renderer.setRenderTarget(world);
      renderer.clear();
      renderer.render(worldScene, camera);
      copy.uniforms.tMap.value = world.texture;
      draw(copy, main);
      renderer.render(cubeScene, camera);

      let source = main;
      mips.forEach((m, i) => {
        down.uniforms.tMap.value = source.texture;
        down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        down.uniforms.uCut.value = i ? 0 : 0.78;
        draw(down, m);
        source = m;
      });
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.tMap.value = mips[i].texture;
        up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1], false);
      }
      final.uniforms.tMap.value = main.texture;
      final.uniforms.tBloom.value = mips[0].texture;
      final.uniforms.uSeed.value = seed;
      final.uniforms.uAberr.value = aberration;
      final.uniforms.uStrength.value = bloom * 0.24;
      draw(final, null);
    },
  };
}
