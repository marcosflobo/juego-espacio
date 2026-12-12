import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import type { PlanetSceneModule } from "../../../contracts/planet-scene.ts";
import { createGiantPlatformScene, markDecorative, type RingSystem } from "../_giant-platform/index.ts";

// Stylised view from a research platform floating at ~45°N above Saturn's hazy ammonia cloud deck.
// Bands run east-west (X); north is -Z, so the equator and the rings lie towards +Z (south).
// The polar hexagon (~78°N) is far over the northern horizon and not visible from here, so it is not drawn.
const LATITUDE = (45 * Math.PI) / 180;

// Real ring radii scaled so Saturn's equatorial radius (60 268 km) is 50 m. The ring plane is the
// equatorial plane through the planet centre, which lies straight below the platform.
const PLANET_RADIUS_KM = 60_268;
const SCALE = 50 / PLANET_RADIUS_KM;
const RING_INNER_KM = 74_658; // inner edge of the C ring
const RING_OUTER_KM = 140_500; // just outside the narrow F ring (~140 180 km)
const r = (km: number) => (km - RING_INNER_KM) / (RING_OUTER_KM - RING_INNER_KM);

// Water-ice rings: dim C ring, bright B ring, empty Cassini Division, A ring with the Encke Gap,
// thin F ring. Gaps are left empty so the sky shows through.
const rings: RingSystem = {
  innerRadius: RING_INNER_KM * SCALE,
  outerRadius: RING_OUTER_KM * SCALE,
  centerY: -PLANET_RADIUS_KM * SCALE,
  // Equatorial plane seen from latitude φ: the horizontal annulus rotated by -(90° - φ) around X.
  tilt: -(Math.PI / 2 - LATITUDE),
  opacity: 0.88,
  bands: [
    { from: r(74_658), to: r(92_000), color: 0x9d9586 },   // C ring
    { from: r(92_000), to: r(104_000), color: 0xf3ead6 },  // inner B ring
    { from: r(104_000), to: r(117_580), color: 0xfffaee }, // outer B ring (brightest)
    // Cassini Division: 117 580–122 170 km
    { from: r(122_170), to: r(133_423), color: 0xe6dcc6 }, // A ring
    // Encke Gap: 133 423–133 745 km
    { from: r(133_745), to: r(136_775), color: 0xdcd1ba }, // outer A ring
    { from: r(140_050), to: r(140_350), color: 0xece3d2 }, // F ring
  ],
};

/** Sky position of a body given its hour angle (+ = east, +X) and declination relative to Saturn's equator. */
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
  id: "saturn",
  planetId: "saturn",
  seed: 1655,
  cloudDeckY: -20,
  // A gentler cloud-deck curve than Jupiter's keeps the low ring arch above the cloud horizon.
  bowlRise: 16,
  // Fewer, wider and softer bands than Jupiter: pale butterscotch zones and belts under a thick haze.
  bands: [
    { color: 0xcfc2a2, shade: 0xc2b594, width: 30, speed: 0.3 },  // northern mid-latitudes
    { color: 0xe3d4ad, shade: 0xd7c79e, width: 35, speed: 0.8 },
    { color: 0xd6bf91, shade: 0xc9b184, width: 30, speed: -0.2 },
    { color: 0xeadcb6, shade: 0xdecda6, width: 40, speed: 1.1 },
    { color: 0xdbc394, shade: 0xceb586, width: 30, speed: 0.5 },  // band under the platform
    { color: 0xeee1bc, shade: 0xe2d1aa, width: 40, speed: 1.6 },
    { color: 0xf4e8c7, shade: 0xe9d8b2, width: 70, speed: 3.2 },  // equatorial zone: fastest jet
    { color: 0xe2cea4, shade: 0xd5c196, width: 25, speed: 1.3 },
  ],
  sky: { zenith: 0x3c3a46, horizon: 0xcdb98f },
  fog: { color: 0xd3c198, near: 50, far: 150 },
  ambientLight: { color: 0xf1e4ca, intensity: 1.75 },
  // At 9.5 AU Saturn receives about 1/90 of Earth's sunlight: a smaller, dimmer Sun than Jupiter's.
  // Northern summer: the Sun is north of the ring plane and lights the face of the rings seen from here.
  sunLight: { color: 0xfff1dc, intensity: 0.85, direction: skyPoint(-1.2, 0.18, 100) },
  sun: { color: 0xfff4e2, radius: 0.6 },
  haze: { color: 0xf2e7cd, opacity: 0.3, speed: 2.2 },
  accent: 0x7cc7d6,
  rings,
});

// Titan orbits close to Saturn's equatorial plane, so it appears near the celestial equator, just
// beyond the outer edge of the rings. Enlarged ~5× like the Sun disc (it really looks ~4× wider than the Sun).
const TITAN_RADIUS = 2.1;

function buildTitan(): Group {
  const titan = new Group();
  titan.name = "sky-titan";
  const p = skyPoint(1.2, 0, 104);
  titan.position.set(p.x, p.y, p.z);
  titan.lookAt(0, 0, 0);
  const layers = [
    ["titan-haze", TITAN_RADIUS * 1.4, 0xe8b36c, 0.35],
    ["titan-disc", TITAN_RADIUS, 0xd28c3c, 1],
  ] as const;
  layers.forEach(([name, radius, color, opacity], k) => {
    const disc = new Mesh(new CircleGeometry(radius, 24), new MeshBasicMaterial({
      color, fog: false, transparent: opacity < 1, opacity, depthWrite: false,
    }));
    disc.name = name;
    disc.position.z = k * 0.02;
    disc.renderOrder = -1;
    titan.add(disc);
  });
  titan.traverse((node) => { node.matrixAutoUpdate = false; node.updateMatrix(); });
  return titan;
}

export const saturnScene: PlanetSceneModule = {
  id: base.id,
  planetId: base.planetId,
  async load(ctx) {
    const scene = await base.load(ctx);
    scene.root.add(markDecorative(buildTitan()));
    return scene;
  },
};
