import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const requiredRobotJoints = [
  "root", "base", "body", "arm_L", "hand_L", "arm_R", "hand_R", "head", "antenna",
] as const;

interface RobotVariant {
  id: string;
  base: string;
}

interface ContentData {
  npcs: Array<{ appearanceVariant?: string }>;
}

interface AssetManifest {
  robotVariants: RobotVariant[];
}

function readManifest(): AssetManifest {
  return JSON.parse(readFileSync(path.join(root, "public/assets/manifest.json"), "utf8")) as AssetManifest;
}

function readContents(): Array<{ file: string; data: ContentData }> {
  const contentRoot = path.join(root, "data/content");
  return readdirSync(contentRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const file = path.join(contentRoot, entry.name, "content.json");
      return { file, data: JSON.parse(readFileSync(file, "utf8")) as ContentData };
    });
}

function missingBaseFiles(variants: RobotVariant[], fileExists: (file: string) => boolean): string[] {
  return variants.filter((variant) => !fileExists(variant.base)).map(({ id, base }) => `${id}: ${base}`);
}

function missingAppearanceVariants(variantIds: Set<string>, appearances: string[]): string[] {
  return appearances.filter((appearance) => !variantIds.has(appearance));
}

function missingRigJoints(jointNames: Set<string>): string[] {
  return requiredRobotJoints.filter((joint) => !jointNames.has(joint));
}

describe("F4-02 robot variant contract (ADR-010)", () => {
  it("points every manifest robot variant to an existing base GLB", () => {
    const variants = readManifest().robotVariants;
    expect(variants.length).toBeGreaterThan(0);
    expect(new Set(variants.map(({ id }) => id)).size).toBe(variants.length);

    const missing = missingBaseFiles(variants, (base) => existsSync(path.resolve(root, "public", base)));
    expect(missing, "manifest variants without existing base GLBs").toEqual([]);
  });

  it("includes every appearanceVariant used by planet content", () => {
    const variantIds = new Set(readManifest().robotVariants.map(({ id }) => id));
    const missing: string[] = [];

    for (const { file, data } of readContents()) {
      const appearances = data.npcs.flatMap((npc) => npc.appearanceVariant ? [npc.appearanceVariant] : []);
      missing.push(...missingAppearanceVariants(variantIds, appearances).map((id) => `${file}: ${id}`));
    }

    expect(missing, "content appearanceVariant ids without manifest robotVariants").toEqual([]);
  });

  it("keeps all nine canonical rig joints in every robot base GLB", async () => {
    const io = new NodeIO();
    const variants = readManifest().robotVariants;

    for (const variant of variants) {
      const file = path.resolve(root, "public", variant.base);
      const document = await io.read(file);
      const jointNames = new Set(
        document.getRoot().listSkins().flatMap((skin) => skin.listJoints().map((joint) => joint.getName())),
      );
      const missing = missingRigJoints(jointNames);
      expect(missing, `${variant.id} (${variant.base}) missing rig joints`).toEqual([]);
    }
  });

  it("detects a removed base, an uncovered appearance id and a broken rig joint", () => {
    expect(missingBaseFiles([{ id: "robot-test", base: "missing.glb" }], () => false))
      .toEqual(["robot-test: missing.glb"]);
    expect(missingAppearanceVariants(new Set(["robot-red"]), ["robot-red", "robot-missing"]))
      .toEqual(["robot-missing"]);
    expect(missingRigJoints(new Set(requiredRobotJoints.filter((joint) => joint !== "base"))))
      .toEqual(["base"]);
  });
});
