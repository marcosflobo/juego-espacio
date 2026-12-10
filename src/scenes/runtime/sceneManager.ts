import type { Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PlanetSceneContext, PlanetSceneInstance, PlanetSceneModule } from '../../contracts/planet-scene.ts';

export class RuntimeSceneManager {
  private readonly modules = new Map<string, PlanetSceneModule>();
  private readonly gltfLoader = new GLTFLoader();

  constructor(modules: readonly PlanetSceneModule[]) {
    for (const module of modules) {
      this.modules.set(module.id, module);
    }
  }

  async loadById(moduleId: string, assetUrl: (path: string) => string): Promise<PlanetSceneInstance> {
    const module = this.modules.get(moduleId);
    if (!module) {
      throw new Error(`Unknown scene module: ${moduleId}`);
    }

    const context: PlanetSceneContext = {
      assetUrl,
      loadGltf: async (path: string): Promise<Object3D> => {
        const gltf = await this.gltfLoader.loadAsync(assetUrl(path));
        return gltf.scene;
      },
    };

    return module.load(context);
  }
}
