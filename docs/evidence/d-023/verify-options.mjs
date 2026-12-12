import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
try {
  const page = await browser.newPage();
  await page.goto("http://localhost:4194/");
  const result = await page.evaluate(async () => {
    const { createGiantPlatformScene, reachableOnPlatform, bowlMaterial } =
      await import("/src/scenes/planets/_giant-platform/index.ts");
    const { Raycaster, Vector3 } = await import("/node_modules/three/build/three.module.js");
    const base = {
      id: "options-test", planetId: "jupiter", seed: 1, cloudDeckY: -16,
      bands: [{ color: 0xaaaaaa, shade: 0x777777, width: 300, speed: 1 }],
      sky: { zenith: 0, horizon: 0 }, fog: { color: 0, near: 40, far: 150 },
      ambientLight: { color: 0xffffff, intensity: 1 },
      sunLight: { color: 0xffffff, intensity: 1, direction: { x: 1, y: 1, z: 1 } },
      sun: { color: 0xffffff, radius: 1 }, haze: { color: 0xffffff, opacity: 0.3, speed: 1 },
      accent: 0xffffff,
      storm: { x: 10, z: 40, radiusX: 10, radiusZ: 5, colors: [0x663333, 0x995555], collar: 0xffffff, spin: 1 },
    };
    const first = await createGiantPlatformScene(base).load();
    const second = await createGiantPlatformScene({
      ...base, bands: [{ ...base.bands[0], streaks: { color: 0xffffff, coverage: 0.5, strength: 1 } }],
      storm: { ...base.storm, height: 7 },
      moons: [{ radius: 1, azimuth: 0.4, elevation: 0.3, color: 0xffffff },
        { radius: 0.5, azimuth: -0.5, elevation: 0.2, color: 0xaaaaaa }],
    }).load();
    const assert = (condition, message) => { if (!condition) throw new Error(message); };
    assert(first.root.getObjectByName("storm").position.y === -15.6, "default storm height");
    assert(second.root.getObjectByName("storm").position.y === -9, "custom storm height");
    assert(!first.root.getObjectByName("sky-decorative-moons"), "default moons");
    const moons = second.root.getObjectByName("sky-decorative-moons");
    assert(moons?.isMesh && moons.userData.nonOccluding, "merged moons");
    const a = first.root.getObjectByName("cloud-band-0").geometry.attributes.color.array;
    const b = second.root.getObjectByName("cloud-band-0").geometry.attributes.color.array;
    assert(a.length === b.length && a.some((value, i) => value !== b[i]), "streak colours");
    for (const name of ["sky-dome", "sun-disc", "cloud-band-0", "haze-below", "storm-core", "storm-collar", "sky-decorative-moons"]) {
      const object = second.root.getObjectByName(name);
      assert(object?.userData.nonOccluding, `mark ${name}`);
      const hits = [];
      object.raycast({}, hits);
      assert(hits.length === 0, `raycast ${name}`);
    }
    const deck = second.root.getObjectByName("platform-deck");
    assert(!deck.userData.nonOccluding, "deck must occlude");
    second.root.updateMatrixWorld(true);
    const raycaster = new Raycaster(new Vector3(0.25, 5, -3.75), new Vector3(0, -1, 0));
    assert(raycaster.intersectObject(deck).length > 0, "deck raycast");
    for (const spawn of Object.values(second.npcSpawns)) {
      assert(reachableOnPlatform(second.collision, second.playerSpawn.position, spawn.position), "NPC reachable");
    }
    const material = bowlMaterial({ start: 20, reach: 70, rise: 14 });
    assert(material.customProgramCacheKey().includes("giant-bowl"), "exported bowl material");
    material.dispose();
    first.dispose(); second.dispose();
    return "PASS: defaults, optional height/moons/streaks, decoration, deck raycast, five routes, bowl material";
  });
  console.log(result);
} finally {
  await browser.close();
}
