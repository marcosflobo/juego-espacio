import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Group, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Object3D, PlaneGeometry, SphereGeometry,
  StaticDrawUsage, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CollisionProvider, PlanetSceneModule, SpawnPoint, Vec3 } from "../../../contracts/planet-scene.ts";
import { disposeObject3D } from "../../../engine/dispose.ts";
import { createRng, fbm, hash2 } from "../../../engine/random.ts";
import { VoxelTerrain } from "../../../engine/voxelTerrain.ts";

// A half-metre column grid is the single source of truth for rendering and collision.
const SIZE = 120;
const CELL = 0.5;
const HALF = (SIZE * CELL) / 2;
const SEED = 1972;
const BASE_LEVEL = 4;
/** Flat, prop-free pad around every spawn so the conversation camera can frame avatar and NPC. */
const PAD_RADIUS = 4.5;
/** Sea surface (m). Beach sand sits at 1.5 m, seabed at 1.0 m (shallows) or 0.5 m (deeper). */
export const WATER_Y = 1.3;
export const PLAYER = { x: 0.25, z: -14.75 } as const;
export const LOCATIONS = [
  { x: -14.75, z: -12.25 }, // air: meadow beside the weather station
  { x: -17.25, z: 4.25 }, // seasons: forest edge
  { x: 3.25, z: 4.25 }, // auroras: open meadow with a wide sky
  { x: -6.25, z: 17.75 }, // plate tectonics: foot of the layered cliff
  { x: 14.25, z: 13.25 }, // the Moon: seashore
] as const;
export const STATION = { x: -8.25, z: -18.75, radius: 1.3 } as const;
export const TENT = { x: -4.25, z: -21.75, radius: 1.3 } as const;
/** East end of the stratified cliff; the cut face shows the tilted, faulted layers. */
const CLIFF_END_X = 8;
const HILL = { x: -21, z: -23, radius: 8.5, levels: 3 } as const;
/** Footpaths between spawn points (-1 = player spawn, n = LOCATIONS[n]). */
const PATHS: ReadonlyArray<readonly [number, number]> = [[-1, 0], [-1, 2], [2, 1], [2, 3], [2, 4]];

const near = (x: number, z: number, p: { x: number; z: number }, r: number) => Math.hypot(x - p.x, z - p.z) < r;
const spawnPoints = () => [PLAYER, ...LOCATIONS];
const pointOf = (k: number) => (k < 0 ? PLAYER : LOCATIONS[k]!);

function distToSegment(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}
const pathDistance = (x: number, z: number) =>
  Math.min(...PATHS.map(([a, b]) => distToSegment(x, z, pointOf(a), pointOf(b))));

/** Sea to the east, with a sheltered inlet cutting into the meadow around z = 0. */
function shoreX(z: number): number {
  return 21 + 2 * Math.sin(z * 0.15) + (fbm(z * 0.2, 3.7, SEED + 3, 2) - 0.5) * 1.6 - 10 * Math.exp(-((z / 6) ** 2));
}
function cliffZ(x: number): number {
  return 23 + 1.2 * Math.sin(x * 0.35) + 0.8 * Math.sin(x * 0.11 + 1);
}
const isCliff = (x: number, z: number) => x < CLIFF_END_X && z > cliffZ(x);

const enum Zone { Meadow, Cliff, Sand, Water, Path }

interface TreeInfo { x: number; z: number; baseY: number; conifer: boolean; trunk: number; size: number; tint: number }
interface RockInfo { x: number; z: number; baseY: number; size: number }

function naturalLevel(x: number, z: number): number {
  if (isCliff(x, z)) {
    const rise = Math.min(3, Math.floor((z - cliffZ(x)) * 0.5));
    return BASE_LEVEL + 9 + rise + (hash2(Math.floor(x), Math.floor(z), SEED + 4) < 0.2 ? 1 : 0);
  }
  let level = BASE_LEVEL + Math.max(0, Math.round(fbm(x * 0.06 + 4, z * 0.06 + 9, SEED + 1, 3) * 2.6 - 1.2));
  const rh = Math.hypot(x - HILL.x, z - HILL.z);
  if (rh < HILL.radius) level = Math.max(level, BASE_LEVEL + Math.min(HILL.levels, Math.ceil((1 - rh / HILL.radius) * (HILL.levels + 0.5))));
  return level;
}

/** Multi-source BFS distance (in cells, 4-neighbour) to the nearest cell whose `source` value equals `want`. */
function cellDistance(source: Uint8Array, want: number): Int32Array {
  const dist = new Int32Array(SIZE * SIZE).fill(-1);
  const queue = new Int32Array(SIZE * SIZE);
  let head = 0, tail = 0;
  for (let k = 0; k < source.length; k++) if (source[k] === want) { dist[k] = 0; queue[tail++] = k; }
  while (head < tail) {
    const k = queue[head++]!, i = k % SIZE, j = Math.floor(k / SIZE);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= SIZE || nj >= SIZE) continue;
      const n = nj * SIZE + ni;
      if (dist[n] !== -1) continue;
      dist[n] = dist[k]! + 1; queue[tail++] = n;
    }
  }
  return dist;
}

function makeTerrain(): { terrain: VoxelTerrain; zone: Uint8Array } {
  const terrain = new VoxelTerrain({ cols: SIZE, rows: SIZE, voxelSize: CELL, seed: SEED, spawnFlatRadius: 10 });
  const zone = new Uint8Array(SIZE * SIZE);
  const water = new Uint8Array(SIZE * SIZE);
  const cx = (i: number) => terrain.originX + (i + 0.5) * CELL;
  const cz = (j: number) => terrain.originZ + (j + 0.5) * CELL;
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) water[terrain.index(i, j)] = cx(i) > shoreX(cz(j)) ? 1 : 0;
  const toWater = cellDistance(water, 1), toLand = cellDistance(water, 0);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const k = terrain.index(i, j), x = cx(i), z = cz(j);
    let level: number, kind: Zone;
    if (water[k]) {
      level = toLand[k]! <= 4 ? 2 : 1; kind = Zone.Water;
    } else if (spawnPoints().some((p) => near(x, z, p, PAD_RADIUS))) {
      level = BASE_LEVEL; kind = toWater[k]! <= 7 ? Zone.Sand : Zone.Meadow;
    } else {
      level = naturalLevel(x, z); kind = isCliff(x, z) ? Zone.Cliff : Zone.Meadow;
      if (toWater[k]! <= 3) { level = Math.min(level, BASE_LEVEL - 1); kind = Zone.Sand; }
      else if (toWater[k]! <= 7) { level = Math.min(level, BASE_LEVEL); kind = Zone.Sand; }
    }
    if (kind === Zone.Meadow && pathDistance(x, z) < 0.85) kind = Zone.Path;
    terrain.levels[k] = level;
    zone[k] = kind;
    // Water is never walkable: the seabed cells are solid for collision.
    if (kind === Zone.Water) terrain.setSolid(i, j);
  }
  return { terrain, zone };
}

function markDisc(terrain: VoxelTerrain, p: { x: number; z: number; radius: number }): void {
  for (let j = terrain.cellZ(p.z - p.radius); j <= terrain.cellZ(p.z + p.radius); j++) {
    for (let i = terrain.cellX(p.x - p.radius); i <= terrain.cellX(p.x + p.radius); i++) {
      if (near(terrain.originX + (i + 0.5) * CELL, terrain.originZ + (j + 0.5) * CELL, p, p.radius)) terrain.setSolid(i, j);
    }
  }
}

/** Forest to the west, a few meadow trees and pines on the cliff top; trunks block a 3x3 cell footprint. */
function placeTrees(terrain: VoxelTerrain, zone: Uint8Array): TreeInfo[] {
  const rng = createRng(SEED + 10);
  const trees: TreeInfo[] = [];
  const clear = [
    { ...PLAYER, radius: 4.5 }, ...LOCATIONS.map((p) => ({ ...p, radius: 6.5 })),
    { x: STATION.x, z: STATION.z, radius: 3.5 }, { x: TENT.x, z: TENT.z, radius: 3.5 },
  ];
  for (let attempt = 0; attempt < 9000 && trees.length < 190; attempt++) {
    const i0 = 2 + Math.floor(rng() * (SIZE - 4)), j0 = 2 + Math.floor(rng() * (SIZE - 4));
    const x = terrain.originX + (i0 + 0.5) * CELL, z = terrain.originZ + (j0 + 0.5) * CELL;
    const kind = zone[terrain.index(i0, j0)]!;
    const forest = x < -21 + 2.5 * Math.sin(z * 0.21);
    const onCliff = kind === Zone.Cliff && z > cliffZ(x) + 1.5;
    const chance = onCliff ? 0.35 : forest ? 1 : kind === Zone.Meadow ? 0.035 * fbm(x * 0.1, z * 0.1, SEED + 12, 2) : 0;
    if (rng() >= chance) continue;
    const level = terrain.levelAt(i0, j0);
    let ok = true;
    for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1 && ok; di++) {
      const k = terrain.index(i0 + di, j0 + dj);
      if (terrain.isSolidCell(i0 + di, j0 + dj) || terrain.levelAt(i0 + di, j0 + dj) !== level) ok = false;
      else if (zone[k] === Zone.Sand || zone[k] === Zone.Path) ok = false;
    }
    if (!ok || clear.some((c) => near(x, z, c, c.radius)) || pathDistance(x, z) < 2.2) continue;
    const spacing = forest || onCliff ? 2.3 : 5;
    if (trees.some((t) => near(x, z, t, spacing))) continue;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) terrain.setSolid(i0 + di, j0 + dj);
    const conifer = onCliff || (forest ? rng() < 0.6 : rng() < 0.2);
    trees.push({
      x, z, baseY: level * CELL, conifer,
      trunk: conifer ? 0.9 + rng() * 0.4 : 1.9 + rng() * 0.5,
      size: 0.85 + rng() * 0.35, tint: rng(),
    });
  }
  // Forest continuing beyond the walkable square (west, south and on the plateau to the north).
  const outer = createRng(SEED + 11);
  for (let attempt = 0; attempt < 900 && trees.length < 330; attempt++) {
    const side = Math.floor(outer() * 3);
    const along = -HALF - 14 + outer() * (2 * HALF + 28), depth = HALF + 1.5 + outer() * 14;
    const x = side === 0 ? -depth : along, z = side === 0 ? along : side === 1 ? -depth : depth;
    const conifer = outer() < 0.6, trunk = 1.2 + outer() * 0.8, size = 0.9 + outer() * 0.4, tint = outer();
    if (side !== 0 && x > (side === 2 ? CLIFF_END_X - 1 : 16)) continue;
    if (trees.some((t) => near(x, z, t, 2.6))) continue;
    const plateau = side === 2 || (side === 0 && z > HALF);
    trees.push({ x, z, baseY: plateau ? 8 : BASE_LEVEL * CELL, conifer, trunk, size, tint });
  }
  return trees;
}

/** Fallen blocks at the cliff foot and a few erratic boulders; every footprint cell becomes solid. */
function placeRocks(terrain: VoxelTerrain, zone: Uint8Array): RockInfo[] {
  const rng = createRng(SEED + 20);
  const rocks: RockInfo[] = [];
  const clear = [
    { ...PLAYER, radius: 3.5 }, ...LOCATIONS.map((p) => ({ ...p, radius: 5 })),
    { x: STATION.x, z: STATION.z, radius: 3 }, { x: TENT.x, z: TENT.z, radius: 3 },
  ];
  for (let attempt = 0; attempt < 8000 && rocks.length < 55; attempt++) {
    const n = rng() < 0.45 ? 2 : 1;
    const i0 = 1 + Math.floor(rng() * (SIZE - n - 2)), j0 = 1 + Math.floor(rng() * (SIZE - n - 2));
    const x = terrain.originX + (i0 + n / 2) * CELL, z = terrain.originZ + (j0 + n / 2) * CELL;
    const talus = x < CLIFF_END_X + 2 && z > cliffZ(x) - 3 && z < cliffZ(x) + 0.2;
    if (rng() > (talus ? 0.9 : 0.015)) continue;
    const level = terrain.levelAt(i0, j0);
    let ok = true;
    for (let dj = -1; dj <= n && ok; dj++) for (let di = -1; di <= n && ok; di++) {
      if (terrain.isSolidCell(i0 + di, j0 + dj)) ok = false;
      const inside = di >= 0 && dj >= 0 && di < n && dj < n;
      if (inside && (terrain.levelAt(i0 + di, j0 + dj) !== level || zone[terrain.index(i0 + di, j0 + dj)] === Zone.Path)) ok = false;
    }
    if (!ok || clear.some((c) => near(x, z, c, c.radius)) || pathDistance(x, z) < 1.6) continue;
    for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) terrain.setSolid(i0 + di, j0 + dj);
    rocks.push({ x, z, baseY: level * CELL, size: n * CELL });
  }
  return rocks;
}

function buildWorld() {
  const { terrain, zone } = makeTerrain();
  markDisc(terrain, STATION);
  markDisc(terrain, TENT);
  const trees = placeTrees(terrain, zone);
  const rocks = placeRocks(terrain, zone);
  return { terrain, zone, trees, rocks };
}

class EarthCollision implements CollisionProvider {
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
  const { terrain } = buildWorld();
  const collision = new EarthCollision(terrain);
  const si = terrain.cellX(from.x), sj = terrain.cellZ(from.z);
  const ti = terrain.cellX(to.x), tj = terrain.cellZ(to.z);
  if (!terrain.inBounds(si, sj) || !terrain.inBounds(ti, tj)) return false;
  const radius = 0.3;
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
      if (collision.isBlocked(terrain.originX + (ni + 0.5) * CELL, terrain.originZ + (nj + 0.5) * CELL, radius, height)) continue;
      visited[next] = 1; queue[tail++] = next;
    }
  }
  return false;
}

const hex = (value: number) => new Color(value);
const PALETTE = {
  meadowA: hex(0x5d9e3a), meadowB: hex(0x84b84c), forestFloor: hex(0x3f6e2c), cliffTop: hex(0x6b9446),
  path: hex(0xa88a5c), pathStone: hex(0x8f8a7e), sand: hex(0xe2d09a), wetSand: hex(0xbfa874), seabed: hex(0x9c8a5e),
  grassSide: hex(0x4b7f30), soil: hex(0x77583a), soilDark: hex(0x5e4630), sandSide: hex(0xc9b27c),
};
// Sedimentary layers: sandstone, red mudstone, limestone, grey shale, ochre siltstone, pale sandstone.
const STRATA = [0xc9a26b, 0xa0563f, 0xd8d2bf, 0x6a655e, 0xb7863e, 0xe0c79a].map(hex);
/** A normal fault crosses the cliff obliquely: layers east of it are offset by 1.25 m. */
const faultOffset = (x: number, z: number) => (x > -10 + (z - 23) * 0.6 ? 1.25 : 0);

function topColor(x: number, z: number, i: number, j: number, kind: number, level: number, out: Color): Color {
  const n = fbm(x * 0.15, z * 0.15, SEED + 30, 3);
  switch (kind) {
    case Zone.Water: out.copy(PALETTE.seabed).multiplyScalar(level < 2 ? 0.75 : 1); break;
    case Zone.Sand: out.copy(level < BASE_LEVEL ? PALETTE.wetSand : PALETTE.sand).lerp(PALETTE.wetSand, n * 0.3); break;
    case Zone.Path: out.copy(PALETTE.path).lerp(PALETTE.pathStone, hash2(i, j, SEED + 31) < 0.2 ? 0.7 : 0); break;
    case Zone.Cliff: out.copy(PALETTE.cliffTop).lerp(PALETTE.forestFloor, n); break;
    default: {
      out.copy(PALETTE.meadowA).lerp(PALETTE.meadowB, n);
      if (x < -19 + 2.5 * Math.sin(z * 0.21)) out.lerp(PALETTE.forestFloor, 0.65);
    }
  }
  return out.multiplyScalar(0.93 + hash2(i, j, SEED + 32) * 0.12);
}

function sideColor(x: number, z: number, kind: number, k: number, level: number, out: Color): Color {
  if (kind === Zone.Cliff && k >= BASE_LEVEL - 1) {
    if (k === level - 1) return out.copy(PALETTE.grassSide);
    // Bands tilted ≈7° and offset by a fault hint at layers deformed by plate motion.
    const t = (k + 0.5) * CELL + x * 0.12 - z * 0.04 + faultOffset(x, z);
    const band = ((Math.floor(t / 0.75) % STRATA.length) + STRATA.length) % STRATA.length;
    return out.copy(STRATA[band]!).multiplyScalar(0.88 + hash2(Math.floor(x * 2) + k * 31, Math.floor(z * 2), SEED + 33) * 0.2);
  }
  if (kind === Zone.Water || kind === Zone.Sand) return out.copy(PALETTE.sandSide).multiplyScalar(k < 3 ? 0.8 : 1);
  if (k === level - 1) return out.copy(PALETTE.grassSide);
  return out.copy(k % 2 ? PALETTE.soil : PALETTE.soilDark);
}

function buildTerrain(terrain: VoxelTerrain, zone: Uint8Array, chunk = 30): Group {
  const group = new Group(); group.name = "voxel-terrain";
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const color = new Color();
  for (let cj = 0; cj < SIZE; cj += chunk) for (let ci = 0; ci < SIZE; ci += chunk) {
    const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
    const quad = (c: readonly number[], nx: number, ny: number, nz: number) => {
      const v = positions.length / 3;
      for (let k = 0; k < 4; k++) { positions.push(c[k * 3]!, c[k * 3 + 1]!, c[k * 3 + 2]!); normals.push(nx, ny, nz); colors.push(color.r, color.g, color.b); }
      indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    for (let j = cj; j < cj + chunk; j++) for (let i = ci; i < ci + chunk; i++) {
      const level = terrain.levelAt(i, j), kind = zone[terrain.index(i, j)]!;
      const x0 = terrain.originX + i * CELL, x1 = x0 + CELL, z0 = terrain.originZ + j * CELL, z1 = z0 + CELL, y = level * CELL;
      const xm = x0 + CELL / 2, zm = z0 + CELL / 2;
      topColor(xm, zm, i, j, kind, level, color);
      quad([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 0, 1, 0);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const other = terrain.inBounds(i + di, j + dj) ? terrain.levelAt(i + di, j + dj) : 0;
        for (let k = other; k < level; k++) {
          const ya = k * CELL, yb = ya + CELL;
          sideColor(xm + (di * CELL) / 2, zm + (dj * CELL) / 2, kind, k, level, color);
          if (di === 1) quad([x1, ya, z0, x1, yb, z0, x1, yb, z1, x1, ya, z1], 1, 0, 0);
          else if (di === -1) quad([x0, ya, z1, x0, yb, z1, x0, yb, z0, x0, ya, z0], -1, 0, 0);
          else if (dj === 1) quad([x1, ya, z1, x1, yb, z1, x0, yb, z1, x0, ya, z1], 0, 0, 1);
          else quad([x0, ya, z0, x0, yb, z0, x1, yb, z0, x1, ya, z0], 0, 0, -1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.name = `terrain-chunk-${ci / chunk}-${cj / chunk}`;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}

function paint(geometry: BufferGeometry, value: number): BufferGeometry {
  const c = hex(value), colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let k = 0; k < colors.length; k += 3) colors.set([c.r, c.g, c.b], k);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

function merged(parts: BufferGeometry[]): BufferGeometry {
  const geometry = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return geometry;
}

/** Flat land continuing past the walkable square, so the world does not end in a void. */
function buildSurroundings(): Mesh {
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number, tint: number) =>
    paint(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), tint);
  const ground = BASE_LEVEL * CELL - 0.02;
  const mesh = new Mesh(merged([
    slab(-160, -HALF, -160, 160, ground, 0x4f8034),
    slab(-HALF, 19, -160, -HALF, ground, 0x5a8f3a),
    slab(-HALF, CLIFF_END_X, HALF, 160, 8 - 0.02, 0x557f38),
    slab(CLIFF_END_X, 20, HALF, 160, ground, 0x5a8f3a),
    // East face of the plateau beyond the map, closing the gap between the two ground heights.
    paint(new PlaneGeometry(160 - HALF, 8 - ground).rotateY(Math.PI / 2).translate(CLIFF_END_X, (8 + ground) / 2, (HALF + 160) / 2), 0xa88563),
  ]), new MeshLambertMaterial({ vertexColors: true }));
  mesh.name = "surrounding-land";
  return mesh;
}

const unitBox = () => new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

function buildTrees(trees: readonly TreeInfo[]): { trunks: InstancedMesh; canopy: InstancedMesh } {
  const trunks = new InstancedMesh(unitBox(), new MeshLambertMaterial({ flatShading: true }), trees.length);
  const canopy = new InstancedMesh(unitBox(), new MeshLambertMaterial({ flatShading: true }), trees.length * 3);
  trunks.name = "tree-trunks"; canopy.name = "tree-canopy";
  const dummy = new Object3D(), color = new Color(), tint = new Color();
  const bark = hex(0x6b4a2f), barkDark = hex(0x4a3322);
  const pine = hex(0x2f5e34), pineLight = hex(0x3f7a3d), leaf = hex(0x4d8f37), leafLight = hex(0x78ad45);
  const autumn = hex(0xd08a2c), autumnRed = hex(0xb4502a);
  let c = 0;
  const add = (x: number, y: number, z: number, w: number, h: number, shade: number) => {
    dummy.position.set(x, y, z); dummy.scale.set(w, h, w); dummy.updateMatrix();
    canopy.setMatrixAt(c, dummy.matrix); canopy.setColorAt(c++, color.copy(tint).multiplyScalar(shade));
  };
  trees.forEach((t, k) => {
    dummy.position.set(t.x, t.baseY, t.z); dummy.scale.set(0.32, t.trunk + 0.4, 0.32); dummy.updateMatrix();
    trunks.setMatrixAt(k, dummy.matrix);
    trunks.setColorAt(k, color.copy(bark).lerp(barkDark, t.tint));
    const top = t.baseY + t.trunk, s = t.size;
    if (t.conifer) {
      tint.copy(pine).lerp(pineLight, t.tint);
      add(t.x, top, t.z, 1.9 * s, 0.9 * s, 1);
      add(t.x, top + 0.8 * s, t.z, 1.35 * s, 0.85 * s, 1.08);
      add(t.x, top + 1.55 * s, t.z, 0.75 * s, 0.85 * s, 1.15);
    } else {
      // A few broadleaf trees are already turning: early autumn in a mid-latitude forest.
      if (t.tint > 0.88) tint.copy(autumn).lerp(autumnRed, (t.tint - 0.88) * 8);
      else tint.copy(leaf).lerp(leafLight, t.tint);
      add(t.x, top, t.z, 2.1 * s, 1.5 * s, 1);
      add(t.x + 0.25 * s, top + 1.45 * s, t.z - 0.2 * s, 1.35 * s, 0.75 * s, 1.12);
      add(t.x - 0.55 * s, top + 0.35 * s, t.z + 0.5 * s, 1.1 * s, 0.9 * s, 0.92);
    }
  });
  for (const mesh of [trunks, canopy]) {
    mesh.instanceMatrix.setUsage(StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  return { trunks, canopy };
}

function buildRocks(rocks: readonly RockInfo[]): InstancedMesh {
  const rng = createRng(SEED + 21);
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ flatShading: true }), rocks.length);
  mesh.name = "rocks";
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  const dummy = new Object3D(), color = new Color(), dark = hex(0x7d776d), light = hex(0xb9ad95);
  rocks.forEach((rock, k) => {
    const height = rock.size * (0.6 + rng() * 0.5);
    dummy.position.set(rock.x, rock.baseY + height * 0.4, rock.z);
    dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI, (rng() - 0.5) * 0.4);
    dummy.scale.set(rock.size * (0.95 + rng() * 0.2), height, rock.size * (0.85 + rng() * 0.2));
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
    mesh.setColorAt(k, color.copy(dark).lerp(light, rng()));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Ground cover: small grass tufts and wildflowers (decorative, not obstacles). */
function buildGroundCover(terrain: VoxelTerrain, zone: Uint8Array): { grass: InstancedMesh; flowers: InstancedMesh } {
  const rng = createRng(SEED + 40);
  const grassSpots: number[][] = [], flowerSpots: number[][] = [];
  for (let attempt = 0; attempt < 12000; attempt++) {
    const x = -HALF + 0.3 + rng() * (2 * HALF - 0.6), z = -HALF + 0.3 + rng() * (2 * HALF - 0.6), t = rng(), r = rng();
    const i = terrain.cellX(x), j = terrain.cellZ(z);
    const kind = zone[terrain.index(i, j)];
    if ((kind !== Zone.Meadow && kind !== Zone.Cliff) || terrain.isSolidCell(i, j) || spawnPoints().some((p) => near(x, z, p, 1.2))) continue;
    const y = terrain.heightAtCell(i, j);
    if (r < 0.2 && kind === Zone.Meadow) { if (flowerSpots.length < 420) flowerSpots.push([x, y, z, t]); }
    else if (grassSpots.length < 1300) grassSpots.push([x, y, z, t]);
  }
  const grass = new InstancedMesh(unitBox(), new MeshLambertMaterial({ flatShading: true }), grassSpots.length);
  const flowers = new InstancedMesh(new BoxGeometry(0.12, 0.12, 0.12), new MeshLambertMaterial({ flatShading: true }), flowerSpots.length);
  grass.name = "grass-tufts"; flowers.name = "wildflowers";
  const dummy = new Object3D(), color = new Color(), dark = hex(0x3f7a2a), light = hex(0x8cc456);
  const petals = [0xf5f1e6, 0xf2d43a, 0x9a7bd8, 0xe25a4a, 0x5b8fe0].map(hex);
  grassSpots.forEach(([x, y, z, t], k) => {
    dummy.position.set(x!, y!, z!); dummy.rotation.set(0, t! * Math.PI, 0); dummy.scale.set(0.14, 0.1 + t! * 0.18, 0.05); dummy.updateMatrix();
    grass.setMatrixAt(k, dummy.matrix); grass.setColorAt(k, color.copy(dark).lerp(light, t!));
  });
  flowerSpots.forEach(([x, y, z, t], k) => {
    dummy.position.set(x!, y! + 0.16, z!); dummy.rotation.set(0, t! * 3, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    flowers.setMatrixAt(k, dummy.matrix); flowers.setColorAt(k, petals[Math.floor(t! * petals.length)]!);
  });
  for (const mesh of [grass, flowers]) {
    mesh.instanceMatrix.setUsage(StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  return { grass, flowers };
}

type Vec3Tuple = readonly [number, number, number];
/** Merges coloured boxes into one geometry (one draw call per prop). */
function boxes(list: ReadonlyArray<{ s: Vec3Tuple; p: Vec3Tuple; c: number; r?: Vec3Tuple }>): BufferGeometry {
  return merged(list.map(({ s, p, c, r }) => {
    const g = new BoxGeometry(s[0], s[1], s[2]);
    if (r) { g.rotateX(r[0]); g.rotateY(r[1]); g.rotateZ(r[2]); }
    return paint(g.translate(p[0], p[1], p[2]), c);
  }));
}

/** Generic, unbranded automatic weather station and a small field tent. */
function buildCamp(stationY: number, tentY: number): { camp: Group; rotor: Mesh } {
  const camp = new Group(); camp.name = "research-camp";
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const white = 0xf0f0ea, metal = 0x8d949a, dark = 0x3b4046;
  const station = new Mesh(boxes([
    { s: [0.08, 2.9, 0.08], p: [0, 1.45, 0], c: metal },
    { s: [0.06, 1.3, 0.06], p: [0.35, 0.55, 0], c: metal, r: [0, 0, 0.35] },
    { s: [0.06, 1.3, 0.06], p: [-0.18, 0.55, 0.3], c: metal, r: [0.35, 0, -0.18] },
    { s: [0.06, 1.3, 0.06], p: [-0.18, 0.55, -0.3], c: metal, r: [-0.35, 0, -0.18] },
    // Louvred white screen sheltering the thermometer and hygrometer.
    { s: [0.5, 0.55, 0.45], p: [0.75, 1.35, 0], c: white },
    { s: [0.56, 0.06, 0.5], p: [0.75, 1.66, 0], c: white },
    { s: [0.05, 1.1, 0.05], p: [0.55, 0.55, 0.18], c: metal }, { s: [0.05, 1.1, 0.05], p: [0.95, 0.55, 0.18], c: metal },
    { s: [0.05, 1.1, 0.05], p: [0.55, 0.55, -0.18], c: metal }, { s: [0.05, 1.1, 0.05], p: [0.95, 0.55, -0.18], c: metal },
    { s: [0.6, 0.04, 0.4], p: [-0.35, 2.0, 0], c: 0x26406e, r: [0, 0, 0.6] },
    { s: [0.3, 0.35, 0.2], p: [0, 1.0, 0.12], c: dark },
    { s: [0.7, 0.04, 0.04], p: [0, 2.6, 0], c: metal },
    { s: [0.04, 0.12, 0.22], p: [0.35, 2.6, 0], c: white },
    { s: [0.14, 0.14, 0.14], p: [-0.35, 2.66, 0], c: 0xe8d24a },
  ]), material);
  station.name = "weather-station";
  station.position.set(STATION.x, stationY, STATION.z);
  const rotor = new Mesh(boxes([
    { s: [0.03, 0.12, 0.03], p: [0, 0.06, 0], c: metal },
    { s: [0.5, 0.025, 0.025], p: [0, 0.12, 0], c: metal }, { s: [0.025, 0.025, 0.5], p: [0, 0.12, 0], c: metal },
    { s: [0.09, 0.08, 0.09], p: [0.25, 0.12, 0], c: white }, { s: [0.09, 0.08, 0.09], p: [-0.25, 0.12, 0], c: white },
    { s: [0.09, 0.08, 0.09], p: [0, 0.12, 0.25], c: white }, { s: [0.09, 0.08, 0.09], p: [0, 0.12, -0.25], c: white },
  ]), material);
  rotor.name = "anemometer";
  rotor.position.set(STATION.x, stationY + 2.9, STATION.z);
  const tent = new Mesh(boxes([
    { s: [1.7, 0.06, 1.4], p: [0.48, 0.62, 0], c: 0xe0762e, r: [0, 0, -0.95] },
    { s: [1.7, 0.06, 1.4], p: [-0.48, 0.62, 0], c: 0xc9652a, r: [0, 0, 0.95] },
    { s: [0.06, 1.3, 0.06], p: [0, 0.65, 0.72], c: dark }, { s: [0.06, 1.3, 0.06], p: [0, 0.65, -0.72], c: dark },
    { s: [0.5, 0.3, 0.35], p: [1.2, 0.15, 0.6], c: 0x3d6b8f },
  ]), material);
  tent.name = "field-tent";
  tent.position.set(TENT.x, tentY, TENT.z); tent.rotation.y = 0.5;
  camp.add(station, rotor, tent);
  return { camp, rotor };
}

function buildWater(terrain: VoxelTerrain): { near: Mesh; far: Mesh } {
  // Near sea surface over the eastern part of the map, gently animated; tinted by depth.
  const geometry = new PlaneGeometry(40, 2 * HALF + 8, 60, 100).rotateX(-Math.PI / 2).translate(16, WATER_Y, 0);
  const position = geometry.getAttribute("position") as BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const shallow = hex(0x4fb4bd), deep = hex(0x1f5f96), c = new Color();
  for (let k = 0; k < position.count; k++) {
    const i = terrain.cellX(position.getX(k)), j = terrain.cellZ(position.getZ(k));
    const bed = terrain.inBounds(i, j) ? terrain.heightAtCell(i, j) : 0;
    c.copy(shallow).lerp(deep, Math.min(1, Math.max(0, WATER_Y - bed)));
    colors.set([c.r, c.g, c.b], k * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  position.setUsage(DynamicDrawUsage);
  (geometry.getAttribute("normal") as BufferAttribute).setUsage(DynamicDrawUsage);
  const near = new Mesh(geometry, new MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x6a7f90 }));
  near.name = "sea-surface";
  const far = new Mesh(
    new PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, WATER_Y - 0.1, 0),
    new MeshPhongMaterial({ color: 0x1f5f96, shininess: 40, specular: 0x4a5f70 }),
  );
  far.name = "open-sea";
  return { near, far };
}

const HORIZON = 0xcfe4f2;
const ZENITH = 0x3f8ad6;
/** Low afternoon Sun to the north-west and a waxing Moon to the north-east, ~74° apart (about a third lit). */
export const SUN_DIR = new Vector3(-0.655, 0.208, 0.727).normalize();
export const MOON_DIR = new Vector3(0.548, 0.292, 0.783).normalize();

function buildSky(root: Group): void {
  const geometry = new SphereGeometry(100, 32, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const horizon = hex(HORIZON), zenith = hex(ZENITH), glow = hex(0xfff2d6), c = new Color(), v = new Vector3();
  for (let k = 0; k < position.count; k++) {
    v.fromBufferAttribute(position, k).normalize();
    c.copy(horizon).lerp(zenith, Math.max(0, v.y) ** 0.55);
    c.lerp(glow, Math.max(0, v.dot(SUN_DIR)) ** 12 * 0.6);
    colors.set([c.r, c.g, c.b], k * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const sky = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  sky.name = "blue-sky"; sky.renderOrder = -2;

  const sun = new Mesh(new SphereGeometry(3, 16, 10), new MeshBasicMaterial({ color: 0xfffbe8, fog: false }));
  sun.name = "sun"; sun.position.copy(SUN_DIR).multiplyScalar(90);
  const haloGeometry = new CircleGeometry(11, 32);
  const hp = haloGeometry.getAttribute("position");
  const haloColors = new Float32Array(hp.count * 4);
  for (let k = 0; k < hp.count; k++) {
    const r = Math.hypot(hp.getX(k), hp.getY(k)) / 11;
    haloColors.set([1, 0.97, 0.85, 0.55 * (1 - r) ** 2], k * 4);
  }
  haloGeometry.setAttribute("color", new BufferAttribute(haloColors, 4));
  const halo = new Mesh(haloGeometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false }));
  halo.name = "sun-halo"; halo.position.copy(SUN_DIR).multiplyScalar(91); halo.lookAt(0, 0, 0); halo.renderOrder = -1;

  // Same apparent size as the Sun; the lit half faces the Sun and the night side fades into the daytime sky.
  const moonGeometry = new SphereGeometry(3, 32, 20);
  const mp = moonGeometry.getAttribute("position");
  const moonColors = new Float32Array(mp.count * 4);
  const highland = hex(0xf1efe8), mare = hex(0xa9abae);
  for (let k = 0; k < mp.count; k++) {
    v.fromBufferAttribute(mp, k).normalize();
    const lit = Math.min(1, Math.max(0, (v.dot(SUN_DIR) + 0.04) / 0.12));
    const m = fbm(v.x * 2.2 + 5, v.y * 2.2 + v.z * 1.3, SEED + 50, 3);
    c.copy(highland).lerp(mare, m > 0.57 ? 0.75 : 0);
    moonColors.set([c.r, c.g, c.b, 0.16 + lit * 0.8], k * 4);
  }
  moonGeometry.setAttribute("color", new BufferAttribute(moonColors, 4));
  const moon = new Mesh(moonGeometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false }));
  moon.name = "moon"; moon.position.copy(MOON_DIR).multiplyScalar(90);
  root.add(sky, sun, halo, moon);
}

/** Hazy hills and snow-capped mountains around the land side of the horizon (the east is open sea). */
function buildHorizon(): Mesh {
  const vertices: number[] = [], colors: number[] = [];
  const R = 94, bottom = -8, steps = 140;
  const haze = hex(HORIZON), hillTint = hex(0x6f9a86), rock = hex(0x7d8fa6), snow = hex(0xf4f7fb);
  const top = new Color(), base = new Color().copy(haze).lerp(hillTint, 0.25);
  const a0 = 1.15, a1 = 2 * Math.PI - 1.15;
  const height = (a: number) => {
    const north = Math.exp(-(((a - Math.PI / 2) / 0.55) ** 2));
    // Hills taper down to the sea at both ends of the ring.
    const taper = Math.min(1, (a - a0) / 0.5, (a1 - a) / 0.5);
    return -1 + taper * (6 + 6 * fbm(a * 2.5, 1.3, SEED + 60, 3)) + north * (12 + 10 * fbm(a * 9, 4.1, SEED + 61, 3));
  };
  const flank = (h: number) => top.copy(h > 12 ? rock : hillTint).lerp(haze, 0.35).toArray();
  // Snow only on the upper part of the high northern peaks.
  const crest = (h: number) => top.copy(h > 18 ? snow : h > 12 ? rock : hillTint).lerp(haze, 0.35).toArray();
  const quad = (ax: number, az: number, bx: number, bz: number, ya0: number, yb0: number, ya1: number, yb1: number, c0: number[], c1: number[], d0: number[], d1: number[]) => {
    vertices.push(ax, ya0, az, bx, yb0, bz, bx, yb1, bz, ax, ya0, az, bx, yb1, bz, ax, ya1, az);
    colors.push(...c0, ...c1, ...d1, ...c0, ...d1, ...d0);
  };
  const cBase = base.toArray();
  for (let s = 0; s < steps; s++) {
    const a = a0 + ((a1 - a0) * s) / steps, b = a0 + ((a1 - a0) * (s + 1)) / steps;
    const ha = height(a), hb = height(b);
    const ax = Math.cos(a) * R, az = Math.sin(a) * R, bx = Math.cos(b) * R, bz = Math.sin(b) * R;
    const ma = ha > 18 ? ha - 3 : ha, mb = hb > 18 ? hb - 3 : hb;
    quad(ax, az, bx, bz, bottom, bottom, ma, mb, cBase, cBase, flank(ha), flank(hb));
    if (ma < ha || mb < hb) quad(ax, az, bx, bz, ma, mb, ha, hb, flank(ha), flank(hb), crest(ha), crest(hb));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, fog: false, side: 2, depthWrite: false }));
  mesh.name = "distant-hills"; mesh.renderOrder = -1;
  return mesh;
}

interface CloudBox { x: number; y: number; z: number; w: number; h: number; d: number }

function buildClouds(): { mesh: InstancedMesh; parts: CloudBox[] } {
  const rng = createRng(SEED + 73);
  const parts: CloudBox[] = [];
  for (let n = 0; n < 24; n++) {
    const a = rng() * Math.PI * 2, r = 40 + rng() * 48;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 20 + rng() * 16, size = 3 + rng() * 4;
    const count = 3 + Math.floor(rng() * 4);
    for (let p = 0; p < count; p++) {
      parts.push({
        x: cx + (rng() - 0.5) * size * 2.2, y: cy + rng() * size * 0.3, z: cz + (rng() - 0.5) * size,
        w: size * (0.8 + rng() * 0.8), h: size * (0.35 + rng() * 0.3), d: size * (0.7 + rng() * 0.6),
      });
    }
  }
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1),
    new MeshLambertMaterial({ color: 0xffffff, emissive: 0x7d8996, transparent: true, opacity: 0.92, depthWrite: false }), parts.length);
  mesh.name = "clouds";
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  return { mesh, parts };
}

export const earthScene: PlanetSceneModule = {
  id: "earth", planetId: "earth",
  async load() {
    const { terrain, zone, trees, rocks } = buildWorld();
    const root = new Group(); root.name = "earth";
    const { trunks, canopy } = buildTrees(trees);
    const { grass, flowers } = buildGroundCover(terrain, zone);
    const { camp, rotor } = buildCamp(terrain.heightAt(STATION.x, STATION.z), terrain.heightAt(TENT.x, TENT.z));
    const water = buildWater(terrain);
    const clouds = buildClouds();
    root.add(
      buildTerrain(terrain, zone), buildSurroundings(), trunks, canopy, buildRocks(rocks), grass, flowers, camp,
      water.near, water.far, buildHorizon(), clouds.mesh,
    );
    buildSky(root);
    // Decoration that cannot stand between the conversation camera and an NPC (canopies are ≥5 m away)
    // is excluded from the engine's line-of-sight raycasts, which are costly on thousands of instances.
    for (const name of ["tree-canopy", "grass-tufts", "wildflowers", "clouds", "blue-sky", "sun", "sun-halo", "moon", "distant-hills", "open-sea", "sea-surface", "surrounding-land"]) {
      root.getObjectByName(name)!.raycast = () => {};
    }

    const wavePos = water.near.geometry.getAttribute("position") as BufferAttribute;
    const waveNormal = water.near.geometry.getAttribute("normal") as BufferAttribute;
    const dummy = new Object3D();
    const drawClouds = (elapsed: number) => {
      clouds.parts.forEach((b, k) => {
        // Slow drift, wrapped far out where the fog hides the jump.
        const x = ((((b.x + elapsed * 0.6 + 100) % 200) + 200) % 200) - 100;
        dummy.position.set(x, b.y, b.z); dummy.scale.set(b.w, b.h, b.d); dummy.updateMatrix();
        clouds.mesh.setMatrixAt(k, dummy.matrix);
      });
      clouds.mesh.instanceMatrix.needsUpdate = true;
    };
    drawClouds(0);

    const spawn = (point: { x: number; z: number }, yaw: number): SpawnPoint => ({
      position: { x: point.x, y: terrain.heightAt(point.x, point.z), z: point.z }, yaw,
    });
    const npcSpawns: Record<string, SpawnPoint> = {};
    LOCATIONS.forEach((point, index) => {
      npcSpawns[`npc-${index + 1}`] = spawn(point, Math.atan2(PLAYER.x - point.x, PLAYER.z - point.z));
    });
    return {
      root, playerSpawn: spawn(PLAYER, 0), npcSpawns,
      collision: new EarthCollision(terrain),
      environment: {
        background: HORIZON, fog: { color: HORIZON, near: 45, far: 140 },
        ambientLight: { color: 0xcfe6ff, intensity: 1.7 },
        // Light comes from the Sun's azimuth, a little higher than the disc so the meadow stays bright.
        sunLight: { color: 0xfff0d6, intensity: 2.3, direction: { x: SUN_DIR.x * 40, y: 38, z: SUN_DIR.z * 40 } },
      },
      update(dt: number, elapsed: number) {
        rotor.rotation.y += dt * 4.5;
        drawClouds(elapsed);
        const p = wavePos.array as Float32Array, n = waveNormal.array as Float32Array;
        for (let k = 0; k < p.length; k += 3) {
          const a = p[k]! * 0.45 + elapsed * 1.1, b = p[k + 2]! * 0.38 - elapsed * 0.8;
          p[k + 1] = WATER_Y + 0.035 * Math.sin(a) + 0.03 * Math.cos(b);
          const nx = -0.035 * 0.45 * Math.cos(a), nz = 0.03 * 0.38 * Math.sin(b);
          const inv = 1 / Math.hypot(nx, 1, nz);
          n[k] = nx * inv; n[k + 1] = inv; n[k + 2] = nz * inv;
        }
        wavePos.needsUpdate = true; waveNormal.needsUpdate = true;
      },
      dispose() { disposeObject3D(root); },
    };
  },
};
