import * as THREE from 'three';
import { BatchedRenderer, ConstantValue, IntervalValue, ParticleSystem, PointEmitter } from 'three.quarks';
import { effects as cfg } from '../config/effects.js';

const SMOKE = [0.95, 0.96, 0.98];
const DUST = [0.55, 0.43, 0.30];
const matrix = new THREE.Matrix4();
const p = new THREE.Vector3();

// 뭉게뭉게한 연기 그림 네 장을 코드로 그린다
function puffTexture(size = 128) {
  const n = size * 2;
  const data = new Uint8Array(n * n * 4);
  const hash = (x, y, s) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x, y, s) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
  };
  const fbm = (x, y, s) => noise(x, y, s) * 0.5 + noise(x * 2.1, y * 2.1, s + 5) * 0.28 + noise(x * 4.3, y * 4.3, s + 9) * 0.15 + noise(x * 8.7, y * 8.7, s + 13) * 0.07;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const s = (x >= size ? 1 : 0) + (y >= size ? 2 : 0);
      const u = ((x % size) + 0.5) / size * 2 - 1, v = ((y % size) + 0.5) / size * 2 - 1;
      const c = fbm(u * 2.6 + 9, v * 2.6 + 9, s * 17);
      const r = Math.hypot(u, v) + (c - 0.5) * 0.75;
      const edge = Math.max(0, 1 - Math.hypot(u, v));
      const a = Math.min(1, Math.max(0, (0.86 - r) / 0.75)) * Math.min(1, edge * 5) * (0.45 + c * 0.9);
      const lit = 205 + 50 * Math.min(1, Math.max(0, v * 0.45 + c * 0.9)); // 위쪽이 조금 밝게
      const k = (y * n + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = lit;
      data[k + 3] = Math.min(255, a * 255);
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// 알갱이 하나의 일생: 퍼지면서 느려지고 떠오르다 사라진다
const puff = {
  type: 'Puff',
  initialize() {},
  frameUpdate() {},
  reset() {},
  update(q, dt) {
    const k = q.age / q.life;
    const slow = Math.exp(-2.2 * dt);
    q.velocity.x *= slow;
    q.velocity.z *= slow;
    q.velocity.y += (0.55 - q.velocity.y) * (1 - slow);
    const s = q.startSize.x * (1 + 3.2 * (1 - (1 - k) ** 2));
    q.size.set(s, s, s);
    q.position.y = Math.max(q.position.y, q.floor + s * 0.3); // 커지면서 바닥에 묻히지 않게
    q.rotation += q.spin * dt;
    q.color.w = q.startColor.w * Math.min(1, k * 22) * (1 - k) ** 1.6;
  },
};

export class TireSmoke {
  constructor(scene) {
    const material = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const layers = new THREE.Layers();
    layers.set(1);
    this.system = new ParticleSystem({
      duration: 1,
      looping: true,
      worldSpace: true,
      shape: new PointEmitter(),
      startLife: new ConstantValue(1),
      startSpeed: new ConstantValue(0),
      startSize: new ConstantValue(0.5),
      startRotation: new IntervalValue(0, Math.PI * 2),
      startTileIndex: new ConstantValue(0),
      uTileCount: 2,
      vTileCount: 2,
      emissionOverTime: new ConstantValue(0), // 아래에서 직접 뿜는다
      behaviors: [puff],
      material,
      layers,
      renderOrder: 5,
    });
    this.batches = new BatchedRenderer();
    this.batches.addSystem(this.system);
    scene.add(this.system.emitter, this.batches);
    this.near = { value: new THREE.Vector2(...cfg.smokeNear) };
    for (const b of this.batches.batches) this.patch(b);
    this.wheels = Array.from({ length: 4 }, () => ({ last: new THREE.Vector3(), live: false, wait: 0 }));
  }

  // 카메라 코앞의 연기가 화면을 가리지 않게 옅게 한다
  patch(batch) {
    batch.layers.set(1);
    batch.frustumCulled = false;
    const m = batch.material;
    m.uniforms.nearFade = this.near;
    m.fragmentShader = m.fragmentShader
      .replace('void main() {', 'uniform vec2 nearFade;\nvoid main() {')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= smoothstep(nearFade.x, nearFade.y, 1.0 / gl_FragCoord.w);\n#include <tonemapping_fragment>');
    // 깊이만 카메라 쪽으로 당겨서 바닥과 만나는 곳이 칼로 자른 듯 보이지 않게
    m.vertexShader = m.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
      vec4 front = projectionMatrix * (mvPosition + vec4(0.0, 0.0, min(0.4 * size.x, -0.5 * mvPosition.z), 0.0));
      gl_Position.z = front.z / front.w * gl_Position.w;`);
    m.needsUpdate = true;
  }

  update(dt, slip, car) {
    if (dt > 0) {
      slip.wheels.forEach((w, i) => this.puff(dt, this.wheels[i], w, car));
      this.near.value.set(...cfg.smokeNear);
    }
    this.batches.update(dt);
  }

  puff(dt, s, w, car) {
    const speed = car.vel.length();
    // 흙 위에서는 그냥 굴러도 먼지가 조금 난다
    const a = !w.on ? 0 : w.dirt ? Math.max(w.smoke, Math.min(0.5, (speed - 8) / 60)) : w.smoke > 0.12 ? w.smoke : 0;
    if (a <= 0 || !s.live || s.last.distanceToSquared(w.pos) > 100) {
      s.live = a > 0;
      s.last.copy(w.pos);
      s.wait = Math.random();
      return;
    }
    s.wait += cfg.smokeRate * (0.4 + 0.6 * a) * (0.6 + Math.min(1.4, speed / 28)) * dt; // 빠를수록 촘촘히
    const n = Math.floor(s.wait);
    s.wait -= n;
    for (let k = 0; k < n; k++) {
      if (this.system.particleNum >= cfg.smokeMax) break;
      p.lerpVectors(s.last, w.pos, (k + Math.random()) / n); // 빨라도 띄엄띄엄 나오지 않게
      this.spawn(p, a, w.dirt, car);
    }
    s.last.copy(w.pos);
  }

  spawn(at, a, dirt, car) {
    const { system } = this;
    matrix.makeTranslation(at.x + (Math.random() - 0.5) * 0.5, at.y + 0.2, at.z + (Math.random() - 0.5) * 0.5);
    system.spawn(1, system.emissionState, matrix);
    const q = system.particles[system.particleNum - 1];
    q.floor = at.y;
    q.life = cfg.smokeLife * (0.65 + Math.random() * 0.7) * (0.6 + 0.5 * a);
    q.startSize.setScalar((0.6 + Math.random() * 0.6) * (0.8 + 0.5 * a));
    q.size.copy(q.startSize);
    q.uvTile = Math.floor(Math.random() * 4);
    q.spin = (Math.random() - 0.5) * 1.6;
    // 차에 조금 끌려가며 옆으로 퍼진다
    q.velocity.set(car.vel.x * 0.16 + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.9, car.vel.z * 0.16 + (Math.random() - 0.5) * 2);
    const c = dirt ? DUST : SMOKE;
    const shade = 0.9 + Math.random() * 0.2;
    q.startColor.set(c[0] * shade, c[1] * shade, c[2] * shade, Math.min(1, (0.08 + 0.34 * a) * cfg.smoke));
    q.color.copy(q.startColor);
    q.color.w = 0;
  }

  cut() {
    for (const s of this.wheels) s.live = false;
  }
}
