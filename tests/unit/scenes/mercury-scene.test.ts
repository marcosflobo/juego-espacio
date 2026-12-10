import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Raycaster, Vector3 } from "three";
import {
  BIG_CRATER, LANDER, mercuryScene, PLAYER, RAMPS, reachable, scarpLineZ, SCARP_HEIGHT, SUN_DIR,
} from "../../../src/scenes/planets/mercury/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

function instancePositions(mesh: InstancedMesh): Vector3[] {
  const matrix = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

describe("Mercury scene", () => {
  it("connects every NPC to spawn on the collision grid", async () => {
    const scene = await mercuryScene.load(context);
    expect(mercuryScene.planetId).toBe("mercury");
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(reachable(scene.playerSpawn.position, point.position)).toBe(true);
      expect(scene.collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
    }
    expect(reachable(scene.playerSpawn.position, { x: 31, z: 0 })).toBe(false);
    scene.dispose();
  });

  it("blocks the world edge", async () => {
    const { collision, dispose } = await mercuryScene.load(context);
    expect(collision.maxStepHeight).toBe(0.5);
    for (const [x, z] of [[31, 0], [-31, 0], [0, 31], [0, -31]] as const) expect(collision.groundHeight(x, z)).toBeNull();
    for (const [x, z] of [[29.9, 0], [-29.9, 0], [0, 29.9], [0, -29.9]] as const) expect(collision.isBlocked(x, z, 0.3, 3)).toBe(true);
    dispose();
  });

  it("makes the lobate scarp a cliff that can only be crossed at its ramps", async () => {
    const scene = await mercuryScene.load(context);
    const { collision } = scene;
    const north = scene.npcSpawns["npc-4"]!.position;
    expect(north.z).toBeGreaterThan(scarpLineZ(north.x));
    expect(reachable(PLAYER, north)).toBe(true);
    expect(reachable(PLAYER, north, { ramps: false })).toBe(false);
    let cliffs = 0;
    for (let x = -29.75; x < 30; x += 0.5) {
      const z = scarpLineZ(x);
      const below = collision.groundHeight(x, z - 1)!, above = collision.groundHeight(x, z + 1)!;
      if (RAMPS.some((r) => Math.abs(x - r.x) < r.halfWidth + 0.5)) continue;
      expect(above - below).toBeGreaterThanOrEqual(1);
      cliffs++;
    }
    expect(cliffs).toBeGreaterThan(100);
    // Along each ramp centre every 0.5 m step is climbable, from the plain to the top of the scarp.
    for (const ramp of RAMPS) {
      const top = scarpLineZ(ramp.x) + 0.5;
      let previous = collision.groundHeight(ramp.x, top - 6)!;
      for (let z = top - 5.5; z <= top; z += 0.5) {
        const h = collision.groundHeight(ramp.x, z)!;
        expect(Math.abs(h - previous)).toBeLessThanOrEqual(0.5);
        previous = h;
      }
      expect(previous - collision.groundHeight(ramp.x, top - 6)!).toBeCloseTo(SCARP_HEIGHT * 0.5);
    }
    scene.dispose();
  });

  it("carves craters, including a big one with a central peak", async () => {
    const { collision, dispose } = await mercuryScene.load(context);
    const rim = collision.groundHeight(BIG_CRATER.x + BIG_CRATER.r * 1.02, BIG_CRATER.z)!;
    const floor = collision.groundHeight(BIG_CRATER.x + BIG_CRATER.r * 0.35, BIG_CRATER.z)!;
    const peak = collision.groundHeight(BIG_CRATER.x, BIG_CRATER.z)!;
    expect(rim - floor).toBeGreaterThanOrEqual(2.5);
    expect(peak - floor).toBeGreaterThanOrEqual(1);
    dispose();
  });

  it("blocks rocks and the lander", async () => {
    const scene = await mercuryScene.load(context);
    const { collision } = scene;
    const rocks = scene.root.getObjectByName("rocks") as InstancedMesh;
    expect(rocks.count).toBeGreaterThan(60);
    for (const p of instancePositions(rocks)) {
      const ground = collision.groundHeight(p.x, p.z);
      expect(ground).not.toBeNull();
      expect(collision.isBlocked(p.x, p.z, 0.3, ground!)).toBe(true);
    }
    expect(collision.isBlocked(LANDER.x, LANDER.z, 0.3, collision.groundHeight(LANDER.x, LANDER.z)!)).toBe(true);
    scene.dispose();
  });

  it("leaves flat open ground and no tall props around every NPC", async () => {
    const scene = await mercuryScene.load(context);
    for (const { position } of Object.values(scene.npcSpawns)) {
      expect(Math.hypot(LANDER.x - position.x, LANDER.z - position.z)).toBeGreaterThan(2.5 + LANDER.radius);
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

  it("has a black, fog-free sky with stars and a low Sun, and no raycasts on far decoration", async () => {
    const scene = await mercuryScene.load(context);
    expect(scene.environment.background).toBe(0x000000);
    expect(scene.environment.fog).toBeUndefined();
    const sun = scene.root.getObjectByName("sun")!;
    expect(sun.position.y).toBeGreaterThan(0);
    expect(SUN_DIR.y).toBeLessThan(0.3);
    for (const name of ["stars", "sun", "basin-rim-horizon", "surrounding-plains"]) {
      const hits: unknown[] = [];
      scene.root.getObjectByName(name)!.raycast({} as never, hits as never);
      expect(hits).toHaveLength(0);
    }
    scene.dispose();
  });

  it("answers line-of-sight raycasts against the terrain columns", async () => {
    const scene = await mercuryScene.load(context);
    const ground = scene.collision.groundHeight(PLAYER.x, PLAYER.z)!;
    const raycaster = new Raycaster();
    raycaster.set(new Vector3(PLAYER.x, ground + 2, PLAYER.z), new Vector3(0, -1, 0));
    const down = raycaster.intersectObject(scene.root, true);
    expect(down).toHaveLength(1);
    expect(down[0]!.distance).toBeCloseTo(2, 0);
    raycaster.set(new Vector3(PLAYER.x, ground + 1.5, PLAYER.z), new Vector3(0, 0, 1));
    raycaster.far = 4;
    expect(raycaster.intersectObject(scene.root, true)).toHaveLength(0);
    // Looking north at chest height from the foot of the scarp hits the cliff.
    const x = RAMPS[0].x + 6, z = scarpLineZ(x) - 1;
    raycaster.set(new Vector3(x, scene.collision.groundHeight(x, z)! + 0.5, z), new Vector3(0, 0, 1));
    raycaster.far = 3;
    expect(raycaster.intersectObject(scene.root, true).length).toBeGreaterThan(0);
    scene.dispose();
  });

  it("is deterministic", async () => {
    const [a, b] = await Promise.all([mercuryScene.load(context), mercuryScene.load(context)]);
    expect(a.npcSpawns).toEqual(b.npcSpawns);
    const ra = a.root.getObjectByName("rocks") as InstancedMesh, rb = b.root.getObjectByName("rocks") as InstancedMesh;
    expect(Array.from(ra.instanceMatrix.array)).toEqual(Array.from(rb.instanceMatrix.array));
    for (let z = -29.75; z < 30; z += 2) for (let x = -29.75; x < 30; x += 2) {
      expect(a.collision.groundHeight(x, z)).toBe(b.collision.groundHeight(x, z));
    }
    a.dispose(); b.dispose();
  });
});
