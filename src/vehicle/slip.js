import { Vector3 } from 'three';
import { effects as cfg } from '../config/effects.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const arm = new Vector3();
const axle = new Vector3();
const vel = new Vector3();

// 바퀴마다 얼마나 미끄러지는지 잰다. 보기만 하고 물리는 건드리지 않는다.
// 연기, 바닥 자국, 타이어 소리가 같이 쓴다.
export class Slip {
  constructor(car, path) {
    this.car = car;
    this.path = path;
    this.hint = null;
    this.wheels = Array.from({ length: 4 }, () => ({ on: false, amount: 0, smoke: 0, dirt: false, pos: new Vector3(), up: new Vector3(0, 1, 0) }));
    this.tire = 0; // 도로에서 제일 많이 미끄러지는 바퀴
    this.dirt = 0; // 흙 위 바퀴 비율
  }

  step(input) {
    const { car } = this;
    const v = car.vehicle;
    const speed = Math.abs(car.speed);
    if (this.path) {
      const n = this.path.nearest(car.pos, this.hint, 30);
      this.hint = n.dist > 25 ? null : n.index;
    }
    this.tire = 0;
    this.dirt = 0;
    this.wheels.forEach((w, i) => {
      const p = v.wheelIsInContact(i) && v.wheelContactPoint(i);
      w.on = !!p;
      w.amount = w.smoke = 0;
      if (!p) return;
      w.pos.set(p.x, p.y, p.z);
      w.up.copy(v.wheelContactNormal(i) ?? car.up);
      arm.copy(w.pos).sub(car.pos);
      vel.copy(car.ang).cross(arm).add(car.vel);
      axle.copy(car.left);
      if (i < 2) axle.applyAxisAngle(car.up, car.steerAngle);
      const side = Math.abs(vel.dot(axle));
      let a = clamp((side - cfg.slipFrom) / (cfg.slipFull - cfg.slipFrom), 0, 1);
      if (i > 1) {
        if (car.drift.active && input.gas) a = Math.min(1, a + 0.15); // 뒷바퀴가 헛돈다
        if (input.gas && !car.reversing && car.speed > -1 && speed < 9 && car.gearbox.gear === 1) a = Math.max(a, 0.6 * (1 - speed / 9));
        if (input.handbrake && !car.drift.active && speed > 3) a = Math.max(a, 0.6);
      }
      w.smoke = a;
      if (input.brake && !car.reversing && speed > 8) a = Math.max(a, 0.24); // 세게 밟으면 자국만 옅게
      w.amount = a;
      w.dirt = false;
      if (this.path && this.hint !== null) {
        const n = this.path.nearest(w.pos, this.hint, 4);
        w.dirt = Math.abs(n.side) > this.path.cfg.roadHalf + 0.35;
      }
      if (w.dirt) this.dirt += 0.25;
      else this.tire = Math.max(this.tire, w.smoke);
    });
  }
}
