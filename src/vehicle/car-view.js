import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { driving } from '../config/driving.js';

// 시험차 겉모습. 코드로 만든 가상의 차라 실제 차와 상관없다.
// 아래 높이는 전부 땅에서 잰 값(m)

// [z, 값] 목록 사이를 부드럽게 잇는다
const curve = (pts) => (z) => {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (z <= pts[i][0]) {
      const t = (z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      const s = t * t * (3 - 2 * t);
      return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * s;
    }
  }
  return pts[pts.length - 1][1];
};

function loft(stations, profile) {
  const pos = [], idx = [];
  let m = 0;
  for (const z of stations) {
    const half = profile(z);
    const full = [...half.map(([x, y]) => [x, y]), ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    m = full.length;
    for (const [x, y] of full) pos.push(x, y, z);
  }
  const n = stations.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = a + m;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // 앞뒤 막기
  for (const [i, flip] of [[0, true], [n - 1, false]]) {
    for (let j = 1; j < m - 1; j++) {
      const o = i * m;
      idx.push(...(flip ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function bodyGeometry({ wheel }) {
  const width = curve([[-2.2, 0.8], [-1.9, 0.9], [-1.28, 0.955], [-0.4, 0.875], [0.4, 0.865], [1.32, 0.94], [1.8, 0.88], [2.08, 0.74], [2.2, 0.6]]);
  const belt = curve([[-2.2, 0.8], [-1.35, 0.85], [-0.3, 0.72], [0.7, 0.7], [1.3, 0.72], [1.9, 0.6], [2.2, 0.48]]);
  const deck = curve([[-2.2, 0.9], [-1.5, 0.93], [-0.6, 0.86], [0.6, 0.8], [1.2, 0.76], [1.8, 0.66], [2.2, 0.5]]);
  const under = curve([[-2.2, 0.53], [-1.85, 0.4], [-1, 0.16], [1.8, 0.15], [2.2, 0.2]]);
  const arch = (z) => {
    let y = 0;
    for (const c of [wheel.front, wheel.rear]) {
      const R = wheel.radius + 0.065;
      const d = z - c;
      if (Math.abs(d) < R) y = Math.max(y, wheel.radius + Math.sqrt(R * R - d * d));
    }
    return y;
  };
  return loft(range(-2.2, 2.2, 110), (z) => {
    const w = width(z), b = belt(z), d = deck(z), a = arch(z), u = under(z);
    const lo = Math.max(u, a);
    const mid = Math.max(lo + 0.01, 0.42);
    return [
      [0, u], [w * 0.6, u], [w * 0.93, Math.min(lo, b - 0.06)], [w * 0.985, Math.min(lo + 0.03, b - 0.05)],
      [w * 0.965, Math.min(mid, b - 0.045)], [w, Math.max(b - 0.1, Math.min(mid, b - 0.04))], [w * 0.985, b - 0.02],
      [w * 0.93, b + 0.015], [w * 0.8, b + (d - b) * 0.45], [w * 0.55, b + (d - b) * 0.75], [0, d],
    ];
  });
}

function cabin(top, z0, z1, inset = 0) {
  const roof = curve([[-1.65, 0.9], [-0.75, 1.17], [-0.25, 1.215], [0.1, 1.18], [1.0, 0.78]]);
  const base = curve([[-1.65, 0.56], [-0.8, 0.74], [0.2, 0.755], [1.0, 0.66]]);
  return loft(range(z0, z1, 34), (z) => {
    const r = roof(z) + inset, w = base(z);
    const low = Math.min(0.74, r);
    const t = (r - low) / 0.48;
    const tw = w * (1 - 0.3 * t) + inset * 0.5;
    if (top) return [[tw * 0.985, r - 0.045], [tw * 0.93, r - 0.012], [tw * 0.6, r + 0.006], [0, r + 0.014]];
    return [[w, low], [w * (1 - 0.1 * t), low + (r - low) * 0.4], [tw, r - 0.05 * Math.min(1, t * 2)], [tw * 0.9, r - 0.012 * t], [tw * 0.5, r], [0, r + 0.004]];
  });
}

function wheelGeometry({ radius: r, width: w }) {
  const h = w / 2;
  const tire = new THREE.LatheGeometry([[r * 0.66, -h * 0.9], [r * 0.9, -h], [r * 0.985, -h * 0.8], [r, -h * 0.45], [r, h * 0.45], [r * 0.985, h * 0.8], [r * 0.9, h], [r * 0.66, h * 0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 36).rotateZ(Math.PI / 2);
  const rim = [new THREE.LatheGeometry([[r * 0.6, -h * 0.5], [r * 0.62, h * 0.7], [r * 0.7, h * 0.86], [r * 0.68, h * 0.9], [r * 0.6, h * 0.7]].map(([x, y]) => new THREE.Vector2(x, y)), 36).rotateZ(-Math.PI / 2)];
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) {
      rim.push(new THREE.BoxGeometry(0.03, r * 0.62, 0.026).translate(h * 0.62, r * 0.34, s * 0.028).rotateX((i / 5) * Math.PI * 2 + s * 0.06));
    }
  }
  rim.push(new THREE.CylinderGeometry(0.05, 0.06, 0.05, 16).rotateZ(-Math.PI / 2).translate(h * 0.62, 0, 0));
  const disc = new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.025, 28).rotateZ(Math.PI / 2);
  return { tire, rim: mergeGeometries(rim.map((g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; })), disc };
}

export class CarView {
  constructor(scene, car, color = 0xd9281a) {
    this.car = car;
    this.group = new THREE.Group();
    this.shell = new THREE.Group(); // 기울어지는 차체
    this.group.add(this.shell);
    this.wheels = [];
    this.lean = { pitch: 0, roll: 0 };
    this.lastVel = new THREE.Vector3();
    this.acc = new THREE.Vector3();
    this.build(color);
    this.group.traverse((o) => o.isMesh && o.layers.set(1));
    scene.add(this.group);
  }

  build(color) {
    const { spec } = this.car;
    const ground = -this.car.rideHeight;
    const inner = new THREE.Group();
    inner.position.y = ground;
    this.shell.add(inner);
    const add = (geo, mat, shadow = true) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      inner.add(mesh);
      return mesh;
    };
    const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6, metalness: 0.2 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x07090b, roughness: 0.06, metalness: 0.2, clearcoat: 1, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
    const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeeff, emissiveIntensity: 1.6 });
    this.tail = new THREE.MeshStandardMaterial({ color: 0x5a0505, emissive: 0xff1408, emissiveIntensity: 1 });
    const box = (w, h, l, x, y, z, rx = 0, ry = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).rotateY(ry).translate(x, y, z);

    add(bodyGeometry(spec), paint);
    add(cabin(false, -1.62, 0.98), glass);
    add(cabin(true, -0.95, 0.0, 0.012), paint);
    // 바퀴 집 안쪽과 바닥
    add(mergeGeometries([
      box(1.16, 0.34, 3.5, 0, 0.38, -0.1),
      box(1.84, 0.05, 2.0, 0, 0.17, 0.03),
      box(1.34, 0.03, 0.34, 0, 0.17, 2.08), // 앞 스플리터
      box(1.12, 0.2, 0.12, 0, 0.4, -2.13), // 뒤 아래
      box(0.98, 0.1, 0.05, 0, 0.29, 2.19), // 앞 흡입구
      ...[-0.42, -0.14, 0.14, 0.42].map((x) => box(0.022, 0.13, 0.35, x, 0.24, -2.02)),
      box(1.56, 0.025, 0.3, 0, 1.08, -2.0, -0.09), // 스포일러
      box(0.03, 0.2, 0.14, 0.5, 0.98, -1.96), box(0.03, 0.2, 0.14, -0.5, 0.98, -1.96),
      box(0.02, 0.1, 0.34, 0.78, 1.08, -2.0), box(0.02, 0.1, 0.34, -0.78, 1.08, -2.0),
    ]), black);
    for (const s of [1, -1]) {
      add(mergeGeometries([box(0.2, 0.11, 0.12, s * 0.97, 0.88, 0.5, 0, s * 0.2), box(0.16, 0.03, 0.05, s * 0.86, 0.83, 0.5)]), paint);
      add(box(0.3, 0.04, 0.09, s * 0.55, 0.535, 2.09, 0.5, s * 0.5), head, false);
    }
    add(box(1.3, 0.035, 0.05, 0, 0.72, -2.185), this.tail, false);
    for (const s of [1, -1]) add(box(0.3, 0.075, 0.06, s * 0.56, 0.72, -2.18, 0, s * 0.12), this.tail, false);

    const pipe = new THREE.MeshStandardMaterial({ color: 0x9a9ea3, metalness: 1, roughness: 0.25, side: THREE.DoubleSide });
    this.flames = [];
    for (const s of [1, -1]) {
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 18, 1, true).rotateX(Math.PI / 2).translate(s * 0.34, 0.37, -2.17), pipe, false);
      const flame = new THREE.Mesh(flameGeometry(), flameMaterial());
      flame.position.set(s * 0.34, 0.37, -2.24);
      flame.visible = false;
      inner.add(flame);
      this.flames.push(flame);
    }

    const { wheel } = spec;
    const geo = wheelGeometry(wheel);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.92 });
    const alloy = new THREE.MeshStandardMaterial({ color: 0x3c4046, metalness: 0.9, roughness: 0.32, side: THREE.DoubleSide });
    const disc = new THREE.MeshStandardMaterial({ color: 0x74787c, metalness: 0.9, roughness: 0.45 });
    const x = wheel.track / 2;
    for (const [wx, wz] of [[x, wheel.front], [-x, wheel.front], [x, wheel.rear], [-x, wheel.rear]]) {
      const pivot = new THREE.Group();
      const spin = new THREE.Group();
      const flip = new THREE.Group();
      if (wx < 0) flip.rotation.y = Math.PI; // 휠 무늬가 바깥을 보게
      for (const [g, m] of [[geo.tire, rubber], [geo.rim, alloy], [geo.disc, disc]]) {
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = g === geo.tire;
        flip.add(mesh);
      }
      spin.add(flip);
      pivot.add(spin);
      pivot.position.set(wx, -driving.suspLength, wz);
      this.group.add(pivot);
      this.wheels.push({ pivot, spin, angle: 0 });
    }
  }

  update(dt, alpha, input) {
    const { car } = this;
    this.group.position.lerpVectors(car.prevPos, car.pos, alpha);
    this.group.quaternion.slerpQuaternions(car.prevQuat, car.quat, alpha);

    // 실제 물리보다 조금 더 기울여서 무게감을 보여 준다
    if (dt > 0) {
      this.acc.copy(car.vel).sub(this.lastVel).divideScalar(dt);
      this.lastVel.copy(car.vel);
      const k = 1 - Math.exp(-7 * dt);
      const lim = (v, m) => Math.min(m, Math.max(-m, v));
      const on = car.grounded ? 1 : 0;
      this.lean.pitch += (lim(-this.acc.dot(car.fwd) * 0.0024, 0.045) * on - this.lean.pitch) * k;
      this.lean.roll += (lim(this.acc.dot(car.left) * 0.0028, 0.06) * on - this.lean.roll) * k;
      this.shell.rotation.set(this.lean.pitch, 0, -this.lean.roll);
    }

    this.wheels.forEach((w, i) => {
      const len = car.vehicle.wheelSuspensionLength(i) ?? driving.suspLength;
      w.pivot.position.y += (-len - w.pivot.position.y) * Math.min(1, dt * 40);
      w.pivot.rotation.y = i < 2 ? car.steerAngle : 0;
      let rate = car.speed / car.spec.wheel.radius;
      if (i > 1 && car.drift.active && input.gas) rate = Math.max(rate * 1.5, 60); // 뒷바퀴 헛돌기
      if (i > 1 && input.handbrake && !car.drift.active) rate = 0;
      w.angle = (w.angle + rate * dt) % (Math.PI * 2);
      w.spin.rotation.x = w.angle;
    });

    const braking = (input.brake && !car.reversing) || (input.handbrake && !car.drift.active);
    this.tail.emissiveIntensity += ((braking ? 7 : 1) - this.tail.emissiveIntensity) * Math.min(1, dt * 25);
    for (const f of this.flames) {
      f.visible = car.boosting;
      const k = 0.85 + Math.random() * 0.4;
      f.scale.set(1, 1, k * (0.7 + Math.min(1, car.speed / 60) * 0.6));
    }
  }
}

function flameGeometry() {
  return new THREE.ConeGeometry(0.05, 0.8, 14, 6, true).rotateX(-Math.PI / 2).translate(0, 0, -0.4);
}

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: 'varying float t; void main(){ t = -position.z / 0.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float t; void main(){
      vec3 c = mix(vec3(1.6, 2.4, 3.2), vec3(0.12, 0.5, 2.6), smoothstep(0.0, 0.45, t));
      gl_FragColor = vec4(c * pow(1.0 - t, 1.6) * 0.9, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
