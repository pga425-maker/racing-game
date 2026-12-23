import { Vector3 } from 'three';
import { RAPIER } from '../core/physics.js';

const WALL_HEIGHT = 7; // 보이는 가드레일보다 높게 막아서 넘어가지 않는다
const WALL_THICK = 5;

// 바닥은 이어진 판, 벽은 두꺼운 덩어리로 만든다
export function buildRoadPhysics(world, path) {
  const { count, points, lefts, ups } = path;
  const wall = path.cfg.roadHalf + path.cfg.shoulder;
  path.wallAt = wall;

  const half = wall + 2;
  const verts = new Float32Array(count * 6);
  const idx = new Uint32Array(count * 6);
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    v.copy(points[i]).addScaledVector(lefts[i], half).toArray(verts, i * 6);
    v.copy(points[i]).addScaledVector(lefts[i], -half).toArray(verts, i * 6 + 3);
    const a = i * 2, b = ((i + 1) % count) * 2;
    idx.set([a, a + 1, b, b, a + 1, b + 1], i * 6);
  }
  world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1));

  for (let i = 0; i < count; i += 2) {
    const j = path.wrap(i + 2);
    for (const side of [1, -1]) {
      const pts = [];
      for (const k of [i, j]) {
        for (const d of [wall, wall + WALL_THICK]) {
          for (const h of [-2, WALL_HEIGHT]) {
            v.copy(points[k]).addScaledVector(lefts[k], side * d).addScaledVector(ups[k], h);
            pts.push(v.x, v.y, v.z);
          }
        }
      }
      const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
      world.createCollider(desc.setFriction(0.05).setRestitution(0.1));
    }
  }
}
