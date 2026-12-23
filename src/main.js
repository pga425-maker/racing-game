import * as THREE from 'three';
import { createWorld } from './core/physics.js';
import { startLoop } from './core/loop.js';
import { Input } from './core/input.js';
import { cars } from './config/cars.js';
import { Car } from './vehicle/car.js';
import { CarView } from './vehicle/car-view.js';
import { createFlatCourse } from './course/flat.js';
import { createCoastCourse } from './course/coast.js';
import { createCoastView } from './course/coast-view.js';
import { PauseMenu } from './ui/pause.js';

const loading = document.getElementById('loading');

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b7dd);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 6000);
  camera.layers.enable(1);
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const world = await createWorld();
  const flat = new URLSearchParams(location.search).get('course') === 'flat';
  const course = flat ? createFlatCourse(world, scene) : createCoastCourse(world);
  const world3d = flat ? null : await createCoastView(scene, course.path);
  const car = new Car(world, cars.test);
  car.place(course.start.pos, course.start.quat);
  const view = new CarView(scene, car);
  const input = new Input();
  const back = new THREE.Vector3();
  let tuning = null;

  const restart = () => {
    course.setHint?.(course.start.index);
    car.place(course.start.pos, course.start.quat);
    car.boost = 0.6;
  };
  const pause = new PauseMenu({ onRestart: restart });
  const actions = {
    reset() {
      const p = course.nearest(car.pos, true);
      car.place(p.pos, p.quat);
    },
    gearUp: () => car.gearbox.shift(1, Math.abs(car.speed), true),
    gearDown: () => car.gearbox.shift(-1, Math.abs(car.speed), true),
    handbrakeTap: () => car.drift.tap(),
    pause: () => pause.toggle(),
    camera() {},
  };

  startLoop((fn) => renderer.setAnimationLoop(fn), {
    step(dt) {
      for (const name of input.takePresses()) if (!pause.open || name === 'pause') actions[name]();
      if (pause.open) return;
      car.step(dt, input.drive());
      world.step();
      car.readState();
      course.afterStep?.(car, dt);
    },
    render(dt, alpha) {
      view.update(pause.open ? 1 : alpha);
      back.set(0, 2.2, -7).applyQuaternion(view.group.quaternion);
      camera.position.copy(view.group.position).add(back);
      camera.lookAt(view.group.position);
      world3d?.update(pause.open ? 0 : dt, view.group.position);
      renderer.render(scene, camera);
      tuning?.update();
    },
  });
  if (import.meta.env.DEV) {
    window.__game = { car, world, input, scene, renderer, camera, course };
    const { createTuning } = await import('./ui/tuning.js');
    tuning = createTuning({ car, course, renderer });
  }
  loading.classList.add('done');
}

boot().catch((err) => {
  console.error(err);
  loading.classList.add('error');
  loading.textContent = `게임을 켜지 못했어요. ${err.message}`;
});
