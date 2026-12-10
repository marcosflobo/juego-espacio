import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Vector3 } from "three";
import { LANDER, reachable, venusScene } from "../../../src/scenes/planets/venus/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

describe("Venus scene", () => {
  it("connects every NPC to spawn on the collision grid", async () => {
    const scene = await venusScene.load(context);
    expect(scene.root.getObjectByName("drifting-haze")).toBeDefined();
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(reachable(scene.playerSpawn.position, point.position)).toBe(true);
      expect(scene.collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
    }
    expect(reachable(scene.playerSpawn.position, { x: 31, z: 0 })).toBe(false);
    scene.dispose();
  });

  it("blocks the world edge, the lander and all slab centres", async () => {
    const scene = await venusScene.load(context);
    expect(scene.collision.maxStepHeight).toBe(0.5);
    expect(scene.collision.groundHeight(31, 0)).toBeNull();
    expect(scene.collision.isBlocked(29.9, 0, 0.3, 2)).toBe(true);
    expect(scene.collision.isBlocked(LANDER.x, LANDER.z, 0.3, scene.collision.groundHeight(LANDER.x, LANDER.z)!)).toBe(true);
    const rocks = scene.root.getObjectByName("rocks") as InstancedMesh;
    expect(rocks.count).toBeGreaterThan(80);
    const matrix = new Matrix4(), position = new Vector3();
    for (let i = 0; i < rocks.count; i++) {
      rocks.getMatrixAt(i, matrix); position.setFromMatrixPosition(matrix);
      const ground = scene.collision.groundHeight(position.x, position.z);
      expect(ground).not.toBeNull();
      expect(scene.collision.isBlocked(position.x, position.z, 0.3, ground!)).toBe(true);
    }
    scene.dispose();
  });

  it("leaves flat open ground around every NPC for conversation framing", async () => {
    const scene = await venusScene.load(context);
    for (const { position } of Object.values(scene.npcSpawns)) {
      // No solid prop within 2.5 m of the spawn.
      for (let dz = -2.5; dz <= 2.5; dz += 0.25) for (let dx = -2.5; dx <= 2.5; dx += 0.25) {
        if (Math.hypot(dx, dz) > 2.5) continue;
        expect(scene.collision.isBlocked(position.x + dx, position.z + dz, 0, position.y)).toBe(false);
      }
      // At least two compass directions stay walkable and flat (±0.5 m) for 3 m.
      let open = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        let ok = true;
        for (let d = 0.5; d <= 3; d += 0.25) {
          const x = position.x + Math.sin(a) * d, z = position.z + Math.cos(a) * d;
          const ground = scene.collision.groundHeight(x, z);
          if (ground === null || Math.abs(ground - position.y) > 0.5 || scene.collision.isBlocked(x, z, 0.3, ground)) ok = false;
        }
        if (ok) open++;
      }
      expect(open).toBeGreaterThanOrEqual(2);
    }
    scene.dispose();
  });

  it("is deterministic", async () => {
    const [a, b] = await Promise.all([venusScene.load(context), venusScene.load(context)]);
    expect(a.npcSpawns).toEqual(b.npcSpawns);
    const ra = a.root.getObjectByName("rocks") as InstancedMesh, rb = b.root.getObjectByName("rocks") as InstancedMesh;
    expect(Array.from(ra.instanceMatrix.array)).toEqual(Array.from(rb.instanceMatrix.array));
    a.dispose(); b.dispose();
  });
});
