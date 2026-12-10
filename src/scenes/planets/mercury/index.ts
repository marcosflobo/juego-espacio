import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Object3D, Points, PointsMaterial, SphereGeometry, StaticDrawUsage, Vector3,
} from "three";
import type { Intersection, Raycaster } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CollisionProvider, PlanetSceneModule, SpawnPoint, Vec3 } from "../../../contracts/planet-scene.ts";
import { disposeObject3D } from "../../../engine/dispose.ts";
import { createRng, fbm, hash2 } from "../../../engine/random.ts";
import { VoxelTerrain } from "../../../engine/voxelTerrain.ts";

// A half-metre column grid is the single source of truth for rendering and collision.
const SIZE = 120;
const CELL = 0.5;
const HALF = (SIZE * CELL) / 2;
const SEED = 1974;
const BASE_LEVEL = 6;
/** Flat, prop-free pad around every spawn so the conversation camera can frame avatar and NPC. */
const PAD_RADIUS = 4.5;
export const PLAYER = { x: 0.25, z: -18.25 } as const;
export const LOCATIONS = [
  { x: -17.75, z: -21.25 },
  { x: 17.25, z: -15.75 },
  { x: 2.25, z: -0.75 },
  { x: -16.25, z: 18.25 },
  { x: 16.75, z: 20.25 },
] as const;

/** Lobate scarp: a thrust-fault cliff, three 0.5 m steps high, crossing the whole map west to east. */
export const SCARP_HEIGHT = 3;
export function scarpLineZ(x: number): number {
  // Lobes bulge towards the lower (south) side, which the thrust sheet overrode.
  return 6 + 3 * Math.sin(x * 0.15 + 0.4) - 1.2 * Math.abs(Math.sin(x * 0.38));
}
/** Graded ramps cut into the scarp front: the only walkable crossings. */
export const RAMPS = [{ x: -4, halfWidth: 1.75 }, { x: 10.5, halfWidth: 1.75 }] as const;
const RAMP_LENGTH = 4;

interface Crater { x: number; z: number; r: number; depth: number; rim: number; floor: number; peak: number }
/** Complex crater with flat floor, terraced walls and a central peak. */
export const BIG_CRATER: Crater = { x: -12, z: -8.5, r: 7, depth: 4, rim: 2, floor: 0.45, peak: 3 };
/** Young, bright-rayed crater on the thrust sheet. */
const RAYED_CRATER: Crater = { x: 3, z: 19, r: 2.2, depth: 2, rim: 1, floor: 0, peak: 0 };
/** Smooth volcanic plain with few craters and buried "ghost" crater rims. */
export const PLAIN = { x: 16, z: -17, r: 12 } as const;
const GHOSTS = [{ x: 21, z: -23, r: 4 }, { x: 10.5, z: -12.5, r: 3 }, { x: 24, z: -9, r: 2.5 }] as const;
export const LANDER = { x: 6.5, z: -12, radius: 1.8 } as const;

const near = (x: number, z: number, p: { x: number; z: number }, r: number) => Math.hypot(x - p.x, z - p.z) < r;
const spawnPoints = () => [PLAYER, ...LOCATIONS];
export const inPlain = (x: number, z: number) =>
  Math.hypot(x - PLAIN.x, z - PLAIN.z) < PLAIN.r * (0.85 + 0.3 * fbm(x * 0.08, z * 0.08, SEED + 4, 2));

function scarpDelta(x: number, z: number, ramps: boolean): number {
  const d = z - scarpLineZ(x);
  // Steep front, then a gentle back slope stepping down to the old surface.
  if (d >= 0) return d < 6 ? 3 : d < 12 ? 2 : d < 18 ? 1 : 0;
  if (ramps && d >= -RAMP_LENGTH && RAMPS.some((r) => Math.abs(x - r.x) < r.halfWidth)) {
    return Math.min(SCARP_HEIGHT, Math.floor((d + RAMP_LENGTH) * (SCARP_HEIGHT / RAMP_LENGTH) + 0.5));
  }
  return 0;
}

function craterDelta(c: Crater, x: number, z: number): number {
  const angle = Math.atan2(z - c.z, x - c.x);
  const t = Math.hypot(x - c.x, z - c.z) / (c.r * (1 + 0.06 * Math.sin(angle * 5 + c.x)));
  if (t >= 1.3) return 0;
  if (t >= 1) return Math.round(c.rim * (1 - (t - 1) / 0.3));
  const s = Math.max(0, (t - c.floor) / (1 - c.floor));
  let delta = Math.round(-c.depth + (c.depth + c.rim) * (c.floor > 0 ? s : s * s));
  if (c.peak > 0 && t < 0.22) delta = Math.max(delta, -c.depth + Math.round(c.peak * (1 - t / 0.22) + 0.4));
  return delta;
}

/** Random simple craters following a steep size distribution (many small, few large). */
function placeCraters(): Crater[] {
  const rng = createRng(SEED + 7);
  const craters: Crater[] = [BIG_CRATER, RAYED_CRATER];
  for (let attempt = 0; attempt < 900 && craters.length < 48; attempt++) {
    const r = 0.9 + 4.2 * rng() ** 2.6;
    const outer = r * 1.3;
    const x = (rng() - 0.5) * (HALF * 2 - 2 * outer - 2), z = (rng() - 0.5) * (HALF * 2 - 2 * outer - 2);
    if (spawnPoints().some((p) => near(x, z, p, outer + PAD_RADIUS + 0.5))) continue;
    if (Math.abs(z - scarpLineZ(x)) < outer + 2) continue;
    if (RAMPS.some((ramp) => Math.abs(x - ramp.x) < ramp.halfWidth + outer + 1.5 && Math.abs(z - scarpLineZ(ramp.x)) < RAMP_LENGTH + outer + 2)) continue;
    if (near(x, z, LANDER, LANDER.radius + outer + 2)) continue;
    if (near(x, z, BIG_CRATER, BIG_CRATER.r * 0.75 + outer)) continue;
    if (near(x, z, RAYED_CRATER, RAYED_CRATER.r * 1.3 + outer)) continue;
    if (inPlain(x, z) && r > 1.3) continue;
    const depth = Math.min(3, Math.max(1, Math.round(r * 0.55)));
    craters.push({ x, z, r, depth, rim: r > 2.2 || rng() < 0.6 ? 1 : 0, floor: 0, peak: 0 });
  }
  return craters;
}

function makeWorld(craters: readonly Crater[], ramps: boolean): VoxelTerrain {
  const terrain = new VoxelTerrain({ cols: SIZE, rows: SIZE, voxelSize: CELL, seed: SEED, spawnFlatRadius: 10 });
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = terrain.originX + (i + 0.5) * CELL;
    const z = terrain.originZ + (j + 0.5) * CELL;
    const pad = spawnPoints().find((p) => near(x, z, p, PAD_RADIUS));
    let level = BASE_LEVEL + scarpDelta(pad?.x ?? x, pad?.z ?? z, ramps);
    if (!pad) {
      let crater = 0;
      for (const c of craters) crater += craterDelta(c, x, z);
      level += Math.max(-5, Math.min(3, crater));
    }
    terrain.levels[terrain.index(i, j)] = level;
  }
  return terrain;
}

interface RockInfo { x: number; z: number; baseY: number; size: number; height: number }

/** Ejecta blocks, mostly scattered just outside crater rims; every footprint cell becomes solid. */
function placeRocks(terrain: VoxelTerrain, craters: readonly Crater[], count: number): RockInfo[] {
  const rng = createRng(SEED + 1);
  const rocks: RockInfo[] = [];
  const clear = [
    ...spawnPoints().map((p) => ({ ...p, radius: PAD_RADIUS + 0.5 })),
    { x: LANDER.x, z: LANDER.z, radius: LANDER.radius + 1.5 },
  ];
  for (let attempt = 0; attempt < count * 40 && rocks.length < count; attempt++) {
    const n = rng() < 0.35 ? 2 : 1;
    let x: number, z: number;
    if (rng() < 0.75) {
      const c = craters[Math.floor(rng() * Math.min(craters.length, 20))]!;
      const a = rng() * Math.PI * 2, d = c.r * (1.05 + rng() * 0.9);
      x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d;
    } else {
      x = (rng() - 0.5) * HALF * 2; z = (rng() - 0.5) * HALF * 2;
    }
    const height = 0.2 + rng() * 0.35;
    const i0 = terrain.cellX(x), j0 = terrain.cellZ(z);
    if (i0 < 1 || j0 < 1 || i0 + n > SIZE - 2 || j0 + n > SIZE - 2) continue;
    const cx = terrain.originX + (i0 + n / 2) * CELL, cz = terrain.originZ + (j0 + n / 2) * CELL;
    if (clear.some((c) => near(cx, cz, c, c.radius)) || inPlain(cx, cz)) continue;
    if (RAMPS.some((r) => Math.abs(cx - r.x) < r.halfWidth + 1.5 && Math.abs(cz - scarpLineZ(r.x)) < RAMP_LENGTH + 2.5)) continue;
    const level = terrain.levelAt(i0, j0);
    let ok = true;
    for (let dj = -1; dj <= n && ok; dj++) for (let di = -1; di <= n && ok; di++) {
      if (terrain.isSolidCell(i0 + di, j0 + dj)) ok = false;
      if (di >= 0 && dj >= 0 && di < n && dj < n && terrain.levelAt(i0 + di, j0 + dj) !== level) ok = false;
    }
    if (!ok) continue;
    for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) terrain.setSolid(i0 + di, j0 + dj);
    rocks.push({ x: cx, z: cz, baseY: level * CELL, size: n * CELL, height });
  }
  return rocks;
}

function forEachCell(terrain: VoxelTerrain, fn: (i: number, j: number, x: number, z: number) => void): void {
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    fn(i, j, terrain.originX + (i + 0.5) * CELL, terrain.originZ + (j + 0.5) * CELL);
  }
}

function buildWorld(ramps = true) {
  const craters = placeCraters();
  const terrain = makeWorld(craters, ramps);
  forEachCell(terrain, (i, j, x, z) => { if (near(x, z, LANDER, LANDER.radius)) terrain.setSolid(i, j); });
  const rocks = placeRocks(terrain, craters, 110);
  return { terrain, craters, rocks };
}

class MercuryCollision implements CollisionProvider {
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

/**
 * Deterministic cardinal-grid BFS, with the same radius and step rules as gameplay.
 * `ramps: false` rebuilds the map without the scarp ramps, to prove they are the only crossings.
 */
export function reachable(from: Pick<Vec3, "x" | "z">, to: Pick<Vec3, "x" | "z">, options: { ramps?: boolean } = {}): boolean {
  const { terrain } = buildWorld(options.ramps ?? true);
  const collision = new MercuryCollision(terrain);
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

/** Sun disc low in the north-north-west; it barely moves during a visit (a Mercury solar day lasts ~176 Earth days). */
export const SUN_DIR = new Vector3(-0.552, 0.208, 0.807).normalize();
/** Light (and baked shadows) come from the Sun's azimuth, a little higher than the disc so the ground stays readable. */
const LIGHT_DIR = new Vector3(SUN_DIR.x, 0.5, SUN_DIR.z).normalize();

const hex = (value: number) => new Color(value);
// Grey, slightly brownish regolith, darker bluish low-reflectance material,
// slightly tan smooth plains and bright fresh ejecta rays.
const PALETTE = {
  regolith: hex(0x7a7670), light: hex(0x938e86), dark: hex(0x625f5a), lowRefl: hex(0x565a61), plains: hex(0x8d877c),
  floor: hex(0x6b6863), ray: hex(0xc4c0b8), sideA: hex(0x5d5954), sideB: hex(0x4f4c48), scarp: hex(0x6f6a63),
};
const SHADOW = 0.3;

/** Hard terrain shadows baked by marching a ray toward the Sun over the column heights (no air to soften them). */
function bakeShadows(terrain: VoxelTerrain, rocks: readonly RockInfo[]): Uint8Array {
  const occluder = new Float32Array(SIZE * SIZE);
  for (let k = 0; k < occluder.length; k++) occluder[k] = terrain.levels[k]! * CELL;
  for (const rock of rocks) {
    const i0 = terrain.cellX(rock.x - rock.size / 2 + 0.01), j0 = terrain.cellZ(rock.z - rock.size / 2 + 0.01);
    const n = Math.round(rock.size / CELL);
    for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) occluder[terrain.index(i0 + di, j0 + dj)] = rock.baseY + rock.height;
  }
  forEachCell(terrain, (i, j, x, z) => {
    if (near(x, z, LANDER, LANDER.radius)) occluder[terrain.index(i, j)] = terrain.heightAtCell(i, j) + 2.2;
  });
  const shadow = new Uint8Array(SIZE * SIZE);
  forEachCell(terrain, (i, j, x, z) => {
    const y = terrain.heightAtCell(i, j) + 0.01;
    for (let t = 0.5; t < 24; t += 0.35) {
      const qi = terrain.cellX(x + LIGHT_DIR.x * t), qj = terrain.cellZ(z + LIGHT_DIR.z * t);
      if (!terrain.inBounds(qi, qj)) break;
      if (occluder[terrain.index(qi, qj)]! > y + LIGHT_DIR.y * t) { shadow[terrain.index(i, j)] = 1; break; }
    }
  });
  return shadow;
}

function topColor(x: number, z: number, i: number, j: number, craters: readonly Crater[], out: Color): Color {
  if (inPlain(x, z)) {
    out.copy(PALETTE.plains).lerp(PALETTE.regolith, fbm(x * 0.06, z * 0.06, SEED + 12, 2) * 0.5);
    // Rims of older craters buried by the lava, showing only as faint rings.
    for (const g of GHOSTS) if (Math.abs(Math.hypot(x - g.x, z - g.z) - g.r) < 0.4) out.lerp(PALETTE.light, 0.45);
  } else {
    out.copy(PALETTE.regolith).lerp(PALETTE.light, fbm(x * 0.15, z * 0.15, SEED + 9, 3) * 0.7);
    if (fbm(x * 0.05 + 3, z * 0.05, SEED + 13, 3) > 0.6) out.lerp(PALETTE.lowRefl, 0.7);
    out.lerp(PALETTE.dark, Math.max(0, fbm(x * 0.6, z * 0.6, SEED + 14, 2) - 0.55));
  }
  for (const c of craters) {
    const t = Math.hypot(x - c.x, z - c.z) / c.r;
    if (t < 0.9) out.lerp(PALETTE.floor, 0.35);
    else if (t < 1.2) out.lerp(PALETTE.light, 0.3);
  }
  const rx = x - RAYED_CRATER.x, rz = z - RAYED_CRATER.z, rd = Math.hypot(rx, rz) / RAYED_CRATER.r;
  if (rd < 1.3) out.lerp(PALETTE.ray, 0.65);
  else if (rd < 6) {
    // Thin bright rays of fresh ejecta fading with distance.
    const ray = fbm(Math.atan2(rz, rx) * 4 + 10, rd * 0.12, SEED + 15, 2);
    if (ray > 0.55) out.lerp(PALETTE.ray, Math.min(1, (ray - 0.55) * 5) * (1 - rd / 6) * 0.9);
  }
  return out.multiplyScalar(0.93 + hash2(i, j, SEED + 11) * 0.14);
}

function buildTerrain(terrain: VoxelTerrain, craters: readonly Crater[], shadow: Uint8Array, chunk = 30): Group {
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
      const level = terrain.levelAt(i, j);
      const x0 = terrain.originX + i * CELL, x1 = x0 + CELL, z0 = terrain.originZ + j * CELL, z1 = z0 + CELL, y = level * CELL;
      topColor(x0 + CELL / 2, z0 + CELL / 2, i, j, craters, color);
      if (shadow[terrain.index(i, j)]) color.multiplyScalar(SHADOW);
      quad([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 0, 1, 0);
      const scarpFace = Math.abs(z0 - scarpLineZ(x0)) < 1.5;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const other = terrain.inBounds(i + di, j + dj) ? terrain.levelAt(i + di, j + dj) : 0;
        for (let k = other; k < level; k++) {
          const ya = k * CELL, yb = ya + CELL;
          color.copy(scarpFace ? PALETTE.scarp : k % 2 ? PALETTE.sideA : PALETTE.sideB).multiplyScalar(0.85 + hash2(i * 7 + k, j, SEED + 17) * 0.3);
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
    mesh.raycast = () => {};
    group.add(mesh);
  }
  // Line-of-sight queries march the column grid instead of testing thousands of triangles per chunk.
  group.raycast = (raycaster: Raycaster, intersects: Intersection[]) => {
    const { origin, direction } = raycaster.ray;
    const far = Math.min(raycaster.far, 150);
    for (let t = Math.max(raycaster.near, 0); t <= far; t += 0.1) {
      const x = origin.x + direction.x * t, y = origin.y + direction.y * t, z = origin.z + direction.z * t;
      const i = terrain.cellX(x), j = terrain.cellZ(z);
      if (terrain.inBounds(i, j) && y < terrain.heightAtCell(i, j)) {
        intersects.push({ distance: t, point: new Vector3(x, y, z), object: group });
        return;
      }
    }
  };
  return group;
}

/** Far craters beyond the walkable square, for the surrounding landscape only. */
function farCraters(): Crater[] {
  const rng = createRng(SEED + 20);
  const list: Crater[] = [];
  while (list.length < 34) {
    const r = 3 + 13 * rng() ** 2;
    const a = rng() * Math.PI * 2, d = HALF * 1.42 + r + 2 + rng() * 45;
    list.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, r, depth: 2 + r * 0.25, rim: 1 + r * 0.08, floor: r > 9 ? 0.45 : 0, peak: r > 11 ? 2.5 : 0 });
  }
  return list;
}

/** Continuous, coarser landscape around the map: the scarp and plateau continue and large craters dot the plains. */
function buildSurroundings(): Mesh {
  const STEP = 2, EXTENT = 96, N = (EXTENT * 2) / STEP;
  const craters = farCraters();
  const heightAt = (x: number, z: number) => {
    let level = BASE_LEVEL + scarpDelta(x, z, false);
    for (const c of craters) {
      const t = Math.hypot(x - c.x, z - c.z) / c.r;
      if (t < 1) {
        const s = Math.max(0, (t - c.floor) / (1 - c.floor));
        level += -c.depth + (c.depth + c.rim) * (c.floor > 0 ? s : s * s) + (c.peak > 0 && t < 0.2 ? c.peak * (1 - t / 0.2) : 0);
      } else if (t < 1.4) level += c.rim * (1 - (t - 1) / 0.4);
    }
    return level * CELL - 0.03;
  };
  const positions: number[] = [], colors: number[] = [];
  const color = new Color();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -EXTENT + i * STEP, z0 = -EXTENT + j * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
    if (x0 >= -HALF && x1 <= HALF && z0 >= -HALF && z1 <= HALF) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    color.copy(PALETTE.regolith).lerp(PALETTE.light, fbm(cx * 0.05, cz * 0.05, SEED + 21, 3) * 0.7);
    if (fbm(cx * 0.02 + 3, cz * 0.02, SEED + 13, 3) > 0.6) color.lerp(PALETTE.lowRefl, 0.7);
    color.multiplyScalar(0.93 + hash2(i, j, SEED + 22) * 0.14);
    const a = [x0, heightAt(x0, z0), z0], b = [x0, heightAt(x0, z1), z1], c = [x1, heightAt(x1, z1), z1], d = [x1, heightAt(x1, z0), z0];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = "surrounding-plains";
  return mesh;
}

/** Low rolling horizon all around, with the mountainous rim of a huge impact basin rising in the north-east. */
function buildHorizon(): Mesh {
  const vertices: number[] = [], colors: number[] = [];
  const R = 93, bottom = 0, steps = 180, basinAzimuth = 0.9;
  const rock = hex(0x8a857e), top = new Color(), low = new Color();
  const height = (a: number) => {
    const da = Math.atan2(Math.sin(a - basinAzimuth), Math.cos(a - basinAzimuth));
    const basin = Math.exp(-((da / 0.75) ** 2)) * (9 + 9 * fbm(a * 10, 2.3, SEED + 31, 3));
    return 4 + 2.5 * fbm(a * 3, 1.1, SEED + 30, 3) + basin;
  };
  for (let s = 0; s < steps; s++) {
    const a = (Math.PI * 2 * s) / steps, b = (Math.PI * 2 * (s + 1)) / steps;
    const ha = height(a), hb = height(b);
    // Slopes turned toward the Sun are lit; the others stay as dark grey silhouettes (no air to scatter light).
    const lit = Math.max(0, -(Math.sin(a) * SUN_DIR.x + Math.cos(a) * SUN_DIR.z));
    top.copy(rock).multiplyScalar(0.35 + 0.75 * lit);
    low.copy(top).multiplyScalar(0.7);
    const ax = Math.sin(a) * R, az = Math.cos(a) * R, bx = Math.sin(b) * R, bz = Math.cos(b) * R;
    vertices.push(ax, bottom, az, bx, bottom, bz, bx, hb, bz, ax, bottom, az, bx, hb, bz, ax, ha, az);
    colors.push(...low.toArray(), ...low.toArray(), ...top.toArray(), ...low.toArray(), ...top.toArray(), ...top.toArray());
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: 2 }));
  mesh.name = "basin-rim-horizon";
  return mesh;
}

/** Black sky with stars (no atmosphere scatters sunlight) and a large, bright, unreddened Sun. */
function buildSky(root: Group): void {
  const rng = createRng(SEED + 40);
  const count = 1600;
  const positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const c = new Color(), v = new Vector3();
  for (let k = 0; k < count; k++) {
    v.set(rng() * 2 - 1, rng() * 1.05 - 0.05, rng() * 2 - 1);
    if (v.lengthSq() < 0.01) v.set(0, 1, 0);
    v.normalize().multiplyScalar(100);
    positions.set([v.x, v.y, v.z], k * 3);
    const tint = rng();
    c.setRGB(tint > 0.7 ? 1 : 0.8, 0.82 + 0.1 * rng(), tint < 0.3 ? 1 : 0.85).multiplyScalar(0.35 + 0.65 * rng() ** 2);
    colors.set([c.r, c.g, c.b], k * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const stars = new Points(geometry, new PointsMaterial({ size: 1.8, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  stars.name = "stars"; stars.renderOrder = -2; stars.frustumCulled = false;

  // The Earth scene's Sun is a 3 m disc at 90 m; seen from Mercury it is about 2.1-3.3 times wider.
  const sun = new Mesh(new SphereGeometry(7, 24, 14), new MeshBasicMaterial({ color: 0xffffff, fog: false }));
  sun.name = "sun"; sun.position.copy(SUN_DIR).multiplyScalar(98);
  const haloGeometry = new CircleGeometry(17, 32);
  const hp = haloGeometry.getAttribute("position");
  const haloColors = new Float32Array(hp.count * 4);
  for (let k = 0; k < hp.count; k++) {
    const r = Math.hypot(hp.getX(k), hp.getY(k)) / 17;
    haloColors.set([1, 1, 0.97, 0.3 * (1 - r) ** 3], k * 4);
  }
  haloGeometry.setAttribute("color", new BufferAttribute(haloColors, 4));
  const halo = new Mesh(haloGeometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false }));
  halo.name = "sun-glare"; halo.position.copy(SUN_DIR).multiplyScalar(99); halo.lookAt(0, 0, 0);
  root.add(stars, sun, halo);
}

function buildRocks(rocks: readonly RockInfo[]): InstancedMesh {
  const rng = createRng(SEED + 2);
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ flatShading: true }), rocks.length);
  mesh.name = "rocks";
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  const dummy = new Object3D(), color = new Color(), dark = hex(0x55524e), light = hex(0x8e8981);
  rocks.forEach((rock, k) => {
    dummy.position.set(rock.x, rock.baseY + rock.height * 0.45, rock.z);
    dummy.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI, (rng() - 0.5) * 0.5);
    dummy.scale.set(rock.size * (0.9 + rng() * 0.3), rock.height, rock.size * (0.8 + rng() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
    mesh.setColorAt(k, color.copy(dark).lerp(light, rng()));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function paint(geometry: BufferGeometry, value: number): BufferGeometry {
  const c = hex(value), colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let k = 0; k < colors.length; k += 3) colors.set([c.r, c.g, c.b], k);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

type Vec3Tuple = readonly [number, number, number];
interface Part { g: BufferGeometry; p: Vec3Tuple; c: number; r?: Vec3Tuple }

/** Generic, unbranded four-legged science lander (a game prop: no spacecraft has landed on Mercury). */
function buildLander(baseY: number): Mesh {
  const foil = 0xc9a548, white = 0xe6e6e0, metal = 0x9aa0a6, dark = 0x2e3238, panel = 0x24365c;
  const parts: Part[] = [
    { g: new CylinderGeometry(0.85, 0.95, 0.8, 8), p: [0, 1.1, 0], c: foil },
    { g: new BoxGeometry(1.5, 0.08, 1.5), p: [0, 1.54, 0], c: white },
    { g: new CylinderGeometry(0.12, 0.12, 0.9, 6), p: [0.35, 2.0, 0.2], c: metal },
    { g: new CylinderGeometry(0.42, 0.05, 0.22, 10), p: [0.35, 2.5, 0.2], c: white, r: [0.5, 0, 0.2] },
    // Sunshade over the instruments: heat is the main hazard this close to the Sun.
    { g: new BoxGeometry(1.7, 0.05, 1.0), p: [-0.2, 2.05, -0.55], c: white, r: [0.35, 0, 0] },
    { g: new BoxGeometry(0.06, 0.6, 0.06), p: [-0.2, 1.75, -0.4], c: metal },
    { g: new BoxGeometry(1.3, 0.04, 0.55), p: [-1.25, 1.35, 0.3], c: panel, r: [0, 0, 0.25] },
    { g: new BoxGeometry(0.5, 0.25, 0.4), p: [0.55, 0.75, -0.55], c: dark },
  ];
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, sx = Math.sin(a), sz = Math.cos(a);
    parts.push(
      { g: new CylinderGeometry(0.05, 0.05, 1.3, 5), p: [sx * 1.05, 0.6, sz * 1.05], c: metal, r: [sz * 0.55, 0, -sx * 0.55] },
      { g: new CylinderGeometry(0.22, 0.25, 0.08, 8), p: [sx * 1.4, 0.04, sz * 1.4], c: metal },
    );
  }
  const pieces = parts.map(({ g, p, c, r }) => {
    if (r) { g.rotateX(r[0]); g.rotateY(r[1]); g.rotateZ(r[2]); }
    return paint(g.translate(p[0], p[1], p[2]), c);
  });
  const geometry = mergeGeometries(pieces)!;
  pieces.forEach((g) => g.dispose());
  const lander = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  lander.name = "science-lander";
  lander.position.set(LANDER.x, baseY, LANDER.z);
  lander.rotation.y = -0.4;
  return lander;
}

export const mercuryScene: PlanetSceneModule = {
  id: "mercury", planetId: "mercury",
  async load() {
    const { terrain, craters, rocks } = buildWorld();
    const root = new Group(); root.name = "mercury";
    root.add(
      buildTerrain(terrain, craters, bakeShadows(terrain, rocks)), buildSurroundings(), buildHorizon(), buildRocks(rocks),
      buildLander(terrain.heightAt(LANDER.x, LANDER.z)),
    );
    buildSky(root);
    // Far-away decoration cannot stand between the conversation camera and an NPC: skip line-of-sight raycasts.
    for (const name of ["stars", "sun", "sun-glare", "basin-rim-horizon", "surrounding-plains"]) {
      root.getObjectByName(name)!.raycast = () => {};
    }
    const spawn = (point: { x: number; z: number }, yaw: number): SpawnPoint => ({
      position: { x: point.x, y: terrain.heightAt(point.x, point.z), z: point.z }, yaw,
    });
    const npcSpawns: Record<string, SpawnPoint> = {};
    LOCATIONS.forEach((point, index) => {
      npcSpawns[`npc-${index + 1}`] = spawn(point, Math.atan2(PLAYER.x - point.x, PLAYER.z - point.z));
    });
    return {
      root, playerSpawn: spawn(PLAYER, 0), npcSpawns,
      collision: new MercuryCollision(terrain),
      environment: {
        // No fog: without an atmosphere, distant relief stays as sharp as the near ground.
        background: 0x000000,
        ambientLight: { color: 0x9aa4b8, intensity: 0.8 },
        sunLight: { color: 0xffffff, intensity: 3.2, direction: { x: LIGHT_DIR.x * 40, y: LIGHT_DIR.y * 40, z: LIGHT_DIR.z * 40 } },
      },
      dispose() { disposeObject3D(root); },
    };
  },
};
