import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import type { SpikeRockInfo } from '../../src/spike/debugApi.ts';
import { expect, test } from './fixtures.ts';

const DIST = resolve(import.meta.dirname, '../../dist');
const GLB_TIMEOUT = 20_000;

async function openSpike(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#app canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__spike?.stats().characterSource ?? 'missing'), { timeout: GLB_TIMEOUT })
    .toBe('glb');
}

const playerPos = (page: Page) => page.evaluate(() => ({ x: window.__spike!.player.x, z: window.__spike!.player.z }));

test.describe('engine spike', () => {
  test('loads the real GLB characters with a clean console', async ({ page }) => {
    await openSpike(page);
    const stats = await page.evaluate(() => window.__spike!.stats());
    expect(stats.drawCalls).toBeGreaterThan(0);
    expect(stats.triangles).toBeGreaterThan(0);
  });

  test('holding ArrowUp moves the player forward', async ({ page }) => {
    await openSpike(page);
    const start = await playerPos(page);
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => {
      const p = await playerPos(page);
      return Math.hypot(p.x - start.x, p.z - start.z);
    }).toBeGreaterThan(1);
    await page.keyboard.up('ArrowUp');
  });

  test('a rock blocks the player', async ({ page }) => {
    await openSpike(page);
    const APPROACH = 1.5;
    // Pick a rock with a flat, rock-free run-up from -Z so only the rock can stop the player.
    const target = await page.evaluate((approach) => {
      const api = window.__spike!;
      const rocks = api.rocks();
      const halfW = (api.terrain.width / 2) - 4;
      const halfD = (api.terrain.depth / 2) - 4;
      return (
        rocks.find((r) => {
          if (Math.abs(r.x) > halfW || Math.abs(r.z) > halfD) return false;
          const startZ = r.z - r.halfSize - approach;
          const h0 = api.heightAt(r.x, startZ);
          for (let z = startZ; z < r.z - r.halfSize - 0.05; z += 0.1) {
            for (const dx of [-0.35, 0, 0.35]) if (api.heightAt(r.x + dx, z) !== h0) return false;
          }
          return !rocks.some(
            (o) => o !== r && Math.abs(o.x - r.x) < o.halfSize + 1 && o.z < r.z && o.z + o.halfSize > startZ - 1,
          );
        }) ?? null
      );
    }, APPROACH);
    expect(target, 'no rock with a clear flat approach found').not.toBeNull();
    const rock = target as SpikeRockInfo;
    const face = rock.z - rock.halfSize;

    await page.evaluate(([x, z]) => window.__spike!.teleport(x!, z!, 0), [rock.x, face - APPROACH]);
    await expect.poll(async () => (await playerPos(page)).z).toBeCloseTo(face - APPROACH, 1);

    await page.keyboard.down('ArrowUp');
    // Reach the rock face (player radius 0.3) ...
    await expect.poll(async () => (await playerPos(page)).z).toBeGreaterThan(face - 0.5);
    // ... then keep pushing for a fixed hold duration (≈4.8 m of travel at full speed).
    await page.waitForTimeout(1500);
    const end = await playerPos(page);
    await page.keyboard.up('ArrowUp');

    expect(end.z).toBeLessThan(face);
    expect(Math.abs(end.x - rock.x)).toBeLessThan(rock.halfSize);
  });

  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    test(`screenshot at ${size.width}x${size.height}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await openSpike(page);
      const canvas = await page.locator('#app canvas').boundingBox();
      expect(canvas?.width).toBe(size.width);
      expect(canvas?.height).toBe(size.height);
      await page.screenshot({ path: testInfo.outputPath(`spike-${size.width}x${size.height}.png`) });
    });
  }
});

test('the production build references no external URLs', () => {
  // XML namespace identifiers are never fetched.
  const ALLOWED = /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)|^http:\/\/www\.w3\.org\//;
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
    (readFileSync(f, 'utf8').match(/https?:\/\/[^\s"'`)<>]+/g) ?? [])
      .filter((u) => !ALLOWED.test(u))
      .map((u) => `${f}: ${u}`),
  );
  expect(external).toEqual([]);
});
