import { driving } from '../config/driving.js';

// 회전수(0~1)에 따른 힘. 0.92쯤에서 제일 세고 끝에서 떨어진다.
const torque = (f) => (f < 0.55 ? 0.78 + 0.4 * f : f < 0.92 ? 1 : 1 - (f - 0.92) * 2.2);

export const PERFECT = [0.9, 0.995]; // 이 사이에 올리면 "딱 맞게"

export class Gearbox {
  constructor(spec) {
    this.spec = spec;
    this.events = []; // 화면과 소리가 가져다 쓴다: up, perfect, down
    this.reset(0);
  }

  reset(speed) {
    this.gear = 1;
    while (this.gear < this.count && speed > this.top(this.gear) * 0.93) this.gear++;
    this.shiftLeft = 0;
    this.queued = 0;
    this.manualHold = 0;
    this.bonus = 0;
    this.level = this.fraction(speed); // 바늘 위치 0~1
  }

  get count() {
    return this.spec.gearTops.length;
  }

  top(gear) {
    return (this.spec.gearTops[gear - 1] / 3.6) * (driving.test500 ? 1.62 : 1);
  }

  fraction(speed, gear = this.gear) {
    return speed / this.top(gear);
  }

  get isAuto() {
    return driving.autoGear && this.manualHold <= 0;
  }

  get rpm() {
    const { idleRpm, maxRpm } = this.spec;
    return idleRpm + (maxRpm - idleRpm) * Math.min(this.level, 1);
  }

  shift(dir, speed, byHand = false) {
    const next = this.gear + dir;
    if (this.shiftLeft > 0) {
      if (byHand) this.queued = dir; // 변속 중에 누른 건 끝나자마자 해 준다
      return false;
    }
    if (next < 1 || next > this.count) return false;
    if (dir < 0 && this.fraction(speed, next) > 1.02) return false; // 회전수가 넘치면 거절
    const f = this.fraction(speed);
    const perfect = byHand && dir > 0 && f >= PERFECT[0] && f <= PERFECT[1] + 0.01;
    this.gear = next;
    this.shiftLeft = this.spec.shiftTime * (perfect ? 0.4 : dir < 0 ? 0.6 : 1);
    if (perfect) this.bonus = 0.6;
    this.events.push(perfect ? 'perfect' : dir > 0 ? 'up' : 'down');
    if (byHand) this.manualHold = driving.autoReturn;
    return true;
  }

  // 엔진이 바퀴를 미는 힘(N)을 돌려준다
  step(dt, speed, gas, drifting) {
    this.shiftLeft = Math.max(0, this.shiftLeft - dt);
    this.manualHold = Math.max(0, this.manualHold - dt);
    this.bonus = Math.max(0, this.bonus - dt);

    if (this.queued && this.shiftLeft === 0) {
      const dir = this.queued;
      this.queued = 0;
      this.shift(dir, speed, true);
    }
    if (this.isAuto && this.shiftLeft === 0) {
      if (!drifting && this.fraction(speed) > 0.965) this.shift(1, speed);
      else if (this.gear > 1 && this.fraction(speed, this.gear - 1) < (gas ? 0.7 : 0.55)) this.shift(-1, speed);
    }

    const f = this.fraction(speed);
    const target = gas && speed < 6 && this.gear === 1 ? Math.max(f, 0.45) : drifting && gas ? Math.max(f, 0.72) : f;
    this.level += (Math.min(target, 1) - this.level) * Math.min(1, dt * 22);

    if (!gas || this.shiftLeft > 0 || f >= 1) return 0;
    const watts = this.spec.power * 1000 * driving.enginePower * (driving.test500 ? 5 : 1);
    return (watts / (0.92 * this.top(this.gear))) * torque(f) * (this.bonus > 0 ? 1.12 : 1);
  }
}
