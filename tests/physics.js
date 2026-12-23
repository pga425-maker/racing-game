// 화면 없이 물리만 돌려 보는 시험. npm run test:physics
import { createWorld, STEP } from '../src/core/physics.js';
import { cars } from '../src/config/cars.js';
import { Car } from '../src/vehicle/car.js';
import { createFlatCourse } from '../src/course/flat.js';

const idle = { gas: 0, brake: 0, steer: 0, handbrake: false, boost: false };
export async function setup(makeCourse = createFlatCourse) {
  const world = await createWorld();
  const course = makeCourse(world, null);
  const car = new Car(world, cars.test);
  car.place(course.start.pos, course.start.quat);
  const run = (sec, input, each) => {
    for (let t = 0; t < sec; t += STEP) {
      car.step(STEP, { ...idle, ...input });
      world.step();
      car.readState();
      course.afterStep?.(car, STEP);
      if (each && each(t) === false) return t;
    }
    return sec;
  };
  return { world, course, car, run };
}
const kmh = (v) => (v * 3.6).toFixed(0);

const { car, run } = await setup();
run(1, {});
console.log('정지 높이', car.pos.y.toFixed(3), '기울기', car.up.y.toFixed(4));
console.log('0-100', run(20, { gas: 1 }, () => car.speed < 27.8).toFixed(2), '초');
console.log('0-200', run(30, { gas: 1 }, () => car.speed < 55.6).toFixed(2), '초 더');
run(30, { gas: 1 });
console.log('최고', kmh(car.speed));
const z = car.pos.z;
run(20, { brake: 1 }, () => car.speed > 0.5);
console.log('제동거리', (car.pos.z - z).toFixed(0), 'm, 옆으로 샌 거리', car.pos.x.toFixed(2));
run(3, { brake: 1 });
console.log('후진', kmh(car.speed));
for (const v of [15, 30, 50, 80]) {
  car.place({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, v);
  run(1.5, { gas: 1, steer: 1 });
  const slip = Math.atan2(car.vel.dot(car.left), car.speed);
  console.log(`${kmh(v)}에서 끝까지 꺾기: 속도 ${kmh(car.vel.length())} 회전 ${car.ang.y.toFixed(2)}rad/s 반경 ${(car.vel.length() / car.ang.y).toFixed(0)}m 미끄럼각 ${(slip * 57.3).toFixed(1)}도 기울기 ${car.up.y.toFixed(3)} 땅 ${car.grounded}`);
}

console.log('\n[드리프트]');
for (const v of [18, 30, 45, 60, 80]) {
  car.place({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, v);
  car.boost = 0;
  const log = [];
  const D = () => (car.drift.active ? 'D' : '-') + (Math.atan2(-car.vel.dot(car.left), car.speed) * 57.3).toFixed(0);
  run(0.4, { gas: 1, steer: 1 });
  car.drift.tap();
  run(0.12, { gas: 1, steer: 1, handbrake: true });
  for (const [name, sec, inp] of [['W+안쪽', 1.0, { gas: 1, steer: 1 }], ['W만', 1.5, { gas: 1 }], ['W만', 1.5, { gas: 1 }], ['톡 반대', 0.2, { gas: 1, steer: -1 }], ['W만', 0.5, { gas: 1 }], ['반대 쭉', 0.8, { gas: 1, steer: -1 }], ['W만', 0.6, { gas: 1 }]]) {
    let r = 0, n = 0;
    run(sec, inp, () => { r += Math.abs(car.ang.y); n++; });
    log.push(`${name} ${D()}도 ${kmh(car.vel.length())}km/h 반경${(car.vel.length() / (r / n)).toFixed(0)}`);
  }
  console.log(kmh(v), '|', log.join(' | '), '| 부스트', car.boost.toFixed(2));
}
