import { Quaternion, Vector3 } from 'three';
import { RAPIER } from '../core/physics.js';
import { driving } from '../config/driving.js';

// 차 좌표: 앞 +Z, 위 +Y, 왼쪽 +X. 바퀴 순서: 앞왼, 앞오, 뒤왼, 뒤오
const FRONT = [0, 1];
const REAR = [2, 3];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Car {
  constructor(world, spec) {
    this.world = world;
    this.spec = spec;
    const { size, wheel } = spec;

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAngularDamping(0.25),
    );
    const r = 0.12;
    const hy = 0.42;
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(size.width / 2 - r, hy - r, size.length / 2 - r, r)
        .setTranslation(0, 0.05, 0)
        .setDensity(0)
        .setFriction(0.05)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.05)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
      this.body,
    );

    this.vehicle = world.createVehicleController(this.body);
    this.vehicle.indexUpAxis = 1;
    this.vehicle.setIndexForwardAxis = 2;
    const x = wheel.track / 2;
    for (const [wx, wz] of [[x, wheel.front], [-x, wheel.front], [x, wheel.rear], [-x, wheel.rear]]) {
      this.vehicle.addWheel({ x: wx, y: 0, z: wz }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, driving.suspLength, wheel.radius);
    }

    this.pos = new Vector3();
    this.quat = new Quaternion();
    this.prevPos = new Vector3();
    this.prevQuat = new Quaternion();
    this.vel = new Vector3();
    this.ang = new Vector3();
    this.fwd = new Vector3(0, 0, 1);
    this.up = new Vector3(0, 1, 0);
    this.left = new Vector3(1, 0, 0);
    this.steer = 0; // -1~1 부드럽게 만든 핸들
    this.steerAngle = 0;
    this.speed = 0; // 앞 방향 m/s
    this.grounded = 0;
    this.reversing = false;
    this.applyTuning();
    this.readState();
  }

  get rideHeight() {
    return this.spec.wheel.radius + driving.suspLength - driving.gravity / (4 * driving.suspStiffness);
  }

  applyTuning() {
    const { mass, size } = this.spec;
    this.world.gravity = { x: 0, y: -driving.gravity, z: 0 };
    const L = size.length;
    const W = size.width;
    this.body.setAdditionalMassProperties(
      mass,
      { x: 0, y: driving.comHeight - this.rideHeight, z: 0 },
      { x: (mass / 12) * (L * L + 1.4), y: (mass / 12) * (L * L + W * W), z: (mass / 12) * (W * W + 1.4) * 1.6 },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    const damp = 2 * Math.sqrt(driving.suspStiffness) * driving.suspDamping;
    for (let i = 0; i < 4; i++) {
      const v = this.vehicle;
      v.setWheelSuspensionRestLength(i, driving.suspLength);
      v.setWheelMaxSuspensionTravel(i, driving.suspLength);
      v.setWheelSuspensionStiffness(i, driving.suspStiffness);
      v.setWheelSuspensionCompression(i, damp);
      v.setWheelSuspensionRelaxation(i, damp * 1.15);
      v.setWheelMaxSuspensionForce(i, mass * 60);
    }
  }

  readState() {
    const t = this.body.translation();
    const q = this.body.rotation();
    this.pos.set(t.x, t.y, t.z);
    this.quat.set(q.x, q.y, q.z, q.w);
    this.vel.copy(this.body.linvel());
    this.ang.copy(this.body.angvel());
    this.fwd.set(0, 0, 1).applyQuaternion(this.quat);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
    this.left.set(1, 0, 0).applyQuaternion(this.quat);
    this.speed = this.vel.dot(this.fwd);
    this.grounded = 0;
    for (let i = 0; i < 4; i++) if (this.vehicle.wheelIsInContact(i)) this.grounded++;
  }

  // 똑바로 세워 놓기
  place(pos, quat, speed = 0) {
    this.body.setTranslation({ x: pos.x, y: pos.y + this.rideHeight + 0.05, z: pos.z }, true);
    this.body.setRotation(quat, true);
    const f = new Vector3(0, 0, speed).applyQuaternion(quat);
    this.body.setLinvel(f, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0;
    this.readState();
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
  }

  push(dir, force, dt) {
    const k = force * dt;
    this.body.applyImpulse({ x: dir.x * k, y: dir.y * k, z: dir.z * k }, true);
  }

  step(dt, input) {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    const { mass, drag } = this.spec;
    const v = this.vehicle;
    const speed = Math.abs(this.speed);

    this.updateSteer(dt, input, speed);

    // S: 달리는 중엔 브레이크, 멈추면 후진
    if (input.brake && this.speed < 0.6 && !input.gas) this.reversing = true;
    if (!input.brake || this.speed > 1.5) this.reversing = false;

    let force = 0;
    let brake = 0;
    if (this.reversing) {
      force = this.speed > -12 ? -mass * 6 : 0;
    } else {
      if (input.gas) force = this.speed < -0.5 ? 0 : this.engineForce(speed);
      if (input.brake || (input.gas && this.speed < -0.5)) brake = driving.brakeDecel * mass;
      else if (!input.gas) brake = (speed < 1.5 ? 4 : driving.engineBrake) * mass;
    }
    for (const i of FRONT) v.setWheelBrake(i, brake * 0.3 * dt);
    for (const i of REAR) {
      v.setWheelBrake(i, brake * 0.2 * dt);
      v.setWheelEngineForce(i, force / 2);
    }
    for (const i of FRONT) v.setWheelFrictionSlip(i, driving.gripFront);
    for (const i of REAR) v.setWheelFrictionSlip(i, driving.gripRear);
    for (let i = 0; i < 4; i++) v.setWheelSideFrictionStiffness(i, driving.sideStiffness);

    this.airForces(dt, drag);
    v.updateVehicle(dt);
  }

  engineForce(speed) {
    const { power, mass } = this.spec;
    return Math.min((power * 1000 * driving.enginePower) / Math.max(speed, 1), mass * 9);
  }

  updateSteer(dt, input, speed) {
    const rate = input.steer === 0 || input.steer * this.steer < 0 ? driving.steerOut : driving.steerIn;
    const slow = 1 / (1 + speed / 60); // 빠를수록 천천히 꺾인다
    const d = input.steer - this.steer;
    this.steer += clamp(d, -rate * slow * dt, rate * slow * dt);
    this.steerAngle = this.steer * this.maxSteer(speed);
    for (const i of FRONT) this.vehicle.setWheelSteering(i, this.steerAngle);
  }

  // 빨라질수록 핸들 각도를 줄여서, 끝까지 꺾으면 딱 한계 근처로 돈다
  maxSteer(speed) {
    const base = this.spec.wheel.front - this.spec.wheel.rear;
    const low = (driving.steerLow * Math.PI) / 180;
    const latMax = driving.gripFront * (driving.gravity + this.downAccel(speed));
    return Math.min(low, Math.atan((base * latMax) / Math.max(speed * speed, 1)) * driving.steerHighSpeed + 0.012);
  }

  downAccel(speed) {
    const n = speed / 83.3;
    return driving.downforce * driving.gravity * Math.min(n * n, 2);
  }

  airForces(dt, drag) {
    const { mass } = this.spec;
    const sp = this.vel.length();
    if (sp > 0.1) this.push(this.vel, -drag * sp, dt);
    if (this.grounded) {
      this.push(this.up, -mass * this.downAccel(sp), dt);
    } else {
      // 공중에서만 아주 약하게 수평을 잡아 준다
      const k = driving.uprightHelp * mass * 1.6 * dt;
      const tx = -this.up.z;
      const tz = this.up.x;
      this.body.applyTorqueImpulse({ x: tx * k - this.ang.x * k * 0.25, y: 0, z: tz * k - this.ang.z * k * 0.25 }, true);
    }
  }
}
