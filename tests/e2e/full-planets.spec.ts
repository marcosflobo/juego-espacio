import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from './fixtures.ts';

type Localized = { es: string };
type PlanetFile = {
  status?: string;
  planet: { id: string; name: Localized };
  npcs: Array<{ id: string; name: Localized }>;
  questions: Array<{ npcId: string; correctAnswerId: 'a' | 'b' | 'c' }>;
};

const CONTENT_DIR = resolve(import.meta.dirname, '../../data/content');
const UI = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/common/ui.json'), 'utf8')) as Record<string, Localized>;
const DIALOGUE = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/common/dialogue.json'), 'utf8')) as {
  alreadySolved: Localized;
};
const text = (key: string): string => UI[key]!.es;

function playablePlanets(): PlanetFile[] {
  const runtime = readFileSync(resolve(import.meta.dirname, '../../src/scenes/runtime/index.ts'), 'utf8');
  const registeredIds = new Set([...runtime.matchAll(/from\s+["']\.\.\/planets\/([^/"']+)\/index\.ts["']/g)].map((match) => match[1]));
  const planets: PlanetFile[] = [];
  for (const entry of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(CONTENT_DIR, entry.name, 'content.json');
    if (!existsSync(path)) continue;
    const content = JSON.parse(readFileSync(path, 'utf8')) as PlanetFile;
    if (content.status === 'complete' && registeredIds.has(content.planet.id)) planets.push(content);
  }
  return planets.sort((a, b) => a.planet.id.localeCompare(b.planet.id));
}

const PLANETS = playablePlanets();
const BOOT_TIMEOUT = 30_000;
type TeleportResult = { ok: boolean; exploration: string | null; activeNpcId: string | null };
type DebugWithWorld = NonNullable<Window['__game']> & { worldReady(): boolean };

async function openLanding(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#app canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__game ? 'ready' : 'missing')), { timeout: BOOT_TIMEOUT }).toBe('ready');
  await page.evaluate(() => window.__game!.setSeed(3062026));
  await expect(page.getByRole('button', { name: text('landing.start') })).toBeVisible();
}

async function startFromVisibleScreens(page: import('@playwright/test').Page, planet: PlanetFile): Promise<void> {
  await page.getByRole('button', { name: text('landing.start') }).click();
  await expect(page.getByRole('heading', { name: text('avatar.title') })).toBeVisible();
  const avatars = page.locator('.ui-avatar-card');
  await expect(avatars).toHaveCount(6);
  await expect(avatars.first()).toBeVisible();
  await expect(avatars.last()).toBeVisible();
  await avatars.nth(4).click();

  await expect(page.getByRole('heading', { name: text('planet.title') })).toBeVisible();
  const planetButtons = page.locator('.ui-planet-list button');
  await expect(planetButtons).toHaveCount(8);
  const targetPlanet = page.locator(`.ui-planet-list button[data-planet-id="${planet.planet.id}"]`);
  await expect(targetPlanet).toBeVisible();
  await expect(targetPlanet).toBeEnabled();
  await targetPlanet.click();

  await expect(page.locator('.ui-hud-planet')).toHaveText(planet.planet.name.es);
  await expect(page.getByRole('button', { name: text('hud.endGame') })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__game as DebugWithWorld).worldReady()), { timeout: BOOT_TIMEOUT }).toBe(true);
}

async function teleportToNpc(page: import('@playwright/test').Page, npcId: string): Promise<void> {
  const result = await page.evaluate(
    (id) => (window.__game as unknown as { teleportToNpc(value: string): TeleportResult }).teleportToNpc(id),
    npcId,
  );
  expect(result.ok, JSON.stringify(result)).toBe(true);
  expect(result.exploration, JSON.stringify(result)).toBe('conversation');
  expect(result.activeNpcId, JSON.stringify(result)).toBe(npcId);
  await expect(page.getByTestId('ui-conversation')).toBeVisible();
}

function correctAnswerId(planet: PlanetFile, npcId: string): 'a' | 'b' | 'c' {
  const question = planet.questions.find((item) => item.npcId === npcId);
  if (!question) throw new Error(`Missing question for ${npcId}`);
  return question.correctAnswerId;
}

test.describe('complete playable planets through visible UI', () => {
  for (const planet of PLANETS) {
    test(`${planet.planet.id}: meet and solve all five NPCs, finish and verify results`, async ({ page }) => {
      test.setTimeout(120_000);
      await openLanding(page);
      await startFromVisibleScreens(page, planet);

      expect(planet.npcs).toHaveLength(5);
      expect(planet.questions).toHaveLength(5);
      let solvedNpcId = '';
      for (const [index, npc] of planet.npcs.entries()) {
        await teleportToNpc(page, npc.id);
        await expect(page.locator('.ui-npc-bubble')).toBeVisible();
        await expect(page.locator('.ui-conversation-name')).toHaveText(npc.name.es);
        const answerButtons = page.locator('.ui-conversation [data-answer-id]');
        await expect(answerButtons).toHaveCount(3);

        const correct = correctAnswerId(planet, npc.id);
        if (index === 0) {
          solvedNpcId = npc.id;
          const firstOrder = await answerButtons.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.answerId));
          const wrongAnswer = page.locator(`.ui-conversation [data-answer-id]:not([data-answer-id="${correct}"])`).first();
          await wrongAnswer.click();
          await expect(page.locator('.ui-conversation-question')).toBeVisible();
          await expect(answerButtons).toHaveCount(3);
          const retryOrder = await answerButtons.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.answerId));
          expect(retryOrder).toEqual(firstOrder);
          await expect(page.locator('.ui-hud-score')).toHaveText(`${text('hud.score')}: 0`);
        }

        await page.locator(`.ui-conversation [data-answer-id="${correct}"]`).click();
        await expect(page.locator('.ui-conversation-explanation')).not.toBeEmpty();
        await expect(page.getByRole('button', { name: text('conversation.continue') })).toBeVisible();
        await page.getByRole('button', { name: text('conversation.continue') }).click();
        await expect(page.getByTestId('ui-conversation')).toHaveCount(0);
      }

      await teleportToNpc(page, solvedNpcId);
      await expect(page.locator('.ui-npc-bubble')).toContainText(DIALOGUE.alreadySolved.es);
      await expect(page.locator('.ui-conversation-question')).toHaveCount(0);
      await expect(page.locator('.ui-conversation [data-answer-id]')).toHaveCount(0);
      await page.getByRole('button', { name: text('conversation.continue') }).click();
      await expect(page.getByTestId('ui-conversation')).toHaveCount(0);

      const expectedStats: Record<string, string> = {
        [text('stats.score')]: '23',
        [text('stats.npcsEncountered')]: '5',
        [text('stats.npcsDiscovered')]: '5',
        [text('stats.questionsPassed')]: '5',
        [text('stats.firstTryCorrect')]: '4',
        [text('stats.wrongAnswers')]: '1',
        [text('stats.accuracy')]: '83%',
      };
      await expect(page.locator('.ui-hud-score')).toHaveText(`${text('hud.score')}: 23`);
      await page.getByRole('button', { name: text('hud.endGame') }).click();
      await expect(page.getByRole('heading', { name: text('results.title') })).toBeVisible();

      const labels = await page.locator('.ui-stats dt').allTextContents();
      const values = await page.locator('.ui-stats dd').allTextContents();
      const visibleStats = Object.fromEntries(labels.map((label, index) => [label.trim(), values[index]!.trim()]));
      expect(visibleStats).toMatchObject(expectedStats);
      expect(visibleStats[text('stats.playTime')]).toMatch(/^\d{2}:\d{2}$/);
      for (const npc of planet.npcs) await expect(page.locator('.ui-education')).toContainText(npc.name.es);
      await expect(page.locator('.ui-results-summary')).toContainText(planet.planet.name.es);
      await page.getByRole('button', { name: text('results.backToLanding') }).click();
      await expect(page.getByRole('button', { name: text('landing.start') })).toBeVisible();
    });
  }
});
