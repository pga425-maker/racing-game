import * as THREE from 'three';
import { REFLECT_ONLY } from '../world/reflections.js';

const v = new THREE.Vector3();

// 곡선을 따라 단면을 쭉 밀어서 길쭉한 면을 만든다. section: [[side, height], ...]
function extrude(path, section, { flip = false, chunk = 60 } = {}) {
  const parts = [];
  for (let from = 0; from < path.count; from += chunk) {
    const to = Math.min(from + chunk, path.count);
    const pos = [], uv = [], idx = [];
    const m = section.length;
    for (let i = from; i <= to; i++) {
      const k = path.wrap(i);
      for (const [side, h] of section) {
        v.copy(path.points[k]).addScaledVector(path.lefts[k], side).addScaledVector(path.ups[k], h);
        pos.push(v.x, v.y, v.z);
        uv.push(side, i * path.ds);
      }
    }
    for (let i = 0; i < to - from; i++) {
      for (let j = 0; j < m - 1; j++) {
        const a = i * m + j, b = a + m;
        if (flip) idx.push(a, b, a + 1, a + 1, b, b + 1);
        else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  return parts;
}

export function createRoad(path, tex) {
  const group = new THREE.Group();
  const { roadHalf } = path.cfg;
  const wall = roadHalf + path.cfg.shoulder;

  const mat = new THREE.MeshStandardMaterial({ map: tex.asphalt, normalMap: tex.asphaltNormal, roughnessMap: tex.asphaltArm, normalScale: new THREE.Vector2(0.8, 0.8) });
  for (const t of [tex.asphalt, tex.asphaltNormal, tex.asphaltArm]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 4, 1 / 4);
    t.anisotropy = 16;
  }
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vRoad;
        float band(float x, float c, float w) { float a = fwidth(x) * 0.8 + 0.004; return smoothstep(w + a, w - a, abs(x - c)) * min(1.0, w * 2.2 / a); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float big = texture2D(map, vMapUv * 0.043).g;
        float fine = diffuseColor.g;
        diffuseColor.rgb = vec3(0.062, 0.063, 0.067) * (0.35 + fine * 3.2) * (0.65 + big * 1.9);
        float sd = vRoad.x, along = vRoad.y;
        // 차가 자주 지나간 자리
        float worn = exp(-pow((abs(abs(sd) - 4.0) - 0.85) / 0.45, 2.0));
        diffuseColor.rgb *= 1.0 - 0.22 * worn;
        float dash = smoothstep(0.02, 0.06, fract(along / 9.0)) * smoothstep(0.42, 0.38, fract(along / 9.0));
        dash = mix(dash, 0.36, smoothstep(2.0, 9.0, fwidth(along)));
        float paint = band(sd, 0.0, 0.085) * dash + band(abs(sd), 4.0, 0.06) * dash * 0.0 + band(abs(sd), ${(roadHalf - 0.35).toFixed(2)}, 0.09);
        paint *= 0.72 + fine * 1.1;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74), clamp(paint, 0.0, 1.0));
        // 갓길 흙먼지
        float dust = smoothstep(${(roadHalf - 0.1).toFixed(2)}, ${(wall - 0.2).toFixed(2)}, abs(sd) + (big - 0.3) * 1.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.25, 0.17) * (0.5 + fine * 2.0), dust * 0.85);`);
  };
  mat.roughness = 1.25;
  mat.envMapIntensity = 0.7;
  const half = wall + 0.7;
  for (const g of extrude(path, [[half, -0.12], [wall, 0], [roadHalf, 0], [0, 0], [-roadHalf, 0], [-wall, 0], [-half, -0.12]])) {
    // 단면은 왼쪽에서 오른쪽으로 간다
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 가드레일: W 모양 철판
  const steel = new THREE.MeshStandardMaterial({ color: 0xaeb4b8, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide });
  const shape = [[0.05, 0.42], [-0.03, 0.47], [-0.03, 0.53], [0.05, 0.6], [-0.03, 0.67], [-0.03, 0.73], [0.05, 0.78]];
  for (const s of [1, -1]) {
    for (const g of extrude(path, shape.map(([o, h]) => [s * (wall + 0.05 + o), h]))) {
      const mesh = new THREE.Mesh(g, steel);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(1);
      mesh.layers.enable(REFLECT_ONLY);
      group.add(mesh);
    }
  }
  return group;
}
