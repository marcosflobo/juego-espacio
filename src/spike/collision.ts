import type { HeightGrid } from './terrain';

export interface CircleObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface MoveResult {
  x: number;
  z: number;
  /** Ground height (m) the body stands on after the move. */
  ground: number;
  /** True when some of the requested motion was removed by a collision. */
  collided: boolean;
}

const EPS = 1e-4;

/**
 * Grid/heightmap collider for a vertical cylinder (circle in XZ).
 * A column blocks the body when it holds a prop, lies outside the map, or its
 * top is more than `maxStep` above the current ground. Blocking columns are
 * treated as AABBs; the circle is pushed out along the contact normal, which
 * removes only the normal component of the motion and lets it slide along walls.
 */
export class GridCollider {
  readonly obstacles: CircleObstacle[] = [];

  constructor(
    private readonly grid: HeightGrid,
    readonly radius: number,
    readonly maxStep: number,
  ) {}

  isBlocking(i: number, j: number, footY: number): boolean {
    const { grid } = this;
    if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return true;
    return grid.isSolidCell(i, j) || grid.heightAtCell(i, j) - footY > this.maxStep + EPS;
  }

  move(x: number, z: number, footY: number, dx: number, dz: number): MoveResult {
    const length = Math.hypot(dx, dz);
    // Sub-step so a single step never exceeds half the radius (no tunnelling).
    const steps = Math.max(1, Math.ceil(length / (this.radius * 0.5)));
    const sx = dx / steps;
    const sz = dz / steps;
    let px = x;
    let pz = z;
    let ground = footY;
    let collided = false;
    for (let s = 0; s < steps; s++) {
      const tx = px + sx;
      const tz = pz + sz;
      const resolved = this.resolve(tx, tz, ground);
      if (Math.abs(resolved.x - tx) > EPS || Math.abs(resolved.z - tz) > EPS) collided = true;
      px = resolved.x;
      pz = resolved.z;
      ground = this.groundAt(px, pz, ground);
    }
    return { x: px, z: pz, ground, collided };
  }

  /** Pushes a circle at (x, z) out of every blocking column and obstacle. */
  resolve(x: number, z: number, footY: number): { x: number; z: number } {
    const { grid, radius } = this;
    const s = grid.cellSize;
    let px = x;
    let pz = z;
    for (let iteration = 0; iteration < 4; iteration++) {
      let moved = false;
      const i0 = Math.floor((px - radius - grid.originX) / s);
      const i1 = Math.floor((px + radius - grid.originX) / s);
      const j0 = Math.floor((pz - radius - grid.originZ) / s);
      const j1 = Math.floor((pz + radius - grid.originZ) / s);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (!this.isBlocking(i, j, footY)) continue;
          const minX = grid.originX + i * s;
          const minZ = grid.originZ + j * s;
          const pushed = pushCircleOutOfBox(px, pz, radius, minX, minZ, minX + s, minZ + s);
          if (pushed) {
            px = pushed.x;
            pz = pushed.z;
            moved = true;
          }
        }
      }
      for (const o of this.obstacles) {
        const dx = px - o.x;
        const dz = pz - o.z;
        const min = radius + o.radius;
        const d = Math.hypot(dx, dz);
        if (d < min) {
          const nx = d > EPS ? dx / d : 1;
          const nz = d > EPS ? dz / d : 0;
          px = o.x + nx * min;
          pz = o.z + nz * min;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return { x: px, z: pz };
  }

  /** Highest walkable column under the circle footprint. */
  groundAt(x: number, z: number, footY: number): number {
    const { grid, radius } = this;
    const s = grid.cellSize;
    const ci = Math.floor((x - grid.originX) / s);
    const cj = Math.floor((z - grid.originZ) / s);
    let ground = -Infinity;
    const r2 = radius * radius;
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (let i = ci - 1; i <= ci + 1; i++) {
        if (this.isBlocking(i, j, footY)) continue;
        const minX = grid.originX + i * s;
        const minZ = grid.originZ + j * s;
        const qx = Math.max(minX, Math.min(x, minX + s));
        const qz = Math.max(minZ, Math.min(z, minZ + s));
        if ((x - qx) ** 2 + (z - qz) ** 2 >= r2 - EPS) continue;
        ground = Math.max(ground, grid.heightAtCell(i, j));
      }
    }
    return ground === -Infinity ? grid.heightAtCell(ci, cj) : ground;
  }
}

function pushCircleOutOfBox(
  x: number,
  z: number,
  r: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number,
): { x: number; z: number } | null {
  const qx = Math.max(minX, Math.min(x, maxX));
  const qz = Math.max(minZ, Math.min(z, maxZ));
  const dx = x - qx;
  const dz = z - qz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const push = r - d + EPS;
    return { x: x + (dx / d) * push, z: z + (dz / d) * push };
  }
  // Centre inside the box: leave through the closest side.
  const left = x - minX;
  const right = maxX - x;
  const back = z - minZ;
  const front = maxZ - z;
  const m = Math.min(left, right, back, front);
  if (m === left) return { x: minX - r - EPS, z };
  if (m === right) return { x: maxX + r + EPS, z };
  if (m === back) return { x, z: minZ - r - EPS };
  return { x, z: maxZ + r + EPS };
}
