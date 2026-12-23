// 코스 시험: 한 바퀴 돌기, 500km/h로 벽 박기, 떨림. npm run test:course
// 하나만 돌리기: node tests/course.js lap | fast | wall0 | wall1 | misc | flip
import { Quaternion, Vector3 } from 'three';
import { setup } from './physics.js';
import { createCoastCourse } from '../src/course/coast.js';
import { driving } from '../src/config/driving.js';

const { course, car, run } = await setup(createCoastCourse);
const { path } = course;
const wall = path.cfg.roadHalf + path.cfg.shoulder;
let bad = 0;
const only = process.argv[2];
const want = (name) => !only || name.startsWith(only) || only.startsWith(name);
const fail = (m) => (bad++, console.log('  ✗', m));

// 키보드처럼 켜고 끄는 단순 운전사
export function driver(limit = 1) {
  const n = course.track(car.pos);
  const look = 10 + Math.max(0, car.speed) * 0.55;
  const p = path.at(n.index * path.ds + look, 0);
  const d = p.sub(car.pos);
  const a = Math.atan2(d.dot(car.left), d.dot(car.fwd));
  const yaw = car.ang.y * 0.12;
  let k = 0;
  for (let m = 0; m < car.speed * 1.3 / path.ds; m += 4) k = Math.max(k, Math.abs(path.curv[path.wrap(n.index + m)]));
  const vmax = Math.sqrt((driving.gripFront * driving.gravity * 0.95) / Math.max(k, 0.001)) * limit;
  return { steer: a - yaw > 0.03 ? 1 : a - yaw < -0.03 ? -1 : 0, gas: car.speed < vmax ? 1 : 0, brake: car.speed > vmax * 1.1 ? 1 : 0, handbrake: false, boost: false };
}
function check(label) {
  const n = path.nearest(car.pos);
  if (!Number.isFinite(car.pos.x)) return fail(`${label}: 숫자가 깨짐`), false;
  if (Math.abs(n.side) > wall + 0.1) return fail(`${label}: 벽 밖으로 나감 side=${n.side.toFixed(2)} s=${n.index * 2}`), false;
  if (n.height < 0.05) return fail(`${label}: 바닥 아래로 빠짐 h=${n.height.toFixed(2)} s=${n.index * 2}`), false;
  return true;
}

if (want('lap')) {
  console.log('\n[한 바퀴]');
  const inp = {};
  let t = 0, far = 0, last = course.start.index, minGround = 4, air = 0, top = 0;
  let jolt = 0, pv = car.vel.y;
  run(120, inp, () => {
    Object.assign(inp, driver());
    const n = course.track(car.pos);
    let d = n.index - last; if (d < -600) d += path.count; if (d > 600) d -= path.count;
    far += d; last = n.index; t += 1 / 120;
    if (car.grounded < 3) air++;
    top = Math.max(top, car.speed);
    if (t > 1) jolt = Math.max(jolt, Math.abs(car.vel.y - pv) * 120); pv = car.vel.y;
    if (!check('한 바퀴')) return false;
    return far < path.count;
  });
  console.log(`  ${far >= path.count ? '완주' : '실패'} ${t.toFixed(1)}초, 최고 ${(top * 3.6).toFixed(0)}km/h, 바퀴 뜬 시간 ${(air / 120).toFixed(2)}초, 위아래 최대 가속도 ${jolt.toFixed(0)}`);
  if (far < path.count) bad++;
}

if (want('fast')) {
  console.log('[500km/h 직선, 떨림]');
  driving.test500 = true;
  const p = path.pose(60, 0);
  course.setHint(p.index);
  car.place(p.pos, p.quat, 500 / 3.6);
  const inp = {};
  const h = [], r = [];
  run(3.6, inp, (t) => {
    Object.assign(inp, driver(100));
    if (t > 0.4) h.push(path.nearest(car.pos).height), r.push(car.ang.length());
    return check('500 직선');
  });
  let step = 0; for (let i = 1; i < h.length; i++) step = Math.max(step, Math.abs(h[i] - h[i - 1]));
  console.log(`  속도 ${(car.speed * 3.6).toFixed(0)}, 차 높이 ${Math.min(...h).toFixed(3)}~${Math.max(...h).toFixed(3)}m, 한 칸 최대 변화 ${(step * 1000).toFixed(1)}mm, 최대 회전 ${Math.max(...r).toFixed(2)}`);
}

if (want('wall')) {
  console.log('[500km/h 벽 박기]');
  let count = 0, ok = 0, maxSide = 0, snag = 0;
  const q = new Quaternion(), Y = new Vector3(0, 1, 0);
  const part = only === 'wall0' ? 0 : only === 'wall1' ? 1 : -1;
  driving.test500 = true;
  for (let s = 0, i = 0; s < path.length; s += 53, i++) {
    if (part >= 0 && i % 2 !== part) continue;
    for (const deg of [-90, -60, -35, -15, -5, 5, 15, 35, 60, 90]) {
      const p = path.pose(s, 0);
      q.setFromAxisAngle(Y, (deg * Math.PI) / 180);
      course.setHint(p.index);
      car.place(p.pos, p.quat.multiply(q), 500 / 3.6);
      let good = true;
      run(1.5, { gas: 1 }, () => {
        maxSide = Math.max(maxSide, Math.abs(path.nearest(car.pos).side));
        return (good = check(`각도 ${deg} s=${s}`));
      });
      if (Math.abs(deg) <= 5 && car.vel.length() < 60) snag++;
      count++; if (good) ok++;
    }
  }
  driving.test500 = false;
  console.log(`  ${ok}/${count}번 통과, 가장 바깥 ${maxSide.toFixed(2)}m (벽 ${wall}m), 살짝 스쳤는데 걸려 멈춘 횟수 ${snag}`);
}

if (want('misc')) {
  console.log('[벽 긁기: 200km/h, 8도]');
  const Y = new Vector3(0, 1, 0);
  for (const deg of [-8, 8]) {
    const p = path.pose(200, 0);
    course.setHint(p.index);
    car.place(p.pos, p.quat.multiply(new Quaternion().setFromAxisAngle(Y, (deg * Math.PI) / 180)), 55);
    let min = 99;
    run(2.5, { gas: 1 }, () => { min = Math.min(min, car.vel.length()); return check('긁기'); });
    console.log(`  ${deg}도: 최저 ${(min * 3.6).toFixed(0)}, 2.5초 뒤 ${(car.vel.length() * 3.6).toFixed(0)}km/h, 차 기울기 ${car.up.y.toFixed(2)}`);
  }
}
if (want('misc')) {
console.log('[R 리셋]');
for (const s of [100, 900, 1600, 2300]) {
  const p = path.pose(s, 5);
  car.place(p.pos, p.quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI)));
  course.setHint(p.index);
  const n = course.nearest(car.pos);
  car.place(n.pos, n.quat);
  run(1, {});
  const at = path.nearest(car.pos);
  const dir = car.fwd.dot(path.tangents[at.index]);
  if (car.up.y < 0.95 || dir < 0.98 || Math.abs(at.side) > 5 || car.speed > 1) fail(`리셋 s=${s} up=${car.up.y} dir=${dir} side=${at.side} v=${car.speed}`);
}
}
if (want('flip')) {
console.log('[보통 속도로 벽 박기: 뒤집히는 정도]');
for (const kmh of [100, 180, 260, 330]) {
  let flips = 0, n = 0, keep = 0;
  const q = new Quaternion(), Y = new Vector3(0, 1, 0);
  for (let s = 0; s < path.length; s += 97) {
    for (const deg of [-50, -30, -15, 15, 30, 50]) {
      const p = path.pose(s, 0);
      course.setHint(p.index);
      car.place(p.pos, p.quat.multiply(q.setFromAxisAngle(Y, (deg * Math.PI) / 180)), kmh / 3.6);
      run(2, { gas: 1 });
      if (car.up.y < 0.5) flips++;
      keep += (car.vel.length() * 3.6) / kmh;
      n++;
    }
  }
  console.log(`  ${kmh}km/h: ${n}번 중 ${flips}번 뒤집힘, 2초 뒤 속도 평균 ${((keep / n) * 100).toFixed(0)}%`);
}
}
console.log(bad ? `실패 ${bad}개` : '전부 통과');
process.exitCode = bad ? 1 : 0;
