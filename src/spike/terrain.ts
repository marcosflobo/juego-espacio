import { fbm, hash2 } from './random';
import { lerp, smoothstep } from './math';

/** Read-only view of a column grid used by collision and camera code. */
export interface HeightGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  /** World X/Z of the minimum corner of cell (0, 0). */
  readonly originX: number;
  readonly originZ: number;
  /** Top surface height in metres of a column. */
  heightAtCell(i: number, j: number): number;
  /** True when a prop (rock) occupies the column. */
  isSolidCell(i: number, j: number): boolean;
}

export interface TerrainOptions {
  cols: number;
  rows: number;
  voxelSize: number;
  seed: number;
  /** Radius (m) around the world origin that is flattened for spawning. */
  spawnFlatRadius: number;
}

export const DEFAULT_TERRAIN_OPTIONS: TerrainOptions = {
  cols: 96,
  rows: 96,
  voxelSize: 0.5,
  seed: 1977,
  spawnFlatRadius: 4,
};

/**
 * Column heightmap measured in voxel levels. World is centred on the origin,
 * X grows with column index `i`, Z grows with row index `j`.
 */
export class VoxelTerrain implements HeightGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly originX: number;
  readonly originZ: number;
  readonly levels: Int16Array;
  readonly solid: Uint8Array;
  readonly seed: number;

  constructor(options: TerrainOptions = DEFAULT_TERRAIN_OPTIONS) {
    this.cols = options.cols;
    this.rows = options.rows;
    this.cellSize = options.voxelSize;
    this.seed = options.seed;
    this.originX = -(this.cols * this.cellSize) / 2;
    this.originZ = -(this.rows * this.cellSize) / 2;
    this.levels = new Int16Array(this.cols * this.rows);
    this.solid = new Uint8Array(this.cols * this.rows);
    this.generate(options.spawnFlatRadius);
  }

  get width(): number {
    return this.cols * this.cellSize;
  }

  get depth(): number {
    return this.rows * this.cellSize;
  }

  inBounds(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows;
  }

  index(i: number, j: number): number {
    return j * this.cols + i;
  }

  levelAt(i: number, j: number): number {
    if (!this.inBounds(i, j)) return 0;
    return this.levels[this.index(i, j)] ?? 0;
  }

  heightAtCell(i: number, j: number): number {
    return this.levelAt(i, j) * this.cellSize;
  }

  isSolidCell(i: number, j: number): boolean {
    if (!this.inBounds(i, j)) return false;
    return (this.solid[this.index(i, j)] ?? 0) !== 0;
  }

  setSolid(i: number, j: number): void {
    if (this.inBounds(i, j)) this.solid[this.index(i, j)] = 1;
  }

  cellX(x: number): number {
    return Math.floor((x - this.originX) / this.cellSize);
  }

  cellZ(z: number): number {
    return Math.floor((z - this.originZ) / this.cellSize);
  }

  cellCenterX(i: number): number {
    return this.originX + (i + 0.5) * this.cellSize;
  }

  cellCenterZ(j: number): number {
    return this.originZ + (j + 0.5) * this.cellSize;
  }

  /** Column top height (m) under a world point; 0 outside the map. */
  heightAt(x: number, z: number): number {
    return this.heightAtCell(this.cellX(x), this.cellZ(z));
  }

  /** Highest column top inside a square of half-size `radius` around a point. */
  maxHeightAround(x: number, z: number, radius: number): number {
    const i0 = this.cellX(x - radius);
    const i1 = this.cellX(x + radius);
    const j0 = this.cellZ(z - radius);
    const j1 = this.cellZ(z + radius);
    let max = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const h = this.heightAtCell(i, j);
        if (h > max) max = h;
      }
    }
    return max;
  }

  private generate(spawnFlatRadius: number): void {
    const { cols, rows, seed } = this;
    const raw = (i: number, j: number): number => {
      const u = i / cols;
      const v = j / rows;
      const base = fbm(u * 3.2, v * 3.2, seed, 4);
      const detail = fbm(u * 11, v * 11, seed + 7, 2);
      let h = 2 + base * 10 + detail * 1.5;
      // Mesas: raised plateaus with sharp cliffs where the low-frequency noise peaks.
      const mesa = fbm(u * 2.1 + 10, v * 2.1 + 3, seed + 31, 3);
      if (mesa > 0.6) h += 4;
      // Shallow craters.
      const crater = fbm(u * 4 + 5, v * 4 + 9, seed + 53, 2);
      if (crater < 0.28) h -= 2;
      return h;
    };

    const centerI = cols / 2;
    const centerJ = rows / 2;
    const spawnHeight = Math.round(raw(Math.floor(centerI), Math.floor(centerJ)));
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const dist = Math.hypot(i + 0.5 - centerI, j + 0.5 - centerJ) * this.cellSize;
        const t = smoothstep(spawnFlatRadius, spawnFlatRadius * 2, dist);
        const h = lerp(spawnHeight, raw(i, j), t) + (hash2(i, j, seed + 3) - 0.5) * 0.4 * t;
        this.levels[this.index(i, j)] = Math.max(1, Math.round(h));
      }
    }
  }
}
