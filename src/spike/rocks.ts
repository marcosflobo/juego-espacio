import {
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  StaticDrawUsage,
} from 'three';
import type { VoxelTerrain } from './terrain';
import { createRng } from './random';

export interface RockInfo {
  /** Footprint centre in world space. */
  x: number;
  z: number;
  /** Half-size of the blocked square footprint (m). */
  halfSize: number;
  /** Top of the ground the rock stands on (m). */
  baseY: number;
}

export interface RockField {
  mesh: InstancedMesh;
  rocks: RockInfo[];
}

export interface RockOptions {
  count: number;
  seed: number;
  /** Keep this radius (m) around each point free of rocks. */
  keepClear: ReadonlyArray<{ x: number; z: number; radius: number }>;
}

/**
 * Scatters rocks on flat footprints (1x1 or 2x2 columns), marks those columns
 * as solid in the terrain and draws every rock with a single InstancedMesh.
 */
export function createRockField(terrain: VoxelTerrain, options: RockOptions): RockField {
  const rng = createRng(options.seed);
  const rocks: RockInfo[] = [];
  const s = terrain.cellSize;
  const maxAttempts = options.count * 40;

  for (let attempt = 0; attempt < maxAttempts && rocks.length < options.count; attempt++) {
    const n = rng() < 0.35 ? 2 : 1;
    const i0 = 1 + Math.floor(rng() * (terrain.cols - n - 2));
    const j0 = 1 + Math.floor(rng() * (terrain.rows - n - 2));
    const level = terrain.levelAt(i0, j0);
    let ok = true;
    for (let dj = -1; dj <= n && ok; dj++) {
      for (let di = -1; di <= n && ok; di++) {
        if (terrain.isSolidCell(i0 + di, j0 + dj)) ok = false;
        const inside = di >= 0 && dj >= 0 && di < n && dj < n;
        if (inside && terrain.levelAt(i0 + di, j0 + dj) !== level) ok = false;
      }
    }
    if (!ok) continue;
    const x = terrain.originX + (i0 + n / 2) * s;
    const z = terrain.originZ + (j0 + n / 2) * s;
    if (options.keepClear.some((c) => Math.hypot(x - c.x, z - c.z) < c.radius)) continue;
    for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) terrain.setSolid(i0 + di, j0 + dj);
    rocks.push({ x, z, halfSize: (n * s) / 2, baseY: level * s });
  }

  const geometry = new IcosahedronGeometry(0.5, 0);
  const material = new MeshLambertMaterial({ flatShading: true });
  const mesh = new InstancedMesh(geometry, material, rocks.length);
  mesh.name = 'rocks';
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  const dummy = new Object3D();
  const color = new Color();
  const base = new Color(0x5a2c1c);
  const light = new Color(0x8a4a30);
  rocks.forEach((rock, k) => {
    const footprint = rock.halfSize * 2;
    const width = footprint * (1.05 + rng() * 0.2);
    const height = footprint * (0.6 + rng() * 0.5);
    dummy.position.set(rock.x, rock.baseY + height * 0.38, rock.z);
    dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    dummy.scale.set(width, height, width * (0.85 + rng() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
    mesh.setColorAt(k, color.copy(base).lerp(light, rng()));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return { mesh, rocks };
}
