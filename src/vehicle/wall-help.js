import { Vector3 } from 'three';
import { driving } from '../config/driving.js';

// 벽에 스치면 차를 벽과 나란하게 돌려서 걸려 멈추지 않게 하고,
// 물리 엔진이 놓치더라도 차가 벽 밖으로 못 나가게 마지막으로 막는다.
const v = new Vector3();

export function wallHelp(car, path, near, dt) {
  const { width, length } = car.spec.size;
  const wall = path.wallAt;
  const left = path.lefts[near.index];
  const tan = path.tangents[near.index];

  let out = 0;
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      v.copy(car.left).multiplyScalar((sx * width) / 2).addScaledVector(car.fwd, (sz * length) / 2);
      const d = near.side + v.dot(left);
      if (Math.abs(d) > Math.abs(out)) out = d;
    }
  }
  car.wallSide = 0;
  if (Math.abs(out) > wall - 0.12) {
    car.wallTouch = 0.2;
    car.wallSide = Math.sign(out);
  } else {
    car.wallTouch = Math.max(0, car.wallTouch - dt);
  }

  if (car.wallTouch > 0 && car.speed > 4 && car.up.y > 0.5) {
    const along = car.fwd.dot(tan);
    // 반대로 달리는 중이면 반대 방향에 맞춘다
    v.copy(tan).multiplyScalar(along < 0 ? -1 : 1).addScaledVector(left, -Math.sign(near.side) * 0.03); // 살짝 길 안쪽을 보게
    const err = Math.asin(Math.max(-1, Math.min(1, car.fwd.z * v.x - car.fwd.x * v.z)));
    if (Math.abs(along) > 0.5) {
      const want = Math.max(-2.5, Math.min(2.5, err * 9));
      const t = (want - car.ang.y) * 10 * driving.wallHelp * car.spec.mass * 1.9 * dt;
      car.body.applyTorqueImpulse({ x: 0, y: t, z: 0 }, true);
    }
  }

  // 벽에 닿은 동안만 옆으로 눕지 않게 눌러 준다 (공중제비까지 막지는 않는다)
  if (car.wallTouch > 0 && car.up.y > 0.2) {
    const k = 60 * driving.wallUpright * car.spec.mass * dt;
    v.crossVectors(car.up, path.ups[near.index]).multiplyScalar(k);
    v.x -= car.ang.x * k * 0.16;
    v.z -= car.ang.z * k * 0.16;
    car.body.applyTorqueImpulse({ x: v.x, y: 0, z: v.z }, true);
  }

  const limit = wall - width / 2 + 0.05;
  if (Math.abs(near.side) > limit) {
    const s = Math.sign(near.side);
    const over = Math.abs(near.side) - limit;
    const p = car.body.translation();
    car.body.setTranslation({ x: p.x - left.x * s * over, y: p.y - left.y * s * over, z: p.z - left.z * s * over }, true);
    const lv = car.body.linvel();
    const vn = (lv.x * left.x + lv.y * left.y + lv.z * left.z) * s;
    if (vn > 0) car.body.setLinvel({ x: lv.x - left.x * s * vn, y: lv.y - left.y * s * vn, z: lv.z - left.z * s * vn }, true);
  }
  // 바닥을 뚫었으면 다시 올린다
  if (near.height < 0.1) {
    const p = car.body.translation();
    car.body.setTranslation({ x: p.x, y: p.y + 0.35 - near.height, z: p.z }, true);
    const lv = car.body.linvel();
    car.body.setLinvel({ x: lv.x, y: Math.max(0, lv.y), z: lv.z }, true);
  }
  car.readState();
}
