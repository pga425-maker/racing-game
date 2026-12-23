import * as THREE from 'three';
import { effects as cfg } from '../config/effects.js';

const R = 0.3, LONG = 2.6; // 불꽃을 담는 상자의 반지름과 길이(m)
const SPARKS = 72;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const a = new THREE.Vector3(), b = new THREE.Vector3();

// 부스트와 변속 때 배기구에서 나오는 것 전부: 불꽃, 불똥, 도로와 차에 비치는 빛, 아지랑이
export class BoostFire {
  // shine: 차 재질과 함께 쓰는 값. 뒤쪽 차체가 불빛을 받는다
  constructor(scene, group, inner, exits, shine) {
    this.group = group;
    this.shine = shine;
    this.time = 0;
    this.fire = 0; // 0~1. 부스트 불꽃이 자란 정도
    this.burst = 0; // 켜지는 순간의 터짐
    this.pop = 0; // 변속 때 "펑"
    this.pipe = 0; // 배기구가 달아오른 정도
    this.since = 9;
    this.bend = new THREE.Vector2();
    this.lastFwd = new THREE.Vector3(0, 0, 1);
    this.ring = 9; // 터진 뒤 지난 시간
    this.haze = { from: new THREE.Vector3(), to: new THREE.Vector3(), power: 0, ring: 0, ringSize: 0 };

    const box = new THREE.BoxGeometry(R * 2, R * 2, LONG).translate(0, 0, -LONG / 2);
    this.exits = exits;
    this.flames = exits.map((at, i) => {
      const mesh = new THREE.Mesh(box, flameMaterial(i * 17.3));
      mesh.position.copy(at);
      mesh.renderOrder = 6;
      mesh.visible = false;
      inner.add(mesh);
      return mesh;
    });
    this.middle = exits[0].clone().add(exits[1]).multiplyScalar(0.5);
    this.inner = inner;
    this.shell = inner.parent;

    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(6, 7).rotateX(-Math.PI / 2), glowMaterial());
    this.glow.position.set(0, 0, this.middle.z - 1);
    this.glow.renderOrder = 3; // 차 밑 그늘 다음
    group.add(this.glow);

    this.sparks = new Sparks(scene);
  }

  // 변속 때 짧은 주황 불꽃
  flash(power) {
    this.pop = Math.max(this.pop, power);
    if (power > 0.5) this.throwSparks(Math.round(5 * power), 1);
  }

  throwSparks(count, hot) {
    const { car } = this;
    if (!car) return;
    for (let i = 0; i < count * cfg.boostSparks; i++) {
      a.copy(this.exits[i % 2]).applyMatrix4(this.inner.matrixWorld);
      const back = 5 + Math.random() * 11;
      b.copy(car.vel).addScaledVector(car.fwd, -back);
      b.addScaledVector(car.left, (Math.random() - 0.5) * 4.5);
      b.y += (Math.random() - 0.25) * 3.2;
      this.sparks.add(a, b, 0.25 + Math.random() * 0.45, hot);
    }
  }

  update(dt, car, ground) {
    this.car = car;
    if (dt > 0) this.step(dt, car);
    const { fire, burst, pop } = this;
    const low = car.boosting && car.boost < 0.15 ? 0.55 + 0.45 * Math.sin(this.time * 61) * Math.sin(this.time * 23) : 1; // 다 떨어져 가면 푸드득거린다
    const flick = (1 + 0.07 * Math.sin(this.time * 71) + 0.05 * Math.sin(this.time * 113 + 1)) * low;
    const hot = pop / (pop + fire * 1.5 + burst * 2 + 1e-4);
    const long = ((0.62 + 0.45 * Math.min(1, Math.abs(car.speed) / 70)) * fire + 0.75 * burst + 0.5 * pop) * flick * cfg.boostLength;
    const bright = (fire + burst * 1.1 + pop * 0.8) * (0.6 + 0.4 * flick) * cfg.boostBright;
    this.flames.forEach((f, i) => {
      const u = f.material.uniforms;
      f.visible = long > 0.04;
      u.len.value = Math.min(LONG * 0.96, Math.max(0.05, long * (i ? 0.97 : 1.03)));
      u.power.value = bright;
      u.fat.value = 1 + 0.55 * burst + 0.2 * pop;
      u.hot.value = hot;
      u.time.value = this.time;
      u.bend.value.copy(this.bend);
    });

    const light = (fire * 0.8 + burst * 1.2 + pop * 0.6) * flick * cfg.boostGlow;
    const g = this.glow.material.uniforms;
    g.color.value.setRGB(0.12 + hot * 1.6, 0.6 + hot * 0.1, 2.6 - hot * 2.5).multiplyScalar(light * this.shine.uTouch.value);
    this.glow.position.y = ground + 0.03;
    this.glow.visible = light > 0.01;
    this.shine.uFire.value.setRGB(0.1 + hot * 1.4, 0.5 + hot * 0.05, 2.4 - hot * 2.3).multiplyScalar(light);
    // 차체가 기울면 배기구도 같이 움직인다
    const { shell } = this;
    shell.updateMatrix();
    this.shine.uExits.value.forEach((v, i) => v.copy(this.exits[i]).add(this.inner.position).applyMatrix4(shell.matrix));
    this.shine.uPipe.value = this.pipe * this.pipe;
    this.sparks.carVel = car.vel;
    this.sparks.update(dt, this.group.position.y + ground);
  }

  step(dt, car) {
    this.time = (this.time + dt) % 600;
    this.since += dt;
    this.ring += dt;
    if (car.boosting && !this.on && this.since > 0.35) {
      this.burst = 1;
      this.ring = 0;
      this.throwSparks(26, 0);
    }
    if (car.boosting) this.since = 0;
    this.on = car.boosting;
    this.fire += ((car.boosting ? 1 : 0) - this.fire) * ease(car.boosting ? 16 : 9, dt);
    if (this.fire < 0.004) this.fire = 0;
    this.burst *= Math.exp(-7.5 * dt);
    if (this.burst < 0.004) this.burst = 0;
    this.pop = Math.max(0, this.pop - dt * 7);
    this.pipe += ((car.boosting ? 1 : 0) - this.pipe) * ease(car.boosting ? 1.3 : 0.55, dt);
    this.wait = (this.wait ?? 0) + (car.boosting ? 20 * dt : 0);
    if (this.wait >= 1) {
      this.throwSparks(1, 0);
      this.wait -= 1;
    }
    // 차가 돌거나 옆으로 미끄러지면 불꽃이 뒤늦게 따라와 휜다
    const yaw = a.crossVectors(this.lastFwd, car.fwd).y / dt;
    this.lastFwd.copy(car.fwd);
    const side = -car.vel.dot(car.left) * 0.012 + THREE.MathUtils.clamp(yaw, -4, 4) * 0.035;
    this.bend.x += (THREE.MathUtils.clamp(side, -0.12, 0.12) - this.bend.x) * ease(10, dt);
    this.bend.y = 0.012; // 뜨거워서 끝이 살짝 뜬다
  }

  // 화면에서 뜨거운 공기가 있는 자리. 카메라가 정해진 뒤에 부른다
  project(camera) {
    const { haze } = this;
    haze.power = haze.ring = 0;
    if (this.fire + this.burst < 0.02) return haze;
    camera.updateMatrixWorld();
    a.setFromMatrixPosition(camera.matrixWorld).sub(b.copy(this.middle).applyMatrix4(this.inner.matrixWorld));
    const behind = -a.dot(this.car.fwd);
    if (behind < 0.5) return haze; // 앞에서 볼 때는 차에 가려진다
    haze.from.copy(b).project(camera);
    haze.to.copy(this.middle).add(a.set(this.bend.x * 3, 0.16, -Math.min(2.1, behind * 0.6))).applyMatrix4(this.inner.matrixWorld).project(camera);
    if (Math.abs(haze.from.z) > 1 || Math.abs(haze.to.z) > 1) return haze;
    haze.size = 0.26 / behind / Math.tan((camera.fov * Math.PI) / 360) / 2; // 화면 높이를 1로 본 크기
    haze.power = Math.min(1, this.fire + this.burst) * cfg.boostHaze;
    const k = this.ring / 0.28;
    haze.ringSize = k * haze.size * 7;
    haze.ring = k < 1 ? (1 - k) ** 2 * cfg.boostHaze : 0;
    return haze;
  }
}

// 상자 속을 조금씩 나아가며 불빛을 더한다. 어느 쪽에서 봐도 속이 찬 불꽃으로 보인다
function flameMaterial(seed) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      len: { value: 1 }, power: { value: 0 }, fat: { value: 1 }, hot: { value: 0 }, time: { value: 0 }, seed: { value: seed }, bend: { value: new THREE.Vector2() },
    },
    vertexShader: `varying vec3 vP; flat varying vec3 vEye;
      void main() { vP = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vP; flat varying vec3 vEye;
      uniform float len, power, fat, hot, time, seed; uniform vec2 bend;
      const int N = 26;
      float h(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 d = normalize(vP - vEye);
        vec3 inv = 1.0 / (d + (step(0.0, d) * 2.0 - 1.0) * 1e-5);
        float reach = min(len * 1.04, ${LONG.toFixed(2)});
        vec3 t0 = (vec3(-${R}, -${R}, -reach) - vEye) * inv, t1 = (vec3(${R}, ${R}, 0.0) - vEye) * inv;
        vec3 lo = min(t0, t1), hi = max(t0, t1);
        float near = max(max(lo.x, max(lo.y, lo.z)), 0.0), far = min(hi.x, min(hi.y, hi.z));
        if (far <= near) discard;
        float ds = (far - near) / float(N);
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0); float thick = 0.0;
        for (int i = 0; i < N; i++) {
          vec3 p = vEye + d * (near + ds * (float(i) + jit));
          float z = -p.z, k = clamp(z / len, 0.0, 1.0), rest = 1.0 - k;
          vec2 q = p.xy - bend * z * z;
          float n = noise(vec3(q * 15.0, z * 6.5 - time * 34.0 + seed)) * 0.65 + noise(vec3(q * 34.0, z * 15.0 - time * 62.0 + seed)) * 0.35;
          float r = length(q) / fat + (n - 0.5) * 0.075 * smoothstep(0.02, 0.6, k);
          // 제트 불꽃 속의 밝은 마디
          float cell = z / (0.15 * fat), wave = 0.5 + 0.5 * cos(6.28318 * cell);
          float knot = pow(max(1.0 - wave, 1e-4), 3.0) * exp(-z * 1.5);
          float cr = 0.031 * (0.6 + 0.4 * wave) * (0.35 + 0.65 * rest);
          float core = exp(-pow(max(r, 0.0) / cr, 2.0)) * pow(max(rest, 1e-4), 1.1);
          float sr = 0.044 + 0.05 * k;
          float body = exp(-pow(max(r, 0.0) / sr, 2.0)) * pow(max(rest, 1e-4), 1.4) * (0.45 + 0.9 * n);
          float veil = exp(-pow(max(r, 0.0) / (sr * 1.75), 2.0)) * rest * rest * n;
          vec3 blue = vec3(0.75, 1.5, 2.4) * core * (0.55 + 3.4 * knot) * 26.0
            + mix(vec3(0.02, 0.62, 2.3), vec3(0.05, 0.24, 1.9), smoothstep(0.25, 0.95, k)) * body * 15.0
            + vec3(0.02, 0.2, 1.0) * veil * 3.0;
          vec3 fire = vec3(2.6, 1.5, 0.5) * core * 24.0 + mix(vec3(2.6, 0.75, 0.08), vec3(1.7, 0.2, 0.02), k) * body * 14.0 + vec3(0.7, 0.08, 0.01) * veil * 4.0;
          sum += mix(blue, fire, hot) * ds;
          thick += (body * 5.0 + core * 9.0) * ds;
        }
        gl_FragColor = vec4(min(sum * power, vec3(24.0)), (1.0 - exp(-thick)) * 0.75 * min(power, 1.0));
      }`,
  });
}

// 바닥 색에 곱해서 진짜 빛처럼 보이게 한다. 아스팔트 무늬가 그대로 살아난다
function glowMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -8,
    polygonOffsetUnits: -8,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    uniforms: { color: { value: new THREE.Color(0, 0, 0) } },
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p; uniform vec3 color;
      void main() {
        vec2 q = p / vec2(1.0, 1.25);
        float d = dot(q, q);
        float edge = smoothstep(3.0, 1.6, abs(p.x)) * smoothstep(3.5, 2.0, abs(p.y));
        gl_FragColor = vec4(color * (1.0 / (1.0 + d * 2.6) - 0.05) * edge, 1.0);
      }`,
  });
}

// 튀어 나가 바닥에서 한두 번 튕기는 불똥
class Sparks {
  constructor(scene) {
    this.pos = new Float32Array(SPARKS * 3);
    this.tail = new Float32Array(SPARKS * 3);
    this.look = new Float32Array(SPARKS * 2); // 남은 힘, 색
    this.vel = new Float32Array(SPARKS * 3);
    this.age = new Float32Array(SPARKS).fill(9);
    this.life = new Float32Array(SPARKS).fill(1);
    this.next = 0;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = [['at', this.pos, 3], ['tail', this.tail, 3], ['look', this.look, 2]].map(([name, data, n]) => {
      const attr = new THREE.InstancedBufferAttribute(data, n).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, attr);
      return attr;
    });
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 at, tail; attribute vec2 look; varying vec2 vUv, vLook;
        void main() {
          vUv = position.xy; vLook = look;
          vec3 a = (viewMatrix * vec4(at, 1.0)).xyz, b = (viewMatrix * vec4(tail, 1.0)).xyz;
          vec3 side = cross(a - b, a); side /= max(length(side), 1e-5);
          vec3 p = mix(b, a, position.y) + side * position.x * 0.009 * step(0.001, look.x);
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv, vLook;
        void main() {
          float shape = (1.0 - vUv.x * vUv.x) * vUv.y * vUv.y;
          vec3 c = mix(mix(vec3(3.0, 0.7, 0.08), vec3(0.8, 2.2, 6.0), smoothstep(0.45, 0.95, vLook.x)), vec3(5.0, 1.7, 0.25), vLook.y);
          gl_FragColor = vec4(c * shape * min(1.0, vLook.x * 2.0), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.layers.set(1);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  add(at, vel, life, hot) {
    const i = this.next;
    this.next = (i + 1) % SPARKS;
    at.toArray(this.pos, i * 3);
    vel.toArray(this.vel, i * 3);
    this.age[i] = 0;
    this.life[i] = life;
    this.look[i * 2 + 1] = hot;
  }

  update(dt, floor) {
    const { pos, vel, tail, look, age, life } = this;
    let alive = false;
    for (let i = 0; i < SPARKS; i++) {
      const j = i * 3;
      age[i] += dt;
      const left = 1 - age[i] / life[i];
      look[i * 2] = Math.max(0, left);
      if (left <= 0) continue;
      alive = true;
      vel[j + 1] -= 9.8 * dt;
      const slow = Math.exp(-1.6 * dt);
      vel[j] *= slow;
      vel[j + 2] *= slow;
      for (let k = 0; k < 3; k++) pos[j + k] += vel[j + k] * dt;
      if (pos[j + 1] < floor + 0.02 && vel[j + 1] < 0) {
        pos[j + 1] = floor + 0.02;
        vel[j + 1] *= -0.45;
      }
      // 꼬리는 차에서 본 움직임만큼만 늘인다. 땅 기준으로 늘이면 빠를 때 너무 길다
      const v = this.carVel;
      for (let k = 0; k < 3; k++) tail[j + k] = pos[j + k] - (vel[j + k] - (v ? v.getComponent(k) : 0)) * 0.011;
    }
    this.mesh.visible = alive;
    if (alive) for (const attr of this.attrs) attr.needsUpdate = true;
  }
}
