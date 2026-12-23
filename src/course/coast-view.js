import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createTerrain, createShoreMap, makeHeight } from './terrain.js';
import { createRoad } from './road-mesh.js';
import { createScenery } from './scenery.js';
import { createOcean } from '../world/ocean.js';
import { createSky, createSun, HAZE, SUN } from '../world/sky.js';
import skyUrl from '../assets/coast/sky.hdr?url';
import asphaltUrl from '../assets/coast/asphalt_Diffuse.jpg';
import asphaltNormalUrl from '../assets/coast/asphalt_nor_gl.jpg';
import asphaltArmUrl from '../assets/coast/asphalt_arm.jpg';
import rockUrl from '../assets/coast/rock_Diffuse.jpg';
import rockNormalUrl from '../assets/coast/rock_nor_gl.jpg';

// 해안 도로의 겉모습을 만든다. 물리와는 따로 논다.
// 겹(layer) 1번 물체는 바다에 비치지 않는다(빠르게 하려고).
export async function createCoastView(scene, path) {
  const loader = new THREE.TextureLoader();
  const load = async (url, srgb = false) => {
    const t = await loader.loadAsync(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [hdr, asphalt, asphaltNormal, asphaltArm, rock, rockNormal] = await Promise.all([
    new HDRLoader().loadAsync(skyUrl),
    load(asphaltUrl, true), load(asphaltNormalUrl), load(asphaltArmUrl), load(rockUrl, true), load(rockNormalUrl),
  ]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;
  scene.environmentIntensity = 0.75;
  scene.fog = new THREE.FogExp2(HAZE, 0.00042);

  const field = makeHeight(path);
  const sun = createSun();
  const ocean = createOcean(SUN, createShoreMap(field));
  scene.add(createSky(), sun, sun.target, ocean, createTerrain(path, field, { rock, rockNormal }), createRoad(path, { asphalt, asphaltNormal, asphaltArm }), createScenery(path, field));

  return {
    update(dt, target) {
      ocean.update(dt);
      sun.follow(target);
    },
  };
}
