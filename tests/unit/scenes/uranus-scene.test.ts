import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Raycaster, Vector3, type Mesh, type Object3D } from "three";
import type { PlanetSceneInstance } from "../../../src/contracts/planet-scene.ts";
import { reachableOnPlatform } from "../../../src/scenes/planets/_giant-platform/index.ts";
import { uranusScene } from "../../../src/scenes/planets/uranus/index.ts";

const context = { assetUrl: (path: string) => path, loadGltf: async () => { throw new Error("No external assets"); } };

describe("Uranus scene", () => {
  let scene: PlanetSceneInstance;
  beforeAll(async () => { scene = await uranusScene.load(context); });
  afterAll(() => scene.dispose());

  it("connects every NPC to spawn across both deck levels", async () => {
    expect(uranusScene.id).toBe("uranus");
    expect(uranusScene.planetId).toBe("uranus");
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

  it("shows near-vertical rings rising from the east and west horizons, moons and bright clouds", async () => {
    scene.update?.(0.016, 12);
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
    // The ring plane is within 15° of vertical and contains the east-west axis.
    const normal = new Vector3(0, 1, 0).transformDirection(rings.matrixWorld);
    expect(Math.abs(normal.y)).toBeLessThan(Math.sin((15 * Math.PI) / 180));
    expect(Math.abs(normal.x)).toBeLessThan(1e-6);
    const pos = rings.geometry.getAttribute("position"), v = new Vector3();
    let maxDistance = 0, highest = -Infinity, eastHorizon = false, westHorizon = false;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(rings.matrixWorld);
      if (v.y > -18) maxDistance = Math.max(maxDistance, v.length());
      highest = Math.max(highest, v.y);
      if (Math.abs(v.y) < 3 && Math.abs(v.z) < 20) {
        if (v.x > 60) eastHorizon = true;
        if (v.x < -60) westHorizon = true;
      }
    }
    expect(highest).toBeGreaterThan(40);
    expect(eastHorizon && westHorizon).toBe(true);
    expect(maxDistance).toBeLessThan(118);

    for (const name of ["sky-moon-ariel", "sky-moon-miranda"]) {
      const moon = scene.root.getObjectByName(name)!;
      const p = moon.getWorldPosition(new Vector3());
      expect(p.y).toBeGreaterThan(10);
      expect(p.length()).toBeLessThan(118);
    }
    const sun = scene.root.getObjectByName("sun-disc")!.getWorldPosition(new Vector3());
    // Sun low in the north, near Uranus's sunward pole.
    expect(sun.z).toBeLessThan(0);
    expect(sun.y).toBeGreaterThan(0);
    expect(scene.root.getObjectByName("bright-clouds")!.children.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps decorative far objects out of raycasts but the platform hittable", async () => {
    scene.root.updateMatrixWorld(true);
    const decorative: Object3D[] = [];
    scene.root.traverse((node) => {
      if (/^(sky-|sun-|cloud-band|haze-below|bright-cloud)/.test(node.name)) decorative.push(node);
    });
    for (const name of ["sky-dome", "sun-disc", "sun-halo", "sky-rings", "sky-moon-ariel", "sky-moon-miranda", "haze-below", "bright-cloud-0"]) {
      expect(decorative.map((node) => node.name)).toContain(name);
    }
    const raycaster = new Raycaster();
    for (const node of decorative) {
      const hits: unknown[] = [];
      raycaster.set(new Vector3(0, 0, 0), new Vector3(0, 1, 0));
      node.raycast(raycaster, hits as never);
      expect(hits).toHaveLength(0);
    }
    raycaster.set(new Vector3(0.25, 5, -3.75), new Vector3(0, -1, 0));
    const deckHits = raycaster.intersectObject(scene.root, true);
    expect(deckHits.length).toBeGreaterThan(0);
    expect(deckHits.every((hit) => !/^(sky-|sun-|cloud-band|haze-below|bright-cloud)/.test(hit.object.name))).toBe(true);
  });
});
