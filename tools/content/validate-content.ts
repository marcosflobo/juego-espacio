/**
 * Content validator: JSON Schema + cross-reference + scientific-consistency rules.
 * CLI: `npm run validate:content` (exit code 1 on errors). Also imported by Vitest.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Ajv from 'ajv';
import type { PlanetContentFile, PlanetId } from '../../src/contracts/content.ts';

const ROOT = resolve(import.meta.dirname, '../..');

const EXPECTED: Record<PlanetId, { order: number; classification: string; environment: string }> = {
  mercury: { order: 1, classification: 'terrestrial', environment: 'surface' },
  venus: { order: 2, classification: 'terrestrial', environment: 'surface' },
  earth: { order: 3, classification: 'terrestrial', environment: 'surface' },
  mars: { order: 4, classification: 'terrestrial', environment: 'surface' },
  jupiter: { order: 5, classification: 'gas-giant', environment: 'atmospheric-platform' },
  saturn: { order: 6, classification: 'gas-giant', environment: 'atmospheric-platform' },
  uranus: { order: 7, classification: 'ice-giant', environment: 'atmospheric-platform' },
  neptune: { order: 8, classification: 'ice-giant', environment: 'atmospheric-platform' },
};

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function makeAjv() {
  const ajv = new Ajv({ allErrors: true, strict: true });
  ajv.addSchema(readJson(join(ROOT, 'data/schema/content.schema.json')) as object, 'content');
  ajv.addSchema(readJson(join(ROOT, 'data/schema/dialogue.schema.json')) as object, 'dialogue');
  return ajv;
}

/** Semantic rules the JSON Schema cannot express. Returns human-readable errors. */
export function checkPlanetContent(file: PlanetContentFile, folder: string): string[] {
  const errors: string[] = [];
  const { planet, npcs, questions } = file;
  const err = (msg: string) => errors.push(`[${folder}] ${msg}`);

  if (planet.id !== folder) err(`planet.id "${planet.id}" does not match folder name`);
  const expected = EXPECTED[planet.id];
  if (expected) {
    if (planet.order !== expected.order) err(`order must be ${expected.order}`);
    if (planet.classification !== expected.classification) err(`classification must be ${expected.classification}`);
    if (planet.environment.type !== expected.environment) err(`environment.type must be ${expected.environment}`);
  }

  const npcIds = new Set(npcs.map((n) => n.id));
  const questionIds = new Set(questions.map((q) => q.id));
  if (npcIds.size !== npcs.length) err('duplicate NPC ids');
  if (questionIds.size !== questions.length) err('duplicate question ids');

  const declared = new Set(planet.npcIds);
  for (const id of npcIds) if (!declared.has(id)) err(`NPC ${id} not listed in planet.npcIds`);
  if (file.status === 'complete') {
    for (const id of declared) if (!npcIds.has(id)) err(`planet.npcIds references missing NPC ${id}`);
  }

  const spawnIds = new Set<string>();
  for (const npc of npcs) {
    if (npc.planetId !== planet.id) err(`NPC ${npc.id} has planetId ${npc.planetId}`);
    if (spawnIds.has(npc.spawnId)) err(`spawnId ${npc.spawnId} used twice`);
    spawnIds.add(npc.spawnId);
    const q = questions.find((x) => x.id === npc.questionId);
    if (!q) err(`NPC ${npc.id} references missing question ${npc.questionId}`);
    else if (q.npcId !== npc.id) err(`question ${q.id} npcId ${q.npcId} does not point back to ${npc.id}`);
  }

  for (const q of questions) {
    if (q.planetId !== planet.id) err(`question ${q.id} has planetId ${q.planetId}`);
    if (!npcIds.has(q.npcId)) err(`question ${q.id} references missing NPC ${q.npcId}`);
    const ids = q.answers.map((a) => a.id).sort().join();
    if (ids !== 'a,b,c') err(`question ${q.id} answers must have ids a, b, c exactly once`);
    const texts = new Set(q.answers.map((a) => a.text.es.trim().toLowerCase()));
    if (texts.size !== 3) err(`question ${q.id} has duplicated answer texts`);
    for (const s of q.sources) {
      if (s.accessed > q.verifiedAt) err(`question ${q.id} source accessed after verifiedAt`);
    }
    if (file.status === 'complete' && q.review.status !== 'approved') {
      err(`question ${q.id} is not approved (status ${q.review.status})`);
    }
  }

  if (file.status === 'complete') {
    if (npcs.length !== 5) err(`complete planet needs 5 NPCs, has ${npcs.length}`);
    if (questions.length !== 5) err(`complete planet needs 5 questions, has ${questions.length}`);
  }
  return errors;
}

export interface ValidationReport {
  errors: string[];
  planets: { id: string; status: string; npcs: number; questions: number; approved: number }[];
}

export function validateAllContent(root = ROOT): ValidationReport {
  const ajv = makeAjv();
  const errors: string[] = [];
  const planets: ValidationReport['planets'] = [];

  const dialoguePath = join(root, 'data/common/dialogue.json');
  if (!ajv.validate('dialogue', readJson(dialoguePath))) {
    errors.push(`[common/dialogue] ${ajv.errorsText(ajv.errors)}`);
  }

  const contentDir = join(root, 'data/content');
  const folders = existsSync(contentDir)
    ? readdirSync(contentDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const globalIds = new Map<string, string>();

  for (const folder of folders) {
    const path = join(contentDir, folder, 'content.json');
    if (!existsSync(path)) {
      errors.push(`[${folder}] missing content.json`);
      continue;
    }
    const data = readJson(path);
    if (!ajv.validate('content', data)) {
      errors.push(`[${folder}] schema: ${ajv.errorsText(ajv.errors, { separator: '\n  ' })}`);
      continue;
    }
    const file = data as PlanetContentFile;
    errors.push(...checkPlanetContent(file, folder));
    for (const id of [...file.npcs.map((n) => n.id), ...file.questions.map((q) => q.id)]) {
      const prev = globalIds.get(id);
      if (prev) errors.push(`[${folder}] id ${id} already used in ${prev}`);
      globalIds.set(id, folder);
    }
    planets.push({
      id: folder,
      status: file.status,
      npcs: file.npcs.length,
      questions: file.questions.length,
      approved: file.questions.filter((q) => q.review.status === 'approved').length,
    });
  }
  return { errors, planets };
}

if (import.meta.main) {
  const report = validateAllContent();
  console.table(report.planets);
  if (report.errors.length) {
    console.error(report.errors.join('\n'));
    process.exit(1);
  }
  console.log('Content OK');
}
