import * as THREE from 'three';
import { createWorld } from './core/physics.js';
import { startLoop } from './core/loop.js';
import { Input } from './core/input.js';
import { cars } from './config/cars.js';
import { Car } from './vehicle/car.js';
import { CarView } from './vehicle/car-view.js';
import { createFlatCourse } from './course/flat.js';

const loading = document.getElementById('loading');

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b7dd);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 5000);
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const world = await createWorld();
  const course = createFlatCourse(world, scene);
  const car = new Car(world, cars.test);
  car.place(course.start.pos, course.start.quat);
  const view = new CarView(scene, car);
  const input = new Input();
  const back = new THREE.Vector3();

  startLoop((fn) => renderer.setAnimationLoop(fn), {
    step(dt) {
      car.step(dt, input.drive());
      world.step();
      car.readState();
    },
    render(dt, alpha) {
      input.takePresses();
      view.update(alpha);
      back.set(0, 2.2, -7).applyQuaternion(view.group.quaternion);
      camera.position.copy(view.group.position).add(back);
      camera.lookAt(view.group.position);
      renderer.render(scene, camera);
    },
  });
  if (import.meta.env.DEV) window.__game = { car, world, input, scene, renderer };
  loading.classList.add('done');
}

boot().catch((err) => {
  console.error(err);
  loading.classList.add('error');
  loading.textContent = `게임을 켜지 못했어요. ${err.message}`;
});
