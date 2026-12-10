import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Object3D, Points, PointsMaterial, SphereGeometry, StaticDrawUsage,
} from "three";
import type { CollisionProvider, PlanetSceneModule, SpawnPoint, Vec3 } from "../../../contracts/planet-scene.ts";
import { disposeObject3D } from "../../../engine/dispose.ts";
import { createRng, fbm, hash2 } from "../../../engine/random.ts";
import { VoxelTerrain } from "../../../engine/voxelTerrain.ts";

// A half-metre column grid is the single source of truth for rendering and collision.
const SIZE = 120;
const CELL = 0.5;
const SEED = 1990;
const BASE_LEVEL = 4;
/** Flat, prop-free pad around every spawn so the conversation camera can frame avatar and NPC. */
const PAD_RADIUS = 4.5;
export const PLAYER = { x: 0.25, z: -14.75 } as const;
export const LOCATIONS = [
  { x: -16.75, z: -8.25 },
  { x: 16.25, z: -12.75 },
  { x: -14.75, z: 12.25 },
  { x: 15.25, z: 10.25 },
  { x: 0.25, z: 21.25 },
] as const;
/** Near-field pancake dome: flat top, steep margin and a summit pit (scaled down, interpretive). */
export const DOME = { x: -2, z: 4, radius: 5.5, levels: 4 } as const;
/** Low, broad shield volcano in the south-east corner, gentle enough to climb. */
const SHIELD = { x: 22, z: -24, radius: 11, levels: 5 } as const;
export const LANDER = { x: 7.5, z: -1.5, radius: 1.6 } as const;
/** Lobate lava flows: [x, z, length, width, heading]; each raises the plain by one 0.5 m step. */
const LOBES: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-20, -20, 9, 4.5, 0.6], [-8, -24, 7, 3.5, -0.3], [10, -22, 6, 3, 1.2],
  [-24, 2, 8, 4, 1.5], [-10, 20, 9, 4, 0.2], [12, 22, 8, 4.5, -0.7],
  [24, 2, 6, 3.5, 0.4], [-2, -6, 5, 3, 2.1], [6, 14, 6, 3, 0.9], [-24, 24, 6, 4, -1.1],
];

const near = (x: number, z: number, p: { x: number; z: number }, r: number) => Math.hypot(x - p.x, z - p.z) < r;
const spawnPoints = () => [PLAYER, ...LOCATIONS];

function lobeMask(x: number, z: number): number {
  let raised = 0;
  for (const [cx, cz, length, width, heading] of LOBES) {
    const c = Math.cos(heading), s = Math.sin(heading);
    const u = ((x - cx) * c + (z - cz) * s) / length;
    const v = (-(x - cx) * s + (z - cz) * c) / width;
    // Wavy toes give the lobate outline of solidified flows.
    const edge = 1 + 0.18 * Math.sin(Math.atan2(v, u) * 5 + cx) + (fbm(x * 0.4, z * 0.4, SEED + 5, 2) - 0.5) * 0.4;
    if (u * u + v * v < edge * edge) raised++;
  }
  return Math.min(raised, 2);
}

function naturalLevel(x: number, z: number): number {
  let level = BASE_LEVEL + lobeMask(x, z);
  // Sinuous lava channel cut one step into the eastern plain.
  if (Math.abs(x - (24.5 + 2 * Math.sin(z * 0.2))) < 1.1) level -= 1;
  const rs = Math.hypot(x - SHIELD.x, z - SHIELD.z);
  if (rs < SHIELD.radius) {
    const rise = Math.floor((1 - rs / SHIELD.radius) * SHIELD.levels * 1.25);
    level = Math.max(level, BASE_LEVEL + Math.min(SHIELD.levels, rise) - (rs < 1.6 ? 2 : 0));
  }
  const rd = Math.hypot(x - DOME.x, z - DOME.z);
  const wobble = 0.35 * Math.sin(Math.atan2(z - DOME.z, x - DOME.x) * 7);
  if (rd < DOME.radius + wobble) level = BASE_LEVEL + DOME.levels - (rd < 1.3 ? 2 : 0);
  return Math.max(1, level);
}

function makeWorld(): VoxelTerrain {
  const terrain = new VoxelTerrain({ cols: SIZE, rows: SIZE, voxelSize: CELL, seed: SEED, spawnFlatRadius: 10 });
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = terrain.originX + (i + 0.5) * CELL;
    const z = terrain.originZ + (j + 0.5) * CELL;
    const pad = spawnPoints().some((p) => near(x, z, p, PAD_RADIUS));
    terrain.levels[terrain.index(i, j)] = pad ? BASE_LEVEL : naturalLevel(x, z);
  }
  return terrain;
}

interface SlabInfo { x: number; z: number; baseY: number; size: number }

/** Broken, tilted basalt crust plates; every footprint cell becomes solid. */
function placeSlabs(terrain: VoxelTerrain, count: number): SlabInfo[] {
  const rng = createRng(SEED + 1);
  const slabs: SlabInfo[] = [];
  const clear = [
    { ...PLAYER, radius: 4.5 }, ...LOCATIONS.map((p) => ({ ...p, radius: 7 })),
    { x: LANDER.x, z: LANDER.z, radius: LANDER.radius + 1.5 },
  ];
  for (let attempt = 0; attempt < count * 40 && slabs.length < count; attempt++) {
    const n = rng() < 0.4 ? 2 : 1;
    const i0 = 1 + Math.floor(rng() * (SIZE - n - 2));
    const j0 = 1 + Math.floor(rng() * (SIZE - n - 2));
    const level = terrain.levelAt(i0, j0);
    let ok = true;
    for (let dj = -1; dj <= n && ok; dj++) for (let di = -1; di <= n && ok; di++) {
      if (terrain.isSolidCell(i0 + di, j0 + dj)) ok = false;
      if (di >= 0 && dj >= 0 && di < n && dj < n && terrain.levelAt(i0 + di, j0 + dj) !== level) ok = false;
    }
    const x = terrain.originX + (i0 + n / 2) * CELL, z = terrain.originZ + (j0 + n / 2) * CELL;
    if (!ok || clear.some((c) => near(x, z, c, c.radius))) continue;
    for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) terrain.setSolid(i0 + di, j0 + dj);
    slabs.push({ x, z, baseY: level * CELL, size: n * CELL });
  }
  return slabs;
}

function markLander(terrain: VoxelTerrain): void {
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = terrain.originX + (i + 0.5) * CELL, z = terrain.originZ + (j + 0.5) * CELL;
    if (near(x, z, LANDER, LANDER.radius)) terrain.setSolid(i, j);
  }
}

function buildWorld() {
  const terrain = makeWorld();
  markLander(terrain);
  const slabs = placeSlabs(terrain, 120);
  return { terrain, slabs };
}

class VenusCollision implements CollisionProvider {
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
  const collision = new VenusCollision(terrain);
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

// Dark basalt palette: Venera surface images show slabby grey-black rock tinted orange by the sky.
const PALETTE = {
  oldPlain: new Color(0x4f443a), weathered: new Color(0x6a5644), freshFlow: new Color(0x2c2826),
  crack: new Color(0x161312), dome: new Color(0x5c5047), sideA: new Color(0x2a2522), sideB: new Color(0x3a322c),
};

/** Distance-to-border of a jittered cell pattern: thin dark lines read as cooling cracks in the crust. */
function crackEdge(x: number, z: number, scale: number, seed: number): number {
  const gx = Math.floor(x / scale), gz = Math.floor(z / scale);
  let f1 = Infinity, f2 = Infinity;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const px = (gx + dx + hash2(gx + dx, gz + dz, seed)) * scale;
    const pz = (gz + dz + hash2(gx + dx, gz + dz, seed + 1)) * scale;
    const d = Math.hypot(x - px, z - pz);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return f2 - f1;
}

function topColor(x: number, z: number, i: number, j: number, level: number, out: Color): Color {
  const rd = Math.hypot(x - DOME.x, z - DOME.z), rs = Math.hypot(x - SHIELD.x, z - SHIELD.z);
  if (rd < DOME.radius + 0.4) {
    out.copy(PALETTE.dome);
    // Pancake domes show concentric and radial fractures in Magellan radar images.
    const ring = Math.abs(Math.sin(rd * 2.4)) < 0.18 || Math.abs(Math.sin(Math.atan2(z - DOME.z, x - DOME.x) * 9)) < 0.08;
    if (ring) out.multiplyScalar(0.55);
  } else if (level > BASE_LEVEL || rs < SHIELD.radius) {
    // Younger, darker flow lobes with ropy bands along the flow.
    out.copy(PALETTE.freshFlow).lerp(PALETTE.oldPlain, 0.25 + 0.25 * Math.sin(x * 1.7 + z * 0.9));
  } else {
    out.copy(PALETTE.oldPlain).lerp(PALETTE.weathered, fbm(x * 0.12, z * 0.12, SEED + 9, 3));
  }
  if (crackEdge(x, z, 3.2, SEED + 21) < 0.55) out.lerp(PALETTE.crack, 0.6);
  return out.multiplyScalar(0.9 + hash2(i, j, SEED + 11) * 0.18);
}

function buildTerrain(terrain: VoxelTerrain, chunk = 30): Group {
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
      topColor(x0 + CELL / 2, z0 + CELL / 2, i, j, level, color);
      quad([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 0, 1, 0);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const other = terrain.inBounds(i + di, j + dj) ? terrain.levelAt(i + di, j + dj) : 0;
        for (let k = other; k < level; k++) {
          const ya = k * CELL, yb = ya + CELL;
          color.copy(k % 2 ? PALETTE.sideA : PALETTE.sideB).multiplyScalar(0.85 + hash2(i * 7 + k, j, SEED + 17) * 0.3);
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

function buildSlabs(slabs: readonly SlabInfo[]): InstancedMesh {
  const rng = createRng(SEED + 2);
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ flatShading: true }), slabs.length);
  mesh.name = "rocks";
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  const dummy = new Object3D(), color = new Color(), dark = new Color(0x221d1a), light = new Color(0x4a3f36);
  slabs.forEach((slab, k) => {
    const height = 0.18 + rng() * 0.35;
    dummy.position.set(slab.x, slab.baseY + height * 0.4, slab.z);
    dummy.rotation.set((rng() - 0.5) * 0.7, rng() * Math.PI, (rng() - 0.5) * 0.7);
    dummy.scale.set(slab.size * (1 + rng() * 0.25), height, slab.size * (0.8 + rng() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
    mesh.setColorAt(k, color.copy(dark).lerp(light, rng()));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Generic, unbranded squat probe, scorched and tilted; not a replica of any mission. */
function buildLander(baseY: number): Group {
  const lander = new Group(); lander.name = "abandoned-lander";
  const hull = new MeshLambertMaterial({ color: 0x5d5148, flatShading: true });
  const scorched = new MeshLambertMaterial({ color: 0x2b2420, flatShading: true });
  const ring = new Mesh(new CylinderGeometry(1.45, 1.55, 0.3, 10), scorched); ring.position.y = 0.15;
  const body = new Mesh(new CylinderGeometry(0.9, 1.0, 1.1, 10), hull); body.position.y = 0.85;
  const cap = new Mesh(new SphereGeometry(0.9, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), scorched); cap.position.y = 1.4;
  const mast = new Mesh(new CylinderGeometry(0.06, 0.06, 0.9, 5), hull); mast.position.set(0.3, 2.1, 0.1); mast.rotation.z = 0.5;
  lander.add(ring, body, cap, mast);
  lander.position.set(LANDER.x, baseY - 0.05, LANDER.z);
  lander.rotation.set(0.08, 0.6, -0.12);
  return lander;
}

function silhouette(name: string, outline: readonly number[], z: number, scaleX: number, scaleY: number, hex: number): Mesh {
  const vertices: number[] = [];
  for (let i = 0; i < outline.length - 2; i += 2) {
    const ax = outline[i]! * scaleX, ay = outline[i + 1]! * scaleY, bx = outline[i + 2]! * scaleX, by = outline[i + 3]! * scaleY;
    vertices.push(ax, -6, z, bx, -6, z, bx, by, z, ax, -6, z, bx, by, z, ax, ay, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: hex, fog: false, side: 2, depthWrite: false }));
  mesh.name = name; mesh.renderOrder = -1;
  return mesh;
}

// Overhead glow fading to the fog colour at the horizon: no sun disc is visible through the cloud deck.
const HAZE = 0xb87a3c;
const ZENITH = 0xe0b060;

function buildSky(root: Group): void {
  const geometry = new SphereGeometry(100, 24, 12);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const horizon = new Color(HAZE), zenith = new Color(ZENITH), c = new Color();
  for (let k = 0; k < position.count; k++) {
    c.copy(horizon).lerp(zenith, Math.max(0, position.getY(k) / 100) ** 0.6);
    colors.set([c.r, c.g, c.b], k * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const sky = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  sky.name = "haze-sky"; sky.renderOrder = -2;
  // Large shield volcano and flat-topped pancake domes, washed out by the haze (interpretive profiles).
  const volcano = silhouette("distant-volcano", [-60, 0, -44, 1, -30, 3, -18, 6, -9, 8.5, -4, 9.5, 4, 9.5, 10, 8, 22, 5, 36, 2, 52, 0], 85, 1.4, 1.7, 0xa8703a);
  const domes = silhouette("distant-pancake-domes", [-40, 0, -38, 4, -24, 4.4, -22, 0, -12, 0, -10, 3, 2, 3.2, 4, 0], -85, 1.6, 1.4, 0xa56f3a);
  root.add(sky, volcano, domes);
}

function buildHaze(): Points {
  const rng = createRng(SEED + 3);
  const count = 420;
  const positions = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) positions.set([(rng() - 0.5) * 50, 1.5 + rng() * 7, (rng() - 0.5) * 50], k * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const points = new Points(geometry, new PointsMaterial({ color: 0xf2c879, size: 0.045, transparent: true, opacity: 0.45, depthWrite: false }));
  points.name = "drifting-haze";
  return points;
}

export const venusScene: PlanetSceneModule = {
  id: "venus", planetId: "venus",
  async load() {
    const { terrain, slabs } = buildWorld();
    const root = new Group(); root.name = "venus";
    root.add(buildTerrain(terrain), buildSlabs(slabs), buildLander(terrain.heightAt(LANDER.x, LANDER.z)));
    buildSky(root);
    const haze = buildHaze(); root.add(haze);
    const hazePositions = haze.geometry.getAttribute("position") as BufferAttribute;
    const spawn = (point: { x: number; z: number }, yaw: number): SpawnPoint => ({
      position: { x: point.x, y: terrain.heightAt(point.x, point.z), z: point.z }, yaw,
    });
    const npcSpawns: Record<string, SpawnPoint> = {};
    LOCATIONS.forEach((point, index) => {
      npcSpawns[`npc-${index + 1}`] = spawn(point, Math.atan2(PLAYER.x - point.x, PLAYER.z - point.z));
    });
    return {
      root, playerSpawn: spawn(PLAYER, 0), npcSpawns,
      collision: new VenusCollision(terrain),
      environment: {
        background: HAZE, fog: { color: HAZE, near: 8, far: 58 },
        ambientLight: { color: 0xffc27a, intensity: 2.3 },
        // Diffuse light from high overhead: the Sun is never seen directly from the surface.
        sunLight: { color: 0xffcf8a, intensity: 0.9, direction: { x: 4, y: 40, z: 6 } },
      },
      update(dt: number, elapsed: number) {
        // Slow surface winds (about 1 m/s or less) carry faint suspended haze.
        const array = hazePositions.array as Float32Array;
        for (let k = 0; k < array.length; k += 3) {
          array[k] = ((array[k]! + dt * 0.6 + 25) % 50) - 25;
          array[k + 1] = array[k + 1]! + Math.sin(elapsed * 0.7 + k) * dt * 0.08;
        }
        hazePositions.needsUpdate = true;
      },
      dispose() { disposeObject3D(root); },
    };
  },
};
