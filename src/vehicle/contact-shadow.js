import * as THREE from 'three';
import { graphics } from '../config/graphics.js';

const W = 3.4, L = 6.4; // 그늘을 그릴 판 크기

// 차 바로 밑과 타이어가 닿는 곳의 그늘. 차가 바닥에 붙어 보이게 한다
export function createContactShadow(wheel) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
    uniforms: { dark: { value: 0 }, wheels: { value: new THREE.Vector4(wheel.track / 2, wheel.front, wheel.rear, wheel.radius) } },
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p; uniform float dark; uniform vec4 wheels;
      float box(vec2 q, vec2 b, float r) { q = abs(q) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main() {
        float body = 1.0 - smoothstep(-0.38, 0.42, box(p, vec2(0.92, 2.12), 0.35));
        float z = p.y > 0.0 ? wheels.y : wheels.z;
        float tire = 1.0 - smoothstep(-0.05, 0.16, box(vec2(abs(p.x) - wheels.x, p.y - z), vec2(0.13, 0.15), 0.05));
        gl_FragColor = vec4(0.004, 0.005, 0.007, dark * (1.0 - (1.0 - body * body * 0.95) * (1.0 - tire * 0.8)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), mat);
  mesh.renderOrder = 2; // 바닥 자국 다음
  mesh.setGround = (y, touch) => {
    mesh.position.y = y + 0.02;
    mat.uniforms.dark.value = graphics.contact * touch;
    mesh.visible = touch > 0.01;
  };
  return mesh;
}
