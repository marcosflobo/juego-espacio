import { BoxGeometry, CircleGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PlanetSceneModule } from "../../../contracts/planet-scene.ts";
import { createRng } from "../../../engine/random.ts";
import { createGiantPlatformScene, type RingSystem } from "../_giant-platform/index.ts";

// Stylised view from a research platform floating at ~10°N above Uranus's hazy methane cloud deck.
// Bands run east-west (X); north is -Z, so the equator and the ring plane lie just south (+Z).
// So close to the equator the ring plane passes almost through the observer: the narrow rings are seen
// nearly edge-on and rise almost vertically from the eastern and western horizons.
// The 98° axial tilt shows in the Sun: near the 2028 northern solstice it sits close to the celestial
// north pole, low over the northern horizon, and barely moves through the 17-hour day.
const LATITUDE = (10 * Math.PI) / 180;
const CLOUD_DECK_Y = -18;
const BOWL_RISE = 20;

// Real ring radii scaled so Uranus's equatorial radius (25 559 km) is 50 m. The ring plane is the
// equatorial plane through the planet centre, which lies straight below the platform.
const PLANET_RADIUS_KM = 25_559;
const SCALE = 50 / PLANET_RADIUS_KM;
const ZETA_INNER_KM = 37_850;
const ZETA_OUTER_KM = 41_350;
const EPSILON_KM = 51_149;
const RING_INNER = ZETA_INNER_KM * SCALE;
const RING_OUTER = EPSILON_KM * SCALE + 1;
const fraction = (metres: number) => (metres - RING_INNER) / (RING_OUTER - RING_INNER);
// The real narrow rings are 1–96 km wide (< 0.2 m at this scale): widths are exaggerated to stay visible.
const ringlet = (radiusKm: number, widthM: number, color: number) => ({
  from: fraction(radiusKm * SCALE - widthM / 2), to: fraction(radiusKm * SCALE + widthM / 2), color,
});

// Dark rings (albedo of a few percent): dusty ζ, rings 6, 5, 4, α, β, η, γ, δ, λ and the wider ε.
// The faint outer dusty ν and μ rings (66 000–103 000 km) lie beyond the sky dome and are not drawn.
const NARROW = 0x343b3f, BRIGHTER = 0x4a5357, EPSILON = 0x5d676b;
const rings: RingSystem = {
  innerRadius: RING_INNER,
  outerRadius: RING_OUTER,
  centerY: -PLANET_RADIUS_KM * SCALE,
  // Equatorial plane seen from latitude φ: the horizontal annulus rotated by -(90° - φ) around X.
  tilt: -(Math.PI / 2 - LATITUDE),
  opacity: 0.85,
  bands: [
    { from: 0, to: fraction(ZETA_OUTER_KM * SCALE), color: 0x7f9ea5 }, // ζ: faint dusty sheet
    ringlet(41_837, 0.4, NARROW),   // 6
    ringlet(42_234, 0.4, NARROW),   // 5
    ringlet(42_571, 0.4, NARROW),   // 4
    ringlet(44_718, 0.6, BRIGHTER), // α
    ringlet(45_661, 0.6, BRIGHTER), // β
    ringlet(47_176, 0.35, NARROW),  // η
    ringlet(47_627, 0.4, NARROW),   // γ
    ringlet(48_300, 0.5, BRIGHTER), // δ
    ringlet(50_023, 0.35, NARROW),  // λ
    ringlet(EPSILON_KM, 1.4, EPSILON), // ε: widest and brightest
  ],
};

/** Sky position of a body given its hour angle (+ = east, +X) and declination relative to Uranus's equator. */
function skyPoint(hourAngle: number, declination: number, distance: number) {
  const sinL = Math.sin(LATITUDE), cosL = Math.cos(LATITUDE);
  const cd = Math.cos(declination), sd = Math.sin(declination);
  return {
    x: cd * Math.sin(hourAngle) * distance,
    y: (cd * Math.cos(hourAngle) * cosL + sd * sinL) * distance,
    z: (cd * Math.cos(hourAngle) * sinL - sd * cosL) * distance,
  };
}

const base = createGiantPlatformScene({
  id: "uranus",
  planetId: "uranus",
  seed: 1781,
  cloudDeckY: CLOUD_DECK_Y,
  bowlRise: BOWL_RISE,
  // Almost featureless: methane absorbs red light, leaving a pale cyan deck with very faint banding.
  // Winds are retrograde near the equator and prograde at mid-latitudes; the north polar region is brighter.
  bands: [
    { color: 0xd3f0ef, shade: 0xc8eae9, width: 40, speed: 1.4 },   // bright north polar hood
    { color: 0xbae6e7, shade: 0xb2e1e3, width: 45, speed: 1.9 },   // northern mid-latitudes (prograde jet)
    { color: 0xb1e0e3, shade: 0xaadbdf, width: 40, speed: 0.8 },
    { color: 0xaad9de, shade: 0xa3d4da, width: 45, speed: -0.5 },  // band under the platform
    { color: 0xa5d6dc, shade: 0x9fd1d7, width: 50, speed: -1.0 },  // equator (retrograde)
    { color: 0xa9d8dd, shade: 0xa2d3d9, width: 40, speed: -0.4 },
    { color: 0xaedce1, shade: 0xa7d7dc, width: 40, speed: 0.6 },   // southern mid-latitudes
  ],
  sky: { zenith: 0x1f5468, horizon: 0xa3d9dd },
  fog: { color: 0x9ccfd4, near: 22, far: 140 },
  ambientLight: { color: 0xcdebf0, intensity: 1.7 },
  // At ~19 AU Uranus receives about 1/370 of Earth's sunlight: a tiny, faint Sun and cold light.
  sunLight: { color: 0xe6f2ff, intensity: 0.55, direction: skyPoint(-1.3, (80 * Math.PI) / 180, 100) },
  sun: { color: 0xf4f8ff, radius: 0.3 },
  haze: { color: 0xd9f3f4, opacity: 0.4, speed: -0.8 },
  accent: 0xf0a35e,
  rings,
});

// Ariel and Miranda orbit in the equatorial plane, so they appear along the ring arch. Discs are
// enlarged ~3× (from the cloud tops they really span about 0.4° and 0.26°).
const MOONS = [
  { name: "sky-moon-ariel", radius: 1.1, color: 0xb9bcbd, hourAngle: 1.3, declination: 0 },
  { name: "sky-moon-miranda", radius: 0.7, color: 0x9a9d9e, hourAngle: -1.35, declination: (4.3 * Math.PI) / 180 },
] as const;

function buildMoons(): Group {
  const group = new Group();
  group.name = "sky-moons";
  for (const moon of MOONS) {
    const disc = new Mesh(new CircleGeometry(moon.radius, 20), new MeshBasicMaterial({ color: moon.color, fog: false, depthWrite: false }));
    disc.name = moon.name;
    const p = skyPoint(moon.hourAngle, moon.declination, 106);
    disc.position.set(p.x, p.y, p.z);
    disc.lookAt(0, 0, 0);
    disc.renderOrder = -1;
    disc.matrixAutoUpdate = false; disc.updateMatrix();
    group.add(disc);
  }
  return group;
}

// Occasional bright methane-ice clouds tower slightly above the haze, mostly at northern mid-latitudes.
const BRIGHT_CLOUDS = [
  { x: -30, z: -70, size: 1.3, speed: 1.9 },
  { x: 25, z: -78, size: 1.6, speed: 1.9 },
  { x: 55, z: -60, size: 1.1, speed: 1.4 },
  { x: -60, z: -62, size: 1.0, speed: 1.4 },
  { x: 10, z: 72, size: 1.1, speed: -0.6 },
] as const;
const CLOUD_WRAP = 70;

/** Height of the cloud deck at a horizontal position, matching the factory's bowl displacement. */
function deckHeightAt(x: number, z: number): number {
  const t = Math.max(0, Math.hypot(x, z) - 20) / 70;
  return CLOUD_DECK_Y + Math.min(t * t, 1.6) * BOWL_RISE;
}

interface DriftingCloud { mesh: Mesh; x: number; z: number; speed: number }

function buildBrightClouds(seed: number): { group: Group; clouds: DriftingCloud[] } {
  const group = new Group();
  group.name = "bright-clouds";
  const material = new MeshLambertMaterial({ color: 0xeefcfc, emissive: 0x9fc3c6, fog: false });
  const rng = createRng(seed);
  const clouds = BRIGHT_CLOUDS.map((cloud, k) => {
    const parts: BoxGeometry[] = [];
    const puffs = 4 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const w = (3 + rng() * 4) * cloud.size, d = (2 + rng() * 2.5) * cloud.size, h = (1.2 + rng() * 1.6) * cloud.size;
      const along = (p - puffs / 2) * 2.2 * cloud.size;
      parts.push(new BoxGeometry(w, h, d).translate(along, 2 + h / 2, (rng() - 0.5) * 2 * cloud.size));
    }
    const geometry = mergeGeometries(parts)!;
    parts.forEach((g) => g.dispose());
    const mesh = new Mesh(geometry, material);
    mesh.name = `bright-cloud-${k}`;
    group.add(mesh);
    return { mesh, x: cloud.x, z: cloud.z, speed: cloud.speed };
  });
  return { group, clouds };
}

/** Purely decorative far objects that can never stand between the camera and an NPC on the deck. */
const DECORATIVE = /^(sky-|sun-|cloud-band|haze-below|bright-cloud)/;

export const uranusScene: PlanetSceneModule = {
  id: base.id,
  planetId: base.planetId,
  async load(ctx) {
    const scene = await base.load(ctx);
    const { group, clouds } = buildBrightClouds(1781);
    scene.root.add(buildMoons(), group);
    // Skip these in the engine's line-of-sight raycasts (the cloud strips alone hold ~100 k triangles).
    scene.root.traverse((node) => { if (DECORATIVE.test(node.name)) node.raycast = () => {}; });
    const span = CLOUD_WRAP * 2;
    const placeClouds = (elapsed: number) => {
      for (const cloud of clouds) {
        const x = ((((cloud.x + elapsed * cloud.speed + CLOUD_WRAP) % span) + span) % span) - CLOUD_WRAP;
        cloud.mesh.position.set(x, deckHeightAt(x, cloud.z), cloud.z);
      }
    };
    placeClouds(0);
    return {
      ...scene,
      update(delta, elapsed) {
        scene.update?.(delta, elapsed);
        placeClouds(elapsed);
      },
    };
  },
};
