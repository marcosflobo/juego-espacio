import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from './fixtures.ts';

type Localized = { es: string };
type PlanetFile = {
  status?: string;
  planet: { id: string };
  npcs: Array<{ id: string }>;
  questions: Array<{ npcId: string; correctAnswerId: 'a' | 'b' | 'c' }>;
};

const CONTENT_DIR = resolve(import.meta.dirname, '../../data/content');
const UI = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/common/ui.json'), 'utf8')) as Record<string, Localized>;
const text = (key: string): string => UI[key]!.es;
const planets = readdirSync(CONTENT_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => JSON.parse(readFileSync(join(CONTENT_DIR, entry.name, 'content.json'), 'utf8')) as PlanetFile)
  .filter((content) => content.status === 'complete');
const earth = planets.find((planet) => planet.planet.id === 'earth')!;
const firstNpc = earth.npcs[0]!;

test('keyboard-only navigation covers landing, all avatars, map, question dialog, results and return', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: text('landing.start') })).toBeVisible();
  await expect(page.getByRole('button', { name: text('landing.start') })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: text('avatar.title') })).toBeVisible();
  await expect(page.locator('.ui-avatar-card')).toHaveCount(6);

  const visitedAvatars: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press('Tab');
    visitedAvatars.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.avatarId ?? ''));
  }
  expect(visitedAvatars).toEqual(['explorer-1', 'explorer-2', 'explorer-3', 'explorer-4', 'explorer-5', 'explorer-6']);
  const focusIsVisible = await page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.matches(':focus-visible')) return false;
    return getComputedStyle(active).boxShadow !== 'none';
  });
  expect(focusIsVisible).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: text('planet.title') })).toBeVisible();

  let selectedPlanet = '';
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.press('Tab');
    selectedPlanet = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      return active?.dataset.planetId ?? (active?.classList.contains('ui-map-host') ? 'solar-map' : '');
    });
    if (selectedPlanet === 'earth') break;
  }
  expect(selectedPlanet).toBe('earth');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ui-hud-planet')).toContainText('Tierra');
  await expect.poll(() => page.evaluate(() => (window.__game ? window.__game.snapshot().screen : 'missing'))).toBe('exploring');
  await expect.poll(() => page.evaluate(() => (window.__game as unknown as { worldReady(): boolean }).worldReady())).toBe(true);

  const teleport = await page.evaluate((npcId) => {
    const api = window.__game as unknown as { teleportToNpc(id: string): { ok: boolean } };
    return api.teleportToNpc(npcId);
  }, firstNpc.id);
  expect(teleport.ok).toBe(true);
  const conversation = page.getByTestId('ui-conversation');
  await expect(conversation).toBeVisible();
  const closeButton = conversation.locator('.ui-conversation-close');
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(conversation.locator('[data-answer-id]').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(conversation).toHaveCount(0);

  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe('free');
  const secondNpc = earth.npcs[1]!;
  await page.evaluate((npcId) => {
    (window.__game as unknown as { teleportToNpc(id: string): void }).teleportToNpc(npcId);
  }, secondNpc.id);
  await expect(conversation).toBeVisible();
  const answers = conversation.locator('[data-answer-id]');
  const answerIds = await answers.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.answerId));
  const correctIndex = answerIds.indexOf(answerIdForNpc(earth, secondNpc.id));
  expect(correctIndex).toBeGreaterThanOrEqual(0);
  await page.keyboard.press(String(correctIndex + 1));
  await expect(page.getByRole('button', { name: text('conversation.continue') })).toBeVisible();
  for (let index = 0; index < 8; index += 1) {
    const focusedContinue = await page.getByRole('button', { name: text('conversation.continue') }).evaluate(
      (button) => button === document.activeElement,
    );
    if (focusedContinue) break;
    await page.keyboard.press('Tab');
  }
  await expect(page.getByRole('button', { name: text('conversation.continue') })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(conversation).toHaveCount(0);

  const endButton = page.getByRole('button', { name: text('hud.endGame') });
  for (let index = 0; index < 20; index += 1) {
    if (await endButton.evaluate((button) => button === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(endButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: text('results.title') })).toBeVisible();

  const backButton = page.getByRole('button', { name: text('results.backToLanding') });
  for (let index = 0; index < 20; index += 1) {
    if (await backButton.evaluate((button) => button === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(backButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: text('landing.start') })).toBeVisible();
});

function answerIdForNpc(planet: PlanetFile, npcId: string): 'a' | 'b' | 'c' {
  return planet.questions.find((question) => question.npcId === npcId)!.correctAnswerId;
}
