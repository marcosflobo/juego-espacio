import type { PlanetSceneModule } from '../../contracts/planet-scene.ts';
import { earthScene } from '../planets/earth/index.ts';
import { jupiterScene } from '../planets/jupiter/index.ts';
import { marsScene } from '../planets/mars/index.ts';
import { mercuryScene } from '../planets/mercury/index.ts';
import { neptuneScene } from '../planets/neptune/index.ts';
import { saturnScene } from '../planets/saturn/index.ts';
import { uranusScene } from '../planets/uranus/index.ts';
import { venusScene } from '../planets/venus/index.ts';
import { RuntimeSceneManager } from './sceneManager.ts';

export const runtimeSceneModules: readonly PlanetSceneModule[] = [marsScene, jupiterScene, venusScene, earthScene, saturnScene, mercuryScene, uranusScene, neptuneScene];

export function createRuntimeSceneManager(): RuntimeSceneManager {
  return new RuntimeSceneManager(runtimeSceneModules);
}

export { RuntimeSceneManager } from './sceneManager.ts';
