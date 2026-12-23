import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';

// 시험용 평평한 땅 (주소 뒤에 ?course=flat)
export function createFlatCourse(world, scene) {
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 5, 4000).setTranslation(0, -5, 0).setFriction(1));
  if (scene) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#5b636b';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#8d969e';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(800, 800);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    ground.receiveShadow = true;
    scene.add(ground, new THREE.HemisphereLight(0xdfefff, 0x6b6250, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(50, 80, 30);
    scene.add(sun);
  }
  const start = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), s: 0 };
  return { start, nearest: (p) => ({ pos: new THREE.Vector3(p.x, 0, p.z), quat: new THREE.Quaternion(), s: 0 }), update() {} };
}
