import { createGiantPlatformScene } from "../_giant-platform/index.ts";

// Stylised view from a research platform floating above Jupiter's ammonia cloud deck.
// Bands run east-west (X); north is -Z. The Great Red Spot sits in the South Tropical Zone,
// bordering the South Equatorial Belt, and turns counter-clockwise (southern anticyclone).
export const jupiterScene = createGiantPlatformScene({
  id: "jupiter",
  planetId: "jupiter",
  seed: 1610,
  cloudDeckY: -16,
  bands: [
    { color: 0xd9c9a8, shade: 0xb9a88a, width: 25, speed: 0.6 },   // North Temperate Zone
    { color: 0x8f5a38, shade: 0x734529, width: 20, speed: -0.5 },  // North Temperate Belt
    { color: 0xeadcbc, shade: 0xd4c098, width: 20, speed: 0.8 },   // North Tropical Zone
    { color: 0x7a4029, shade: 0x96553a, width: 35, speed: -0.7 },  // North Equatorial Belt
    { color: 0xf0e2c0, shade: 0xd9b77a, width: 50, speed: 1.8,
      streaks: { color: 0xfff9e9, coverage: 0.3, strength: 0.65 } }, // Equatorial Zone
    { color: 0x8a4f33, shade: 0xa8653f, width: 32, speed: -0.9 },  // South Equatorial Belt
    { color: 0xf3e8cf, shade: 0xe0cfa8, width: 48, speed: 0.6,
      streaks: { color: 0xfffcf4, coverage: 0.25, strength: 0.6 } }, // South Tropical Zone
    { color: 0x966443, shade: 0x7d5034, width: 25, speed: -0.5 },  // South Temperate Belt
    { color: 0xdccdb0, shade: 0xc2b293, width: 20, speed: 0.5 },   // South Temperate Zone
    { color: 0x9a8f86, shade: 0x857b73, width: 25, speed: -0.3 },  // South polar region
  ],
  storm: {
    x: -12, z: 50, radiusX: 26, radiusZ: 18,
    colors: [0xa33a24, 0xb7472c, 0xc9603d, 0xd98a5e],
    collar: 0xf2e6d0,
    spin: 0.06,
  },
  // An illustrative Galilean moon, enlarged and not positioned as an actual ephemeris.
  moons: [{ radius: 0.75, azimuth: 0.38, elevation: 0.22, color: 0xe4ddca }],
  sky: { zenith: 0x6f5a48, horizon: 0xd9bf97 },
  fog: { color: 0xcdb08a, near: 45, far: 150 },
  ambientLight: { color: 0xf3dcc0, intensity: 1.9 },
  // Jupiter receives about 1/27 of the sunlight Earth does: a small, dim, distant Sun.
  sunLight: { color: 0xfff0dc, intensity: 1.1, direction: { x: -48, y: 30, z: 80 } },
  sun: { color: 0xfff6e6, radius: 1.1 },
  haze: { color: 0xe9d7b8, opacity: 0.3, speed: 1.2 },
  accent: 0xf2c230,
});
