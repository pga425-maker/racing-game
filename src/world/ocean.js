import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { AREA } from '../course/terrain.js';

// 이어 붙여도 티 안 나는 물결 무늬를 코드로 만든다
function makeWaves(size = 256) {
  const waves = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const f = 2 + Math.floor(rnd() * rnd() * 26);
    const a = rnd() * Math.PI * 2;
    waves.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), rnd() * 6.28, 1 / Math.pow(f, 0.9)]);
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, p, amp] of waves) {
        const c = Math.cos(((kx * x + ky * y) / size) * Math.PI * 2 + p) * amp;
        dx += c * kx;
        dy += c * ky;
      }
      const nx = -dx * 0.045, ny = -dy * 0.045, l = Math.hypot(nx, ny, 1);
      data.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function createOcean(sunDirection, shoreMap) {
  const water = new Water(new THREE.PlaneGeometry(16000, 16000), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: makeWaves(),
    sunDirection: sunDirection.clone(),
    sunColor: 0xfff0d8,
    waterColor: 0x0d4a63,
    distortionScale: 3.2,
    fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  const m = water.material;
  m.uniforms.shoreMap = { value: shoreMap };
  m.uniforms.size.value = 3.2;
  m.fragmentShader = m.fragmentShader
    .replace('uniform vec3 waterColor;', 'uniform vec3 waterColor;\nuniform sampler2D shoreMap;')
    .replace('vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );', `
      vec2 suv = (worldPosition.xz - vec2(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)})) / vec2(${AREA.w.toFixed(1)}, ${AREA.h.toFixed(1)});
      float inside = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
      float depth = mix(10.0, 10.0 - texture2D(shoreMap, clamp(suv, 0.0, 1.0)).r * 14.0, inside);
      float calm = mix(1.5, 0.45, smoothstep(60.0, 1100.0, length(eye - worldPosition.xyz))); // 멀리는 잔잔해서 줄무늬가 안 생긴다
      vec3 surfaceNormal = normalize( noise.xzy * vec3( calm, 1.0, calm ) );`)
    .replace('vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;', `
      float shallow = exp(-max(depth, 0.0) * 0.42);
      vec3 body = mix(waterColor, vec3(0.07, 0.42, 0.44), shallow);
      body = mix(body, vec3(0.38, 0.52, 0.42), smoothstep(1.6, 0.0, depth) * 0.6);
      vec3 scatter = (0.25 + 0.75 * max( 0.0, dot( surfaceNormal, eyeDirection ) )) * body * 1.15;`)
    .replace('vec3 outgoingLight = albedo;', `
      // 바닷가로 밀려오는 거품 줄
      float n1 = noise.x * 0.5 + 0.5, n2 = noise.y * 0.5 + 0.5;
      float wob = depth + (n1 - 0.5) * 2.2;
      float line = smoothstep(0.55, 0.95, sin(wob * 2.1 + time * 0.9 + n2 * 2.0) * 0.5 + 0.5) * smoothstep(4.6, 0.8, wob);
      float edge = smoothstep(1.15, 0.15, wob);
      float foam = clamp((line * 0.75 + edge) * smoothstep(0.25, 0.7, n1 * 0.6 + n2 * 0.6), 0.0, 1.0);
      vec3 outgoingLight = mix(albedo, vec3(0.86, 0.92, 0.93), foam * 0.85);`);
  m.needsUpdate = true;
  water.update = (dt) => (m.uniforms.time.value += dt * 0.9);
  return water;
}
