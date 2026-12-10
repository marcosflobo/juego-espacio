import { describe, expect, it } from "vitest";
import marsContent from "../../../data/content/mars/content.json";
import dialogue from "../../../data/common/dialogue.json";
import type { AnswerId, DialogueFile, PlanetContentFile } from "../../../src/contracts/content.ts";
import type { EventMap } from "../../../src/contracts/events.ts";
import { createEventBus } from "../../../src/core/bus.ts";
import { createGameCore } from "../../../src/core/index.ts";

const mars = marsContent as unknown as PlanetContentFile;
const dialogueData = dialogue as unknown as DialogueFile;
const planet = mars.planet;
const npcIds = planet.npcIds;
const questionsByNpc = new Map(mars.questions.map((question) => [question.npcId, question]));
type AnsweredEvent = EventMap["conversation/answered"];
type OpenedEvent = EventMap["conversation/opened"];

function makeGame(seed = 41) {
  let time = 1_000;
  const bus = createEventBus();
  const core = createGameCore({ planets: [mars], dialogue: dialogueData, bus, seed, now: () => time });
  const opened: OpenedEvent[] = [];
  const answered: AnsweredEvent[] = [];
  const closed: EventMap["conversation/closed"][] = [];
  const ended: EventMap["game/ended"][] = [];
  bus.on("conversation/opened", (event) => opened.push(event));
  bus.on("conversation/answered", (event) => answered.push(event));
  bus.on("conversation/closed", (event) => closed.push(event));
  bus.on("game/ended", (event) => ended.push(event));
  return {
    core,
    opened,
    answered,
    closed,
    ended,
    setTime(value: number) { time = value; },
    start() {
      core.bus.emit("cmd/start", {});
      core.bus.emit("cmd/select-avatar", { avatarId: "explorer" });
      core.bus.emit("cmd/select-planet", { planetId: planet.id });
      core.bus.emit("world/loaded", { planetId: planet.id });
    },
    enter(npcId: string) { core.bus.emit("npc/proximity-enter", { npcId }); },
    exit(npcId: string) { core.bus.emit("npc/proximity-exit", { npcId }); },
    answer(npcId: string, answerId: AnswerId) { core.bus.emit("cmd/answer", { npcId, answerId }); },
    close(npcId: string) { core.bus.emit("cmd/close-conversation", { npcId }); },
  };
}

function questionFor(npcId: string) {
  const question = questionsByNpc.get(npcId);
  if (!question) throw new Error(`Missing Mars question for ${npcId}`);
  return question;
}

function wrongAnswer(npcId: string): AnswerId {
  const question = questionFor(npcId);
  const answer = question.answers.find(({ id }) => id !== question.correctAnswerId);
  if (!answer) throw new Error(`Missing incorrect answer for ${npcId}`);
  return answer.id;
}

function displayedCorrectPosition(npcId: string, order: readonly AnswerId[]): number {
  return order.indexOf(questionFor(npcId).correctAnswerId);
}

describe("GameCore black-box rules using the real Mars content", () => {
  it("awards 5/3/1/0 points by attempt and awards points only once", () => {
    const expectedPoints = [5, 3, 1, 0, 0];
    for (let wrongAttempts = 0; wrongAttempts < expectedPoints.length; wrongAttempts += 1) {
      const game = makeGame(80 + wrongAttempts);
      const npcId = npcIds[wrongAttempts];
      expect(npcId).toBeDefined();
      if (!npcId) continue;
      game.start();
      game.enter(npcId);
      for (let index = 0; index < wrongAttempts; index += 1) game.answer(npcId, wrongAnswer(npcId));
      game.answer(npcId, questionFor(npcId).correctAnswerId);
      expect(game.core.snapshot().stats.score).toBe(expectedPoints[wrongAttempts]);
      expect(game.core.snapshot().npcs[npcId]?.pointsAwarded).toBe(expectedPoints[wrongAttempts]);
      game.answer(npcId, wrongAnswer(npcId));
      game.answer(npcId, questionFor(npcId).correctAnswerId);
      expect(game.core.snapshot().stats.score).toBe(expectedPoints[wrongAttempts]);
      expect(game.core.snapshot().stats.questionsPassed).toBe(1);
      expect(game.answered.filter((event) => event.correct)).toHaveLength(1);
      game.core.dispose();
    }
  });

  it("keeps the same question and answer order after a wrong answer, without score penalty", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    const initialOrder = [...game.core.snapshot().npcs[npcId]!.answerOrder!];
    game.answer(npcId, wrongAnswer(npcId));
    const stateAfterWrong = game.core.snapshot();
    expect(stateAfterWrong.activeNpcId).toBe(npcId);
    expect(stateAfterWrong.exploration).toBe("conversation");
    expect(stateAfterWrong.npcs[npcId]?.answerOrder).toEqual(initialOrder);
    expect(stateAfterWrong.npcs[npcId]?.attempts).toBe(1);
    expect(stateAfterWrong.stats.score).toBe(0);
    expect(stateAfterWrong.stats.wrongAnswers).toBe(1);
    expect(game.answered.at(-1)).toMatchObject({ correct: false, attempt: 1, points: 0 });
    expect(questionFor(npcId).text.es).toBe(mars.questions[0]?.text.es);
    game.core.dispose();
  });

  it("preserves attempts on cancellation and suppresses reopening until exit/re-entry", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    game.answer(npcId, wrongAnswer(npcId));
    game.close(npcId);
    expect(game.closed.at(-1)).toEqual({ npcId, reason: "cancelled" });
    expect(game.core.snapshot().npcs[npcId]).toMatchObject({ attempts: 1, solved: false, pointsAwarded: 0, suppressedUntilExit: true });
    expect(game.core.snapshot().activeNpcId).toBeNull();
    game.enter(npcId);
    expect(game.core.snapshot().activeNpcId).toBeNull();
    expect(game.opened).toHaveLength(1);
    game.exit(npcId);
    expect(game.core.snapshot().npcs[npcId]?.suppressedUntilExit).toBe(false);
    game.enter(npcId);
    expect(game.core.snapshot().activeNpcId).toBe(npcId);
    expect(game.core.snapshot().npcs[npcId]?.attempts).toBe(1);
    expect(game.opened).toHaveLength(2);
    expect(game.core.snapshot().npcs[npcId]?.answerOrder).toEqual(game.opened[0]?.answerOrder);
    game.core.dispose();
  });

  it("reopens a solved NPC as already-solved and never repeats its question", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    game.answer(npcId, questionFor(npcId).correctAnswerId);
    game.close(npcId);
    game.exit(npcId);
    game.enter(npcId);
    expect(game.opened.at(-1)).toMatchObject({ npcId, alreadySolved: true });
    expect(dialogueData.alreadySolved.es).toContain("Ya hemos hablado");
    expect(game.core.snapshot().npcs[npcId]).toMatchObject({ attempts: 1, solved: true, pointsAwarded: 5 });
    const answeredCount = game.answered.length;
    game.answer(npcId, wrongAnswer(npcId));
    expect(game.answered).toHaveLength(answeredCount);
    expect(game.core.snapshot().npcs[npcId]?.attempts).toBe(1);
    expect(game.core.snapshot().stats.questionsPassed).toBe(1);
    game.core.dispose();
  });

  it("tracks encountered/discovered and answer statistics, null accuracy, and frozen play time", () => {
    const game = makeGame();
    const [firstNpc, secondNpc] = npcIds;
    expect(firstNpc).toBeDefined();
    expect(secondNpc).toBeDefined();
    if (!firstNpc || !secondNpc) return;
    game.start();
    expect(game.core.snapshot().stats.accuracyPercent).toBeNull();
    expect(game.core.snapshot().stats.npcsEncountered).toBe(0);
    expect(game.core.snapshot().stats.npcsDiscovered).toBe(0);
    game.setTime(1_750);
    game.enter(firstNpc);
    game.answer(firstNpc, wrongAnswer(firstNpc));
    game.answer(firstNpc, questionFor(firstNpc).correctAnswerId);
    game.close(firstNpc);
    game.exit(firstNpc);
    game.enter(secondNpc);
    game.answer(secondNpc, questionFor(secondNpc).correctAnswerId);
    game.setTime(3_000);
    expect(game.core.snapshot().stats).toMatchObject({
      score: 8,
      npcsEncountered: 2,
      npcsDiscovered: 2,
      questionsPassed: 2,
      firstTryCorrect: 1,
      wrongAnswers: 1,
      totalAnswers: 3,
      accuracyPercent: (2 / 3) * 100,
      playTimeMs: 2_000,
    });
    game.core.bus.emit("cmd/end-game", {});
    const endedStats = game.ended.at(-1)?.stats;
    expect(endedStats).toMatchObject({ playTimeMs: 2_000, accuracyPercent: (2 / 3) * 100 });
    game.setTime(20_000);
    expect(game.core.snapshot().stats.playTimeMs).toBe(2_000);
    game.core.dispose();
  });

  it("ends the game by closing a pending conversation and blocking further controls", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    game.answer(npcId, wrongAnswer(npcId));
    game.core.bus.emit("cmd/end-game", {});
    expect(game.closed.at(-1)).toEqual({ npcId, reason: "game-ended" });
    expect(game.core.snapshot()).toMatchObject({ screen: "results", exploration: "ended", activeNpcId: null });
    const endedSnapshot = game.core.snapshot();
    game.answer(npcId, questionFor(npcId).correctAnswerId);
    game.enter(npcId);
    game.core.bus.emit("cmd/select-avatar", { avatarId: "other" });
    expect(game.core.snapshot()).toEqual(endedSnapshot);
    expect(game.answered).toHaveLength(1);
    game.core.dispose();
  });

  it("starts a completely fresh session on new game", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    game.answer(npcId, wrongAnswer(npcId));
    game.core.bus.emit("cmd/new-game", {});
    expect(game.core.snapshot()).toMatchObject({
      screen: "avatar-select",
      exploration: "free",
      avatarId: null,
      planetId: null,
      activeNpcId: null,
      stats: { score: 0, npcsEncountered: 0, npcsDiscovered: 0, questionsPassed: 0, firstTryCorrect: 0, wrongAnswers: 0, totalAnswers: 0, playTimeMs: 0, accuracyPercent: null },
      npcs: { [npcId]: { encountered: false, attempts: 0, solved: false, pointsAwarded: 0, answerOrder: null, suppressedUntilExit: false } },
    });
    game.core.dispose();
  });

  it("reuses answer order across retries and close/reopen, while a different seed changes a correct-answer position", () => {
    const game = makeGame(731);
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    const firstOrder = [...game.core.snapshot().npcs[npcId]!.answerOrder!];
    game.answer(npcId, wrongAnswer(npcId));
    expect(game.core.snapshot().npcs[npcId]?.answerOrder).toEqual(firstOrder);
    game.close(npcId);
    game.exit(npcId);
    game.enter(npcId);
    expect(game.opened.at(-1)?.answerOrder).toEqual(firstOrder);
    game.core.dispose();

    const orderForSeed = (seed: number) => {
      const seeded = makeGame(seed);
      seeded.start();
      const orders = new Map<string, AnswerId[]>();
      for (const id of npcIds) {
        seeded.enter(id);
        orders.set(id, [...seeded.core.snapshot().npcs[id]!.answerOrder!]);
        seeded.close(id);
        seeded.exit(id);
      }
      seeded.core.dispose();
      return orders;
    };
    const firstSeedOrders = orderForSeed(1);
    const secondSeedOrders = orderForSeed(2);
    const positionsForFirstSeed = npcIds.map((id) => displayedCorrectPosition(id, firstSeedOrders.get(id) ?? []));
    expect(new Set(positionsForFirstSeed).size).toBeGreaterThan(1);
    const changedPosition = npcIds.some((id) => {
      const firstOrder = firstSeedOrders.get(id);
      const secondOrder = secondSeedOrders.get(id);
      return !!firstOrder && !!secondOrder && displayedCorrectPosition(id, firstOrder) !== displayedCorrectPosition(id, secondOrder);
    });
    expect(changedPosition).toBe(true);
  });

  it("selects correct and incorrect feedback only from the applicable dialogue pools", () => {
    const game = makeGame(56);
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    const npc = mars.npcs.find((item) => item.id === npcId);
    expect(npc).toBeDefined();
    game.start();
    game.enter(npcId);
    game.answer(npcId, wrongAnswer(npcId));
    game.answer(npcId, questionFor(npcId).correctAnswerId);
    const incorrectPool = [...dialogueData.incorrect, ...(npc?.extraLines?.incorrect ?? [])].map((line) => line.es);
    const correctPool = [...dialogueData.correct, ...(npc?.extraLines?.correct ?? [])].map((line) => line.es);
    expect(incorrectPool).toContain(game.answered[0]?.feedback.es);
    expect(correctPool).toContain(game.answered[1]?.feedback.es);
    game.core.dispose();
  });

  it("returns deeply independent snapshots, including nested NPC progress and answer order", () => {
    const game = makeGame();
    const npcId = npcIds[0];
    expect(npcId).toBeDefined();
    if (!npcId) return;
    game.start();
    game.enter(npcId);
    const original = game.core.snapshot();
    const emitted: EventMap["session/changed"][] = [];
    const unsubscribe = game.core.bus.on("session/changed", (event) => emitted.push(event));
    game.answer(npcId, wrongAnswer(npcId));
    unsubscribe();
    expect(emitted.length).toBeGreaterThan(0);
    const current = game.core.snapshot();
    expect(original).not.toBe(current);
    expect(original.npcs).not.toBe(current.npcs);
    expect(original.npcs[npcId]).not.toBe(current.npcs[npcId]);
    expect(original.npcs[npcId]?.answerOrder).not.toBe(current.npcs[npcId]?.answerOrder);
    const frozenValue = game.core.snapshot();
    const emittedSnapshot = emitted.at(-1)?.snapshot;
    expect(emittedSnapshot).toBeDefined();
    if (!emittedSnapshot || !emittedSnapshot.npcs[npcId]?.answerOrder) return;
    const expectedOrder = [...emittedSnapshot.npcs[npcId]!.answerOrder!];
    emittedSnapshot.npcs[npcId]!.attempts = 999;
    emittedSnapshot.stats.score = 999;
    emittedSnapshot.npcs[npcId]!.answerOrder[0] = "c";
    expect(game.core.snapshot()).toEqual(frozenValue);
    const freshSnapshot = game.core.snapshot();
    freshSnapshot.npcs[npcId]!.attempts = -1;
    freshSnapshot.npcs[npcId]!.answerOrder![1] = "a";
    expect(game.core.snapshot().npcs[npcId]?.attempts).toBe(1);
    expect(game.core.snapshot().npcs[npcId]?.answerOrder).toEqual(expectedOrder);
    game.core.dispose();
  });
});
