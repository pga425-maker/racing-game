import { STEP } from './physics.js';

// 물리는 항상 같은 간격으로, 화면은 모니터에 맞춰 돈다.
export function startLoop(setAnimationLoop, { step, render }) {
  let last = performance.now();
  let acc = 0;
  setAnimationLoop((now) => {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
    }
    render(dt, acc / STEP);
  });
}
