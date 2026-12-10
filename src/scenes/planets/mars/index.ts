import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial,
  SphereGeometry,
} from "three";
import type { CollisionProvider, PlanetSceneModule, SpawnPoint, Vec3 } from "../../../contracts/planet-scene.ts";
import { disposeObject3D } from "../../../engine/dispose.ts";
import { createRockField } from "../../../engine/rocks.ts";
import { buildTerrainMeshes } from "../../../engine/terrainMesh.ts";
import { VoxelTerrain } from "../../../engine/voxelTerrain.ts";

// A half-metre column grid is the single source of truth for rendering and collision.
const SIZE = 120;
const CELL = 0.5;
const PLAYER = { x: 0.25, z: -11.75 };
const LOCATIONS = [
  { x: -15.75, z: -15.75 },
  { x: 15.25, z: -13.75 },
  { x: -16.75, z: 8.25 },
  { x: 12.25, z: 6.25 },
  { x: 0.25, z: 20.25 },
] as const;

function makeWorld(): VoxelTerrain {
  const terrain = new VoxelTerrain({ cols: SIZE, rows: SIZE, voxelSize: CELL, seed: 1977, spawnFlatRadius: 10 });
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = terrain.originX + (i + 0.5) * CELL;
    const z = terrain.originZ + (j + 0.5) * CELL;
    // Broad, shallow impact bowl, a raised ejecta rim, and a stratified canyon wall.
    const r = Math.hypot(x - 12, z - 6);
    const bowl = r < 5.5 ? -2 * (1 - r / 5.5) : 0;
    const rim = Math.max(0, 1 - Math.abs(r - 6) / 1.8) * 1.4;
    const wall = Math.max(0, Math.min(7, (z - 21 + Math.sin(x * 0.14) * 1.5) * 1.3));
    const dunes = 0.45 * Math.sin(x * 0.23 + z * 0.1) + 0.3 * Math.cos(z * 0.25);
    terrain.levels[terrain.index(i, j)] = Math.max(1, Math.round(4 + bowl + rim + wall + dunes));
  }
  return terrain;
}

function worldWithRocks() {
  const terrain = makeWorld();
  const rockField = createRockField(terrain, {
    count: 135, seed: 1978,
    keepClear: [PLAYER, ...LOCATIONS].map(({ x, z }) => ({ x, z, radius: 3 })),
  });
  return { terrain, rockField };
}

class MarsCollision implements CollisionProvider {
  readonly maxStepHeight = CELL;
  private readonly terrain: VoxelTerrain;
  constructor(terrain: VoxelTerrain) { this.terrain = terrain; }
  groundHeight(x: number, z: number): number | null {
    const i = this.terrain.cellX(x), j = this.terrain.cellZ(z);
    return this.terrain.inBounds(i, j) ? this.terrain.heightAtCell(i, j) : null;
  }
  isBlocked(x: number, z: number, radius: number, y: number): boolean {
    const t = this.terrain;
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || !Number.isFinite(y) || radius < 0) return true;
    if (x - radius < t.originX || z - radius < t.originZ || x + radius >= -t.originX || z + radius >= -t.originZ) return true;
    for (let j = t.cellZ(z - radius); j <= t.cellZ(z + radius); j++) {
      for (let i = t.cellX(x - radius); i <= t.cellX(x + radius); i++) {
        const minX = t.originX + i * CELL, minZ = t.originZ + j * CELL;
        const dx = x - Math.max(minX, Math.min(x, minX + CELL));
        const dz = z - Math.max(minZ, Math.min(z, minZ + CELL));
        if (dx * dx + dz * dz > radius * radius) continue;
        if (t.isSolidCell(i, j) || t.heightAtCell(i, j) - y > CELL + 1e-4) return true;
      }
    }
    return false;
  }
}

/** Deterministic cardinal-grid BFS, with the same radius and step rules as gameplay. */
export function reachable(from: Pick<Vec3, "x" | "z">, to: Pick<Vec3, "x" | "z">): boolean {
  const { terrain, rockField } = worldWithRocks();
  // The verifier only needs the grid, not the temporary GPU resources.
  rockField.mesh.geometry.dispose();
  (rockField.mesh.material as { dispose(): void }).dispose();
  const collision = new MarsCollision(terrain);
  const si = terrain.cellX(from.x), sj = terrain.cellZ(from.z);
  const ti = terrain.cellX(to.x), tj = terrain.cellZ(to.z);
  if (!terrain.inBounds(si, sj) || !terrain.inBounds(ti, tj)) return false;
  const radius = 0.3;
  const centerX = (i: number) => terrain.originX + (i + 0.5) * CELL;
  const centerZ = (j: number) => terrain.originZ + (j + 0.5) * CELL;
  const startHeight = collision.groundHeight(from.x, from.z);
  const endHeight = collision.groundHeight(to.x, to.z);
  if (startHeight === null || endHeight === null || collision.isBlocked(from.x, from.z, radius, startHeight) || collision.isBlocked(to.x, to.z, radius, endHeight)) return false;
  const visited = new Uint8Array(SIZE * SIZE);
  const queue = new Int32Array(SIZE * SIZE);
  let head = 0, tail = 0;
  const start = terrain.index(si, sj);
  queue[tail++] = start; visited[start] = 1;
  while (head < tail) {
    const current = queue[head++]!;
    const i = current % SIZE, j = Math.floor(current / SIZE);
    if (i === ti && j === tj) return true;
    const height = terrain.heightAtCell(i, j);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (!terrain.inBounds(ni, nj)) continue;
      const next = terrain.index(ni, nj);
      if (visited[next] || Math.abs(terrain.heightAtCell(ni, nj) - height) > CELL + 1e-4) continue;
      if (collision.isBlocked(centerX(ni), centerZ(nj), radius, height)) continue;
      visited[next] = 1; queue[tail++] = next;
    }
  }
  return false;
}

function skyFeatures(root: Group): void {
  // Distant low shield profile, not terrain: intentionally outside the 60 m grid.
  const outline = [-70, 0, -58, 1, -48, 2, -38, 4, -31, 6, -25, 7, -18, 7, -12, 6, -4, 4, 8, 2, 20, 1, 32, 0];
  const vertices: number[] = [];
  const colors: number[] = [];
  const color = new Color(0xa76e61);
  for (let i = 0; i < outline.length - 2; i += 2) {
    vertices.push(outline[i]! * 1.65, -4, 100, outline[i + 2]! * 1.65, -4, 100, outline[i + 2]! * 1.65, -4 + outline[i + 3]! * 4.5, 100);
    vertices.push(outline[i]! * 1.65, -4, 100, outline[i + 2]! * 1.65, -4 + outline[i + 3]! * 4.5, 100, outline[i]! * 1.65, -4 + outline[i + 1]! * 4.5, 100);
    for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const silhouette = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, fog: false, side: 2 }));
  silhouette.name = "distant-shield-volcano"; root.add(silhouette);
  const sphere = new SphereGeometry(1, 8, 6);
  for (const [name, x, y, z, radius, tint] of [
    ["low-sun", 31, 17, 100, 1.4, 0xffe6bf],
    ["phobos", -30, 38, 100, 0.65, 0xb5a6a0],
    ["deimos", -20, 34, 100, 0.25, 0xcbb9a9],
  ] as const) {
    const body = new Mesh(sphere, new MeshBasicMaterial({ color: tint, fog: false }));
    body.name = name; body.position.set(x, y, z); body.scale.setScalar(radius); root.add(body);
  }
}

export const marsScene: PlanetSceneModule = {
  id: "mars", planetId: "mars",
  async load() {
    const { terrain, rockField } = worldWithRocks();
    const root = new Group(); root.name = "mars";
    root.add(buildTerrainMeshes(terrain, 30), rockField.mesh);
    skyFeatures(root);
    const spawn = (point: { x: number; z: number }, yaw: number): SpawnPoint => ({
      position: { x: point.x, y: terrain.heightAt(point.x, point.z), z: point.z }, yaw,
    });
    const npcSpawns: Record<string, SpawnPoint> = {};
    LOCATIONS.forEach((point, index) => {
      npcSpawns[`npc-${index + 1}`] = spawn(point, Math.atan2(-point.x, -point.z - 11.75));
    });
    return {
      root, playerSpawn: spawn(PLAYER, 0), npcSpawns,
      collision: new MarsCollision(terrain),
      environment: {
        background: 0xd7a28d, fog: { color: 0xd7a28d, near: 45, far: 115 },
        ambientLight: { color: 0xffe0c3, intensity: 2.0 },
        sunLight: { color: 0xffe5c4, intensity: 2, direction: { x: 30, y: 12, z: 45 } },
      },
      dispose() { disposeObject3D(root); },
    };
  },
};
