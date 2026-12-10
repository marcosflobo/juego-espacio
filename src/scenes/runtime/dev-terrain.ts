import { BoxGeometry, Group, Mesh, MeshLambertMaterial } from 'three';
import type {
  CollisionProvider,
  PlanetSceneInstance,
  PlanetSceneModule,
  SpawnPoint,
} from '../../contracts/planet-scene.ts';
import { disposeObject3D } from '../../engine/dispose.ts';
import { createRockField } from '../../engine/rocks.ts';
import { buildTerrainMeshes } from '../../engine/terrainMesh.ts';
import { VoxelTerrain } from '../../engine/voxelTerrain.ts';

const PLAYER_SPAWN: SpawnPoint = {
  position: { x: 0, y: 0, z: 0 },
  yaw: 0,
};

const NPC_SPAWNS: Readonly<Record<string, SpawnPoint>> = {
  'npc-1': { position: { x: 4.5, y: 0, z: 2.5 }, yaw: Math.PI },
  'npc-2': { position: { x: -4.5, y: 0, z: 2.5 }, yaw: Math.PI },
  'npc-3': { position: { x: 5.2, y: 0, z: -3.2 }, yaw: 0.8 },
  'npc-4': { position: { x: -5.2, y: 0, z: -3.2 }, yaw: -0.8 },
  'npc-5': { position: { x: 0.4, y: 0, z: 6.2 }, yaw: Math.PI },
};

const STATIC_BLOCKER = { x: 0, z: 8.6, radius: 0.9 };

class TerrainCollision implements CollisionProvider {
  readonly maxStepHeight = 0.5;

  constructor(
    private readonly terrain: VoxelTerrain,
    private readonly blockers: ReadonlyArray<{ x: number; z: number; radius: number }>,
  ) {}

  groundHeight(x: number, z: number): number | null {
    const i = this.terrain.cellX(x);
    const j = this.terrain.cellZ(z);
    if (!this.terrain.inBounds(i, j)) return null;
    return this.terrain.heightAtCell(i, j);
  }

  isBlocked(x: number, z: number, radius: number, y: number): boolean {
    const cellSize = this.terrain.cellSize;
    const i0 = this.terrain.cellX(x - radius);
    const i1 = this.terrain.cellX(x + radius);
    const j0 = this.terrain.cellZ(z - radius);
    const j1 = this.terrain.cellZ(z + radius);

    for (let j = j0; j <= j1; j += 1) {
      for (let i = i0; i <= i1; i += 1) {
        if (!this.terrain.inBounds(i, j)) return true;
        const minX = this.terrain.originX + i * cellSize;
        const minZ = this.terrain.originZ + j * cellSize;
        const maxX = minX + cellSize;
        const maxZ = minZ + cellSize;
        const nearestX = Math.max(minX, Math.min(x, maxX));
        const nearestZ = Math.max(minZ, Math.min(z, maxZ));
        const inside = (x - nearestX) ** 2 + (z - nearestZ) ** 2 < radius * radius;
        if (!inside) continue;
        if (this.terrain.isSolidCell(i, j)) return true;
        if (this.terrain.heightAtCell(i, j) - y > this.maxStepHeight + 1e-4) return true;
      }
    }

    for (const blocker of this.blockers) {
      const dx = x - blocker.x;
      const dz = z - blocker.z;
      if (Math.hypot(dx, dz) < blocker.radius + radius) return true;
    }

    return false;
  }
}

export const devTerrainSceneModule: PlanetSceneModule = {
  id: 'mars',
  planetId: 'mars',
  async load(): Promise<PlanetSceneInstance> {
    const terrain = new VoxelTerrain({
      cols: 96,
      rows: 96,
      voxelSize: 0.5,
      seed: 1977,
      spawnFlatRadius: 10,
    });

    const keepClear = [
      { x: PLAYER_SPAWN.position.x, z: PLAYER_SPAWN.position.z, radius: 4.2 },
      ...Object.values(NPC_SPAWNS).map((spawn) => ({ x: spawn.position.x, z: spawn.position.z, radius: 2.2 })),
      { x: STATIC_BLOCKER.x, z: STATIC_BLOCKER.z, radius: 1.6 },
    ];

    const rockField = createRockField(terrain, {
      count: 150,
      seed: terrain.seed + 1,
      keepClear,
    });

    const root = new Group();
    root.name = 'dev-mars-terrain';
    root.add(buildTerrainMeshes(terrain));
    root.add(rockField.mesh);

    const blockerGround = terrain.heightAt(STATIC_BLOCKER.x, STATIC_BLOCKER.z);
    const blockerMesh = new Mesh(
      new BoxGeometry(1.6, 1.6, 1.6),
      new MeshLambertMaterial({ color: 0x4f2b1d, flatShading: true }),
    );
    blockerMesh.position.set(STATIC_BLOCKER.x, blockerGround + 0.8, STATIC_BLOCKER.z);
    blockerMesh.name = 'dev-static-blocker';
    root.add(blockerMesh);

    const collision = new TerrainCollision(terrain, [STATIC_BLOCKER]);

    return {
      root,
      playerSpawn: {
        position: {
          x: PLAYER_SPAWN.position.x,
          y: terrain.heightAt(PLAYER_SPAWN.position.x, PLAYER_SPAWN.position.z),
          z: PLAYER_SPAWN.position.z,
        },
        yaw: PLAYER_SPAWN.yaw,
      },
      npcSpawns: NPC_SPAWNS,
      collision,
      environment: {
        background: 0xd8a47f,
        fog: { color: 0xd8a47f, near: 22, far: 60 },
        ambientLight: { color: 0xffe2c4, intensity: 1.6 },
        sunLight: { color: 0xfff0dc, intensity: 2.2, direction: { x: 18, y: 30, z: 12 } },
      },
      dispose(): void {
        disposeObject3D(root);
      },
    };
  },
};
