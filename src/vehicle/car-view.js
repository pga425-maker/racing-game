import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { driving } from '../config/driving.js';
import { dressCar } from './car-materials.js';
import { createContactShadow } from './contact-shadow.js';
import carUrl from '../assets/cars/test-car.glb?url';

// 시험차 겉모습. 직접 만든 가상의 차라 실제 차와 상관없다.
// 모양은 Blender로 만들었다 (art/test-car.py → src/assets/cars/test-car.glb)
export async function loadCarModel() {
  const { scene } = await new GLTFLoader().loadAsync(carUrl);
  return scene;
}

export class CarView {
  constructor(scene, car, model, shine, color = 0xd9281a) {
    this.car = car;
    this.shine = shine; // 반사와 재질이 함께 쓰는 값
    dressCar(model, shine);
    this.group = new THREE.Group();
    this.shell = new THREE.Group(); // 기울어지는 차체
    this.group.add(this.shell);
    this.wheels = [];
    this.lean = { pitch: 0, roll: 0 };
    this.lastVel = new THREE.Vector3();
    this.acc = new THREE.Vector3();
    this.build(model, color);
    this.under = createContactShadow(car.spec.wheel);
    this.group.add(this.under);
    this.group.traverse((o) => o.isMesh && o.layers.set(1));
    scene.add(this.group);
  }

  build(model, color) {
    const { wheel } = this.car.spec;
    const part = (name) => model.getObjectByName(name);
    model.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const light = m.name === 'head' || m.name === 'tail';
      o.castShadow = !light && m.name !== 'seam';
      o.receiveShadow = !light;
      if (m.name === 'paint') m.color.set(color);
      if (m.name === 'tail') this.tail = m;
    });

    const inner = new THREE.Group();
    inner.position.y = -this.car.rideHeight; // 모양의 높이 0이 땅
    inner.add(part('shell'));
    this.shell.add(inner);

    this.heat = 0; // 변속 불꽃 남은 세기
    this.flames = ['exhaust_L', 'exhaust_R'].map((name) => {
      const flame = new THREE.Mesh(flameGeometry(), flameMaterial());
      flame.position.copy(part(name).position);
      flame.visible = false;
      inner.add(flame);
      return flame;
    });

    const x = wheel.track / 2;
    for (const [wx, wz] of [[x, wheel.front], [-x, wheel.front], [x, wheel.rear], [-x, wheel.rear]]) {
      const pivot = new THREE.Group();
      const flip = new THREE.Group();
      const spin = new THREE.Group();
      if (wx < 0) flip.rotation.y = Math.PI; // 휠 무늬가 바깥을 보게
      spin.add(part('wheel').clone());
      flip.add(spin, part('caliper').clone()); // 브레이크는 같이 돌지 않는다
      pivot.add(flip);
      pivot.position.set(wx, -driving.suspLength, wz);
      this.group.add(pivot);
      this.wheels.push({ pivot, spin, angle: 0, dir: wx < 0 ? -1 : 1 });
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
      w.spin.rotation.x = w.angle * w.dir;
    });

    const { uGround, uTouch, uSpin } = this.shine;
    uGround.value = this.wheels.reduce((sum, w) => sum + w.pivot.position.y / 4, 0) - car.spec.wheel.radius;
    uTouch.value += ((car.grounded ? 1 : 0) - uTouch.value) * Math.min(1, dt * 12);
    uSpin.value = Math.abs(car.speed / car.spec.wheel.radius);
    this.under.setGround(uGround.value, uTouch.value);
    this.group.updateMatrixWorld();

    const braking = (input.brake && !car.reversing) || (input.handbrake && !car.drift.active);
    this.tail.emissiveIntensity += ((braking ? 5 : 0.6) - this.tail.emissiveIntensity) * Math.min(1, dt * 25);
    this.heat = Math.max(0, this.heat - dt * 7);
    for (const f of this.flames) {
      f.visible = car.boosting || this.heat > 0;
      const k = 0.85 + Math.random() * 0.4;
      const w = car.boosting ? 1 : 0.9 + this.heat * 0.5;
      f.scale.set(w, w, k * (car.boosting ? 0.7 + Math.min(1, car.speed / 60) * 0.6 : 0.25 + this.heat * 0.45));
      f.material.uniforms.hot.value = car.boosting ? 0 : 1;
    }
  }

  // 배기구 "펑": 짧은 주황 불꽃
  flash(power) {
    this.heat = Math.max(this.heat, power);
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
    uniforms: { hot: { value: 0 } },
    vertexShader: 'varying float t; void main(){ t = -position.z / 0.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float t; uniform float hot; void main(){
      vec3 c = mix(vec3(1.6, 2.4, 3.2), vec3(0.12, 0.5, 2.6), smoothstep(0.0, 0.45, t));
      c = mix(c, mix(vec3(3.2, 2.0, 0.8), vec3(2.4, 0.5, 0.06), smoothstep(0.0, 0.5, t)), hot);
      gl_FragColor = vec4(c * pow(1.0 - t, 1.6) * 0.9, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
