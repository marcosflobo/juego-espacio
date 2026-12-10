import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Vector3 } from "three";
import { earthScene, reachable, STATION, TENT, WATER_Y } from "../../../src/scenes/planets/earth/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

function instancePositions(mesh: InstancedMesh): Vector3[] {
  const matrix = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

describe("Earth scene", () => {
  it("connects every NPC to spawn on the collision grid", async () => {
    const scene = await earthScene.load(context);
    expect(earthScene.planetId).toBe("earth");
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(reachable(scene.playerSpawn.position, point.position)).toBe(true);
      expect(scene.collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
    }
    expect(reachable(scene.playerSpawn.position, { x: -29, z: 29 })).toBe(false);
    scene.dispose();
  });

  it("blocks the world edge and every water cell", async () => {
    const scene = await earthScene.load(context);
    const { collision } = scene;
    expect(collision.maxStepHeight).toBe(0.5);
    expect(collision.groundHeight(31, 0)).toBeNull();
    expect(collision.groundHeight(-31, 0)).toBeNull();
    expect(collision.isBlocked(-29.9, 0, 0.3, 2)).toBe(true);
    expect(collision.isBlocked(0, -29.9, 0.3, 2)).toBe(true);
    let water = 0;
    for (let z = -29.75; z < 30; z += 0.5) for (let x = -29.75; x < 30; x += 0.5) {
      const ground = collision.groundHeight(x, z)!;
      if (ground >= WATER_Y) continue;
      water++;
      expect(collision.isBlocked(x, z, 0, ground)).toBe(true);
    }
    // Sea and inlet cover a sizeable part of the map.
    expect(water).toBeGreaterThan(1500);
    expect(reachable(scene.playerSpawn.position, { x: 27, z: 0 })).toBe(false);
    scene.dispose();
  });

  it("blocks trees, rocks, the weather station and the tent", async () => {
    const scene = await earthScene.load(context);
    const { collision } = scene;
    for (const name of ["tree-trunks", "rocks"]) {
      const mesh = scene.root.getObjectByName(name) as InstancedMesh;
      expect(mesh.count).toBeGreaterThan(name === "rocks" ? 20 : 100);
      for (const p of instancePositions(mesh)) {
        const ground = collision.groundHeight(p.x, p.z) ?? 2;
        expect(collision.isBlocked(p.x, p.z, 0.3, ground)).toBe(true);
      }
    }
    for (const prop of [STATION, TENT]) {
      expect(collision.isBlocked(prop.x, prop.z, 0.3, collision.groundHeight(prop.x, prop.z)!)).toBe(true);
    }
    scene.dispose();
  });

  it("leaves flat open ground and no tall props around every NPC", async () => {
    const scene = await earthScene.load(context);
    const trees = instancePositions(scene.root.getObjectByName("tree-trunks") as InstancedMesh);
    for (const { position } of Object.values(scene.npcSpawns)) {
      expect(trees.every((t) => Math.hypot(t.x - position.x, t.z - position.z) > 2.5)).toBe(true);
      for (const prop of [STATION, TENT]) expect(Math.hypot(prop.x - position.x, prop.z - position.z)).toBeGreaterThan(2.5 + prop.radius);
      for (let dz = -2.5; dz <= 2.5; dz += 0.25) for (let dx = -2.5; dx <= 2.5; dx += 0.25) {
        if (Math.hypot(dx, dz) > 2.5) continue;
        expect(scene.collision.isBlocked(position.x + dx, position.z + dz, 0, position.y)).toBe(false);
      }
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

  it("shows the Sun, the Moon and clouds in the sky", async () => {
    const scene = await earthScene.load(context);
    for (const name of ["sun", "moon", "clouds", "sea-surface", "voxel-terrain", "weather-station"]) {
      expect(scene.root.getObjectByName(name)).toBeDefined();
    }
    expect(scene.root.getObjectByName("moon")!.position.y).toBeGreaterThan(0);
    expect(scene.root.getObjectByName("sun")!.position.y).toBeGreaterThan(0);
    scene.update?.(0.016, 1);
    scene.dispose();
  });

  it("is deterministic", async () => {
    const [a, b] = await Promise.all([earthScene.load(context), earthScene.load(context)]);
    expect(a.npcSpawns).toEqual(b.npcSpawns);
    for (const name of ["tree-trunks", "tree-canopy", "rocks", "grass-tufts"]) {
      const ma = a.root.getObjectByName(name) as InstancedMesh, mb = b.root.getObjectByName(name) as InstancedMesh;
      expect(Array.from(ma.instanceMatrix.array)).toEqual(Array.from(mb.instanceMatrix.array));
    }
    a.dispose(); b.dispose();
  });
});
