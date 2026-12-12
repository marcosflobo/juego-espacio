import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Vector3, type Mesh } from "three";
import type { PlanetSceneInstance } from "../../../src/contracts/planet-scene.ts";
import { reachableOnPlatform } from "../../../src/scenes/planets/_giant-platform/index.ts";
import { saturnScene } from "../../../src/scenes/planets/saturn/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

describe("Saturn scene", () => {
  let scene: PlanetSceneInstance;
  beforeAll(async () => { scene = await saturnScene.load(context); });
  afterAll(() => scene.dispose());

  it("connects every NPC to spawn across both deck levels", async () => {
    expect(saturnScene.id).toBe("saturn");
    expect(saturnScene.planetId).toBe("saturn");
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    const { collision, playerSpawn } = scene;
    expect(collision.isBlocked(playerSpawn.position.x, playerSpawn.position.z, 0.3, playerSpawn.position.y)).toBe(false);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(collision.groundHeight(point.position.x, point.position.z)).toBe(point.position.y);
      expect(collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
      expect(reachableOnPlatform(collision, playerSpawn.position, point.position)).toBe(true);
    }
    expect(scene.npcSpawns["npc-1"]!.position.y).toBe(1.5);
  });

  it("blocks railings and has no ground beyond the deck", async () => {
    const { collision } = scene;
    expect(collision.maxStepHeight).toBe(0.5);
    for (const [x, z] of [[20, 0], [0, -20], [-16.5, 3], [14, 14], [0, 40], [60, -80]] as const) {
      expect(collision.groundHeight(x, z)).toBeNull();
      expect(collision.isBlocked(x, z, 0.3, 0)).toBe(true);
    }
    for (const [x, z, y] of [[14.75, 0, 0], [-14.75, 0, 0], [0, 14.75, 0], [5, -14.75, 1.5], [12.75, 12.75, 0]] as const) {
      expect(collision.groundHeight(x, z)).toBe(y);
      expect(collision.isBlocked(x, z, 0.3, y)).toBe(true);
    }
    expect(reachableOnPlatform(collision, scene.playerSpawn.position, { x: 15.25, z: 0 })).toBe(false);
  });

  it("shows rings and Titan in the southern sky within the camera range, without a Jupiter-style storm", async () => {
    scene.root.updateMatrixWorld(true);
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
    expect(scene.root.getObjectByName("storm")).toBeUndefined();

    const rings = scene.root.getObjectByName("sky-rings") as Mesh;
    expect(rings).toBeDefined();
    const pos = rings.geometry.getAttribute("position"), v = new Vector3();
    let maxDistance = 0, highest = -Infinity, highestZ = 0;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(rings.matrixWorld);
      if (v.y > -20) maxDistance = Math.max(maxDistance, v.length());
      if (v.y > highest) { highest = v.y; highestZ = v.z; }
    }
    // The arch rises well above the deck towards the equator (+Z) and stays inside the 150 m far plane
    // wherever it is above the cloud deck (the far side of the ring is hidden below the clouds).
    expect(highest).toBeGreaterThan(25);
    expect(highestZ).toBeGreaterThan(0);
    expect(maxDistance).toBeLessThan(135);

    const titan = scene.root.getObjectByName("sky-titan")!;
    expect(titan).toBeDefined();
    const titanPos = titan.getWorldPosition(new Vector3());
    expect(titanPos.y).toBeGreaterThan(0);
    expect(titanPos.length()).toBeLessThan(118);
    scene.update?.(0.016, 12);
  });
});
