import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import type { PlanetId } from '../../src/contracts/content.ts';
import { expect, test } from './fixtures.ts';

const DIST = resolve(import.meta.dirname, '../../dist');
const BOOT_TIMEOUT = 20_000;

interface FramingReport {
  npcId: string;
  viewport: { width: number; height: number };
  npcHead: { x: number; y: number; visible: boolean } | null;
  npcBodyCenter: { x: number; y: number; visible: boolean } | null;
  avatarCenter: { x: number; y: number; visible: boolean } | null;
  npcBodyBox: { area: number; height: number } | null;
  overlapRatio: number;
  cameraGroundClearance: number | null;
  cameraAboveGround: boolean;
  lineOfSightClear: boolean;
  lineOfSightFraction: number;
  lineOfSightHeadClear: boolean;
  pitchDeg: number;
  skyVisible: boolean;
  avatarAboveWindow: boolean;
  npcHeightRatio: number;
  npcLargeEnough: boolean;
  npcHeadBelowHud: boolean;
  cameraSettled: boolean;
  cameraPositionError: number;
  cameraOrientationErrorDeg: number;
  npcInUpper60: boolean;
  npcOnScreen: boolean;
  avatarOnScreen: boolean;
  passes: boolean;
}

type ExtendedDebugApi = Omit<NonNullable<Window['__game']>, 'teleportToNpc'> & {
  teleportToNpc: (npcId: string) => {
    ok: boolean;
    reason: string | null;
    npcId: string;
    exploration: string | null;
    activeNpcId: string | null;
    targetDistance: number | null;
    nearestOtherDistance: number | null;
  };
  worldReady: () => boolean;
  playerPosition: () => { x: number; z: number } | null;
  cameraPosition: () => { x: number; y: number; z: number } | null;
  npcBubbleAnchor: (npcId: string) => { x: number; y: number; visible: boolean } | null;
  framingReport: (npcId: string) => FramingReport | null;
  closeConversation: (npcId: string) => void;
  settleCamera: () => FramingReport | null;
};

interface PlanetEntry {
  status?: string;
  planet?: { id?: PlanetId };
  npcs?: Array<{ id?: string }>;
}

interface PlayablePlanet {
  id: PlanetId;
  npcIds: string[];
}

function loadPlayablePlanets(): PlayablePlanet[] {
  const contentRoot = resolve(import.meta.dirname, '../../data/content');
  const runtimeRegistry = readFileSync(resolve(import.meta.dirname, '../../src/scenes/runtime/index.ts'), 'utf8');
  const registeredSceneIds = new Set(
    [...runtimeRegistry.matchAll(/from\s+['"]\.\.\/planets\/([^/'"]+)\/index\.ts['"]/g)]
      .map((match) => match[1])
      .filter((id): id is string => Boolean(id)),
  );
  const planets: PlayablePlanet[] = [];
  for (const entry of readdirSync(contentRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(contentRoot, entry.name, 'content.json');
    if (!existsSync(path)) continue;
    const content = JSON.parse(readFileSync(path, 'utf8')) as PlanetEntry;
    if (content.status !== 'complete') continue;
    const planetId = content.planet?.id;
    if (!planetId || !registeredSceneIds.has(planetId)) continue;
    const npcIds = (content.npcs ?? []).map((npc) => npc.id).filter((id): id is string => Boolean(id));
    if (npcIds.length > 0) {
      planets.push({ id: planetId, npcIds });
    }
  }
  planets.sort((a, b) => a.id.localeCompare(b.id));
  return planets;
}

const PLAYABLE_PLANETS = loadPlayablePlanets();
const FRAMING_VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
] as const;

async function openGame(page: Page, planetId: PlanetId = 'mars' as PlanetId): Promise<void> {
  await page.goto('/?devinput=1');
  await expect(page.locator('#app canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__game ? 'ready' : 'missing')), { timeout: BOOT_TIMEOUT }).toBe('ready');
  await page.evaluate(() => window.__game!.setSeed(3062026));
  const before = await page.evaluate(() => window.__game!.snapshot());
  const starting = page.evaluate((id) => window.__game!.quickStart('explorer-1', id), planetId);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race([
    starting.then(() => ({ started: true as const }), (error: unknown) => ({ started: false as const, error: String(error) })),
    new Promise<{ started: false; timedOut: true }>((resolveTimeout) => {
      timeout = setTimeout(() => resolveTimeout({ started: false, timedOut: true }), BOOT_TIMEOUT);
    }),
  ]);
  if (timeout) clearTimeout(timeout);
  if (!outcome.started) {
    const after = await page.evaluate(() => window.__game!.snapshot()).catch(() => null);
    throw new Error(`quickStart failed for ${planetId}; before=${JSON.stringify(before)}; after=${JSON.stringify(after)}; ${'timedOut' in outcome ? 'timed out' : outcome.error}`);
  }
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().screen), { timeout: BOOT_TIMEOUT }).toBe('exploring');
  await expect.poll(() => page.evaluate(() => (window.__game as unknown as ExtendedDebugApi).worldReady()), { timeout: BOOT_TIMEOUT }).toBe(true);
}

const playerPos = (page: Page) => page.evaluate(() => (window.__game as ExtendedDebugApi).playerPosition());

test.describe('runtime engine', () => {
  test.describe.configure({ mode: 'parallel' });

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
    const start = await playerPos(page);
    expect(start).not.toBeNull();
    await expect.poll(async () => {
      const current = await playerPos(page);
      return current && start ? current.z - start.z : -1;
    }, { timeout: 10_000 }).toBeGreaterThan(2);
    await page.keyboard.up('ArrowUp');

    const end = await playerPos(page);
    expect(end).not.toBeNull();
    expect((end as { x: number; z: number }).z).toBeLessThan(30);
  });

  test("conversation blocks player movement", async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => window.__game!.teleportToNpc("mars-npc-01"));
    await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration), { timeout: BOOT_TIMEOUT }).toBe("conversation");
    const start = await playerPos(page);
    expect(start).not.toBeNull();
    const samples: Array<{ x: number; z: number }> = [];
    await page.keyboard.down("ArrowUp");
    try {
      await expect.poll(async () => {
        const current = await playerPos(page);
        if (current) samples.push(current);
        if (!start || samples.length < 4) return false;
        return samples.slice(-4).every((sample) => Math.hypot(sample.x - start.x, sample.z - start.z) < 0.001);
      }, { intervals: [100, 150, 200, 250], timeout: 3_000 }).toBe(true);
    } finally {
      await page.keyboard.up("ArrowUp");
    }
  });

  for (const size of FRAMING_VIEWPORTS) {
    for (const planet of PLAYABLE_PLANETS) {
      test(`conversation framing passes metrics for ${planet.id} at ${size.width}x${size.height}`, async ({ page }) => {
        const timeout = planet.id === 'jupiter' || planet.id === 'saturn' ? 180_000 : 90_000;
        test.setTimeout(timeout);
        await page.setViewportSize(size);
        await openGame(page, planet.id);

        const canvas = await page.locator('#app canvas').boundingBox();
        expect(canvas?.width).toBe(size.width);
        expect(canvas?.height).toBe(size.height);
        await expect.poll(() => page.evaluate(() => window.__game!.snapshot().planetId), { timeout: BOOT_TIMEOUT }).toBe(planet.id);

        for (const npcId of planet.npcIds) {
          const teleportResult = await page.evaluate(
            (id) => (window.__game as unknown as ExtendedDebugApi).teleportToNpc(id),
            npcId,
          );
          expect(teleportResult.ok, JSON.stringify(teleportResult)).toBe(true);
          expect(teleportResult.exploration, JSON.stringify(teleportResult)).toBe('conversation');
          expect(teleportResult.activeNpcId, JSON.stringify(teleportResult)).toBe(npcId);

          const report = await page.evaluate(() => (window.__game as ExtendedDebugApi).settleCamera());
          expect(report).not.toBeNull();
          expect(report?.passes, JSON.stringify(report)).toBe(true);
          expect(report?.npcId).toBe(npcId);
          expect(report?.npcHead?.visible).toBeTruthy();
          expect(report?.npcBodyCenter?.visible).toBeTruthy();
          expect(report?.avatarCenter?.visible).toBeTruthy();
          expect(report?.npcInUpper60).toBeTruthy();
          expect(report?.cameraAboveGround).toBeTruthy();
          expect(report?.lineOfSightClear).toBeTruthy();
          expect(report?.lineOfSightFraction ?? 0).toBeGreaterThanOrEqual(0.6);
          expect(report?.lineOfSightHeadClear).toBeTruthy();
          expect(report?.pitchDeg ?? Infinity).toBeLessThanOrEqual(35);
          expect(report?.skyVisible).toBeTruthy();
          expect(report?.avatarAboveWindow).toBeTruthy();
          expect(report?.npcLargeEnough).toBeTruthy();
          expect(report?.npcHeadBelowHud).toBeTruthy();
          expect(report?.cameraSettled).toBeTruthy();
          expect(report?.npcHeightRatio ?? 0).toBeGreaterThanOrEqual(0.1);
          expect(report?.overlapRatio ?? 1).toBeLessThanOrEqual(0.15);
          expect(report?.npcHead?.y ?? 0).toBeGreaterThanOrEqual((report?.viewport.height ?? 1080) * 0.15);
          expect(report?.npcHead?.y ?? Infinity).toBeLessThan((report?.viewport.height ?? 1080) * 0.6 + 6);
          expect(report?.npcBodyCenter?.y ?? Infinity).toBeLessThan((report?.viewport.height ?? 1080) * 0.6 + 6);

          await page.evaluate((id) => (window.__game as ExtendedDebugApi).closeConversation(id), npcId);
          await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration), { timeout: BOOT_TIMEOUT }).toBe('free');
        }
      });
    }
  }

  for (const size of FRAMING_VIEWPORTS) {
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
  const citationUrls = new Set<string>();
  const nonRequestUrlIdentifiers = new Set(['http://localhost/', 'http://www.w3.org/1999/xhtml']);
  const collectCitationUrls = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) collectCitationUrls(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.sources)) {
      for (const source of record.sources) {
        if (source && typeof source === 'object' && typeof (source as Record<string, unknown>).url === 'string') {
          citationUrls.add((source as { url: string }).url);
        }
      }
    }
    for (const child of Object.values(record)) collectCitationUrls(child);
  };
  const contentRoot = resolve(import.meta.dirname, '../../data/content');
  for (const entry of readdirSync(contentRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(contentRoot, entry.name, 'content.json');
    if (!existsSync(path)) continue;
    collectCitationUrls(JSON.parse(readFileSync(path, 'utf8')));
  }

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
    (readFileSync(f, 'utf8').match(/https?:\/\/[^\s"'<>`]+/g) ?? [])
      .filter((u) => !citationUrls.has(u) && !nonRequestUrlIdentifiers.has(u))
      .map((u) => f + ': ' + u),
  );
  expect(external).toEqual([]);
});
