import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';

const DS = 2; // 도로를 2m마다 나눈다

function resample(pts, n) {
  const len = [0];
  for (let i = 0; i < pts.length; i++) len.push(len[i] + pts[i].distanceTo(pts[(i + 1) % pts.length]));
  const total = len[pts.length];
  const out = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (k / n) * total;
    while (len[i + 1] < s) i++;
    out.push(pts[i].clone().lerp(pts[(i + 1) % pts.length], (s - len[i]) / (len[i + 1] - len[i])));
  }
  return { pts: out, total };
}

function smoothRing(values, sigma, apply) {
  const r = Math.ceil(sigma * 3);
  const w = [];
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += w[k + r] = Math.exp((-k * k) / (2 * sigma * sigma));
  const n = values.length;
  return values.map((_, i) => {
    let acc = null;
    for (let k = -r; k <= r; k++) acc = apply(acc, values[(i + k + n * 2) % n], w[k + r] / sum);
    return acc;
  });
}
const addVec = (acc, v, w) => (acc ?? new Vector3()).addScaledVector(v, w);
const addNum = (acc, v, w) => (acc ?? 0) + v * w;

// 닫힌 도로의 가운데 선
export class RoadPath {
  constructor(cfg) {
    this.cfg = cfg;
    const curve = new CatmullRomCurve3(cfg.points.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
    let { pts, total } = resample(curve.getPoints(2000).slice(0, -1), Math.round(curve.getLength() / DS));
    pts = smoothRing(pts, cfg.smooth / DS, addVec);
    ({ total } = resample(pts, pts.length));
    const n = Math.round(total / DS);
    ({ pts, total } = resample(pts, n));
    this.count = n;
    this.length = total;
    this.ds = total / n;

    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts[i].y = cfg.height.base;
      for (const [k, amp, ph] of cfg.height.waves) pts[i].y += Math.sin(t * k + ph) * amp;
    }
    this.points = pts;
    const flat = pts.map((_, i) => pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).setY(0).normalize());
    // 휘는 정도: 왼쪽 +
    const curv = flat.map((t, i) => {
      const u = flat[(i + 1) % n];
      const p = flat[(i - 1 + n) % n];
      return Math.asin(Math.max(-1, Math.min(1, p.z * u.x - p.x * u.z))) / (2 * this.ds);
    });
    this.curv = smoothRing(curv, 4, addNum);
    const bank = smoothRing(this.curv.map((k) => Math.max(-1, Math.min(1, k * 90)) * ((cfg.bankMax * Math.PI) / 180)), 10, addNum);
    this.tangents = pts.map((_, i) => pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).normalize());
    this.lefts = [];
    this.ups = [];
    const Y = new Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const left = new Vector3().crossVectors(Y, this.tangents[i]).normalize();
      // 왼쪽 코너면 오른쪽(바깥)이 올라간다
      left.applyAxisAngle(this.tangents[i], -bank[i]);
      this.lefts.push(left);
      this.ups.push(new Vector3().crossVectors(this.tangents[i], left));
    }
  }

  wrap(i) {
    return ((i % this.count) + this.count) % this.count;
  }

  // 도로 위 한 점: s = 앞으로 간 거리, side = 왼쪽 + (m)
  at(s, side = 0, target = new Vector3()) {
    const f = s / this.ds;
    const i = Math.floor(f);
    const a = this.wrap(i);
    const b = this.wrap(i + 1);
    const t = f - i;
    target.lerpVectors(this.points[a], this.points[b], t);
    target.addScaledVector(this.lefts[a], side * (1 - t)).addScaledVector(this.lefts[b], side * t);
    return target;
  }

  pose(s, side = 0) {
    const i = this.wrap(Math.round(s / this.ds));
    const m = new Matrix4().makeBasis(this.lefts[i], this.ups[i], this.tangents[i]);
    return { pos: this.at(s, side), quat: new Quaternion().setFromRotationMatrix(m), s: i * this.ds, index: i };
  }

  // 가장 가까운 도로 위치. hint가 있으면 달리던 구간 근처에서만 찾는다
  nearest(p, hint = null, range = 60) {
    let best = -1;
    let bd = Infinity;
    const from = hint === null ? 0 : hint - range;
    const to = hint === null ? this.count - 1 : hint + range;
    for (let k = from; k <= to; k++) {
      const i = this.wrap(k);
      const q = this.points[i];
      const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 + ((q.y - p.y) * 0.5) ** 2;
      if (d < bd) (bd = d), (best = i);
    }
    const q = this.points[best];
    const l = this.lefts[best];
    const u = this.ups[best];
    const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
    return { index: best, side: dx * l.x + dy * l.y + dz * l.z, height: dx * u.x + dy * u.y + dz * u.z, dist: Math.sqrt(bd) };
  }
}
