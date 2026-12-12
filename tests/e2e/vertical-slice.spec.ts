import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "./fixtures.ts";

type Localized = { es: string };
type MarsContent = {
  npcs: Array<{ id: string; name: Localized; greeting: Localized }>;
  questions: Array<{ npcId: string; correctAnswerId: string }>;
};
type PlanetMetadata = { status?: string; planet?: { id?: string; name?: Localized } };
const DATA_DIR = resolve(import.meta.dirname, "../../data");
const CONTENT_DIR = resolve(DATA_DIR, "content");
const UI_STRINGS = JSON.parse(readFileSync(resolve(DATA_DIR, "common/ui.json"), "utf8")) as Record<string, Localized>;
const MARS_CONTENT = JSON.parse(readFileSync(resolve(DATA_DIR, "content/mars/content.json"), "utf8")) as MarsContent;
const DIALOGUE = JSON.parse(readFileSync(resolve(DATA_DIR, "common/dialogue.json"), "utf8")) as { alreadySolved: Localized };
const uiText = (key: string): string => UI_STRINGS[key]!.es;
function expectedPlayablePlanetNames(): string[] {
  const runtimeRegistry = readFileSync(resolve(import.meta.dirname, "../../src/scenes/runtime/index.ts"), "utf8");
  const registeredSceneIds = new Set(
    [...runtimeRegistry.matchAll(/from\s+["']\.\.\/planets\/([^/"']+)\/index\.ts["']/g)].map((match) => match[1]),
  );
  const names: string[] = [];
  for (const entry of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const contentPath = join(CONTENT_DIR, entry.name, "content.json");
    if (!existsSync(contentPath)) continue;
    const content = JSON.parse(readFileSync(contentPath, "utf8")) as PlanetMetadata;
    const id = content.planet?.id;
    const name = content.planet?.name?.es;
    if (content.status === "complete" && id && registeredSceneIds.has(id) && name) names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b));
}
const BOOT_TIMEOUT = 20_000;
const FIRST_NPC = "mars-npc-01";
const SECOND_NPC = "mars-npc-02";
const FIRST_CORRECT_ANSWER = MARS_CONTENT.questions.find((item) => item.npcId === FIRST_NPC)!.correctAnswerId;
const SECOND_CORRECT_ANSWER = MARS_CONTENT.questions.find((item) => item.npcId === SECOND_NPC)!.correctAnswerId;
const GREETING = MARS_CONTENT.npcs.find((item) => item.id === FIRST_NPC)!.greeting.es;
const SOLVED_GREETING = DIALOGUE.alreadySolved.es;
const FIRST_NPC_NAME = MARS_CONTENT.npcs.find((item) => item.id === FIRST_NPC)!.name.es;
const SECOND_NPC_NAME = MARS_CONTENT.npcs.find((item) => item.id === SECOND_NPC)!.name.es;
type Page = import("@playwright/test").Page;
type DebugTeleportResult = {
  ok: boolean;
  reason: string | null;
  npcId: string;
  exploration: string | null;
  activeNpcId: string | null;
  targetDistance: number | null;
  nearestOtherDistance: number | null;
};

async function openLanding(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("#app canvas")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__game ? "ready" : "missing")), { timeout: BOOT_TIMEOUT }).toBe("ready");
  await page.evaluate(() => window.__game!.setSeed(3062026));
  await expect(page.getByRole("button", { name: uiText("landing.start") })).toBeVisible();
}

async function chooseAvatarBByKeyboard(page: Page): Promise<void> {
  await page.getByRole("button", { name: uiText("landing.start") }).click();
  await expect(page.getByRole("heading", { name: uiText("avatar.title") })).toBeVisible();
  const avatarB = page.locator("[data-avatar-id=explorer-2]");
  await expect(avatarB).toBeVisible();
  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.avatarId ?? "")).toBe("explorer-1");
  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.avatarId ?? "")).toBe("explorer-2");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: uiText("planet.title") })).toBeVisible();
}

async function startMars(page: Page, keyboardAvatar = false): Promise<void> {
  if (keyboardAvatar) await chooseAvatarBByKeyboard(page);
  else {
    await page.getByRole("button", { name: uiText("landing.start") }).click();
    await expect(page.getByRole("heading", { name: uiText("avatar.title") })).toBeVisible();
    await page.locator("[data-avatar-id=explorer-2]").click();
    await expect(page.getByRole("heading", { name: uiText("planet.title") })).toBeVisible();
  }
  const planets = page.locator(".ui-planet-list button");
  await expect(planets).toHaveCount(8);
  const enabledPlanetNames = await planets.evaluateAll((items) => items
    .filter((item) => !(item as HTMLButtonElement).disabled)
    .map((item) => item.querySelector(".ui-card-title")?.textContent?.trim() ?? "")
    .sort((a, b) => a.localeCompare(b)));
  expect(enabledPlanetNames).toEqual(expectedPlayablePlanetNames());
  expect(enabledPlanetNames).toContain(uiText("planet.mars.name"));
  await page.getByRole("button", { name: uiText("planet.mars.name") }).click();
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().screen), { timeout: BOOT_TIMEOUT }).toBe("exploring");
  await expect
    .poll(
      () => page.evaluate(() => (window.__game as unknown as { worldReady: () => boolean }).worldReady()),
      { timeout: BOOT_TIMEOUT },
    )
    .toBe(true);
  await expect(page.locator(".ui-hud-planet")).toHaveText(uiText("planet.mars.name"));
  await expect(page.locator(".ui-hud-score")).toHaveText(uiText("hud.score") + ": 0");
  await expect(page.getByRole("button", { name: uiText("hud.endGame") })).toBeVisible();
}

const snapshot = (page: Page) => page.evaluate(() => window.__game!.snapshot());

async function teleportToNpc(page: Page, npcId: string): Promise<void> {
  const result = await page.evaluate(
    (id) => (window.__game as unknown as { teleportToNpc: (npcId: string) => DebugTeleportResult }).teleportToNpc(id),
    npcId,
  );
  expect(result.ok, JSON.stringify(result)).toBe(true);
  expect(result.exploration, JSON.stringify(result)).toBe("conversation");
  expect(result.activeNpcId, JSON.stringify(result)).toBe(npcId);
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

test("player completes the Mars vertical slice through the real UI", async ({ page }) => {
  test.setTimeout(60_000);
  await openLanding(page);
  await startMars(page, true);
  await teleportToNpc(page, FIRST_NPC);
  await expect(page.locator(".ui-npc-bubble")).toContainText(GREETING);
  const conversation = page.getByTestId("ui-conversation");
  await expect(conversation).toBeVisible();
  await expect(conversation.locator(".ui-conversation-question")).toBeVisible();
  const answerButtons = conversation.locator("[data-answer-id]");
  await expect(answerButtons).toHaveCount(3);
  const initial = await snapshot(page);
  const firstProgress = initial.npcs[FIRST_NPC];
  expect(firstProgress?.answerOrder).toHaveLength(3);
  expect(firstProgress?.attempts).toBe(0);
  expect(initial.stats.score).toBe(0);
  const answerOrder = firstProgress!.answerOrder!;
  const wrongIndex = answerOrder.findIndex((answerId) => answerId !== FIRST_CORRECT_ANSWER);
  expect(wrongIndex).toBeGreaterThanOrEqual(0);
  const initialTexts = await answerButtons.allTextContents();
  await page.keyboard.press(String(wrongIndex + 1));
  await expect.poll(() => page.evaluate((id) => window.__game!.snapshot().npcs[id]?.attempts, FIRST_NPC)).toBe(1);
  await expect(page.locator(".ui-npc-bubble")).not.toContainText(GREETING);
  await expect(answerButtons).toHaveCount(3);
  await expect(answerButtons).toHaveText(initialTexts);
  const afterWrong = await snapshot(page);
  expect(afterWrong.stats.score).toBe(0);
  expect(afterWrong.npcs[FIRST_NPC]?.answerOrder).toEqual(answerOrder);
  expect(afterWrong.stats.wrongAnswers).toBe(1);

  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");
  expect((await snapshot(page)).npcs[FIRST_NPC]).toMatchObject({ attempts: 1, solved: false, answerOrder, suppressedUntilExit: true });
  await page.keyboard.down("ArrowUp");
  try {
    await expect.poll(() => page.evaluate((id) => window.__game!.snapshot().npcs[id]?.suppressedUntilExit, FIRST_NPC), { timeout: 15_000 }).toBe(false);
  } finally {
    await page.keyboard.up("ArrowUp");
  }
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");
  await teleportToNpc(page, FIRST_NPC);
  await expect(page.locator(".ui-npc-bubble")).toContainText(GREETING);
  await expect(conversation.locator("[data-answer-id]")).toHaveCount(3);
  expect((await snapshot(page)).npcs[FIRST_NPC]?.answerOrder).toEqual(answerOrder);
  await conversation.locator(`[data-answer-id=\"${FIRST_CORRECT_ANSWER}\"]`).click();
  await expect.poll(() => page.evaluate((id) => window.__game!.snapshot().npcs[id]?.solved, FIRST_NPC)).toBe(true);
  await expect(conversation.locator(".ui-conversation-explanation")).not.toBeEmpty();
  await expect(page.getByRole("button", { name: uiText("conversation.continue") })).toBeVisible();
  expect((await snapshot(page)).stats.score).toBe(3);
  await page.getByRole("button", { name: uiText("conversation.continue") }).click();
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");
  await teleportToNpc(page, SECOND_NPC);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");

  await teleportToNpc(page, FIRST_NPC);
  await expect(page.locator(".ui-npc-bubble")).toContainText(SOLVED_GREETING);
  if (await page.getByRole("button", { name: uiText("conversation.continue") }).count()) await page.getByRole("button", { name: uiText("conversation.continue") }).click();
  else await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");

  await teleportToNpc(page, SECOND_NPC);
  await expect(page.locator(".ui-conversation")).toBeVisible();
  await expect(page.locator(".ui-conversation [data-answer-id]")).toHaveCount(3);
  await page.locator(`[data-answer-id=\"${SECOND_CORRECT_ANSWER}\"]`).click();
  await expect.poll(() => page.evaluate((id) => window.__game!.snapshot().npcs[id]?.solved, SECOND_NPC)).toBe(true);
  await expect(page.getByRole("button", { name: uiText("conversation.continue") })).toBeVisible();
  const beforeEnd = await snapshot(page);
  expect(beforeEnd.stats).toMatchObject({ score: 8, npcsEncountered: 2, npcsDiscovered: 2, questionsPassed: 2, firstTryCorrect: 1, wrongAnswers: 1, totalAnswers: 3 });
  expect(beforeEnd.stats.accuracyPercent).toBeCloseTo(200 / 3, 10);
  await page.getByRole("button", { name: uiText("conversation.continue") }).click();
  await page.getByRole("button", { name: uiText("hud.endGame") }).click();
  await expect(page.getByRole("heading", { name: uiText("results.title") })).toBeVisible();
  const finalSnapshot = await snapshot(page);
  const statLabels = await page.locator(".ui-stats dt").allTextContents();
  const statValues = await page.locator(".ui-stats dd").allTextContents();
  const statsEntries = Object.fromEntries(statLabels.map((label, index) => [label.trim(), statValues[index]!.trim()]));
  expect(statsEntries).toEqual({
    [uiText("stats.playTime")]: formatDuration(finalSnapshot.stats.playTimeMs),
    [uiText("stats.score")]: String(finalSnapshot.stats.score),
    [uiText("stats.npcsEncountered")]: String(finalSnapshot.stats.npcsEncountered),
    [uiText("stats.npcsDiscovered")]: String(finalSnapshot.stats.npcsDiscovered),
    [uiText("stats.questionsPassed")]: String(finalSnapshot.stats.questionsPassed),
    [uiText("stats.firstTryCorrect")]: String(finalSnapshot.stats.firstTryCorrect),
    [uiText("stats.wrongAnswers")]: String(finalSnapshot.stats.wrongAnswers),
    [uiText("stats.accuracy")]: Math.round(finalSnapshot.stats.accuracyPercent!) + "%",
  });
  expect(statsEntries[uiText("stats.playTime")]).toMatch(/^\d{2}:\d{2}$/);
  await expect(page.locator(".ui-education")).toContainText(FIRST_NPC_NAME);
  await expect(page.locator(".ui-education")).toContainText(SECOND_NPC_NAME);
  await page.getByRole("button", { name: uiText("results.newGame") }).click();
  await expect(page.getByRole("heading", { name: uiText("avatar.title") })).toBeVisible();
  expect((await snapshot(page)).stats).toMatchObject({ score: 0, npcsEncountered: 0, npcsDiscovered: 0, questionsPassed: 0, firstTryCorrect: 0, wrongAnswers: 0, totalAnswers: 0, accuracyPercent: null });
  await page.locator("[data-avatar-id=explorer-1]").click();
  await page.getByRole("button", { name: uiText("planet.mars.name") }).click();
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().screen)).toBe("exploring");
  await page.getByRole("button", { name: uiText("hud.endGame") }).click();
  await expect(page.getByRole("heading", { name: uiText("results.title") })).toBeVisible();
  await page.getByRole("button", { name: uiText("results.backToLanding") }).click();
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().screen)).toBe("landing");
  await expect(page.getByRole("button", { name: uiText("landing.start") })).toBeVisible();
});

test("a solved NPC revisit displays the greeting without another question", async ({ page }) => {
  await openLanding(page);
  await startMars(page);
  await teleportToNpc(page, FIRST_NPC);
  await page.locator(`[data-answer-id=\"${FIRST_CORRECT_ANSWER}\"]`).click();
  await expect.poll(() => page.evaluate((id) => window.__game!.snapshot().npcs[id]?.solved, FIRST_NPC)).toBe(true);
  await page.getByRole("button", { name: uiText("conversation.continue") }).click();
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");
  await teleportToNpc(page, SECOND_NPC);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__game!.snapshot().exploration)).toBe("free");
  await teleportToNpc(page, FIRST_NPC);
  await expect(page.locator(".ui-npc-bubble")).toContainText(SOLVED_GREETING);
  await expect(page.locator(".ui-conversation-question")).toHaveCount(0);
  await expect(page.locator(".ui-conversation [data-answer-id]")).toHaveCount(0);
});

test("ending immediately displays the no-answers accuracy case", async ({ page }) => {
  await openLanding(page);
  await startMars(page);
  await page.getByRole("button", { name: uiText("hud.endGame") }).click();
  await expect(page.getByRole("heading", { name: uiText("results.title") })).toBeVisible();
  const stats = await snapshot(page);
  expect(stats.stats.accuracyPercent).toBeNull();
  await expect(page.locator(".ui-stats")).toContainText(uiText("stats.noAnswers"));
  expect(await page.locator(".ui-stats").innerText()).toContain("00:");
});

for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`question and HUD fit ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await openLanding(page);
    await startMars(page);
    await teleportToNpc(page, FIRST_NPC);
    const questionWindow = page.getByTestId("ui-conversation");
    await expect(questionWindow).toBeVisible();
    const box = await questionWindow.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(viewport.height * 0.55);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    const endButton = page.getByRole("button", { name: uiText("hud.endGame") });
    await expect(endButton).toBeVisible();
    const endBox = await endButton.boundingBox();
    expect(endBox).not.toBeNull();
    expect(endBox!.x).toBeGreaterThanOrEqual(0);
    expect(endBox!.y).toBeGreaterThanOrEqual(0);
    expect(endBox!.x + endBox!.width).toBeLessThanOrEqual(viewport.width);
    expect(endBox!.y + endBox!.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({ path: testInfo.outputPath(`vertical-slice-question-${viewport.width}x${viewport.height}.png`) });
  });
}
