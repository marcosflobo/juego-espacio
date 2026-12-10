import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const DIST = resolve(import.meta.dirname, '../../dist');
const BOOT_TIMEOUT = 20_000;

type ExtendedDebugApi = Window['__game'] & {
  playerPosition: () => { x: number; z: number } | null;
  cameraPosition: () => { x: number; y: number; z: number } | null;
  npcBubbleAnchor: (npcId: string) => { x: number; y: number; visible: boolean } | null;
};

async function openGame(page: Page): Promise<void> {
  await page.goto('/?devinput=1');
  await expect(page.locator('#app canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__game ? 'ready' : 'missing')), { timeout: BOOT_TIMEOUT }).toBe('ready');
  await page.evaluate(() => window.__game!.quickStart('avatar-a', 'mars'));
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().screen), { timeout: BOOT_TIMEOUT }).toBe('exploring');
}

const playerPos = (page: Page) => page.evaluate(() => (window.__game as ExtendedDebugApi).playerPosition());

test.describe('runtime engine', () => {
  test('loads and renders with a clean console', async ({ page }) => {
    await openGame(page);
    const stats = await page.evaluate(() => window.__game!.frameStats());
    expect(stats.drawCalls).toBeGreaterThan(0);
    expect(stats.triangles).toBeGreaterThan(0);
  });

  test('holding ArrowUp moves the player forward', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => window.__game!.teleport(0.4, 2.5));
    const start = await playerPos(page);
    expect(start).not.toBeNull();

    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => {
      const p = await playerPos(page);
      if (!p || !start) return 0;
      return Math.hypot(p.x - start.x, p.z - start.z);
    }).toBeGreaterThan(1);
    await page.keyboard.up('ArrowUp');
  });

  test('the world edge blocks the player', async ({ page }) => {
    // Scene-agnostic: every CollisionProvider must block out-of-bounds cells (contract planet-scene.ts).
    await openGame(page);
    await page.evaluate(() => window.__game!.teleport(0, 26));

    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(2500);
    await page.keyboard.up('ArrowUp');

    const end = await playerPos(page);
    expect(end).not.toBeNull();
    expect((end as { x: number; z: number }).z).toBeLessThan(30);
  });

  test('conversation framing and camera restore for different robot variants', async ({ page }, testInfo) => {
    await openGame(page);

    const baselineCamera = await page.evaluate(() => (window.__game as ExtendedDebugApi).cameraPosition());
    expect(baselineCamera).not.toBeNull();

    for (const npcId of ['mars-npc-01', 'mars-npc-02']) {
      await page.evaluate((id) => window.__game!.teleportToNpc(id), npcId);
      await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration), { timeout: BOOT_TIMEOUT }).toBe('conversation');
      await expect.poll(() => page.evaluate(() => window.__game!.snapshot().activeNpcId), { timeout: BOOT_TIMEOUT }).toBe(npcId);

      const cameraDuring = await page.evaluate(() => (window.__game as ExtendedDebugApi).cameraPosition());
      expect(cameraDuring).not.toBeNull();
      if (cameraDuring && baselineCamera) {
        const dist = Math.hypot(cameraDuring.x - baselineCamera.x, cameraDuring.y - baselineCamera.y, cameraDuring.z - baselineCamera.z);
        expect(dist).toBeGreaterThan(0.35);
      }

      // The camera blends into the conversation framing; wait until the bubble anchor is on screen.
      await expect
        .poll(() => page.evaluate((id) => (window.__game as ExtendedDebugApi).npcBubbleAnchor(id)?.visible ?? false, npcId), { timeout: 5_000 })
        .toBe(true);
      const anchor = await page.evaluate((id) => (window.__game as ExtendedDebugApi).npcBubbleAnchor(id), npcId);
      expect(anchor).not.toBeNull();
      expect(anchor?.y ?? 0).toBeLessThan(1080 * 0.65);

      await page.screenshot({ path: testInfo.outputPath('conversation-' + npcId + '.png') });

      await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration), { timeout: BOOT_TIMEOUT }).toBe('free');

      const afterClose = await page.evaluate(() => (window.__game as ExtendedDebugApi).cameraPosition());
      expect(afterClose).not.toBeNull();
      if (afterClose && cameraDuring) {
        const distBack = Math.hypot(afterClose.x - cameraDuring.x, afterClose.y - cameraDuring.y, afterClose.z - cameraDuring.z);
        expect(distBack).toBeGreaterThan(0.25);
      }
    }
  });

  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    test('screenshot at ' + size.width + 'x' + size.height, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await openGame(page);
      const canvas = await page.locator('#app canvas').boundingBox();
      expect(canvas?.width).toBe(size.width);
      expect(canvas?.height).toBe(size.height);
      await page.screenshot({ path: testInfo.outputPath('runtime-' + size.width + 'x' + size.height + '.png') });
    });
  }
});

test('the production build references no external URLs', () => {
  const ALLOWED = /^https?:\/\/(localhost|127\.0\.0\.1|science\.nasa\.gov|nssdc\.gsfc\.nasa\.gov|www\.esa\.int)([:/]|$)|^http:\/\/www\.w3\.org\//;
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|html)$/.test(e.name)) files.push(p);
    }
  };
  walk(DIST);
  expect(files.length).toBeGreaterThan(0);
  const external = files.flatMap((f) =>
    (readFileSync(f, 'utf8').match(/https?:\/\/[^\s"'<>]+/g) ?? [])
      .filter((u) => !ALLOWED.test(u))
      .map((u) => f + ': ' + u),
  );
  expect(external).toEqual([]);
});
