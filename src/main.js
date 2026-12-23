import '@fontsource/saira/latin-600.css';
import '@fontsource/saira/latin-800.css';
import * as THREE from 'three';
import { createWorld } from './core/physics.js';
import { startLoop } from './core/loop.js';
import { Input } from './core/input.js';
import { cars } from './config/cars.js';
import { cameraConfig } from './config/camera.js';
import { Car } from './vehicle/car.js';
import { CarView, loadCarModel } from './vehicle/car-view.js';
import { ChaseCamera } from './camera/chase.js';
import { createFlatCourse } from './course/flat.js';
import { createCoastCourse } from './course/coast.js';
import { createCoastView } from './course/coast-view.js';
import { createEffects } from './world/effects.js';
import { Hud } from './ui/hud.js';
import { PauseMenu } from './ui/pause.js';

const loading = document.getElementById('loading');

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.72;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b7dd);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 6000);
  camera.layers.enable(1); // 1번 겹: 바다에 비치지 않는 물체
  const effects = createEffects(renderer, scene, camera);

  const resize = () => {
    const ratio = Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    effects.resize(innerWidth, innerHeight, ratio);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const world = await createWorld();
  const flat = new URLSearchParams(location.search).get('course') === 'flat'; // 시험용 평평한 땅
  const course = flat ? createFlatCourse(world, scene) : createCoastCourse(world);
  const [scenery, carModel] = await Promise.all([flat ? null : createCoastView(scene, course.path), loadCarModel()]);

  const car = new Car(world, cars.test);
  car.place(course.start.pos, course.start.quat);
  const view = new CarView(scene, car, carModel);
  const chase = new ChaseCamera(camera, car, course.path);
  const hud = new Hud(document.getElementById('hud'), car.spec);
  const input = new Input();
  let drive = input.drive();
  let tuning = null;

  const pause = new PauseMenu({
    onRestart() {
      course.setHint?.(course.start.index);
      car.place(course.start.pos, course.start.quat);
      car.boost = 0.6;
      chase.snap();
    },
  });

  const actions = {
    reset() {
      const p = course.nearest(car.pos);
      car.place(p.pos, p.quat);
      chase.snap();
    },
    camera() {
      chase.next();
      hud.toast(cameraConfig.views[chase.index].name);
    },
    gearUp: () => car.gearbox.shift(1, Math.abs(car.speed), true),
    gearDown: () => car.gearbox.shift(-1, Math.abs(car.speed), true),
    handbrakeTap: () => car.drift.tap(),
    pause: () => pause.toggle(),
  };

  startLoop((fn) => renderer.setAnimationLoop(fn), {
    step(dt) {
      for (const name of input.takePresses()) if (!pause.open || name === 'pause') actions[name]();
      if (pause.open) return;
      drive = input.drive();
      car.step(dt, drive);
      world.step();
      car.readState();
      course.afterStep?.(car, dt);
    },
    render(dt, alpha) {
      const t = pause.open ? 0 : dt;
      view.update(t, pause.open ? 1 : alpha, drive);
      chase.update(t, view.group, input.held('lookBack'));
      scenery?.update(t, view.group.position);
      hud.update(car);
      renderer.info.reset();
      effects.render(t, chase.speedK, chase.boostK);
      tuning?.update();
    },
  });

  if (import.meta.env.DEV) {
    window.__game = { THREE, car, view, chase, world, input, scene, renderer, camera, course, effects };
    const { createTuning } = await import('./ui/tuning.js');
    tuning = createTuning({ car, course, renderer, chase });
  }
  loading.classList.add('done');
}

boot().catch((err) => {
  console.error(err);
  loading.classList.add('error');
  loading.textContent = `게임을 켜지 못했어요. ${err.message}`;
});
