import * as THREE from 'three';
import { fbm, noise } from '../core/random.js';

// 뾰족한 능선 모양 잡음 (-0.5~0.5)
const ridge = (x, z) => {
  const a = 1 - Math.abs(noise(x, z) * 2 - 1);
  const b = 1 - Math.abs(noise(x * 2.3 + 11, z * 2.3 + 5) * 2 - 1);
  return a * 0.65 + b * 0.35 - 0.5;
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const AREA = { x0: -760, z0: -520, w: 1520, h: 1000 };

// 도로와의 거리에 따라 땅 높이를 정한다. 왼쪽은 절벽과 언덕, 오른쪽은 바다로 내려간다.
export function makeHeight(path) {
  const wall = path.cfg.roadHalf + path.cfg.shoulder;
  const { points, lefts, count } = path;
  const px = Float32Array.from(points, (p) => p.x);
  const pz = Float32Array.from(points, (p) => p.z);

  const locate = (x, z) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < count; i += 4) {
      const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (d < bd) (bd = d), (best = i);
    }
    for (let k = -3; k <= 3; k++) {
      const i = path.wrap(best + k);
      const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (d < bd) (bd = d), (best = i);
    }
    const l = lefts[best];
    const inner = (x - px[best]) * l.x + (z - pz[best]) * l.z > 0;
    return { index: best, dist: Math.sqrt(bd), inner };
  };

  // e = 가드레일에서 바깥으로 떨어진 거리
  const profile = (x, z, e, inner, index) => {
    const edge = points[index].y + lefts[index].y * (inner ? wall : -wall) - 0.12;
    const rough = fbm(x * 0.07, z * 0.07, 4) - 0.5;
    const fine = fbm(x * 0.28 + 40, z * 0.28, 3) - 0.5;
    const crag = ridge(x * 0.11 + 70, z * 0.11);
    if (inner) {
      const open = smooth(0.34, 0.62, noise(x * 0.0085 + 3, z * 0.0085 + 8));
      const cliff = 4 + open * 17;
      const begin = 2.2 + noise(x * 0.05, z * 0.05) * 3;
      const rise = smooth(begin, begin + 6 + cliff * 0.35, e + rough * 5);
      const hill = smooth(12, 120, e) * (16 + 26 * fbm(x * 0.006, z * 0.006, 3));
      const face = rise * (1 - smooth(16, 30, e));
      return edge + rise * cliff + hill + (rough * 7 + fine * 3 + crag * 6.5) * face + (rough * 5 + fine * 1.2) * smooth(14, 30, e) + smooth(0, 4, e) * fine * 0.8;
    }
    const cove = smooth(0.5, 0.72, noise(x * 0.007 + 31, z * 0.007 + 5)); // 1이면 모래사장 쪽
    const begin = 3 + noise(x * 0.045 + 9, z * 0.045) * 7;
    const wide = 11 + cove * 24;
    const drop = smooth(begin, begin + wide, e + rough * 7);
    const floor = 1.6 - smooth(begin + wide - 4, begin + wide + 60, e) * 11 + rough * 3;
    const y = edge + (floor - edge) * drop;
    const face = Math.sin(Math.min(1, Math.max(0, drop)) * Math.PI);
    return y + (rough * 8 + fine * 3 + crag * 7) * face - smooth(0, begin, e) * 0.5 + smooth(0.5, 3, e) * fine * 0.7;
  };

  const height = (x, z) => {
    const { index, dist, inner } = locate(x, z);
    return profile(x, z, Math.max(0, dist - wall), inner, index);
  };
  return { wall, locate, profile, height };
}

export function createTerrain(path, field, material) {
  const group = new THREE.Group();
  const { wall, locate, profile } = field;

  // 1) 길 옆 띠: 촘촘해서 절벽이 또렷하다
  const RIBBON = [0, 1.2, 2.6, 4.2, 6, 8, 10.2, 12.6, 15.4, 18.6, 22.2, 26.5, 32];
  const CH = 60;
  for (const side of [1, -1]) {
    for (let from = 0; from < path.count; from += CH) {
      const to = Math.min(from + CH, path.count);
      const pos = [], edge = [], idx = [];
      for (let i = from; i <= to; i++) {
        const k = path.wrap(i);
        const p = path.points[k], l = path.lefts[k];
        const len = Math.hypot(l.x, l.z);
        RIBBON.forEach((e) => {
          const x = p.x + (l.x / len) * side * (wall + e);
          const z = p.z + (l.z / len) * side * (wall + e);
          pos.push(x, profile(x, z, e, side > 0, k), z);
          edge.push(e);
        });
      }
      const m = RIBBON.length;
      for (let i = 0; i < to - from; i++) {
        for (let j = 0; j < m - 1; j++) {
          const a = i * m + j, b = a + m;
          if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
          else idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      group.add(build(pos, edge, idx, material));
    }
  }

  // 2) 나머지 넓은 땅
  const cell = 8;
  const nx = Math.round(AREA.w / cell), nz = Math.round(AREA.h / cell);
  const pos = [], edge = [], idx = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = AREA.x0 + i * cell, z = AREA.z0 + j * cell;
      const n = locate(x, z);
      const e = n.dist - wall;
      let y = profile(x, z, Math.max(0, e), n.inner, n.index);
      y -= (1 - smooth(18, 29, e)) * 5; // 띠 아래로 숨긴다
      if (e < 12) y -= 6;
      pos.push(x, y, z);
      edge.push(Math.max(8, e));
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      const low = Math.max(pos[a * 3 + 1], pos[a * 3 + 4], pos[b * 3 + 1], pos[b * 3 + 4]);
      if (low < -7) continue; // 깊은 바다 밑은 안 그린다
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  group.add(build(pos, edge, idx, material));
  return group;
}

function build(pos, edge, idx, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

// loose: 땅에서 떨어진 바위용. 풀과 흙이 섞이지 않는다
export function terrainMaterial({ rock, rockNormal }, loose = false) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  mat.customProgramCacheKey = () => `land-${loose}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tRock = { value: rock };
    sh.uniforms.tRockN = { value: rockNormal };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (loose ? '' : 'attribute float aEdge;\n') + 'varying float vEdge;\nvarying vec3 vW;\nvarying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (loose
        ? 'mat4 toWorld = modelMatrix * instanceMatrix; vEdge = 50.0; vW = (toWorld * vec4(position, 1.0)).xyz; vWN = mat3(toWorld) * normal;'
        : 'vEdge = aEdge; vW = position; vWN = normal;'));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tRock, tRockN;
        varying float vEdge; varying vec3 vW; varying vec3 vWN;
        vec3 triWeights() { vec3 b = pow(abs(normalize(vWN)), vec3(4.0)); return b / (b.x + b.y + b.z); }
        vec3 tri(sampler2D t, float s, vec3 b) {
          return texture2D(t, vW.zy * s).rgb * b.x + texture2D(t, vW.xz * s).rgb * b.y + texture2D(t, vW.xy * s).rgb * b.z;
        }`)
      .replace('#include <map_fragment>', `
        vec3 tw = triWeights();
        float d1 = dot(tri(tRock, 0.23, tw), vec3(3.4));
        float d2 = dot(tri(tRock, 0.031, tw), vec3(3.4));
        float d3 = dot(texture2D(tRock, vW.xz * 0.0071).rgb, vec3(3.4));
        float up = normalize(vWN).y;
        float strata = sin(vW.y * 1.7 + d2 * 5.0 + vW.x * 0.03) * 0.5 + 0.5;
        vec2 cq = vec2(vW.x * 0.35 + vW.z * 0.35, vW.y * 0.5) + (d2 - 1.0) * 1.3;
        float n0 = dot(tri(tRock, 0.011, tw), vec3(3.4));
        float crack = smoothstep(0.0, 0.16, abs(sin(cq.y * 2.1 + sin(cq.x * 1.3) * 1.2))) * smoothstep(0.0, 0.10, abs(sin(cq.x * 1.55 + sin(cq.y * 1.1) * 1.6)));
        vec3 rockC = mix(vec3(0.27, 0.205, 0.15), vec3(0.50, 0.42, 0.33), clamp(d2 * 1.1 - 0.55 + strata * 0.35, 0.0, 1.0));
        rockC = mix(rockC, vec3(0.42, 0.26, 0.13), smoothstep(1.02, 1.25, n0) * 0.6);
        float band = smoothstep(0.25, 0.85, sin(vW.y * 0.62 + n0 * 4.5 + d2 * 1.4) * 0.5 + 0.5); // 지층
        rockC = mix(rockC, vec3(0.54, 0.44, 0.33), band * 0.4);
        rockC = mix(rockC, vec3(0.30, 0.29, 0.27), smoothstep(0.92, 0.74, n0) * 0.35); // 회색 바위가 섞인 곳
        rockC *= (0.38 + d1 * 0.52) * mix(0.74, 1.0, crack);
        vec3 grassC = mix(vec3(0.165, 0.18, 0.055), vec3(0.37, 0.31, 0.13), clamp(d3 * 1.5 - 0.9 + d2 * 0.35, 0.0, 1.0)) * (0.35 + d1 * 0.62);
        vec3 dirtC = vec3(0.40, 0.29, 0.19) * (0.5 + d1 * 0.45);
        vec3 sandC = vec3(0.66, 0.55, 0.39) * (0.75 + d1 * 0.2);
        float g = smoothstep(0.6, 0.82, up + (d2 - 1.0) * 0.2)${loose ? ' * 0.25' : ''};
        vec3 col = mix(rockC, grassC, g);
        col = mix(dirtC, col, smoothstep(0.6, 3.4, vEdge + (d2 - 1.0) * 1.6));
        float beach = (1.0 - smoothstep(1.6, 3.6, vW.y + (d2 - 1.0))) * smoothstep(0.6, 0.85, up);
        col = mix(col, sandC, beach);
        col *= mix(0.42, 1.0, smoothstep(-0.3, 1.1, vW.y)); // 물에 젖은 부분
        diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 nn = tri(tRockN, 0.12, tw) * 2.0 - 1.0;
        vec3 n2 = tri(tRockN, 0.027, tw) * 2.0 - 1.0;
        vec3 bump = vec3(nn.x + n2.x * 1.4, nn.y + n2.y * 1.4, 0.0) * mix(1.25, 0.5, g);
        normal = normalize(normal + (viewMatrix * vec4(bump.x, bump.y * 0.5, bump.y, 0.0)).xyz);`);
  };
  return mat;
}

// 바닷물 색과 거품에 쓰는 바닥 높이 지도
export function createShoreMap(field) {
  const w = 512, h = 336;
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = AREA.x0 + ((i + 0.5) / w) * AREA.w, z = AREA.z0 + ((j + 0.5) / h) * AREA.h;
      const y = field.height(x, z);
      data[j * w + i] = Math.max(0, Math.min(255, ((y + 10) / 14) * 255));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
