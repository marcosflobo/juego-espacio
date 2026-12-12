import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Mesh } from "three";
import type { PlanetSceneInstance } from "../../../src/contracts/planet-scene.ts";
import { createGiantPlatformScene, reachableOnPlatform } from "../../../src/scenes/planets/_giant-platform/index.ts";
import { jupiterScene } from "../../../src/scenes/planets/jupiter/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

describe("Jupiter scene", () => {
  let scene: PlanetSceneInstance;
  beforeAll(async () => { scene = await jupiterScene.load(context); });
  afterAll(() => scene.dispose());

  it("connects every NPC to spawn across both deck levels", async () => {
    expect(jupiterScene.planetId).toBe("jupiter");
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    const { collision, playerSpawn } = scene;
    expect(collision.isBlocked(playerSpawn.position.x, playerSpawn.position.z, 0.3, playerSpawn.position.y)).toBe(false);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(collision.groundHeight(point.position.x, point.position.z)).toBe(point.position.y);
      expect(collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
      expect(reachableOnPlatform(collision, playerSpawn.position, point.position)).toBe(true);
    }
    // npc-1 stands on the upper observation deck, reached only via the 0.5 m steps.
    expect(scene.npcSpawns["npc-1"]!.position.y).toBe(1.5);
  });

  it("blocks railings and has no ground beyond the deck", async () => {
    const { collision } = scene;
    expect(collision.maxStepHeight).toBe(0.5);
    for (const [x, z] of [[20, 0], [0, -20], [-16.5, 3], [14, 14], [0, 40], [60, -80]] as const) {
      expect(collision.groundHeight(x, z)).toBeNull();
      expect(collision.isBlocked(x, z, 0.3, 0)).toBe(true);
    }
    // Railing ring on every edge, plus the upper-deck balustrade above the main deck.
    for (const [x, z, y] of [[14.75, 0, 0], [-14.75, 0, 0], [0, 14.75, 0], [5, -14.75, 1.5], [5, -9.25, 1.5], [12.75, 12.75, 0]] as const) {
      expect(collision.groundHeight(x, z)).toBe(y);
      expect(collision.isBlocked(x, z, 0.3, y)).toBe(true);
    }
    // Walking off the outer edge is impossible: no deck cell beyond the railing is reachable.
    expect(reachableOnPlatform(collision, scene.playerSpawn.position, { x: 15.25, z: 0 })).toBe(false);
    // Upper deck face cannot be climbed from the main deck.
    expect(collision.isBlocked(5, -8.8, 0.3, 0)).toBe(true);
  });

  it("stays within the scene budget and only adds rings when configured", async () => {
    let meshes = 0, triangles = 0;
    scene.root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      meshes++;
      const index = mesh.geometry.getIndex();
      triangles += (index ? index.count : mesh.geometry.getAttribute("position").count) / 3;
    });
    expect(meshes).toBeLessThanOrEqual(40);
    expect(triangles).toBeLessThan(400_000);
    expect(scene.root.getObjectByName("storm")).toBeDefined();
    expect(scene.root.getObjectByName("sky-rings")).toBeUndefined();
    scene.update?.(0.016, 12);

    const ringed = await createGiantPlatformScene({
      id: "ringed-test", planetId: "saturn", seed: 1, cloudDeckY: -30,
      bands: [{ color: 0xe0d0a0, shade: 0xc0b080, width: 300, speed: 1 }],
      sky: { zenith: 0x445566, horizon: 0xccbb99 }, fog: { color: 0xccbb99, near: 40, far: 140 },
      ambientLight: { color: 0xffffff, intensity: 1 },
      sunLight: { color: 0xffffff, intensity: 1, direction: { x: 1, y: 1, z: 1 } },
      sun: { color: 0xffffff, radius: 1 }, haze: { color: 0xffffff, opacity: 0.4, speed: 1 }, accent: 0xf2c230,
      rings: { innerRadius: 80, outerRadius: 110, centerY: -40, tilt: 0.4, opacity: 0.7, bands: [{ from: 0, to: 1, color: 0xd8c8a0 }] },
    }).load(context);
    expect(ringed.root.getObjectByName("sky-rings")).toBeDefined();
    expect(ringed.root.getObjectByName("storm")).toBeUndefined();
    ringed.dispose();
  });
});
