#!/usr/bin/env node
// Validates every .glb under the given directories against the pipeline rules
// in docs/art/PIPELINE.md. Usage: node tools/validate/validate-glb.mjs <dir|file>...
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { NodeIO } from '@gltf-transform/core';

const RULES = {
  canonicalJoints: [
    'root', 'hips', 'spine', 'chest', 'neck', 'head',
    'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R',
    'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R',
  ],
  robot: {
    joints: ["root", "body", "head", "antenna", "arm_L", "hand_L", "arm_R", "hand_R", "base"],
    sockets: { socket_head: "head", socket_screen: "head", socket_accessory: "body" },
    clips: ["idle", "turn", "talk"],
    maxTriangles: 3000, maxBytes: 200 * 1024,
    animationsFileName: "robot-animations.glb",
  },
  requiredClips: ['idle', 'walk', 'turn'],
  // Applies to every file containing a skin (except the animations file).
  character: { maxTriangles: 5000, maxBytes: 300 * 1024 },
  // Applies to files with this exact name.
  animations: { fileName: 'animations.glb', maxBytes: 200 * 1024 },
};

const MODE = { POINTS: 0, LINES: 1, LINE_LOOP: 2, LINE_STRIP: 3, TRIANGLES: 4, TRIANGLE_STRIP: 5, TRIANGLE_FAN: 6 };

async function createIO() {
  const io = new NodeIO();
  try {
    const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
    io.registerExtensions(ALL_EXTENSIONS);
  } catch {
    // Extensions package unavailable: files requiring extensions will fail to parse.
  }
  return io;
}

async function findGlbs(target) {
  const info = await stat(target);
  if (info.isFile()) return target.toLowerCase().endsWith('.glb') ? [target] : [];
  const entries = await readdir(target, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  for (const e of entries) out.push(...(await findGlbs(path.join(target, e.name))));
  return out;
}

function primitiveTriangles(prim) {
  const indices = prim.getIndices();
  const count = indices ? indices.getCount() : (prim.getAttribute('POSITION')?.getCount() ?? 0);
  switch (prim.getMode()) {
    case MODE.TRIANGLES: return Math.floor(count / 3);
    case MODE.TRIANGLE_STRIP:
    case MODE.TRIANGLE_FAN: return Math.max(0, count - 2);
    default: return 0;
  }
}

function sameSet(a, b) {
  const sa = new Set(a);
  return a.length === b.length && sa.size === b.length && b.every((x) => sa.has(x));
}

function describeJointDiff(names, joints = RULES.canonicalJoints) {
  const expected = new Set(joints);
  const got = new Set(names);
  const missing = joints.filter((n) => !got.has(n));
  const extra = names.filter((n) => !expected.has(n));
  const parts = [];
  if (missing.length) parts.push(`missing [${missing.join(', ')}]`);
  if (extra.length) parts.push(`unexpected [${extra.join(', ')}]`);
  if (names.length !== got.size) parts.push('duplicated joints');
  return parts.join('; ');
}

async function inspect(io, file) {
  const bytes = (await stat(file)).size;
  const report = { file, bytes, errors: [], warnings: [] };
  let doc;
  try {
    doc = await io.read(file);
  } catch (err) {
    report.errors.push(`parse error: ${err.message}`);
    return report;
  }
  const root = doc.getRoot();

  let triangles = 0;
  let primitives = 0;
  let hasColor0 = true;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      primitives++;
      triangles += primitiveTriangles(prim);
      if (!prim.getAttribute('COLOR_0')) hasColor0 = false;
    }
  }
  const skins = root.listSkins();
  const animations = root.listAnimations();
  Object.assign(report, {
    triangles,
    primitives,
    nodes: root.listNodes().length,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
    joints: skins.map((s) => s.listJoints().map((j) => j.getName())),
    clips: animations.map((a) => a.getName()),
  });

  const basename = path.basename(file);
  const isRobotAnimations = basename === RULES.robot.animationsFileName;
  const isAnimations = basename === RULES.animations.fileName;
  // Distinctive joints identify renamed robot files, including incomplete rigs.
  const isRobot = !isRobotAnimations && (basename === "robot-base.glb" ||
    report.joints.some((names) => names.some((n) => ["body", "base", "antenna"].includes(n))));
  const isCharacter = skins.length > 0 && !isAnimations && !isRobotAnimations && !isRobot;
  report.kind = isRobotAnimations ? "robot-animations" : isRobot ? "robot" : isAnimations ? "animations" : isCharacter ? "character" : "static";

  const jointSet = isRobot || isRobotAnimations ? RULES.robot.joints : RULES.canonicalJoints;
  report.joints.forEach((names, i) => {
    if (!sameSet(names, jointSet)) report.errors.push(`skin ${i}: joints ${describeJointDiff(names, jointSet)}`);
  });

  if (isRobot) {
    const r = RULES.robot;
    if (!skins.length) report.errors.push("robot must contain a skin");
    if (!primitives) report.errors.push("robot must contain mesh primitives");
    if (animations.length) report.errors.push(`robot must not contain animations (found ${report.clips.join(", ")})`);
    if (triangles > r.maxTriangles) report.errors.push(`triangles ${triangles} > ${r.maxTriangles}`);
    if (bytes > r.maxBytes) report.errors.push(`size ${kb(bytes)} > ${kb(r.maxBytes)}`);
    if (!hasColor0) report.errors.push("robot primitive without COLOR_0");
    if (report.materials !== 1) report.errors.push(`robot must have 1 material (found ${report.materials})`);
    if (report.textures) report.errors.push(`robot must not have textures (found ${report.textures})`);
    for (const [name, parent] of Object.entries(r.sockets)) {
      const nodes = root.listNodes().filter((n) => n.getName() === name);
      if (nodes.length !== 1) report.errors.push(`socket ${name}: expected exactly one, found ${nodes.length}`);
      else if (nodes[0].getMesh() || nodes[0].getSkin() || nodes[0].getCamera() || nodes[0].getParentNode()?.getName() !== parent)
        report.errors.push(`socket ${name}: expected empty node parented to ${parent}`);
    }
  }

  if (isRobotAnimations) {
    const r = RULES.robot;
    const roots = root.listNodes().filter((n) => n.getName() === "root");
    if (roots.length !== 1) report.errors.push(`expected one root joint, found ${roots.length}`);
    else {
      const descendants = [];
      const visit = (n) => { descendants.push(n.getName()); n.listChildren().forEach(visit); };
      visit(roots[0]);
      if (!sameSet(descendants, r.joints)) report.errors.push(`joint nodes ${describeJointDiff(descendants, r.joints)}`);
    }
    if (!sameSet(report.clips, r.clips)) report.errors.push(`expected clips [${r.clips.join(", ")}], found [${report.clips.join(", ")}]`);
    const canonical = new Set(r.joints);
    const strayTargets = new Set();
    for (const animation of animations) for (const channel of animation.listChannels()) {
      const name = channel.getTargetNode()?.getName();
      if (!canonical.has(name)) strayTargets.add(`${animation.getName()}:${name}`);
    }
    if (strayTargets.size) report.errors.push(`channels target non-canonical nodes [${[...strayTargets].join(", ")}]`);
    if (root.listMeshes().length) report.errors.push(`must not contain meshes (found ${root.listMeshes().length})`);
    if (bytes > r.maxBytes) report.errors.push(`size ${kb(bytes)} > ${kb(r.maxBytes)}`);
  }

  if (isCharacter) {
    const r = RULES.character;
    if (animations.length) report.errors.push(`character must not contain animations (found ${report.clips.join(', ')})`);
    if (triangles > r.maxTriangles) report.errors.push(`triangles ${triangles} > ${r.maxTriangles}`);
    if (bytes > r.maxBytes) report.errors.push(`size ${kb(bytes)} > ${kb(r.maxBytes)}`);
    if (!hasColor0) report.warnings.push('primitive without COLOR_0 (palette vertex colours expected)');
    if (report.materials > 1) report.warnings.push(`${report.materials} materials (1 expected)`);
    if (report.textures) report.warnings.push(`${report.textures} textures (none expected)`);
  }

  if (isAnimations) {
    const r = RULES.animations;
    const nodeNames = root.listNodes().map((n) => n.getName());
    const missing = RULES.canonicalJoints.filter((n) => !nodeNames.includes(n));
    if (missing.length) report.errors.push(`missing joint nodes [${missing.join(', ')}]`);
    const missingClips = RULES.requiredClips.filter((c) => !report.clips.includes(c));
    if (missingClips.length) report.errors.push(`missing clips [${missingClips.join(', ')}]`);
    const canonical = new Set(RULES.canonicalJoints);
    const strayTargets = new Set();
    for (const anim of animations) {
      for (const ch of anim.listChannels()) {
        const name = ch.getTargetNode()?.getName();
        if (!canonical.has(name)) strayTargets.add(`${anim.getName()}:${name}`);
      }
    }
    if (strayTargets.size) report.errors.push(`channels target non-canonical nodes [${[...strayTargets].join(', ')}]`);
    if (primitives) report.errors.push(`must not contain mesh primitives (found ${primitives})`);
    if (bytes > r.maxBytes) report.errors.push(`size ${kb(bytes)} > ${kb(r.maxBytes)}`);
  }
  return report;
}

const kb = (b) => `${(b / 1024).toFixed(1)} KB`;

function printTable(reports, base) {
  const header = ['file', 'kind', 'size', 'tris', 'nodes', 'mats', 'joints', 'clips', 'status'];
  const rows = reports.map((r) => [
    path.relative(base, r.file) || path.basename(r.file),
    r.kind ?? '-',
    kb(r.bytes),
    String(r.triangles ?? '-'),
    String(r.nodes ?? '-'),
    String(r.materials ?? '-'),
    r.joints ? r.joints.map((j) => j.length).join('+') || '0' : '-',
    r.clips ? r.clips.join(',') || '-' : '-',
    r.errors.length ? 'FAIL' : 'ok',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  console.log(line(header));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  rows.forEach((row) => console.log(line(row)));
}

async function main() {
  const targets = process.argv.slice(2);
  if (!targets.length) {
    console.error('usage: validate-glb.mjs <dir|file>...');
    process.exit(2);
  }
  const files = [];
  for (const t of targets) files.push(...(await findGlbs(t)));
  if (!files.length) {
    console.log(`No .glb files found in ${targets.join(', ')}`);
    return;
  }
  const io = await createIO();
  const reports = [];
  for (const f of files) reports.push(await inspect(io, f));

  const base = targets.length === 1 && (await stat(targets[0])).isDirectory() ? targets[0] : process.cwd();
  printTable(reports, base);
  console.log('');
  for (const r of reports) {
    const name = path.relative(base, r.file) || r.file;
    r.joints?.forEach((names, i) => console.log(`${name}: skin ${i} joints: ${names.join(', ')}`));
    if (r.clips?.length) console.log(`${name}: clips: ${r.clips.join(', ')}`);
    r.warnings.forEach((w) => console.log(`${name}: WARNING ${w}`));
    r.errors.forEach((e) => console.log(`${name}: ERROR ${e}`));
  }
  const failed = reports.filter((r) => r.errors.length).length;
  console.log(`\n${reports.length} file(s) checked, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
