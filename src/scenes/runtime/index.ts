import type { PlanetSceneModule } from '../../contracts/planet-scene.ts';
import { marsScene } from '../planets/mars/index.ts';
import { RuntimeSceneManager } from './sceneManager.ts';

export const runtimeSceneModules: readonly PlanetSceneModule[] = [marsScene];

export function createRuntimeSceneManager(): RuntimeSceneManager {
  return new RuntimeSceneManager(runtimeSceneModules);
}

export { RuntimeSceneManager } from './sceneManager.ts';
