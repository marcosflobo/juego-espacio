import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, type Material, type Object3D,
} from "three";
import type { PlanetId } from "../../../contracts/content.ts";
import type {
  CollisionProvider, EnvironmentSettings, PlanetSceneInstance, PlanetSceneModule, SpawnPoint, Vec3,
} from "../../../contracts/planet-scene.ts";
import { disposeObject3D } from "../../../engine/dispose.ts";
import { createRng, hash2 } from "../../../engine/random.ts";

/**
 * Shared atmospheric research platform for the gas and ice giants (no walkable surface).
 * The deck layout and collision are common; the sky, cloud deck, storm and rings come from params.
 */

export interface CloudBand {
  /** Main colour of the band (zone or belt). */
  color: number;
  /** Secondary colour mixed in by turbulence. */
  shade: number;
  /** North-south width in metres. Bands are listed from -Z (north) to +Z (south). */
  width: number;
  /** Zonal drift in m/s along +X (east); negative values drift west. */
  speed: number;
  /** Optional elongated light patches, baked into the strip's vertex colours. */
  streaks?: { color: number; coverage: number; strength: number };
}

export interface StormFeature {
  /** Centre of the oval in the cloud deck (world metres). */
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  /** Colours from the core to the outer edge. */
  colors: readonly number[];
  /** Pale ring around the storm. */
  collar: number;
  /** Angular speed in rad/s; positive is counter-clockwise seen from above (north = -Z). */
  spin: number;
  /** Offset above cloudDeckY in metres (default 0.4). */
  height?: number;
}

export interface DecorativeMoon {
  /** Radius in scene metres; visual size and placement are illustrative, not ephemerides. */
  radius: number;
  /** Azimuth from +Z towards +X and elevation above the horizon, in radians. */
  azimuth: number;
  elevation: number;
  color: number;
}

export interface RingSystem {
  innerRadius: number;
  outerRadius: number;
  /** Height of the ring centre relative to the deck (usually negative: the planet centre is far below). */
  centerY: number;
  /** Tilt around X in radians. */
  tilt: number;
  opacity: number;
  /** Radial bands, `from`/`to` in [0, 1] across the annulus. */
  bands: readonly { from: number; to: number; color: number }[];
}

export interface GiantPlatformParams {
  id: string;
  planetId: PlanetId;
  seed: number;
  bands: readonly CloudBand[];
  /** Height of the main cloud deck below the platform (negative). */
  cloudDeckY: number;
  /** How far the cloud deck curves up 90 m away from the platform (default 1.25 × depth). */
  bowlRise?: number;
  sky: { zenith: number; horizon: number };
  fog: { color: number; near: number; far: number };
  ambientLight: EnvironmentSettings["ambientLight"];
  sunLight: EnvironmentSettings["sunLight"];
  /** Visible solar disc (radius in metres on the sky dome; enlarged for readability). */
  sun: { color: number; radius: number };
  /** Translucent haze puffs drifting below and around the deck. */
  haze: { color: number; opacity: number; speed: number };
  /** Platform trim colour (hazard stripes, pads). */
  accent: number;
  storm?: StormFeature;
  rings?: RingSystem;
  moons?: readonly DecorativeMoon[];
}

export const CELL = 0.5;
const GRID = 64;
const ORIGIN = -(GRID * CELL) / 2;
const DECK_HALF = 15;
const CHAMFER = 26;
const DECK_THICK = 1.2;
const SKY_RADIUS = 118;
const BAND_PERIOD = 72;
const BAND_CELL = 3;
const BAND_EXTENT = 150;
const HAZE_PERIOD = 96;
const HAZE_EXTENT = 110;

const PLAYER = { x: 0.25, z: -3.75 };
const NPC_LOCATIONS = [
  { x: -4.25, z: -12.25 },
  { x: 10.25, z: -6.25 },
  { x: -10.25, z: 5.25 },
  { x: 0.25, z: 11.25 },
  { x: 9.25, z: 9.25 },
] as const;

const UPPER_LEVEL = 3;
const LEVEL_RECTS = [
  { x0: -7, z0: -15, x1: 7, z1: -9, level: UPPER_LEVEL },
  { x0: -2, z0: -9, x1: 2, z1: -8, level: 2 },
  { x0: -2, z0: -8, x1: 2, z1: -7, level: 1 },
] as const;

type Facing = "+x" | "-x" | "+z" | "-z";
type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
type PropKind = "antenna" | "console" | "mast" | "telescope" | "globe" | "crates" | "rack" | "winch";
interface PropDef { kind: PropKind; rect: Rect; facing?: Facing }

const PROPS: readonly PropDef[] = [
  { kind: "antenna", rect: [-13, -2, -10.5, 0.5] },
  { kind: "console", rect: [11.5, -8, 13, -5], facing: "-x" },
  { kind: "console", rect: [-13, 3, -11.5, 6], facing: "+x" },
  { kind: "console", rect: [-6.5, -14, -5.5, -12.5], facing: "+x" },
  { kind: "mast", rect: [11, 10, 12, 11] },
  { kind: "mast", rect: [-12, 10, -11, 11] },
  { kind: "mast", rect: [12.5, 0, 13.5, 1] },
  { kind: "telescope", rect: [3.5, -11.5, 4.5, -10.5] },
  { kind: "globe", rect: [-0.5, -13, 0.5, -12] },
  { kind: "crates", rect: [-8, -6, -6.5, -4.5] },
  { kind: "rack", rect: [5, 2, 7, 3] },
  { kind: "winch", rect: [6, 12, 8, 13.5] },
];

interface DeckLayout {
  deck: Uint8Array;
  levels: Int8Array;
  solid: Uint8Array;
  railing: Uint8Array;
}

const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i < GRID && j < GRID;
const idx = (i: number, j: number) => j * GRID + i;
const cellOf = (v: number) => Math.floor((v - ORIGIN) / CELL);
const centre = (i: number) => ORIGIN + (i + 0.5) * CELL;
const inRect = (x: number, z: number, r: { x0: number; z0: number; x1: number; z1: number }) =>
  x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

function buildLayout(): DeckLayout {
  const deck = new Uint8Array(GRID * GRID);
  const levels = new Int8Array(GRID * GRID);
  const solid = new Uint8Array(GRID * GRID);
  const railing = new Uint8Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const x = centre(i), z = centre(j);
    if (Math.abs(x) >= DECK_HALF || Math.abs(z) >= DECK_HALF || Math.abs(x) + Math.abs(z) > CHAMFER) continue;
    deck[idx(i, j)] = 1;
    for (const rect of LEVEL_RECTS) if (inRect(x, z, rect)) { levels[idx(i, j)] = rect.level; break; }
  }
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const k = idx(i, j);
    if (!deck[k]) continue;
    let edge = false;
    for (let dj = -1; dj <= 1 && !edge; dj++) for (let di = -1; di <= 1; di++) {
      const ni = i + di, nj = j + dj;
      if (!inGrid(ni, nj) || !deck[idx(ni, nj)]) { edge = true; break; }
      // The upper deck gets its own railing wherever it overlooks the main deck (not the stairs).
      if (levels[k] === UPPER_LEVEL && levels[idx(ni, nj)] === 0) { edge = true; break; }
    }
    if (edge) { railing[k] = 1; solid[k] = 1; }
  }
  for (const prop of PROPS) {
    const [x0, z0, x1, z1] = prop.rect;
    for (let j = cellOf(z0); j < cellOf(z1); j++) for (let i = cellOf(x0); i < cellOf(x1); i++) solid[idx(i, j)] = 1;
  }
  return { deck, levels, solid, railing };
}

const LAYOUT = buildLayout();

class PlatformCollision implements CollisionProvider {
  readonly maxStepHeight = CELL;
  groundHeight(x: number, z: number): number | null {
    const i = cellOf(x), j = cellOf(z);
    if (!inGrid(i, j) || !LAYOUT.deck[idx(i, j)]) return null;
    return LAYOUT.levels[idx(i, j)]! * CELL;
  }
  isBlocked(x: number, z: number, radius: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || !Number.isFinite(y) || radius < 0) return true;
    for (let j = cellOf(z - radius); j <= cellOf(z + radius); j++) {
      for (let i = cellOf(x - radius); i <= cellOf(x + radius); i++) {
        const minX = ORIGIN + i * CELL, minZ = ORIGIN + j * CELL;
        const dx = x - Math.max(minX, Math.min(x, minX + CELL));
        const dz = z - Math.max(minZ, Math.min(z, minZ + CELL));
        if (dx * dx + dz * dz > radius * radius) continue;
        if (!inGrid(i, j)) return true;
        const k = idx(i, j);
        if (!LAYOUT.deck[k] || LAYOUT.solid[k] || LAYOUT.levels[k]! * CELL - y > CELL + 1e-4) return true;
      }
    }
    return false;
  }
}

/** Deterministic cardinal-grid BFS over the deck with the gameplay radius and step rules. */
export function reachableOnPlatform(
  collision: CollisionProvider, from: Pick<Vec3, "x" | "z">, to: Pick<Vec3, "x" | "z">, radius = 0.3,
): boolean {
  const start = collision.groundHeight(from.x, from.z), end = collision.groundHeight(to.x, to.z);
  if (start === null || end === null) return false;
  if (collision.isBlocked(from.x, from.z, radius, start) || collision.isBlocked(to.x, to.z, radius, end)) return false;
  const ti = cellOf(to.x), tj = cellOf(to.z);
  const visited = new Uint8Array(GRID * GRID);
  const queue = new Int32Array(GRID * GRID);
  let head = 0, tail = 0;
  const first = idx(cellOf(from.x), cellOf(from.z));
  queue[tail++] = first; visited[first] = 1;
  while (head < tail) {
    const current = queue[head++]!;
    const i = current % GRID, j = Math.floor(current / GRID);
    if (i === ti && j === tj) return true;
    const height = collision.groundHeight(centre(i), centre(j))!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (!inGrid(ni, nj) || visited[idx(ni, nj)]) continue;
      const next = collision.groundHeight(centre(ni), centre(nj));
      if (next === null || next - height > collision.maxStepHeight + 1e-4) continue;
      if (collision.isBlocked(centre(ni), centre(nj), radius, Math.max(height, next))) continue;
      visited[idx(ni, nj)] = 1; queue[tail++] = idx(ni, nj);
    }
  }
  return false;
}

/** Indexed, flat-shaded, vertex-coloured geometry accumulator (one draw call per builder). */
class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly tmp = new Color();
  private count = 0;

  quad(c: readonly number[], nx: number, ny: number, nz: number, color: Color | number): void {
    const col = typeof color === "number" ? this.tmp.setHex(color) : color;
    for (let k = 0; k < 4; k++) {
      this.positions.push(c[k * 3]!, c[k * 3 + 1]!, c[k * 3 + 2]!);
      this.normals.push(nx, ny, nz);
      this.colors.push(col.r, col.g, col.b);
    }
    const v = this.count;
    this.indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
    this.count += 4;
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Color | number, bottom = false): void {
    const col = typeof color === "number" ? new Color(color) : color.clone();
    this.quad([x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0], 0, 1, 0, col);
    if (bottom) this.quad([x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], 0, -1, 0, col);
    const side = col.clone().multiplyScalar(0.82);
    this.quad([x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1], 1, 0, 0, side);
    this.quad([x0, y0, z1, x0, y1, z1, x0, y1, z0, x0, y0, z0], -1, 0, 0, side);
    this.quad([x1, y0, z1, x1, y1, z1, x0, y1, z1, x0, y0, z1], 0, 0, 1, side);
    this.quad([x0, y0, z0, x0, y1, z0, x1, y1, z0, x1, y0, z0], 0, 0, -1, side);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setIndex(new BufferAttribute(this.count > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices), 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const lambert = (extra: Partial<{ transparent: boolean; opacity: number; depthWrite: boolean }> = {}): Material =>
  new MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });
const glowMaterial = (): Material => new MeshBasicMaterial({ vertexColors: true });

/**
 * The cloud deck curves upwards with distance from the platform (world space, on the GPU), so the
 * scrolling bands and the storm rise above the railing line instead of hiding under the deck edge.
 */
export function bowlMaterial(bowl: { start: number; reach: number; rise: number }, extra: Parameters<typeof lambert>[0] = {}): Material {
  const material = lambert(extra);
  const f = (v: number) => v.toFixed(3);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 bowlWorld = modelMatrix * vec4(transformed, 1.0);
      float bowlT = max(0.0, length(bowlWorld.xz) - ${f(bowl.start)}) / ${f(bowl.reach)};
      transformed.y += min(bowlT * bowlT, 1.6) * ${f(bowl.rise)};`);
  };
  material.customProgramCacheKey = () => `giant-bowl-${bowl.start}-${bowl.reach}-${bowl.rise}`;
  return material;
}

type Bowl = Parameters<typeof bowlMaterial>[0];

/** Distant visuals have no player collision and must not obstruct camera-to-NPC queries. */
export function markDecorative<T extends Object3D>(object: T): T {
  object.traverse((node) => {
    node.userData.nonOccluding = true;
    node.raycast = () => {};
  });
  return object;
}

function unculled(mesh: Mesh): Mesh {
  // Bounds ignore the GPU bowl displacement, so culling could drop visible pieces.
  mesh.frustumCulled = false;
  return mesh;
}

function namedMesh(name: string, geometry: BufferGeometry, material: Material, isStatic = true): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  if (isStatic) { mesh.matrixAutoUpdate = false; mesh.updateMatrix(); }
  return mesh;
}

const STEEL = 0x5f6c78, SEAM = 0x48535e, UPPER_STEEL = 0x6f7b86, SIDE = 0x3b444d, HULL = 0x2f363e;
const DARK = 0x262b31, LIGHT_METAL = 0x9aa5ae, WHITE = 0xe8ecef, TEAL = 0x2a9d8f, SCREEN = 0x5fe0d0;
const STRIPE_DARK = new Color(0x22262a);

function deckTopColor(i: number, j: number, level: number, accent: Color, out: Color): Color {
  const x = centre(i), z = centre(j);
  out.setHex(level === UPPER_LEVEL ? UPPER_STEEL : level > 0 ? 0x55606b : STEEL);
  if (i % 4 === 0 || j % 4 === 0) out.setHex(SEAM);
  let nearRail = false;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const k = idx(i + di, j + dj);
    if (inGrid(i + di, j + dj) && LAYOUT.railing[k] && LAYOUT.levels[k] === level) nearRail = true;
  }
  const stairEdge = level > 0 && level < UPPER_LEVEL && Math.abs(x) > 1.5;
  if (nearRail || stairEdge) out.copy(((i + j) >> 1) % 2 === 0 ? accent : STRIPE_DARK);
  const spawnDist = Math.hypot(x - PLAYER.x, z - PLAYER.z);
  if (spawnDist > 1.6 && spawnDist < 2.1) out.copy(accent);
  for (const p of NPC_LOCATIONS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > 0.8 && d < 1.25) out.setHex(TEAL);
  }
  return out.multiplyScalar(0.94 + hash2(i, j, 41) * 0.12);
}

function buildDeck(b: MeshBuilder, accent: Color): void {
  const color = new Color();
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const k = idx(i, j);
    if (!LAYOUT.deck[k]) continue;
    const x0 = ORIGIN + i * CELL, x1 = x0 + CELL, z0 = ORIGIN + j * CELL, z1 = z0 + CELL;
    const y = LAYOUT.levels[k]! * CELL;
    b.quad([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 0, 1, 0, deckTopColor(i, j, LAYOUT.levels[k]!, accent, color));
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      const nk = idx(ni, nj);
      const bottom = inGrid(ni, nj) && LAYOUT.deck[nk] ? LAYOUT.levels[nk]! * CELL : -DECK_THICK;
      if (bottom >= y) continue;
      const side = color.setHex(bottom < 0 ? SIDE : 0x4d5864);
      if (di === 1) b.quad([x1, bottom, z0, x1, y, z0, x1, y, z1, x1, bottom, z1], 1, 0, 0, side);
      else if (di === -1) b.quad([x0, bottom, z1, x0, y, z1, x0, y, z0, x0, bottom, z0], -1, 0, 0, side);
      else if (dj === 1) b.quad([x1, bottom, z1, x1, y, z1, x0, y, z1, x0, bottom, z1], 0, 0, 1, side);
      else b.quad([x0, bottom, z0, x0, y, z0, x1, y, z0, x1, bottom, z0], 0, 0, -1, side);
    }
  }
}

function buildRailings(b: MeshBuilder): void {
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const k = idx(i, j);
    if (!LAYOUT.railing[k]) continue;
    const cx = centre(i), cz = centre(j), y = LAYOUT.levels[k]! * CELL;
    let linked = 0;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const nk = idx(i + di, j + dj);
      if (!inGrid(i + di, j + dj) || !LAYOUT.railing[nk] || LAYOUT.levels[nk] !== LAYOUT.levels[k]) continue;
      linked++;
      const ex = cx + di * CELL * 0.5, ez = cz + dj * CELL * 0.5;
      for (const [h, t] of [[1.0, 0.07], [0.55, 0.05]] as const) {
        b.box(Math.min(cx, ex) - t, y + h - t, Math.min(cz, ez) - t, Math.max(cx, ex) + t, y + h + t, Math.max(cz, ez) + t, h > 0.9 ? 0xc9d1d8 : LIGHT_METAL);
      }
      // A low kick plate keeps the edge readable from the third-person camera.
      b.box(Math.min(cx, ex) - 0.04, y, Math.min(cz, ez) - 0.04, Math.max(cx, ex) + 0.04, y + 0.18, Math.max(cz, ez) + 0.04, 0x8b5e1a);
    }
    if ((i + j) % 3 === 0 || linked < 2) b.box(cx - 0.07, y, cz - 0.07, cx + 0.07, y + 1.07, cz + 0.07, 0xb8c2ca);
  }
}

function buildHull(b: MeshBuilder, glow: MeshBuilder): void {
  b.box(-12, -2.6, -12, 12, -DECK_THICK, 12, HULL, true);
  b.box(-8, -4.2, -8, 8, -2.6, 8, 0x353d46, true);
  b.box(-4, -5.6, -4, 4, -4.2, 4, HULL, true);
  b.box(-1.2, -8, -1.2, 1.2, -5.6, 1.2, 0x48525c, true);
  glow.box(-0.6, -8.4, -0.6, 0.6, -8, 0.6, 0x9fe8ff);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 11.5, z = sz * 9;
    b.box(x - 1.6, -3.6, z - 1.6, x + 1.6, -1, z + 1.6, 0x56616c, true);
    b.box(x - 1.2, -4.6, z - 1.2, x + 1.2, -3.6, z + 1.2, DARK, true);
    glow.box(x - 0.9, -4.8, z - 0.9, x + 0.9, -4.6, z + 0.9, 0xffb35c);
  }
}

function buildProp(prop: PropDef, b: MeshBuilder, glow: MeshBuilder, beacons: MeshBuilder, accent: Color, cloudDeckY: number): void {
  const [x0, z0, x1, z1] = prop.rect;
  const y = LAYOUT.levels[idx(cellOf((x0 + x1) / 2), cellOf((z0 + z1) / 2))]! * CELL;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  switch (prop.kind) {
    case "antenna":
      b.box(x0, y, z0, x1, y + 0.6, z1, 0x46505a);
      b.box(x0 + 0.3, y + 0.6, z0 + 0.3, x0 + 1.1, y + 1.5, z1 - 0.3, accent);
      b.box(cx - 0.35, y + 0.6, cz - 0.35, cx + 0.35, y + 5.4, cz + 0.35, LIGHT_METAL);
      for (const h of [1.8, 3.2, 4.4]) b.box(cx - 0.6, y + h, cz - 0.6, cx + 0.6, y + h + 0.15, cz + 0.6, 0x7d8892);
      break;
    case "console": {
      // The screen sits on the back half and faces the walkable side.
      const nx = prop.facing === "+x" ? 1 : prop.facing === "-x" ? -1 : 0;
      const nz = prop.facing === "+z" ? 1 : prop.facing === "-z" ? -1 : 0;
      b.box(x0, y, z0, x1, y + 0.9, z1, 0x3f4a55);
      const w = x1 - x0, d = z1 - z0;
      const bx0 = nx < 0 ? x0 + w * 0.45 : x0, bx1 = nx > 0 ? x0 + w * 0.55 : x1;
      const bz0 = nz < 0 ? z0 + d * 0.45 : z0, bz1 = nz > 0 ? z0 + d * 0.55 : z1;
      b.box(bx0, y + 0.9, bz0, bx1, y + 1.7, bz1, 0x323a42);
      if (nx !== 0) {
        const fx = nx > 0 ? bx1 : bx0;
        glow.box(fx - 0.03, y + 1.0, bz0 + 0.12, fx + 0.03, y + 1.6, bz1 - 0.12, SCREEN);
      } else {
        const fz = nz > 0 ? bz1 : bz0;
        glow.box(bx0 + 0.12, y + 1.0, fz - 0.03, bx1 - 0.12, y + 1.6, fz + 0.03, SCREEN);
      }
      glow.box(cx + nx * w * 0.25 - 0.15, y + 0.9, cz + nz * d * 0.25 - 0.15, cx + nx * w * 0.25 + 0.15, y + 0.94, cz + nz * d * 0.25 + 0.15, 0xff8a5c);
      break;
    }
    case "mast":
      b.box(x0, y, z0, x1, y + 0.4, z1, 0x46505a);
      b.box(cx - 0.15, y + 0.4, cz - 0.15, cx + 0.15, y + 5, cz + 0.15, WHITE);
      b.box(cx - 0.9, y + 3.5, cz - 0.08, cx + 0.9, y + 3.65, cz + 0.08, LIGHT_METAL);
      b.box(cx - 0.08, y + 4.2, cz - 0.8, cx + 0.08, y + 4.35, cz + 0.8, LIGHT_METAL);
      for (const s of [-1, 1]) {
        b.box(cx + s * 0.9 - 0.15, y + 3.65, cz - 0.15, cx + s * 0.9 + 0.15, y + 3.95, cz + 0.15, accent);
        b.box(cx - 0.12, y + 4.35, cz + s * 0.8 - 0.12, cx + 0.12, y + 4.6, cz + s * 0.8 + 0.12, 0xdde3e8);
      }
      beacons.box(cx - 0.18, y + 5, cz - 0.18, cx + 0.18, y + 5.36, cz + 0.18, 0xff5a3c);
      break;
    case "telescope":
      b.box(x0, y, z0, x1, y + 0.8, z1, 0x46505a);
      for (let s = 0; s < 5; s++) {
        b.box(cx - 0.22, y + 0.8 + s * 0.22, z0 + 0.1 + s * 0.25, cx + 0.22, y + 1.15 + s * 0.22, z0 + 0.5 + s * 0.25, s === 4 ? DARK : WHITE);
      }
      break;
    case "globe":
      b.box(x0, y, z0, x1, y + 0.9, z1, 0x3f4a55);
      glow.box(x0 + 0.1, y + 0.9, z0 + 0.1, x1 - 0.1, y + 0.98, z1 - 0.1, SCREEN);
      break;
    case "crates":
      b.box(x0, y, z0, x1, y + 0.75, z1, 0x7b6a4f);
      b.box(x0 + 0.1, y + 0.75, z0 + 0.1, x0 + 0.85, y + 1.4, z0 + 0.85, 0x8c7a5c);
      b.box(x0, y + 0.3, z0 - 0.02, x1, y + 0.42, z1 + 0.02, accent);
      break;
    case "rack":
      b.box(x0, y, z0, x1, y + 1.8, z1, 0x3b4550);
      for (let s = 0; s < 4; s++) glow.box(x0 + 0.2 + s * 0.42, y + 1.2, z0 - 0.03, x0 + 0.42 + s * 0.42, y + 1.35, z0, s % 2 ? 0x8cff9a : SCREEN);
      break;
    case "winch":
      b.box(x0, y, z0, x1, y + 0.5, z1, 0x46505a);
      b.box(x0 + 0.2, y + 0.5, z0 + 0.2, x1 - 0.2, y + 1.4, z1 - 0.2, accent);
      b.box(cx - 0.2, y + 1.4, cz - 0.2, cx + 0.2, y + 2.6, cz + 0.2, LIGHT_METAL);
      b.box(cx - 0.15, y + 2.4, cz - 0.15, cx + 0.15, y + 2.65, 17.3, LIGHT_METAL);
      // Dropsonde cable lowered into the clouds, outside the walkable deck.
      b.box(cx - 0.03, cloudDeckY + 4, 17.05, cx + 0.03, y + 2.4, 17.12, 0x20252a);
      glow.box(cx - 0.25, cloudDeckY + 3.5, 16.85, cx + 0.25, cloudDeckY + 4.1, 17.35, 0xffb35c);
      break;
  }
}

function buildDish(): Mesh {
  const b = new MeshBuilder();
  for (let r = 0.45; r <= 2.3; r += 0.38) {
    const n = Math.ceil((Math.PI * 2 * r) / 0.42);
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = r * r * 0.17;
      b.box(x - 0.22, h, z - 0.22, x + 0.22, h + 0.14, z + 0.22, r > 2 ? 0xc9d1d8 : WHITE);
    }
  }
  b.box(-0.35, -0.3, -0.35, 0.35, 0.2, 0.35, LIGHT_METAL);
  b.box(-0.06, 0.2, -0.06, 0.06, 1.5, 0.06, LIGHT_METAL);
  b.box(-0.18, 1.5, -0.18, 0.18, 1.8, 0.18, DARK);
  const dish = namedMesh("antenna-dish-reflector", b.build(), lambert());
  dish.rotation.x = 1.05;
  dish.updateMatrix();
  return dish;
}

/** Value noise that repeats every `period` lattice cells along u, so scrolling strips wrap seamlessly. */
function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x0 = Math.floor(u), z0 = Math.floor(v);
  const tx = u - x0, tz = v - z0;
  const fx = tx * tx * (3 - 2 * tx), fz = tz * tz * (3 - 2 * tz);
  const xa = ((x0 % period) + period) % period, xb = (xa + 1) % period;
  const top = hash2(xa, z0, seed) + (hash2(xb, z0, seed) - hash2(xa, z0, seed)) * fx;
  const bottom = hash2(xa, z0 + 1, seed) + (hash2(xb, z0 + 1, seed) - hash2(xa, z0 + 1, seed)) * fx;
  return top + (bottom - top) * fz;
}

interface Scroller { object: Object3D; speed: number; period: number }

function buildBandStrip(band: CloudBand, z0: number, z1: number, north: CloudBand | undefined, south: CloudBand | undefined, cloudY: number, seed: number, material: Material): Mesh {
  const b = new MeshBuilder();
  const cols = Math.ceil((BAND_EXTENT * 2 + BAND_PERIOD) / BAND_CELL);
  const periodCells = BAND_PERIOD / BAND_CELL;
  const xStart = -BAND_EXTENT - BAND_PERIOD;
  const rows = Math.ceil((z1 - z0) / BAND_CELL);
  const main = new Color(band.color), shade = new Color(band.shade), color = new Color();
  const streakColor = band.streaks ? new Color(band.streaks.color) : null;
  const northColor = north ? new Color(north.color) : null, southColor = south ? new Color(south.color) : null;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const n = periodicNoise(c / 3, r / 2, periodCells / 3, seed) * 0.65 + periodicNoise(c, r, periodCells, seed + 5) * 0.35;
    heights[r * cols + c] = cloudY + Math.round(n * 3) * 0.5;
  }
  const at = (c: number, r: number) => (c >= 0 && c < cols && r >= 0 && r < rows ? heights[r * cols + c]! : cloudY - 1.5);
  for (let r = 0; r < rows; r++) {
    const za = z0 + r * BAND_CELL, zb = Math.min(z1, za + BAND_CELL);
    for (let c = 0; c < cols; c++) {
      const xa = xStart + c * BAND_CELL, xb = xa + BAND_CELL;
      const h = at(c, r);
      color.copy(main).lerp(shade, Math.min(1, periodicNoise(c / 2, r, periodCells / 2, seed + 9) * 1.1));
      // Wavy, mixed edges between neighbouring belts and zones.
      const edge = (r + 0.5) / rows;
      const wobble = periodicNoise(c / 4, 0, periodCells / 4, seed + 13) * 0.2;
      if (northColor && edge < 0.08 + wobble) color.lerp(northColor, 0.45);
      if (southColor && edge > 0.92 - wobble) color.lerp(southColor, 0.45);
      if (band.streaks && streakColor &&
          periodicNoise(c / 6, r * 2, periodCells / 6, seed + 29) > 1 - band.streaks.coverage) {
        color.lerp(streakColor, band.streaks.strength);
      }
      color.multiplyScalar(0.95 + hash2(c % periodCells, r, seed + 3) * 0.1);
      b.quad([xa, h, za, xa, h, zb, xb, h, zb, xb, h, za], 0, 1, 0, color);
      const side = color.multiplyScalar(0.85);
      const east = at(c + 1, r), west = at(c - 1, r), sth = at(c, r + 1), nth = at(c, r - 1);
      if (east < h) b.quad([xb, east, za, xb, h, za, xb, h, zb, xb, east, zb], 1, 0, 0, side);
      if (west < h) b.quad([xa, west, zb, xa, h, zb, xa, h, za, xa, west, za], -1, 0, 0, side);
      if (sth < h) b.quad([xb, sth, zb, xb, h, zb, xa, h, zb, xa, sth, zb], 0, 0, 1, side);
      if (nth < h) b.quad([xa, nth, za, xa, h, za, xb, h, za, xb, nth, za], 0, 0, -1, side);
    }
  }
  // Billowing puffs repeat every period so the strip can wrap.
  const rng = createRng(seed + 101);
  const puffs = Math.max(4, Math.round(((z1 - z0) * BAND_PERIOD) / 360));
  const puffColor = main.clone().lerp(new Color(0xffffff), 0.1);
  for (let p = 0; p < puffs; p++) {
    const u = rng() * BAND_PERIOD, z = z0 + 2 + rng() * Math.max(0, z1 - z0 - 4);
    const w = 3 + rng() * 5, d = 2 + rng() * 3, h = 1.5 + rng() * 1.6;
    const tint = puffColor.clone().lerp(shade, rng() * 0.3);
    for (let x = xStart + u; x < BAND_EXTENT + BAND_PERIOD - w; x += BAND_PERIOD) {
      b.box(x, cloudY + 0.5, z - d / 2, x + w, cloudY + 0.5 + h, z + d / 2, tint);
      b.box(x + w * 0.2, cloudY + 0.5 + h, z - d / 4, x + w * 0.7, cloudY + 1.2 + h, z + d / 4, tint);
    }
  }
  return unculled(namedMesh("cloud-band", b.build(), material, false));
}

function buildStorm(storm: StormFeature, cloudY: number, bowl: Bowl): { root: Group; inner: Mesh; outer: Mesh } {
  const root = new Group();
  root.name = "storm";
  root.position.set(storm.x, cloudY + (storm.height ?? 0.4), storm.z);
  root.scale.set(storm.radiusX, 1, storm.radiusZ);
  const step = 0.05;
  const inner = new MeshBuilder(), outer = new MeshBuilder();
  const palette = storm.colors.map((c) => new Color(c));
  const collar = new Color(storm.collar), color = new Color();
  for (let gz = -24; gz < 24; gz++) for (let gx = -24; gx < 24; gx++) {
    const x = (gx + 0.5) * step, z = (gz + 0.5) * step;
    const r = Math.hypot(x, z);
    if (r > 1.18) continue;
    // Spiral streaks make the rotation readable.
    const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 3 + r * 14);
    if (r > 1) {
      color.copy(collar).multiplyScalar(0.92 + swirl * 0.1);
    } else {
      const t = Math.min(palette.length - 1.001, r * (palette.length - 1));
      const k = Math.floor(t);
      color.copy(palette[k]!).lerp(palette[k + 1]!, t - k).lerp(collar, swirl * 0.2 * r);
    }
    const height = r > 1 ? 1.2 + swirl * 0.6 : 3.4 - r * 1.4 + swirl * 0.5;
    (r < 0.45 ? inner : outer).box(x - step / 2, 0, z - step / 2, x + step / 2, height, z + step / 2, color);
  }
  const innerMesh = unculled(namedMesh("storm-core", inner.build(), bowlMaterial(bowl), false));
  const outerMesh = unculled(namedMesh("storm-collar", outer.build(), bowlMaterial(bowl), false));
  root.add(innerMesh, outerMesh);
  markDecorative(root);
  return { root, inner: innerMesh, outer: outerMesh };
}

function buildHaze(params: GiantPlatformParams, bowl: Bowl, count: number, seed: number): Mesh {
  const b = new MeshBuilder(), rng = createRng(seed);
  const color = new Color(params.haze.color);
  const yMin = params.cloudDeckY * 0.7, yMax = params.cloudDeckY * 0.4;
  for (let p = 0; p < count; p++) {
    const u = rng() * HAZE_PERIOD;
    const z = (rng() * 2 - 1) * 90;
    const y = yMin + rng() * (yMax - yMin);
    const w = 5 + rng() * 9, d = 4 + rng() * 6, h = 0.6 + rng() * 0.8;
    for (let x = -HAZE_EXTENT - HAZE_PERIOD + u; x < HAZE_EXTENT; x += HAZE_PERIOD) b.box(x, y, z - d / 2, x + w, y + h, z + d / 2, color, true);
  }
  const material = bowlMaterial(bowl, { transparent: true, opacity: params.haze.opacity, depthWrite: false });
  return unculled(namedMesh("haze-below", b.build(), material, false));
}

function buildSky(params: GiantPlatformParams, root: Group): void {
  const dome = new SphereGeometry(SKY_RADIUS, 32, 16);
  const pos = dome.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const zenith = new Color(params.sky.zenith), horizon = new Color(params.sky.horizon), fog = new Color(params.fog.color), c = new Color();
  for (let v = 0; v < pos.count; v++) {
    const t = pos.getY(v) / SKY_RADIUS;
    if (t >= 0) c.copy(horizon).lerp(zenith, Math.pow(t, 0.6));
    else c.copy(horizon).lerp(fog, Math.min(1, -t * 4));
    colors.set([c.r, c.g, c.b], v * 3);
  }
  dome.setAttribute("color", new BufferAttribute(colors, 3));
  const sky = namedMesh("sky-dome", dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -2;
  root.add(markDecorative(sky));

  const d = params.sunLight.direction, len = Math.hypot(d.x, d.y, d.z) || 1, dist = SKY_RADIUS - 6;
  for (const [name, radius, opacity] of [["sun-halo", params.sun.radius * 4, 0.22], ["sun-disc", params.sun.radius, 1]] as const) {
    const sun = new Mesh(new CircleGeometry(radius, 24), new MeshBasicMaterial({
      color: params.sun.color, fog: false, transparent: opacity < 1, opacity, depthWrite: false,
    }));
    sun.name = name;
    sun.position.set((d.x / len) * dist, (d.y / len) * dist, (d.z / len) * dist);
    sun.lookAt(0, 0, 0);
    sun.renderOrder = -1;
    sun.matrixAutoUpdate = false; sun.updateMatrix();
    root.add(markDecorative(sun));
  }

  if (params.rings) {
    const ring = params.rings, b = new MeshBuilder(), segments = 160;
    for (const band of ring.bands) {
      const ra = ring.innerRadius + (ring.outerRadius - ring.innerRadius) * band.from;
      const rb = ring.innerRadius + (ring.outerRadius - ring.innerRadius) * band.to;
      for (let s = 0; s < segments; s++) {
        const a0 = (s / segments) * Math.PI * 2, a1 = ((s + 1) / segments) * Math.PI * 2;
        b.quad([
          Math.cos(a0) * ra, 0, Math.sin(a0) * ra, Math.cos(a0) * rb, 0, Math.sin(a0) * rb,
          Math.cos(a1) * rb, 0, Math.sin(a1) * rb, Math.cos(a1) * ra, 0, Math.sin(a1) * ra,
        ], 0, 1, 0, band.color);
      }
    }
    const rings = namedMesh("sky-rings", b.build(), new MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: ring.opacity, side: DoubleSide, fog: false, depthWrite: false,
    }), false);
    rings.position.y = ring.centerY;
    rings.rotation.x = ring.tilt;
    rings.renderOrder = -1;
    rings.matrixAutoUpdate = false; rings.updateMatrix();
    root.add(markDecorative(rings));
  }

  if (params.moons?.length) {
    const b = new MeshBuilder();
    for (const moon of params.moons) {
      const distance = SKY_RADIUS - 12;
      const horizontal = Math.cos(moon.elevation) * distance;
      const x = Math.sin(moon.azimuth) * horizontal, y = Math.sin(moon.elevation) * distance;
      const z = Math.cos(moon.azimuth) * horizontal, r = moon.radius;
      // Three intersecting boxes form a small stepped, voxel-like body; all moons share one draw call.
      b.box(x - r, y - r / 2, z - r / 2, x + r, y + r / 2, z + r / 2, moon.color, true);
      b.box(x - r / 2, y - r, z - r / 2, x + r / 2, y + r, z + r / 2, moon.color, true);
      b.box(x - r / 2, y - r / 2, z - r, x + r / 2, y + r / 2, z + r, moon.color, true);
    }
    const moons = namedMesh("sky-decorative-moons", b.build(), new MeshBasicMaterial({
      vertexColors: true, fog: false, depthWrite: false,
    }));
    moons.renderOrder = -1;
    root.add(markDecorative(moons));
  }
}

function buildGlobe(params: GiantPlatformParams): Mesh {
  const geometry = new SphereGeometry(0.8, 24, 16);
  const pos = geometry.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const total = params.bands.reduce((sum, band) => sum + band.width, 0);
  const c = new Color();
  for (let v = 0; v < pos.count; v++) {
    // Latitude (north at +Y) mapped onto the band list (north first).
    const along = ((1 - pos.getY(v) / 0.8) / 2) * total;
    let acc = 0, band = params.bands[0]!;
    for (const candidate of params.bands) { band = candidate; acc += candidate.width; if (along <= acc) break; }
    c.setHex(band.color);
    colors.set([c.r, c.g, c.b], v * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const globe = namedMesh("holo-globe", geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }), false);
  globe.position.set(0, UPPER_LEVEL * CELL + 2.1, -12.5);
  return globe;
}

export function createGiantPlatformScene(params: GiantPlatformParams): PlanetSceneModule {
  return {
    id: params.id,
    planetId: params.planetId,
    async load(): Promise<PlanetSceneInstance> {
      const root = new Group();
      root.name = params.id;
      const accent = new Color(params.accent);
      const deck = new MeshBuilder(), glow = new MeshBuilder(), beacons = new MeshBuilder();
      buildDeck(deck, accent);
      buildRailings(deck);
      buildHull(deck, glow);
      for (const prop of PROPS) buildProp(prop, deck, glow, beacons, accent, params.cloudDeckY);
      const beaconMesh = namedMesh("platform-beacons", beacons.build(), glowMaterial());
      root.add(
        namedMesh("platform-deck", deck.build(), lambert()),
        namedMesh("platform-lights", glow.build(), glowMaterial()),
        beaconMesh,
      );

      const dishPivot = new Group();
      dishPivot.name = "antenna-dish";
      dishPivot.position.set(-11.75, 5.9, -0.75);
      dishPivot.add(buildDish());
      const globe = buildGlobe(params);
      root.add(dishPivot, globe);

      buildSky(params, root);

      const bowl: Bowl = { start: 20, reach: 70, rise: params.bowlRise ?? -params.cloudDeckY * 1.25 };
      const bandMaterial = bowlMaterial(bowl);
      const scrollers: Scroller[] = [];
      const total = params.bands.reduce((sum, band) => sum + band.width, 0);
      let z = -total / 2;
      params.bands.forEach((band, k) => {
        const strip = buildBandStrip(band, z, z + band.width, params.bands[k - 1], params.bands[k + 1], params.cloudDeckY, params.seed + k * 17, bandMaterial);
        strip.name = `cloud-band-${k}`;
        root.add(markDecorative(strip));
        scrollers.push({ object: strip, speed: band.speed, period: BAND_PERIOD });
        z += band.width;
      });
      const haze = buildHaze(params, bowl, 70, params.seed + 501);
      root.add(markDecorative(haze));
      scrollers.push({ object: haze, speed: params.haze.speed, period: HAZE_PERIOD });

      const storm = params.storm ? buildStorm(params.storm, params.cloudDeckY, bowl) : null;
      if (storm) root.add(storm.root);

      const spawn = (point: { x: number; z: number }, yaw: number): SpawnPoint => ({
        position: { x: point.x, y: LAYOUT.levels[idx(cellOf(point.x), cellOf(point.z))]! * CELL, z: point.z }, yaw,
      });
      const npcSpawns: Record<string, SpawnPoint> = {};
      NPC_LOCATIONS.forEach((point, k) => {
        npcSpawns[`npc-${k + 1}`] = spawn(point, Math.atan2(PLAYER.x - point.x, PLAYER.z - point.z));
      });

      return {
        root,
        playerSpawn: spawn(PLAYER, 0),
        npcSpawns,
        collision: new PlatformCollision(),
        environment: {
          background: params.fog.color,
          fog: { ...params.fog },
          ambientLight: { ...params.ambientLight },
          sunLight: { ...params.sunLight, direction: { ...params.sunLight.direction } },
        },
        update(_delta: number, elapsed: number) {
          for (const s of scrollers) s.object.position.x = (((elapsed * s.speed) % s.period) + s.period) % s.period;
          if (storm && params.storm) {
            storm.outer.rotation.y = elapsed * params.storm.spin;
            storm.inner.rotation.y = elapsed * params.storm.spin * 0.45;
          }
          dishPivot.rotation.y = elapsed * 0.25;
          globe.rotation.y = elapsed * 0.4;
          beaconMesh.visible = elapsed % 1.6 < 0.9;
        },
        dispose() { disposeObject3D(root); },
      };
    },
  };
}
