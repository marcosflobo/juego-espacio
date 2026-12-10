/**
 * Planet scene contract implemented by each `src/scenes/planets/<id>/` module.
 * The engine owns the renderer, avatar, camera and NPC actors; the scene only provides the world.
 */
import type { Object3D } from 'three';
import type { PlanetId } from './content';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SpawnPoint {
  position: Vec3;
  /** Rotation around Y in radians; 0 faces +Z. */
  yaw: number;
}

/** World collision queried by the character controller. Coordinates in metres, Y-up. */
export interface CollisionProvider {
  /** Walkable ground height at (x, z), or null if outside the walkable area. */
  groundHeight(x: number, z: number): number | null;
  /** True if a circle of `radius` at (x, z) overlaps a solid obstacle for a body standing at height `y`. */
  isBlocked(x: number, z: number, radius: number, y: number): boolean;
  /** Maximum height difference the avatar can step up. */
  readonly maxStepHeight: number;
}

export interface EnvironmentSettings {
  background: number;
  fog?: { color: number; near: number; far: number };
  ambientLight: { color: number; intensity: number };
  sunLight: { color: number; intensity: number; direction: Vec3 };
}

export interface PlanetSceneContext {
  /** Resolves a project-relative asset path (e.g. `assets/planets/mars/rocks.glb`) to a URL. */
  assetUrl(path: string): string;
  loadGltf(path: string): Promise<Object3D>;
}

export interface PlanetSceneInstance {
  readonly root: Object3D;
  readonly playerSpawn: SpawnPoint;
  /** Keys are the `spawnId` values referenced by NPC data. Must contain at least 5 points. */
  readonly npcSpawns: Readonly<Record<string, SpawnPoint>>;
  readonly collision: CollisionProvider;
  readonly environment: EnvironmentSettings;
  /** Optional per-frame animation (clouds, dust, platform sway). */
  update?(deltaSeconds: number, elapsedSeconds: number): void;
  dispose(): void;
}

export interface PlanetSceneModule {
  readonly id: string;
  readonly planetId: PlanetId;
  load(ctx: PlanetSceneContext): Promise<PlanetSceneInstance>;
}
