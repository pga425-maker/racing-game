import RAPIER from '@dimforge/rapier3d-compat';
import { driving } from '../config/driving.js';

export const STEP = 1 / 120;

export async function createWorld() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -driving.gravity, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.maxCcdSubsteps = 4;
  return world;
}

export { RAPIER };
