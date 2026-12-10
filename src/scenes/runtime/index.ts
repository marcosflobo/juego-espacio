import type { PlanetSceneModule } from '../../contracts/planet-scene.ts';
import { devTerrainSceneModule } from './dev-terrain.ts';
import { RuntimeSceneManager } from './sceneManager.ts';

export const runtimeSceneModules: readonly PlanetSceneModule[] = [devTerrainSceneModule];

export function createRuntimeSceneManager(): RuntimeSceneManager {
  return new RuntimeSceneManager(runtimeSceneModules);
}

export { RuntimeSceneManager } from './sceneManager.ts';
