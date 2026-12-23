import * as THREE from 'three';
import { effects as cfg } from '../config/effects.js';

const STEP = 0.3; // m마다 한 조각
const dir = new THREE.Vector3();
const side = new THREE.Vector3();

// 바닥에 남는 타이어 자국. 큰 통 하나를 돌려 쓰며 오래된 조각부터 덮어쓴다
export class SkidMarks {
  constructor(scene) {
    const n = cfg.marksMax;
    this.max = n;
    this.next = 0;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.info = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage); // 가로 -1~1, 진하기, 길이
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([0, 2, 1, 1, 2, 3].map((k) => k + i * 4), i * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('info', this.info);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: 'attribute vec3 info; varying vec3 v; varying float far; void main(){ v = info; vec4 p = modelViewMatrix * vec4(position, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 v; varying float far;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        void main(){
          float edge = smoothstep(1.0, 0.72, abs(v.x));
          float groove = 0.72 + 0.28 * smoothstep(0.1, 0.35, abs(abs(v.x) - 0.36));
          float grain = mix(0.75 + 0.35 * h(floor(vec2(v.x * 9.0, v.z * 22.0))), 0.92, smoothstep(8.0, 30.0, far));
          gl_FragColor = vec4(vec3(0.008), v.y * edge * groove * grain * smoothstep(260.0, 120.0, far));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.layers.set(1);
    scene.add(this.mesh);
    this.trails = Array.from({ length: 4 }, () => ({ live: false, at: new THREE.Vector3(), l: new THREE.Vector3(), r: new THREE.Vector3(), a: 0, s: 0 }));
  }

  step(slip) {
    slip.wheels.forEach((w, i) => this.trail(this.trails[i], w));
  }

  trail(t, w) {
    const a = w.on ? Math.min(1, w.amount * 1.35) * cfg.marks * (w.dirt ? 0.45 : 1) : 0;
    if (a < 0.03) {
      if (t.live && t.a > 0) this.add(t, w, 0); // 끝을 옅게 마무리
      t.live = false;
      return;
    }
    if (!t.live || t.at.distanceToSquared(w.pos) > 9) {
      t.live = true;
      t.at.copy(w.pos);
      t.a = -1; // 아직 폭을 모름
      return;
    }
    if (t.at.distanceToSquared(w.pos) >= STEP * STEP) this.add(t, w, a);
  }

  add(t, w, a) {
    dir.copy(w.pos).sub(t.at);
    const len = dir.length();
    if (len < 0.02) return;
    side.copy(w.up).cross(dir).normalize().multiplyScalar(cfg.markWidth / 2);
    const put = (v, sign, p) => v.copy(p).addScaledVector(side, sign).addScaledVector(w.up, 0.012);
    if (t.a < 0) {
      put(t.l, 1, t.at);
      put(t.r, -1, t.at);
      t.a = 0;
    }
    const k = this.next;
    this.next = (this.next + 1) % this.max;
    const { pos, info } = this;
    pos.setXYZ(k * 4, t.l.x, t.l.y, t.l.z);
    pos.setXYZ(k * 4 + 1, t.r.x, t.r.y, t.r.z);
    info.setXYZ(k * 4, 1, t.a, t.s);
    info.setXYZ(k * 4 + 1, -1, t.a, t.s);
    t.s = (t.s + len) % 100;
    t.a += (a - t.a) * 0.5;
    if (a === 0) t.a = 0;
    put(t.l, 1, w.pos);
    put(t.r, -1, w.pos);
    t.at.copy(w.pos);
    pos.setXYZ(k * 4 + 2, t.l.x, t.l.y, t.l.z);
    pos.setXYZ(k * 4 + 3, t.r.x, t.r.y, t.r.z);
    info.setXYZ(k * 4 + 2, 1, t.a, t.s);
    info.setXYZ(k * 4 + 3, -1, t.a, t.s);
    for (const attr of [pos, info]) {
      attr.addUpdateRange(k * 12, 12);
      attr.needsUpdate = true;
    }
  }

  // R이나 다시 시작으로 순간 이동할 때 선이 이어지지 않게
  cut() {
    for (const t of this.trails) t.live = false;
  }

  clear() {
    this.cut();
    this.info.array.fill(0);
    this.info.clearUpdateRanges();
    this.info.needsUpdate = true;
  }
}
