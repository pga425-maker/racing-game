import { driving } from '../config/driving.js';

const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Space 톡 → 뒤가 미끄러짐 → W로 유지 → 반대 방향키로 각도 줄이기
export class Drift {
  constructor(car) {
    this.car = car;
    this.stop(true);
  }

  stop(now = false) {
    this.active = false;
    this.dir = 0; // 왼쪽 +1, 오른쪽 -1
    this.angle = 0; // 차 머리와 나아가는 방향 사이 각도
    this.target = 0;
    this.time = 0;
    this.offGas = 0;
    this.air = 0;
    this.tapTimer = 0;
    this.pathRate = 0;
    if (now) this.blend = 0; // 1이면 완전히 드리프트 상태의 마찰
  }

  tap() {
    this.tapTimer = 0.25; // 방향키를 조금 늦게 눌러도 시작되게
  }

  get gripRear() {
    return lerp(driving.gripRear, driving.driftGripRear, this.blend);
  }

  get gripFront() {
    if (!this.active) return driving.gripFront;
    // 안쪽으로 꺾으면 더 휘고, 반대로 꺾으면 길이 펴진다
    const into = this.car.steer * this.dir;
    return driving.gripFront * clamp((0.95 + 0.5 * into) * driving.driftTurn, 0.15, 1.6);
  }

  steerAngle() {
    // 앞바퀴는 나아가는 방향을 보고(자동 카운터), 키만큼 조금 더 꺾는다
    const into = this.car.steer * this.dir;
    return clamp(-this.angle + (0.05 + 0.05 * into), -0.75, 0.6) * this.dir;
  }

  step(dt, input) {
    const { car } = this;
    const flat = Math.hypot(car.vel.dot(car.left), car.speed);
    const side = Math.atan2(-car.vel.dot(car.left), Math.max(car.speed, 0.1));

    this.tapTimer = Math.max(0, this.tapTimer - dt);
    if (this.tapTimer > 0 && input.steer && car.speed > 9 && car.grounded >= 3 && (!this.active || input.steer !== this.dir)) {
      this.start(input.steer, side);
    }

    if (!this.active) {
      this.blend = Math.max(0, this.blend - dt / 0.35);
      return;
    }

    this.blend = Math.min(1, this.blend + dt / 0.06);
    this.time += dt;
    this.angle = side * this.dir;
    this.offGas = input.gas ? 0 : this.offGas + dt;
    this.air = car.grounded >= 2 ? 0 : this.air + dt;
    this.updateTarget(dt, input);

    const done = this.time > 0.45 && this.angle < 5 * RAD && this.target < 9 * RAD;
    if (done || flat < 6 || this.air > 0.7 || (this.time > 0.5 && this.angle < -12 * RAD)) {
      this.stop();
      return;
    }
    if (car.grounded < 2) return;
    this.holdAngle(dt, flat);
    this.holdSpeed(dt, input, flat);
  }

  start(dir, side) {
    const { car } = this;
    this.active = true;
    this.dir = dir;
    this.time = 0;
    this.offGas = 0;
    this.air = 0;
    this.tapTimer = 0;
    this.angle = side * dir;
    this.target = Math.max(this.angle, driving.driftAngle * RAD * 0.8);
    this.pathRate = car.ang.dot(car.up);
    this.speedGoal = car.vel.length();
    const kick = dir * driving.driftKick * car.spec.mass * 1.9;
    car.body.applyTorqueImpulse({ x: car.up.x * kick, y: car.up.y * kick, z: car.up.z * kick }, true);
  }

  updateTarget(dt, input) {
    const into = input.steer * this.dir;
    let goal = driving.driftAngle * RAD;
    let rate = 0.35;
    if (into > 0) {
      goal = driving.driftMaxAngle * RAD;
      rate = 0.6;
    } else if (into < 0) {
      goal = 0;
      rate = 1.15;
    }
    if (this.offGas > 0.12) {
      goal = 0;
      rate = 1.1;
    }
    if (input.handbrake && this.time > 0.35) goal = Math.max(goal, driving.driftAngle * RAD);
    this.target += clamp(goal - this.target, -rate * dt, rate * dt);
  }

  // 각도가 목표보다 커지면 잡아 주고, 작으면 더 돌린다
  holdAngle(dt, flat) {
    const { car } = this;
    const yaw = car.ang.dot(car.up);
    const latest = this.lateralAccel(dt) / Math.max(flat, 6);
    this.pathRate += (clamp(latest, -1.6, 1.6) - this.pathRate) * Math.min(1, dt * 8);
    const want = this.pathRate + clamp(4.5 * (this.target - this.angle), -2.2, 2.2) * this.dir;
    const gain = 14 * driving.driftAssist;
    const inertia = car.spec.mass * 1.9;
    const t = clamp((want - yaw) * gain, -14, 14) * inertia * dt;
    car.body.applyTorqueImpulse({ x: car.up.x * t, y: car.up.y * t, z: car.up.z * t }, true);
  }

  // 나아가는 방향이 휘는 정도 = 옆 방향 가속도
  lateralAccel(dt) {
    const v = this.car.vel;
    const last = this.lastVel ?? (this.lastVel = v.clone());
    const sp = Math.hypot(v.x, v.z) || 1;
    // 왼쪽 = 위(+Y) × 나아가는 방향
    const a = ((v.x - last.x) * v.z - (v.z - last.z) * v.x) / sp / dt;
    last.copy(v);
    return a;
  }

  // 키보드는 액셀을 살살 못 밟으니 알아서 속도를 지켜 준다
  holdSpeed(dt, input, flat) {
    const { car } = this;
    const { mass } = car.spec;
    if (!input.gas && !car.boosting) {
      this.speedGoal = flat;
      return;
    }
    const over = Math.max(0, this.angle / RAD - 15) / 30;
    let loss = driving.driftSpeedLoss * (0.4 + 3.2 * over * over) * clamp((flat - 18) / 14, -1.5, 1);
    if (input.handbrake && this.time > 0.3) loss += driving.handbrakeDecel;
    if (input.brake) loss += driving.brakeDecel * 0.6;
    if (car.boosting) loss -= driving.boostAccel * 0.6;
    this.speedGoal = Math.max(5, Math.min(this.speedGoal, flat + 1.5) - loss * dt);
    const f = clamp((this.speedGoal - flat) * 14, input.handbrake || input.brake ? -14 : 0, 14) * mass;
    const n = 1 / Math.max(flat, 1);
    car.push(car.vel, f * n, dt);
  }
}
