import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRandom, noise } from '../core/random.js';

// 나무, 덤불, 풀. 잎은 그림 한 장을 여러 방향으로 겹쳐서 만든다. 그림도 코드로 그린다.
const wind = { value: 0 };
export const blow = (dt) => (wind.value = (wind.value + dt) % 1000);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// 투명한 곳의 색도 잎 색으로 채워서 가장자리가 검게 보이지 않게 한다
function leafTexture(c, g, back) {
  const { width: w, height: h } = c;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const data = new Uint8Array(d.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = d[i + 3];
      for (let k = 0; k < 3; k++) data[o + k] = a > 8 ? d[i + k] : back[k];
      data[o + 3] = a;
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function clusterTexture() {
  const S = 512, [c, g] = canvas(S, S), rnd = makeRandom(31);
  g.lineCap = 'round';
  // 가지 몇 개에서 잎이 뻗는다. 뒤쪽 어두운 잎부터 그린다
  for (let layer = 0; layer < 3; layer++) {
    for (let b = 0; b < 26; b++) {
      const dir = rnd() * Math.PI * 2, reach = S * (0.24 + rnd() * 0.22);
      const bx = S / 2 + (rnd() - 0.5) * S * 0.22, by = S / 2 + (rnd() - 0.5) * S * 0.22;
      g.strokeStyle = 'rgb(82,70,44)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(dir) * reach * 0.85, by + Math.sin(dir) * reach * 0.85);
      g.stroke();
      for (let i = 0; i < 24; i++) {
        const t = 0.15 + (i / 24) * 0.85, side = i % 2 ? 1 : -1;
        const x = bx + Math.cos(dir) * reach * t, y = by + Math.sin(dir) * reach * t;
        const turn = dir + side * (0.5 + rnd() * 0.7), len = S * (0.027 + rnd() * 0.02);
        const light = 0.34 + layer * 0.22 + rnd() * 0.34;
        g.save();
        g.translate(x, y);
        g.rotate(turn);
        g.fillStyle = `rgb(${112 * light + rnd() * 20},${130 * light + rnd() * 12},${66 * light})`;
        g.beginPath();
        g.ellipse(len * 0.8, 0, len, len * 0.36, 0, 0, 6.29);
        g.fill();
        g.strokeStyle = `rgba(210,220,140,${0.16 + 0.1 * layer})`;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(len * 1.7, 0);
        g.stroke();
        g.restore();
      }
    }
  }
  return leafTexture(c, g, [66, 78, 38]);
}

function grassTexture() {
  const W = 512, H = 256, [c, g] = canvas(W, H), rnd = makeRandom(12);
  for (let i = 0; i < 210; i++) {
    const x = W * (0.06 + rnd() * 0.88), edge = 1 - Math.abs(x / W - 0.5) * 1.2;
    const h = H * (0.3 + rnd() * 0.65) * edge, lean = (rnd() - 0.5) * 90, w = 2.4 + rnd() * 3.2;
    const dry = rnd(), k = 0.62 + rnd() * 0.45;
    const tip = dry > 0.42 ? [214, 190, 124] : [150, 160, 78], root = dry > 0.42 ? [128, 110, 62] : [76, 88, 38];
    const fill = g.createLinearGradient(0, H, 0, H - h);
    fill.addColorStop(0, `rgb(${root.map((v) => v * k)})`);
    fill.addColorStop(1, `rgb(${tip.map((v) => v * k)})`);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x - w, H);
    g.quadraticCurveTo(x - w * 0.6, H - h * 0.55, x + lean, H - h);
    g.quadraticCurveTo(x + w * 0.9, H - h * 0.5, x + w, H);
    g.fill();
    if (dry > 0.86) { // 이삭
      g.fillStyle = `rgb(${tip.map((v) => v * k * 1.05)})`;
      g.beginPath();
      g.ellipse(x + lean, H - h + 6, 3.4, 13, lean * 0.006, 0, 6.29);
      g.fill();
    }
  }
  return leafTexture(c, g, [138, 124, 72]);
}

function barkTexture() {
  const [c, g] = canvas(64, 128), rnd = makeRandom(8);
  g.fillStyle = '#6d5a48';
  g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 240; i++) {
    g.fillStyle = rnd() < 0.55 ? 'rgba(38,28,20,.4)' : 'rgba(176,152,126,.28)';
    g.fillRect(rnd() * 64, rnd() * 128, 1 + rnd() * 3, 5 + rnd() * 22);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// sway: 1m 높이에서 흔들리는 정도, thin: 뒤에서 오는 햇빛이 비치는 정도
function leafMaterial(map, { sway, thin }) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true, envMapIntensity: 0.8 });
  m.customProgramCacheKey = () => `leaf-${sway}-${thin}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float gust = sin(uWind * 1.3 + root.x * 0.05 + root.z * 0.07) * 0.6 + sin(uWind * 2.9 + root.x * 0.3 + position.x * 1.3 + position.y) * 0.4;
          transformed.xz += vec2(0.8, 0.6) * gust * max(position.y, 0.0) * ${sway.toFixed(4)};
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - 1\.0/, '1.0')) // 잎 앞뒤가 같은 쪽 빛을 받는다
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          float through = pow(saturate(dot(normalize(vViewPosition), -directionalLights[0].direction)), 2.0) * 0.8 + 0.2;
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.15, 0.5) * directionalLights[0].color * through * ${thin.toFixed(3)} * vColor.r;
        #endif`);
  };
  return m;
}

// 잎 그림 한 장. out: 덩어리 가운데에서 바깥쪽
function card(at, out, size, rnd, shade) {
  const g = new THREE.PlaneGeometry(size, size);
  const n = out.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.5)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rnd() * 6.28));
  g.applyQuaternion(q).translate(at.x, at.y, at.z);
  const normal = [], color = [];
  for (let i = 0; i < 4; i++) {
    normal.push(out.x, out.y, out.z); // 덩어리 전체가 둥글게 빛을 받는다
    color.push(shade, shade, shade);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}

// blobs: [x, y, z, 반지름, 잎 그림 수]
function crown(blobs, flat, size, seed) {
  const rnd = makeRandom(seed), cards = [];
  const mid = new THREE.Vector3();
  for (const [x, y, z] of blobs) mid.add(new THREE.Vector3(x, y, z));
  mid.divideScalar(blobs.length);
  const low = Math.min(...blobs.map((b) => b[1] - b[3] * flat)), high = Math.max(...blobs.map((b) => b[1] + b[3] * flat));
  for (const [x, y, z, r, count] of blobs) {
    for (let i = 0; i < count; i++) {
      const t = Math.acos(1 - 2 * ((i + 0.5) / count)), f = i * 2.39996 + rnd() * 0.5; // 고르게 퍼뜨린다
      const dir = new THREE.Vector3(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f));
      const at = dir.clone().multiplyScalar(r * (0.55 + rnd() * 0.4)).multiply(new THREE.Vector3(1, flat, 1)).add(new THREE.Vector3(x, y, z));
      const out = at.clone().sub(mid).normalize().multiplyScalar(0.7).add(dir).add(new THREE.Vector3(0, 0.25, 0)).normalize();
      const shade = 0.42 + 0.58 * Math.min(1, Math.max(0, (at.y - low) / (high - low))) ** 0.8;
      cards.push(card(at, out, size * r * (0.85 + rnd() * 0.35), rnd, shade));
    }
  }
  return mergeGeometries(cards);
}

function trunk(limbs) {
  const parts = limbs.map(([x0, y0, z0, x1, y1, z1, r0, r1]) => {
    const from = new THREE.Vector3(x0, y0, z0), dir = new THREE.Vector3(x1, y1, z1).sub(from), len = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, true).translate(0, len / 2, 0);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(x0, y0, z0);
  });
  return mergeGeometries(parts);
}

export function createFoliage() {
  const leaves = clusterTexture();
  const treeLeaf = leafMaterial(leaves, { sway: 0.012, thin: 0.055 });
  const bushLeaf = leafMaterial(leaves, { sway: 0.03, thin: 0.05 });
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 });

  // 바닷바람에 옆으로 퍼진 소나무, 둥근 나무
  const trees = [
    {
      crown: crown([[0, 4.5, 0, 1.75, 27], [1.5, 4.1, 0.4, 1.35, 20], [-1.35, 4.2, 0.6, 1.4, 20], [0.1, 4.15, -1.4, 1.3, 18]], 0.5, 1.05, 3),
      trunk: trunk([[0, -0.4, 0, 0.12, 2.6, 0.05, 0.24, 0.16], [0.12, 2.5, 0.05, -0.15, 4.4, 0, 0.16, 0.07], [0.12, 2.5, 0.05, 1.4, 4.1, 0.4, 0.11, 0.04], [0.1, 2.3, 0.05, -1.2, 4.1, 0.5, 0.11, 0.04]]),
    },
    {
      crown: crown([[0, 3.7, 0, 1.6, 28], [0.5, 4.8, 0.2, 1.15, 18], [-0.9, 3.4, 0.5, 1.15, 17], [0.8, 3.1, -0.6, 1.1, 17]], 0.92, 1.05, 9),
      trunk: trunk([[0, -0.4, 0, 0.05, 2.3, 0, 0.2, 0.14], [0.05, 2.2, 0, 0.3, 4.4, 0.1, 0.14, 0.05], [0.05, 1.9, 0, -0.8, 3.4, 0.4, 0.09, 0.04]]),
    },
  ];
  const bush = crown([[0, 0.4, 0, 0.62, 18], [0.52, 0.26, 0.2, 0.45, 12], [-0.45, 0.3, 0.25, 0.48, 12]], 0.85, 1.25, 15);

  // 풀: 그림 세 장을 엇갈려 세운다
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(1.5, 0.75).translate(0, 0.36, 0.12).rotateY((i * Math.PI) / 3 + 0.3);
    const p = g.attributes.position;
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [0, 1, 0]).flat(), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, k) => Array(3).fill(p.getY(k) > 0.3 ? 1 : 0.55)).flat(), 3));
    blades.push(g);
  }
  return {
    trees, bush, treeLeaf, bushLeaf, bark,
    grass: mergeGeometries(blades),
    grassLeaf: leafMaterial(grassTexture(), { sway: 0.1, thin: 0.05 }),
  };
}

// 모서리가 깨진 바위
export function rockGeometry(seed = 21) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position, v = new THREE.Vector3(), rnd = makeRandom(seed);
  const cuts = Array.from({ length: 11 }, () => [new THREE.Vector3(rnd() - 0.5, rnd() - 0.4, rnd() - 0.5).normalize(), 0.62 + rnd() * 0.26]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of cuts) v.addScaledVector(n, -Math.max(0, v.dot(n) - d) * 0.92); // 평평하게 깎인 면
    const k = 0.94 + 0.16 * noise(v.x * 4 + seed, v.y * 4 + v.z * 3);
    p.setXYZ(i, v.x * k, v.y * k * 0.8, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}
