import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshLambertMaterial,
} from 'three';
import type { VoxelTerrain } from './terrain';
import { hash2 } from './random';

/** Mars-like palette (sRGB hex), converted to linear by `Color`. */
const PALETTE = {
  low: new Color(0x7a3520),
  mid: new Color(0xb5552f),
  high: new Color(0xd08a5a),
  strataA: new Color(0x8c4127),
  strataB: new Color(0x6e3220),
  strataC: new Color(0x9a5a3a),
};

class ChunkBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private vertexCount = 0;

  quad(corners: readonly number[], nx: number, ny: number, nz: number, color: Color): void {
    for (let k = 0; k < 4; k++) {
      this.positions.push(corners[k * 3] ?? 0, corners[k * 3 + 1] ?? 0, corners[k * 3 + 2] ?? 0);
      this.normals.push(nx, ny, nz);
      this.colors.push(color.r, color.g, color.b);
    }
    const v = this.vertexCount;
    this.indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
    this.vertexCount += 4;
  }

  build(): BufferGeometry | null {
    if (this.vertexCount === 0) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    const index =
      this.vertexCount > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices);
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

function topColor(terrain: VoxelTerrain, i: number, j: number, level: number, out: Color): Color {
  const t = Math.min(1, Math.max(0, (level - 1) / 16));
  if (t < 0.5) out.copy(PALETTE.low).lerp(PALETTE.mid, t * 2);
  else out.copy(PALETTE.mid).lerp(PALETTE.high, (t - 0.5) * 2);
  const jitter = 0.92 + hash2(i, j, terrain.seed + 11) * 0.16;
  return out.multiplyScalar(jitter);
}

function sideColor(terrain: VoxelTerrain, i: number, j: number, level: number, out: Color): Color {
  const band = level % 3;
  out.copy(band === 0 ? PALETTE.strataA : band === 1 ? PALETTE.strataB : PALETTE.strataC);
  return out.multiplyScalar(0.9 + hash2(i * 7 + level, j, terrain.seed + 17) * 0.2);
}

/**
 * Builds merged voxel geometry per chunk with hidden-face culling: only the
 * top face of each column and the side faces exposed above a lower neighbour
 * are emitted. Bottom faces are never visible and are skipped.
 */
export function buildTerrainMeshes(terrain: VoxelTerrain, chunkSize = 32): Group {
  const group = new Group();
  group.name = 'voxel-terrain';
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const s = terrain.cellSize;
  const color = new Color();
  const neighbours: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let cj = 0; cj < terrain.rows; cj += chunkSize) {
    for (let ci = 0; ci < terrain.cols; ci += chunkSize) {
      const builder = new ChunkBuilder();
      for (let j = cj; j < Math.min(cj + chunkSize, terrain.rows); j++) {
        for (let i = ci; i < Math.min(ci + chunkSize, terrain.cols); i++) {
          const level = terrain.levelAt(i, j);
          const x0 = terrain.originX + i * s;
          const x1 = x0 + s;
          const z0 = terrain.originZ + j * s;
          const z1 = z0 + s;
          const y = level * s;
          builder.quad([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 0, 1, 0, topColor(terrain, i, j, level, color));

          for (const [di, dj] of neighbours) {
            const neighbourLevel = terrain.inBounds(i + di, j + dj) ? terrain.levelAt(i + di, j + dj) : 0;
            for (let k = neighbourLevel; k < level; k++) {
              const ya = k * s;
              const yb = ya + s;
              sideColor(terrain, i, j, k, color);
              if (di === 1) builder.quad([x1, ya, z0, x1, yb, z0, x1, yb, z1, x1, ya, z1], 1, 0, 0, color);
              else if (di === -1) builder.quad([x0, ya, z1, x0, yb, z1, x0, yb, z0, x0, ya, z0], -1, 0, 0, color);
              else if (dj === 1) builder.quad([x1, ya, z1, x1, yb, z1, x0, yb, z1, x0, ya, z1], 0, 0, 1, color);
              else builder.quad([x0, ya, z0, x0, yb, z0, x1, yb, z0, x1, ya, z0], 0, 0, -1, color);
            }
          }
        }
      }
      const geometry = builder.build();
      if (!geometry) continue;
      const mesh = new Mesh(geometry, material);
      mesh.name = `terrain-chunk-${ci / chunkSize}-${cj / chunkSize}`;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
  }
  return group;
}
