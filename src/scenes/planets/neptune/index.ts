import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial,
  type Material, type Object3D,
} from "three";
import type { PlanetSceneModule } from "../../../contracts/planet-scene.ts";
import { createRng } from "../../../engine/random.ts";
import { createGiantPlatformScene, type RingSystem } from "../_giant-platform/index.ts";

// Stylised view from a research platform floating at ~50°N above Neptune's methane-tinted cloud deck.
// Bands run east-west (X); north is -Z, so the equator and the ring arch lie towards +Z (south).
// Neptune's winds are retrograde (westward) near the equator and prograde (eastward) towards the pole,
// the fastest observed on any of the eight planets: the bands and white methane-ice streaks shear past quickly.
const LATITUDE = (50 * Math.PI) / 180;

// Real ring radii scaled so Neptune's equatorial radius (24 764 km) is 45 m. The ring plane is the
// equatorial plane through the planet centre, straight below the platform. The narrow rings are widened
// so they stay readable; they are dark (low albedo) and faint, unlike Saturn's bright icy rings.
const PLANET_RADIUS_KM = 24_764;
const SCALE = 45 / PLANET_RADIUS_KM;
const RING_INNER_KM = 40_900; // inner edge of the broad, faint Galle ring
const RING_OUTER_KM = 63_500; // just outside the narrow Adams ring (62 932 km)
const ADAMS_KM = 62_932;
const r = (km: number) => (km - RING_INNER_KM) / (RING_OUTER_KM - RING_INNER_KM);
const RING_TILT = -(Math.PI / 2 - LATITUDE);
const RING_CENTER_Y = -PLANET_RADIUS_KM * SCALE;

const rings: RingSystem = {
  innerRadius: RING_INNER_KM * SCALE,
  outerRadius: RING_OUTER_KM * SCALE,
  centerY: RING_CENTER_Y,
  // Equatorial plane seen from latitude φ: the horizontal annulus rotated by -(90° - φ) around X.
  tilt: RING_TILT,
  opacity: 0.42,
  bands: [
    { from: r(40_900), to: r(42_900), color: 0x5f6f8e },   // Galle ring (broad, faint)
    { from: r(52_900), to: r(53_500), color: 0x9a8f8a },   // Le Verrier ring (narrow)
    { from: r(53_500), to: r(57_000), color: 0x4a6a98 },   // Lassell ring (very faint dusty sheet)
    { from: r(57_000), to: r(57_500), color: 0x8a8088 },   // Arago ring
    { from: r(62_700), to: r(63_200), color: 0x9a8f8a },   // Adams ring
  ],
};

/** Sky position of a body given its hour angle (+ = east, +X) and declination relative to Neptune's equator. */
function skyPoint(hourAngle: number, declination: number, distance: number) {
  const sinL = Math.sin(LATITUDE), cosL = Math.cos(LATITUDE);
  const cd = Math.cos(declination), sd = Math.sin(declination);
  return {
    x: cd * Math.sin(hourAngle) * distance,
    y: (cd * Math.cos(hourAngle) * cosL + sd * sinL) * distance,
    z: (cd * Math.cos(hourAngle) * sinL - sd * cosL) * distance,
  };
}

const CLOUD_DECK_Y = -18;
// Same cloud-deck curvature the platform factory applies to its bands (start 20 m, reach 70 m).
const BOWL = { start: 20, reach: 70, rise: 14 };

const base = createGiantPlatformScene({
  id: "neptune",
  planetId: "neptune",
  seed: 1846,
  cloudDeckY: CLOUD_DECK_Y,
  bowlRise: BOWL.rise,
  // Deep blue-green bands with stronger contrast than Uranus's almost featureless haze.
  bands: [
    { color: 0x3b6fae, shade: 0x2f5f9a, width: 30, speed: 5.5 },   // towards the ~70°N prograde jet
    { color: 0x5e97c8, shade: 0x4c86b8, width: 35, speed: 3.6 },
    { color: 0x274f8e, shade: 0x335e9e, width: 25, speed: 1.6 },   // dark belt
    { color: 0x6aa5d0, shade: 0x5a95c4, width: 30, speed: 0.4 },
    { color: 0x4a86bd, shade: 0x3f78b0, width: 40, speed: -0.8 },  // band under the platform (winds near zero)
    { color: 0x24508f, shade: 0x2f5fa0, width: 25, speed: -3.2 },  // dark belt
    { color: 0x5c98c9, shade: 0x4d88bb, width: 35, speed: -5.6 },
    { color: 0x3d78b6, shade: 0x336aa6, width: 45, speed: -8.2 },
    { color: 0x4b8bc2, shade: 0x3f7cb4, width: 35, speed: -9.8 },  // towards the equator: fastest westward winds
  ],
  // A generic dark anticyclone (not the 1989 Great Dark Spot, which had vanished by 1994). Dark spots on
  // Neptune come and go (bright companion clouds come from the streaks); northern anticyclones turn clockwise.
  storm: {
    x: 10, z: 84, radiusX: 22, radiusZ: 13,
    colors: [0x0c1c4a, 0x112558, 0x172f68, 0x1f3c7a],
    collar: 0x2a5596,
    spin: -0.12,
  },
  sky: { zenith: 0x07112b, horizon: 0x4f80bb },
  fog: { color: 0x4676b0, near: 50, far: 150 },
  ambientLight: { color: 0xb3ccef, intensity: 1.6 },
  // At ~30 AU Neptune receives about 1/900 of Earth's sunlight: a tiny, dim, cold Sun. In the 2020s it is
  // southern summer on Neptune, so from 50°N the Sun stays low in the southern sky.
  sunLight: { color: 0xdde8ff, intensity: 0.6, direction: skyPoint(-0.8, -0.3, 100) },
  sun: { color: 0xf4f7ff, radius: 0.28 },
  haze: { color: 0xb9d6f0, opacity: 0.22, speed: -4.5 },
  accent: 0xf2a541,
  rings,
});

// --- White methane-ice cloud streaks, stretched east-west by the winds ---

const STREAK_PERIOD = 96;
const STREAK_EXTENT = 140;
const STREAK_PIECE = 3;

function bowlBasic(opacity: number): Material {
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: opacity < 1, opacity });
  const f = (v: number) => v.toFixed(3);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 bowlWorld = modelMatrix * vec4(transformed, 1.0);
      float bowlT = max(0.0, length(bowlWorld.xz) - ${f(BOWL.start)}) / ${f(BOWL.reach)};
      transformed.y += min(bowlT * bowlT, 1.6) * ${f(BOWL.rise)};`);
  };
  material.customProgramCacheKey = () => `neptune-streak-${BOWL.start}-${BOWL.reach}-${BOWL.rise}`;
  return material;
}

class BoxBuilder {
  readonly positions: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Color): void {
    const faces = [
      [x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0],
      [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
      [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0],
      [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1],
      [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0],
    ];
    faces.forEach((quad, k) => {
      const start = this.positions.length / 3;
      this.positions.push(...quad);
      const shade = k === 0 ? 1 : 0.86;
      for (let v = 0; v < 4; v++) this.colors.push(color.r * shade, color.g * shade, color.b * shade);
      this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    });
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

function buildStreaks(name: string, zMin: number, zMax: number, count: number, seed: number): Mesh {
  const b = new BoxBuilder(), rng = createRng(seed), color = new Color(), tint = new Color(0xbfd8f2);
  // Tapered voxel streak: a long bright core with thinner, slightly offset tails.
  const segments = [[0, 1, 0], [-0.22, 0.55, -0.25], [0.82, 0.5, 0.2]] as const;
  for (let s = 0; s < count; s++) {
    const u = rng() * STREAK_PERIOD;
    const z = zMin + rng() * (zMax - zMin);
    const length = 10 + rng() * 18, width = 0.7 + rng() * 0.9;
    const y = CLOUD_DECK_Y + 4 + rng() * 0.8;
    color.setHex(0xffffff).lerp(tint, rng() * 0.35);
    for (let x = -STREAK_EXTENT - STREAK_PERIOD + u; x < STREAK_EXTENT; x += STREAK_PERIOD) {
      for (const [offset, scale, dz] of segments) {
        const x0 = x + offset * length * 0.5, x1 = x0 + length * scale;
        const w = width * (scale < 1 ? 0.55 : 1), zc = z + dz * width;
        // Short pieces so the streak bends with the curved cloud deck.
        for (let xa = x0; xa < x1; xa += STREAK_PIECE) {
          b.box(xa, y, zc - w / 2, Math.min(x1, xa + STREAK_PIECE), y + 0.5, zc + w / 2, color);
        }
      }
    }
  }
  const mesh = new Mesh(b.build(), bowlBasic(0.92));
  mesh.name = name;
  // Bounds ignore the GPU bowl displacement.
  mesh.frustumCulled = false;
  return mesh;
}

// --- Clumpy arcs of the Adams ring (Courage, Liberté, Égalité, Fraternité, within ~40° of longitude) ---

const ARCS = [
  // [start angle from the ring's south meridian (deg), length (deg)]
  [-22, 1.5],  // Courage
  [-17, 4],    // Liberté
  [-8, 2],     // Égalité 1
  [-5, 1.2],   // Égalité 2
  [2, 10],     // Fraternité
] as const;

function buildAdamsArcs(): Mesh {
  const positions: number[] = [], indices: number[] = [];
  const ra = ADAMS_KM * SCALE - 0.9, rb = ADAMS_KM * SCALE + 0.9;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  for (const [startDeg, lengthDeg] of ARCS) {
    const steps = Math.max(2, Math.ceil(lengthDeg));
    for (let s = 0; s < steps; s++) {
      const t0 = Math.PI / 2 + rad(startDeg + (s / steps) * lengthDeg);
      const t1 = Math.PI / 2 + rad(startDeg + ((s + 1) / steps) * lengthDeg);
      const start = positions.length / 3;
      positions.push(
        Math.cos(t0) * ra, 0, Math.sin(t0) * ra, Math.cos(t0) * rb, 0, Math.sin(t0) * rb,
        Math.cos(t1) * rb, 0, Math.sin(t1) * rb, Math.cos(t1) * ra, 0, Math.sin(t1) * ra,
      );
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const arcs = new Mesh(geometry, new MeshBasicMaterial({
    color: 0xd8c8bc, transparent: true, opacity: 0.85, side: DoubleSide, fog: false, depthWrite: false,
  }));
  arcs.name = "sky-adams-arcs";
  arcs.position.y = RING_CENTER_Y;
  arcs.rotation.x = RING_TILT;
  arcs.renderOrder = -1;
  return arcs;
}

// --- Triton: large, retrograde moon on an orbit tilted ~23° to Neptune's equator ---
// From Neptune it spans ~0.45°, almost like our Moon; enlarged ~3.5× like the Sun disc for readability.
const TRITON_RADIUS = 1.6;

function buildTriton(): Group {
  const triton = new Group();
  triton.name = "sky-triton";
  const p = skyPoint(1.2, -0.1, 104);
  triton.position.set(p.x, p.y, p.z);
  triton.lookAt(0, 0, 0);
  const layers = [
    ["triton-disc", new CircleGeometry(TRITON_RADIUS, 24), 0xd9bcb4, 0],
    // Bright, pinkish southern polar cap of nitrogen ice.
    ["triton-cap", new CircleGeometry(TRITON_RADIUS * 0.55, 16), 0xf2dcd4, -TRITON_RADIUS * 0.42],
  ] as const;
  layers.forEach(([name, geometry, color, y], k) => {
    const disc = new Mesh(geometry, new MeshBasicMaterial({ color, fog: false, depthWrite: false }));
    disc.name = name;
    disc.position.set(0, y, k * 0.02);
    disc.renderOrder = -1;
    triton.add(disc);
  });
  return triton;
}

// Far-away decoration can never stand between the conversation camera and an NPC: skip line-of-sight raycasts.
const NON_RAYCASTABLE = [
  "sky-dome", "sun-halo", "sun-disc", "sky-rings", "haze-below", "storm", "sky-adams-arcs", "sky-triton",
  "cloud-streaks-north", "cloud-streaks-south",
];

const noRaycast = (object: Object3D) => object.traverse((node) => { node.raycast = () => {}; });

export const neptuneScene: PlanetSceneModule = {
  id: base.id,
  planetId: base.planetId,
  async load(ctx) {
    const scene = await base.load(ctx);
    const { root } = scene;
    const north = buildStreaks("cloud-streaks-north", -100, -35, 12, 1853);
    const south = buildStreaks("cloud-streaks-south", 24, 100, 18, 1857);
    const arcs = buildAdamsArcs(), triton = buildTriton();
    root.add(north, south, arcs, triton);
    for (const object of [arcs, triton]) object.traverse((node) => { node.matrixAutoUpdate = false; node.updateMatrix(); });

    for (const name of NON_RAYCASTABLE) {
      const object = root.getObjectByName(name);
      if (object) noRaycast(object);
    }
    root.traverse((node) => { if (node.name.startsWith("cloud-band")) node.raycast = () => {}; });

    const streaks = [{ object: north, speed: 4.2 }, { object: south, speed: -9 }];
    const baseUpdate = scene.update;
    return {
      ...scene,
      update(delta: number, elapsed: number) {
        baseUpdate?.(delta, elapsed);
        for (const s of streaks) s.object.position.x = (((elapsed * s.speed) % STREAK_PERIOD) + STREAK_PERIOD) % STREAK_PERIOD;
      },
    };
  },
};
