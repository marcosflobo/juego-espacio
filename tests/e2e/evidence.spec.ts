// Refresh the committed captures explicitly with: CAPTURE_EVIDENCE=1 E2E_PORT=4197 npx playwright test --project=chromium tests/e2e/evidence.spec.ts
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures.ts';

type Localized = { es: string };
type PlanetFile = {
  npcs: Array<{ id: string }>;
  questions: Array<{ npcId: string; correctAnswerId: 'a' | 'b' | 'c' }>;
};

const UI = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/common/ui.json'), 'utf8')) as Record<string, Localized>;
const EARTH = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/content/earth/content.json'), 'utf8')) as PlanetFile;
const JUPITER = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/content/jupiter/content.json'), 'utf8')) as PlanetFile;
const EVIDENCE_DIR = resolve(import.meta.dirname, '../../docs/evidence/f10-01');
const text = (key: string): string => UI[key]!.es;

for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`capture map, rocky and giant conversations, results at ${viewport.width}x${viewport.height}`, async ({ page, browserName }) => {
    test.skip(process.env.CAPTURE_EVIDENCE !== '1', 'Set CAPTURE_EVIDENCE=1 to intentionally refresh committed screenshot evidence.');
    test.skip(browserName !== 'chromium', 'Evidence captures are taken once in Chromium.');
    test.setTimeout(90_000);
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('button', { name: text('landing.start') })).toBeVisible();
    await page.getByRole('button', { name: text('landing.start') }).click();
    await expect(page.locator('.ui-avatar-card')).toHaveCount(6);
    await page.locator('.ui-avatar-card').first().click();
    await expect(page.getByRole('heading', { name: text('planet.title') })).toBeVisible();
    const suffix = `${viewport.width}x${viewport.height}`;
    await page.screenshot({ path: resolve(EVIDENCE_DIR, `chromium-${suffix}-map.png`) });

    await page.locator('.ui-planet-list button[data-planet-id="earth"]').click();
    await expect(page.locator('.ui-hud-planet')).toHaveText('Tierra');
    await expect.poll(() => page.evaluate(() => (window.__game as unknown as { worldReady(): boolean }).worldReady())).toBe(true);
    await openNpc(page, EARTH.npcs[0]!.id);
    await page.screenshot({ path: resolve(EVIDENCE_DIR, `chromium-${suffix}-rocky-conversation.png`) });
    await page.getByRole('button', { name: text('hud.endGame') }).click();
    await expect(page.getByRole('heading', { name: text('results.title') })).toBeVisible();
    await page.screenshot({ path: resolve(EVIDENCE_DIR, `chromium-${suffix}-results.png`) });

    await page.getByRole('button', { name: text('results.newGame') }).click();
    await expect(page.getByRole('heading', { name: text('avatar.title') })).toBeVisible();
    await page.locator('.ui-avatar-card').first().click();
    await expect(page.getByRole('heading', { name: text('planet.title') })).toBeVisible();
    await page.locator('.ui-planet-list button[data-planet-id="jupiter"]').click();
    await expect(page.locator('.ui-hud-planet')).toHaveText('Júpiter');
    await expect.poll(() => page.evaluate(() => (window.__game as unknown as { worldReady(): boolean }).worldReady())).toBe(true);
    await openNpc(page, JUPITER.npcs[0]!.id);
    await page.screenshot({ path: resolve(EVIDENCE_DIR, `chromium-${suffix}-giant-conversation.png`) });
  });
}

async function openNpc(page: import('@playwright/test').Page, npcId: string): Promise<void> {
  const result = await page.evaluate((id) => {
    return (window.__game as unknown as { teleportToNpc(value: string): { ok: boolean; exploration: string | null } }).teleportToNpc(id);
  }, npcId);
  expect(result.ok).toBe(true);
  expect(result.exploration).toBe('conversation');
  await expect(page.getByTestId('ui-conversation')).toBeVisible();
}
