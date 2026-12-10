import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanetContentFile } from '../../src/contracts/content.ts';
import { checkPlanetContent, validateAllContent } from '../../tools/content/validate-content.ts';

const MARS_PATH = resolve(import.meta.dirname, '../../data/content/mars/content.json');
const loadMars = (): PlanetContentFile => JSON.parse(readFileSync(MARS_PATH, 'utf8')) as PlanetContentFile;

function firstQuestion(file: PlanetContentFile) {
  const q = file.questions[0];
  if (!q) throw new Error('mars fixture has no questions');
  return q;
}

describe('repository content', () => {
  it('validates without errors', () => {
    const report = validateAllContent();
    expect(report.errors).toEqual([]);
    expect(report.planets.map((p) => p.id)).toContain('mars');
  });

  it('the unmodified mars file passes the semantic rules', () => {
    expect(checkPlanetContent(loadMars(), 'mars')).toEqual([]);
  });
});

describe('checkPlanetContent catches injected faults', () => {
  it('question npcId not pointing back to its NPC', () => {
    const file = loadMars();
    const q = firstQuestion(file);
    const other = file.npcs.find((n) => n.id !== q.npcId);
    if (!other) throw new Error('mars fixture needs at least two NPCs');
    q.npcId = other.id;
    expect(checkPlanetContent(file, 'mars')).toEqual(
      expect.arrayContaining([expect.stringContaining(`does not point back`)]),
    );
  });

  it('duplicated answer text (case and whitespace insensitive)', () => {
    const file = loadMars();
    const [a, b] = firstQuestion(file).answers;
    if (!a || !b) throw new Error('question needs answers');
    b.text.es = `  ${a.text.es.toUpperCase()} `;
    expect(checkPlanetContent(file, 'mars')).toEqual(
      expect.arrayContaining([expect.stringContaining('duplicated answer texts')]),
    );
  });

  it('wrong planet order', () => {
    const file = loadMars();
    file.planet.order = 3;
    expect(checkPlanetContent(file, 'mars')).toContain('[mars] order must be 4');
  });

  it("status 'complete' with pending reviews", () => {
    const file = loadMars();
    file.status = 'complete';
    file.questions.forEach((q) => (q.review.status = 'pending'));
    const errors = checkPlanetContent(file, 'mars');
    for (const q of file.questions) {
      expect(errors).toContain(`[mars] question ${q.id} is not approved (status pending)`);
    }
  });
});
