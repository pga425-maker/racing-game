import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRandom, noise } from '../core/random.js';
import { REFLECT_ONLY } from '../world/reflections.js';

const CHUNKS = 36; // 잘게 나눌수록 안 보이는 구간을 덜 그린다

function blob(r, detail, seed, squash = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.72 + 0.56 * noise(x * 2.3 / r + seed, y * 2.3 / r + z * 1.7 / r + seed * 2);
    p.setXYZ(i, x * k, y * k * squash, z * k);
  }
  return g;
}

// 부위별 색을 넣는다. 아래쪽은 어둡게 해서 그늘진 느낌을 준다
function paint(g, color, dark = 0.45) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const c = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length / 3; i++) {
    const t = (g.attributes.position.getY(i) - min.y) / Math.max(0.001, max.y - min.y);
    const k = dark + (1 - dark) * t;
    arr.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function bushGeometry() {
  const parts = [];
  for (const [x, y, z, r, s] of [[0, 0.35, 0, 0.6, 1], [0.5, 0.25, 0.2, 0.42, 5], [-0.42, 0.28, 0.25, 0.46, 9]]) {
    parts.push(paint(blob(r, 1, s, 0.9).translate(x, y, z), 0x7f9044, 0.55));
  }
  return mergeGeometries(parts);
}

function grassGeometry() {
  const pos = [], col = [];
  const rnd = makeRandom(5);
  const a = new THREE.Color(0x6a6a30), b = new THREE.Color(0xc2a868);
  for (let i = 0; i < 9; i++) {
    const t = rnd() * 6.28, r = rnd() * 0.22, h = 0.35 + rnd() * 0.45, w = 0.035, lean = 0.12 + rnd() * 0.22;
    const x = Math.cos(t) * r, z = Math.sin(t) * r, px = -Math.sin(t) * w, pz = Math.cos(t) * w;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(t) * lean, h, z + Math.sin(t) * lean);
    col.push(a.r, a.g, a.b, a.r, a.g, a.b, b.r, b.g, b.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function treeGeometry() {
  const parts = [paint(new THREE.CylinderGeometry(0.12, 0.22, 3.6, 6).translate(0, 1.8, 0), 0x5b4632, 0.8)];
  for (const [x, y, z, r, s] of [[0, 4.1, 0, 1.7, 2], [1.2, 3.7, 0.4, 1.2, 6], [-1.1, 3.8, 0.5, 1.25, 8], [0.1, 3.7, -1.2, 1.2, 11], [0.3, 4.8, 0.2, 1.1, 14]]) {
    parts.push(paint(blob(r, 1, s, 0.62).translate(x, y, z), 0x7d9a4c, 0.45));
  }
  return mergeGeometries(parts);
}

function rockGeometry() {
  return paint(blob(1, 2, 21, 0.75), 0x9a8064, 0.6);
}

// 놓을 곳 목록을 구간별로 나눠 한꺼번에 그린다
function scatter(group, geometry, material, items, { shadow = false, layer = 1, mirror = false } = {}) {
  const buckets = new Map();
  for (const it of items) {
    const list = buckets.get(it.chunk) ?? [];
    list.push(it);
    buckets.set(it.chunk, list);
  }
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.layers.set(layer);
    if (mirror) mesh.layers.enable(REFLECT_ONLY); // 차에 비친다
    group.add(mesh);
  }
}

export function createScenery(path, field) {
  const group = new THREE.Group();
  const rnd = makeRandom(20);
  const { wall, height } = field;
  const chunkOf = (s) => Math.floor((s / path.length) * CHUNKS);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), p = new THREE.Vector3();

  const plant = (s, side, size, tint, sink = 0.08) => {
    path.at(s, side, p);
    p.y = height(p.x, p.z) - sink * size;
    if (p.y < 1.8) return null;
    q.setFromAxisAngle(Y, rnd() * 6.28);
    sc.set(size * (0.85 + rnd() * 0.3), size * (0.8 + rnd() * 0.4), size * (0.85 + rnd() * 0.3));
    return { chunk: chunkOf(s), matrix: new THREE.Matrix4().compose(p, q, sc), color: tint };
  };
  const green = () => new THREE.Color().setHSL(0.17 + rnd() * 0.09, 0.25 + rnd() * 0.3, 0.62 + rnd() * 0.25);

  const plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });

  const bushes = [], trees = [], grass = [], rocks = [];
  for (let s = 0; s < path.length; s += 1) {
    for (const side of [1, -1]) {
      const lush = noise(s * 0.03 + side * 50, 4);
      if (rnd() < 0.06 + lush * 0.3) bushes.push(plant(s, side * (wall + 1.7 + rnd() * rnd() * 14), 0.55 + rnd() * 0.9, green()));
      for (let k = 0; k < 3; k++) if (rnd() < 0.3 + lush * 0.6) grass.push(plant(s + rnd(), side * (wall + 0.35 + rnd() * rnd() * 5), 0.7 + rnd() * 0.8, null));
      if (rnd() < 0.05) rocks.push(plant(s, side * (wall + 2.5 + rnd() * 8), 0.3 + rnd() * 0.9, green(), 0.3));
    }
    if (rnd() < 0.2) trees.push(plant(s, wall + 20 + rnd() * 60, 0.8 + rnd() * 0.7, green()));
    if (rnd() < 0.022) trees.push(plant(s, -(wall + 4 + rnd() * 4), 0.7 + rnd() * 0.4, green()));
  }
  // 바닷가 바위
  for (let s = 0; s < path.length; s += 7) {
    path.at(s, -(wall + 24 + rnd() * 34), p);
    const y = height(p.x, p.z);
    if (y > 2.2 || y < -5) continue;
    const size = 1.5 + rnd() * rnd() * 6;
    q.setFromAxisAngle(Y, rnd() * 6.28);
    rocks.push({ chunk: chunkOf(s), matrix: new THREE.Matrix4().compose(p.clone().setY(y + size * 0.1), q, sc.set(size, size * (0.6 + rnd() * 0.6), size)), color: null });
  }
  const ok = (list) => list.filter(Boolean);
  scatter(group, bushGeometry(), plantMat, ok(bushes), { shadow: true });
  scatter(group, treeGeometry(), plantMat, ok(trees), { shadow: true, mirror: true });
  scatter(group, grassGeometry(), grassMat, ok(grass));
  const white = new THREE.Color(1, 1, 1);
  scatter(group, rockGeometry(), plantMat, ok(rocks).map((r) => ({ ...r, color: white })), { shadow: true, layer: 0 });

  roadside(group, path, wall, chunkOf);
  farAway(group);
  return group;
}

// 가드레일 기둥, 가로등, 코너 표지판
function roadside(group, path, wall, chunkOf) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b9196, metalness: 0.6, roughness: 0.5 });
  const place = (s, side, turn = 0) => {
    const pose = path.pose(s, side);
    const q = pose.quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
    return { chunk: chunkOf(((s % path.length) + path.length) % path.length), matrix: new THREE.Matrix4().compose(pose.pos, q, new THREE.Vector3(1, 1, 1)) };
  };

  const posts = [], studs = [], lamps = [];
  for (let s = 0; s < path.length; s += 4) {
    for (const side of [1, -1]) {
      posts.push(place(s, side * (wall + 0.2)));
      if (s % 12 === 0) studs.push(place(s, side * (wall + 0.02)));
    }
  }
  for (let s = 20; s < path.length; s += 46) lamps.push(place(s, wall + 0.7));
  scatter(group, new THREE.BoxGeometry(0.1, 1.1, 0.14).translate(0, 0.28, 0), metal, posts, { shadow: true });
  scatter(group, new THREE.BoxGeometry(0.03, 0.09, 0.12).translate(0, 0.86, 0), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a10, emissiveIntensity: 0.5 }), studs);

  const lamp = mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.13, 8.4, 8).translate(0, 4.2, 0),
    new THREE.CylinderGeometry(0.05, 0.06, 2.6, 6).rotateZ(Math.PI / 2 - 0.12).translate(-1.25, 8.5, 0),
    new THREE.BoxGeometry(0.75, 0.1, 0.28).translate(-2.7, 8.63, 0),
  ]);
  scatter(group, lamp, metal, lamps, { shadow: true, mirror: true });

  const signs = { 1: [], '-1': [] };
  for (let s = 0; s < path.length; s += 11) {
    const k = path.curv[path.wrap(Math.round(s / path.ds))];
    if (Math.abs(k) < 1 / 135) continue;
    const dir = Math.sign(k);
    signs[dir].push(place(s, -dir * (wall + 0.75)));
  }
  for (const dir of [1, -1]) {
    const mat = new THREE.MeshStandardMaterial({ map: chevron(dir), roughness: 0.5 });
    // 달려오는 차 쪽(-Z)을 본다
    const geo = mergeGeometries([
      new THREE.PlaneGeometry(1.35, 1.35).rotateY(Math.PI).translate(0, 1.75, -0.02),
    ]);
    scatter(group, geo, mat, signs[dir], { shadow: true, mirror: true });
    scatter(group, new THREE.BoxGeometry(0.09, 2.3, 0.05).translate(0, 1.15, 0.03), metal, signs[dir], {});
  }
}

function chevron(dir) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#c3221c';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.strokeRect(5, 5, 118, 118);
  g.lineWidth = 20;
  g.beginPath();
  // 왼쪽 코너면 <, 오른쪽 코너면 >
  const a = dir > 0 ? 84 : 44, b = dir > 0 ? 44 : 84;
  g.moveTo(a, 26);
  g.lineTo(b, 64);
  g.lineTo(a, 102);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 먼 산과 등대 섬
function farAway(group) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const ridge = (cx, cz, w, d, h, seed) => {
    const g = new THREE.PlaneGeometry(w, d, 60, 16).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / w + 0.5, z = p.getZ(i) / d + 0.5;
      const k = Math.sin(Math.PI * x) ** 0.6 * Math.sin(Math.PI * z);
      p.setY(i, -4 + k * h * (0.35 + noise(x * 7 + seed, z * 3) * 0.8 + noise(x * 22 + seed, z * 9) * 0.22));
    }
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(paint(g, 0x8a8360, 0.8), mat);
    mesh.geometry.computeVertexNormals();
    mesh.position.set(cx, 0, cz);
    group.add(mesh);
  };
  ridge(-300, -2300, 3600, 900, 330, 1);
  ridge(1900, -1900, 2400, 800, 260, 5);
  ridge(-2300, -1000, 1000, 2000, 210, 9);
  ridge(980, 330, 300, 190, 34, 14);

  const house = new THREE.Group();
  const part = (geo, color, y) => {
    const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    o.position.y = y;
    house.add(o);
  };
  for (let i = 0; i < 5; i++) part(new THREE.CylinderGeometry(3.1 - (i + 1) * 0.28, 3.1 - i * 0.28, 5, 20), i % 2 ? 0xc33a2c : 0xf3efe6, i * 5 + 2.5);
  part(new THREE.CylinderGeometry(2.4, 2.4, 0.5, 20), 0x33383c, 25.2);
  part(new THREE.CylinderGeometry(1.2, 1.2, 2.6, 12), 0xfff2c0, 26.7);
  part(new THREE.ConeGeometry(1.8, 2, 16), 0xa92e22, 29);
  house.position.set(965, 18, 325);
  group.add(house);
}
