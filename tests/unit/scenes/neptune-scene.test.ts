import { describe, expect, it } from "vitest";
import { Mesh, Raycaster, Vector3, type Object3D } from "three";
import { reachableOnPlatform } from "../../../src/scenes/planets/_giant-platform/index.ts";
import { neptuneScene } from "../../../src/scenes/planets/neptune/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

describe("Neptune scene", () => {
  it("connects every NPC to spawn across both deck levels", async () => {
    const scene = await neptuneScene.load(context);
    expect(neptuneScene.id).toBe("neptune");
    expect(neptuneScene.planetId).toBe("neptune");
    expect(Object.keys(scene.npcSpawns).sort()).toEqual(["npc-1", "npc-2", "npc-3", "npc-4", "npc-5"]);
    const { collision, playerSpawn } = scene;
    expect(collision.isBlocked(playerSpawn.position.x, playerSpawn.position.z, 0.3, playerSpawn.position.y)).toBe(false);
    for (const point of Object.values(scene.npcSpawns)) {
      expect(collision.groundHeight(point.position.x, point.position.z)).toBe(point.position.y);
      expect(collision.isBlocked(point.position.x, point.position.z, 0.3, point.position.y)).toBe(false);
      expect(reachableOnPlatform(collision, playerSpawn.position, point.position)).toBe(true);
    }
    expect(scene.npcSpawns["npc-1"]!.position.y).toBe(1.5);
    scene.dispose();
  });

  it("blocks railings and has no ground beyond the deck", async () => {
    const scene = await neptuneScene.load(context);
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
    scene.dispose();
  });

  it("shows faint rings with Adams arcs, Triton and a dark spot within the camera range and budget", async () => {
    const scene = await neptuneScene.load(context);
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
    expect(scene.root.getObjectByName("storm")).toBeDefined();

    // Rings and arcs: a tilted arch (not near-vertical) rising towards the equator (+Z), inside the far plane.
    for (const name of ["sky-rings", "sky-adams-arcs"]) {
      const mesh = scene.root.getObjectByName(name) as Mesh;
      expect(mesh).toBeDefined();
      const pos = mesh.geometry.getAttribute("position"), v = new Vector3();
      let maxDistance = 0, highest = -Infinity, highestZ = 0;
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
        if (v.y > -18) maxDistance = Math.max(maxDistance, v.length());
        if (v.y > highest) { highest = v.y; highestZ = v.z; }
      }
      expect(highest).toBeGreaterThan(20);
      expect(highestZ).toBeGreaterThan(highest);
      expect(maxDistance).toBeLessThan(135);
    }
    const rings = scene.root.getObjectByName("sky-rings")!;
    expect(Math.abs(rings.rotation.x)).toBeLessThan(Math.PI / 4);

    const triton = scene.root.getObjectByName("sky-triton")!;
    expect(triton).toBeDefined();
    const tritonPos = triton.getWorldPosition(new Vector3());
    expect(tritonPos.y).toBeGreaterThan(10);
    expect(tritonPos.length()).toBeLessThan(118);

    // Fast winds: the white methane-ice streaks drift in opposite directions north and south of the platform.
    const north = scene.root.getObjectByName("cloud-streaks-north")!, south = scene.root.getObjectByName("cloud-streaks-south")!;
    scene.update?.(0.016, 1);
    const northX = north.position.x, southX = south.position.x;
    scene.update?.(0.016, 2);
    const drift = (now: number, before: number) => ((((now - before) % 96) + 144) % 96) - 48;
    expect(drift(north.position.x, northX)).toBeGreaterThan(3);
    expect(drift(south.position.x, southX)).toBeLessThan(-6);
    scene.dispose();
  });

  it("keeps far decoration out of line-of-sight raycasts while the deck stays hittable", async () => {
    const scene = await neptuneScene.load(context);
    const decorative = [
      "sky-dome", "sun-disc", "sun-halo", "sky-rings", "sky-adams-arcs", "sky-triton", "triton-disc",
      "haze-below", "storm-core", "storm-collar", "cloud-band-0", "cloud-streaks-north", "cloud-streaks-south",
    ];
    for (const name of decorative) {
      const object: Object3D | undefined = scene.root.getObjectByName(name);
      expect(object, name).toBeDefined();
      object!.traverse((node) => {
        if ((node as Mesh).isMesh) expect(node.raycast, `${name}/${node.name}`).not.toBe(Mesh.prototype.raycast);
      });
    }
    scene.root.updateMatrixWorld(true);
    const hits = new Raycaster(new Vector3(0.25, 20, -3.75), new Vector3(0, -1, 0)).intersectObject(scene.root, true);
    expect(hits[0]?.object.name).toBe("platform-deck");
    scene.dispose();
  });
});
