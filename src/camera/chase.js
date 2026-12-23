import * as THREE from 'three';
import { cameraConfig as cfg } from '../config/camera.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class ChaseCamera {
  constructor(camera, car, path) {
    this.camera = camera;
    this.car = car;
    this.path = path;
    this.index = 0;
    this.fov = cfg.views[0].fov;
    this.time = 0;
    this.speedK = 0;
    this.boostK = 0;
    this.accel = 0;
    this.lastSpeed = 0;
    this.pitch = 0;
    this.hint = null;
    this.target = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
    this.off = new THREE.Vector3();
    this.snap();
  }

  get view() {
    return cfg.views[this.index];
  }

  next() {
    this.index = (this.index + 1) % cfg.views.length;
    this.snap();
  }

  // 리셋이나 시점 변경 때 바로 자리로
  snap() {
    this.yaw = Math.atan2(this.car.fwd.x, this.car.fwd.z);
    this.y = null;
    this.hint = null;
    this.lastSpeed = this.car.speed;
    this.accel = 0;
  }

  update(dt, group, lookBack) {
    const { car, camera, view } = this;
    this.time += dt;
    const sp = car.vel.length();
    const kmh = sp * 3.6;
    this.speedK += (clamp((kmh - 60) / (cfg.fullSpeed - 60), 0, 1.15) - this.speedK) * damp(5, dt);
    this.boostK += ((car.boosting ? 1 : 0) - this.boostK) * damp(car.boosting ? 9 : 3, dt);
    const a = dt > 0 ? clamp((car.speed - this.lastSpeed) / dt, -30, 30) : 0;
    this.lastSpeed = car.speed;
    this.accel += (a - this.accel) * damp(5, dt);

    const fov = view.fov + cfg.fovSpeed * Math.min(1, this.speedK) + cfg.fovBoost * this.boostK;
    this.fov += (fov - this.fov) * damp(8, dt);

    this.fwd.set(0, 0, 1).applyQuaternion(group.quaternion);
    if (view.fixed) {
      this.off.set(...view.fixed);
      this.off.y -= car.rideHeight;
      if (lookBack) this.off.z = -2.4;
      camera.position.copy(this.off).applyQuaternion(group.quaternion).add(group.position);
      camera.quaternion.copy(group.quaternion).multiply(FLIP);
      if (lookBack) camera.quaternion.multiply(FLIP);
    } else {
      let yaw = Math.atan2(this.fwd.x, this.fwd.z);
      if (sp > 6 && car.speed > 0) {
        const slide = wrap(Math.atan2(car.vel.x, car.vel.z) - yaw);
        yaw += clamp(slide, -0.9, 0.9) * cfg.driftLook;
      }
      this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * damp(cfg.yawLag, dt));
      const dir = this.yaw + (lookBack ? Math.PI : 0);
      const back = view.back + clamp(this.accel * 0.035, -0.5, 0.45) - 0.35 * this.speedK + 0.25 * this.boostK;
      const up = view.up - cfg.lowerAtSpeed * this.speedK;
      const slope = clamp(this.fwd.y, -0.35, 0.35) * (lookBack ? -1 : 1);
      this.pitch += (slope - this.pitch) * damp(6, dt);
      const ground = group.position.y - car.rideHeight;
      // 위아래 잔떨림은 걸러 낸다
      this.y = this.y === null ? ground : this.y + (ground - this.y) * damp(16, dt);
      const p = camera.position;
      p.set(group.position.x - Math.sin(dir) * back, this.y + up - this.pitch * back * 0.85, group.position.z - Math.cos(dir) * back);
      this.keepInside(p);
      this.target.set(group.position.x + Math.sin(dir) * 3, this.y + view.look + this.pitch * 3, group.position.z + Math.cos(dir) * 3);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.target);
    }

    const rough = clamp((kmh - cfg.shakeFrom) / 120, 0, 1.4) * cfg.shake + this.boostK * 0.25 * cfg.shake;
    if (rough > 0 && car.grounded) {
      const t = this.time;
      camera.rotateX(Math.sin(t * 71) * Math.sin(t * 37) * 0.0022 * rough);
      camera.rotateY(Math.sin(t * 59 + 2) * Math.sin(t * 43) * 0.0016 * rough);
      camera.position.y += Math.sin(t * 83) * Math.sin(t * 29) * 0.008 * rough;
    }
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }

  // 카메라가 가드레일 밖이나 절벽 속으로 들어가지 않게
  keepInside(p) {
    if (!this.path) return;
    const n = this.path.nearest(p, this.hint, 40);
    this.hint = n.index;
    const max = this.path.wallAt - 0.35;
    if (Math.abs(n.side) > max) p.addScaledVector(this.path.lefts[n.index], Math.sign(n.side) * max - n.side);
    if (n.height < 0.5) p.y += 0.5 - n.height;
  }
}
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
