import type { PlanetSceneModule } from '../../contracts/planet-scene.ts';
import { jupiterScene } from '../planets/jupiter/index.ts';
import { marsScene } from '../planets/mars/index.ts';
import { venusScene } from '../planets/venus/index.ts';
import { RuntimeSceneManager } from './sceneManager.ts';

export const runtimeSceneModules: readonly PlanetSceneModule[] = [marsScene, jupiterScene, venusScene];

export function createRuntimeSceneManager(): RuntimeSceneManager {
  return new RuntimeSceneManager(runtimeSceneModules);
}

export { RuntimeSceneManager } from './sceneManager.ts';
