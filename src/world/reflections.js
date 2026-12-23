import * as THREE from 'three';
import { graphics } from '../config/graphics.js';

export const REFLECT_ONLY = 2; // 이 겹은 차에 비치는 그림에만 나온다
const FAR = 320; // m. 이보다 먼 것은 비치지 않는다

// 차 둘레 풍경을 여섯 방향으로 찍어서 차 표면에 비춘다.
// 두 벌을 두고, 한 벌이 다 찍히면 바꿔 끼운다.
export class CarReflections {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.at = new THREE.Vector3();
    this.face = 0;
    this.faces = 0;
    this.uniforms = {
      uLive: { value: null },
      uLiveAt: { value: new THREE.Vector3() }, // 찍은 자리
      uLiveOn: { value: 0 },
      uLiveTop: { value: 8 },
      uCarInv: { value: new THREE.Matrix4() },
      uGround: { value: -0.5 }, // 차 기준 땅 높이
      uTouch: { value: 1 }, // 땅에 붙어 있는 정도
      uSpin: { value: 0 }, // 바퀴가 도는 빠르기
      uFlakes: { value: graphics.flakes },
    };
  }

  setLevel({ faces, cube }) {
    for (const t of this.targets ?? []) t.dispose();
    this.targets = null;
    this.faces = this.scene.environment ? faces : 0; // 시험용 평평한 땅에는 반사가 없다
    this.uniforms.uLiveOn.value = 0;
    if (!this.faces) return;
    const make = () => new THREE.WebGLCubeRenderTarget(cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.targets = [make(), make()];
    this.rig = new THREE.CubeCamera(0.3, FAR, this.targets[0]);
    this.rig.layers.set(0);
    this.rig.layers.enable(REFLECT_ONLY);
    this.rig.coordinateSystem = this.renderer.coordinateSystem;
    this.rig.updateCoordinateSystem();
    this.uniforms.uLiveTop.value = Math.log2(cube);
    this.fresh = true;
  }

  update(group) {
    this.uniforms.uCarInv.value.copy(group.matrixWorld).invert();
    this.uniforms.uFlakes.value = graphics.flakes;
    if (!this.faces) return;
    const jumped = this.at.distanceToSquared(group.position) > 40 * 40; // 리셋처럼 멀리 옮겨졌을 때
    if (this.fresh || jumped) this.face = 0;
    this.shoot(this.fresh || jumped ? 6 : this.faces, group);
    this.fresh = false;
    this.uniforms.uLiveOn.value = graphics.reflect;
  }

  shoot(count, group) {
    const { renderer, rig } = this;
    const target = this.targets[1];
    const was = { target: renderer.getRenderTarget(), shadow: renderer.shadowMap.autoUpdate };
    renderer.shadowMap.autoUpdate = false; // 그림자는 다시 그리지 않는다
    for (let i = 0; i < count; i++) {
      if (this.face === 0) {
        this.at.set(0, 0.35, 0).applyMatrix4(group.matrixWorld);
        rig.position.copy(this.at);
        rig.updateMatrixWorld(true);
      }
      target.texture.mipmapsAutoUpdate = this.face === 5;
      renderer.setRenderTarget(target, this.face);
      renderer.render(this.scene, rig.children[this.face]);
      this.face = (this.face + 1) % 6;
      if (this.face === 0) {
        this.targets.reverse();
        this.uniforms.uLive.value = target.texture;
        this.uniforms.uLiveAt.value.copy(this.at);
        break;
      }
    }
    renderer.shadowMap.autoUpdate = was.shadow;
    renderer.setRenderTarget(was.target);
  }
}
