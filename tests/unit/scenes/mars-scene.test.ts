import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Vector3 } from "three";
import type { PlanetSceneInstance } from "../../../src/contracts/planet-scene.ts";
import { marsScene, reachable } from "../../../src/scenes/planets/mars/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };
describe("Mars scene", () => {
  let scene: PlanetSceneInstance;
  beforeAll(async () => { scene = await marsScene.load(context); });
  afterAll(() => scene.dispose());

  it("connects every NPC to spawn on the collision grid", async () => {
    expect(Object.keys(scene.npcSpawns)).toHaveLength(5);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(reachable(scene.playerSpawn.position, point.position)).toBe(true);
      expect(scene.collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
    }
    expect(reachable(scene.playerSpawn.position, { x: 31, z: 0 })).toBe(false);
  });
  it("blocks the world edge and all rock centres", async () => {
    expect(scene.collision.maxStepHeight).toBe(0.5);
    expect(scene.collision.groundHeight(31, 0)).toBeNull();
    expect(scene.collision.isBlocked(29.9, 0, 0.3, 2)).toBe(true);
    const rocks = scene.root.getObjectByName("rocks") as InstancedMesh;
    expect(rocks.count).toBeGreaterThan(100);
    const matrix = new Matrix4(), position = new Vector3();
    for (let i = 0; i < rocks.count; i++) {
      rocks.getMatrixAt(i, matrix); position.setFromMatrixPosition(matrix);
      const ground = scene.collision.groundHeight(position.x, position.z);
      expect(ground).not.toBeNull();
      expect(scene.collision.isBlocked(position.x, position.z, 0.3, ground!)).toBe(true);
    }
  });
});
