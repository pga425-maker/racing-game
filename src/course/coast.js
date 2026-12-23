import { RoadPath } from './path.js';
import { buildRoadPhysics } from './road-physics.js';
import { coast } from '../config/coast.js';
import { wallHelp } from '../vehicle/wall-help.js';

export function createCoastCourse(world) {
  const path = new RoadPath(coast);
  buildRoadPhysics(world, path);
  const start = path.pose(coast.startS, -coast.roadHalf / 2);
  let hint = start.index;

  return {
    path,
    start,
    // 달리는 동안 계속 불러서 "지금 어느 구간인지" 기억한다
    track(pos) {
      const n = path.nearest(pos, hint, 30);
      hint = n.index;
      return n;
    },
    // 물리 한 칸이 끝날 때마다 부른다
    afterStep(car, dt) {
      wallHelp(car, path, this.track(car.pos), dt);
    },
    setHint(index) {
      hint = index;
    },
    // R: 방금 달리던 구간 근처의 차도, 도로 방향
    nearest(pos) {
      const n = path.nearest(pos, hint, 60);
      hint = n.index;
      const lane = Math.max(-1, Math.min(1, n.side / 4)) * (coast.roadHalf / 2);
      return path.pose(n.index * path.ds, lane);
    },
  };
}
