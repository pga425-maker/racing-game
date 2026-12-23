import * as THREE from 'three';
import { driving } from '../config/driving.js';

// 시험차 겉모습. 코드로 만든 가상의 차라 실제 차와 상관없다.
export class CarView {
  constructor(scene, car, color = 0xff5a45) {
    this.car = car;
    this.group = new THREE.Group();
    this.wheels = [];
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(car.spec.size.width, 0.6, car.spec.size.length),
      new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
    );
    body.castShadow = true;
    this.group.add(body);
    const { wheel } = car.spec;
    const geo = new THREE.CylinderGeometry(wheel.radius, wheel.radius, wheel.width, 24).rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
    const x = wheel.track / 2;
    for (const [wx, wz] of [[x, wheel.front], [-x, wheel.front], [x, wheel.rear], [-x, wheel.rear]]) {
      const pivot = new THREE.Group();
      const spin = new THREE.Mesh(geo, mat);
      pivot.position.set(wx, -driving.suspLength, wz);
      pivot.add(spin);
      this.group.add(pivot);
      this.wheels.push({ pivot, spin });
    }
    scene.add(this.group);
  }

  update(alpha) {
    const { car } = this;
    this.group.position.lerpVectors(car.prevPos, car.pos, alpha);
    this.group.quaternion.slerpQuaternions(car.prevQuat, car.quat, alpha);
    this.wheels.forEach(({ pivot, spin }, i) => {
      const len = car.vehicle.wheelSuspensionLength(i) ?? driving.suspLength;
      pivot.position.y += (-len - pivot.position.y) * 0.5;
      pivot.rotation.y = i < 2 ? car.steerAngle : 0;
      spin.rotation.x = car.vehicle.wheelRotation(i) ?? 0;
    });
  }
}
