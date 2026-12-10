import { describe, expect, it } from 'vitest';
import type { PlanetId } from '../../../src/contracts/content.ts';
import { createEventBus } from '../../../src/core/bus.ts';
import { createGameCore } from '../../../src/core/index.ts';
import { dialogueFixture, marsFixture } from './fixtures.ts';

function createHarness(seed = 7) {
  let timeMs = 1000;
  const now = () => timeMs;
  const bus = createEventBus();
  const core = createGameCore({ planets: [marsFixture], dialogue: dialogueFixture, bus, seed, now });

  const advance = (deltaMs: number) => {
    timeMs += deltaMs;
  };

  const startExploring = () => {
    bus.emit('cmd/start', {});
    bus.emit('cmd/select-avatar', { avatarId: 'avatar-1' });
    bus.emit('cmd/select-planet', { planetId: 'mars' });
    bus.emit('world/loaded', { planetId: 'mars' });
  };

  return { core, bus, advance, startExploring };
}

describe('createGameCore', () => {
  it('keeps answer order across retries/cancel and scores only once', () => {
    const { bus, core, startExploring } = createHarness(2);
    const openings: Array<{ alreadySolved: boolean; answerOrder: ['a' | 'b' | 'c', 'a' | 'b' | 'c', 'a' | 'b' | 'c'] }> = [];
    bus.on('conversation/opened', (event) => {
      openings.push({ alreadySolved: event.alreadySolved, answerOrder: event.answerOrder });
    });

    startExploring();
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    const firstOrder = openings[0]?.answerOrder;
    expect(firstOrder).toBeDefined();

    bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'c' });
    bus.emit('cmd/close-conversation', { npcId: 'mars-npc-01' });

    const afterCancel = core.snapshot();
    expect(afterCancel.npcs['mars-npc-01']?.attempts).toBe(1);
    expect(afterCancel.npcs['mars-npc-01']?.pointsAwarded).toBe(0);
    expect(afterCancel.npcs['mars-npc-01']?.suppressedUntilExit).toBe(true);

    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    expect(openings).toHaveLength(1);

    bus.emit('npc/proximity-exit', { npcId: 'mars-npc-01' });
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });

    expect(openings).toHaveLength(2);
    expect(openings[1]?.alreadySolved).toBe(false);
    expect(openings[1]?.answerOrder).toEqual(firstOrder);

    bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'b' });
    const solved = core.snapshot();

    expect(solved.stats.score).toBe(3);
    expect(solved.stats.totalAnswers).toBe(2);
    expect(solved.stats.wrongAnswers).toBe(1);
    expect(solved.stats.questionsPassed).toBe(1);
    expect(solved.stats.npcsDiscovered).toBe(1);

    bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'b' });
    expect(core.snapshot().stats.score).toBe(3);
  });

  it('reopens solved NPCs as already solved after exiting and re-entering', () => {
    const { bus, core, startExploring } = createHarness(3);
    const openings: boolean[] = [];
    bus.on('conversation/opened', (event) => {
      openings.push(event.alreadySolved);
    });

    startExploring();
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'b' });
    bus.emit('cmd/close-conversation', { npcId: 'mars-npc-01' });

    bus.emit('npc/proximity-exit', { npcId: 'mars-npc-01' });
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });

    expect(openings).toEqual([false, true]);
    expect(core.snapshot().stats.firstTryCorrect).toBe(1);
    expect(core.snapshot().stats.accuracyPercent).toBe(100);
  });

  it('tracks playtime, ends game in order, and freezes time after ending', () => {
    const { bus, core, advance, startExploring } = createHarness(5);
    const timeline: string[] = [];

    bus.on('conversation/closed', () => timeline.push('conversation/closed'));
    bus.on('game/ended', () => timeline.push('game/ended'));
    bus.on('screen/changed', (event) => {
      if (event.screen === 'results') timeline.push('screen/results');
    });

    startExploring();
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    advance(500);

    bus.emit('cmd/end-game', {});

    const ended = core.snapshot();
    expect(ended.screen).toBe('results');
    expect(ended.exploration).toBe('ended');
    expect(ended.stats.playTimeMs).toBe(500);

    advance(1000);
    expect(core.snapshot().stats.playTimeMs).toBe(500);
    expect(timeline).toEqual(['conversation/closed', 'game/ended', 'screen/results']);
  });

  it('resets everything on new game and back-to-landing', () => {
    const { bus, core, startExploring } = createHarness();

    startExploring();
    bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'b' });

    bus.emit('cmd/new-game', {});
    const newGame = core.snapshot();
    expect(newGame.screen).toBe('avatar-select');
    expect(newGame.avatarId).toBeNull();
    expect(newGame.planetId).toBeNull();
    expect(newGame.stats.score).toBe(0);
    expect(newGame.stats.accuracyPercent).toBeNull();
    expect(newGame.npcs['mars-npc-01']?.attempts).toBe(0);

    bus.emit('cmd/back-to-landing', {});
    expect(core.snapshot().screen).toBe('landing');
  });

  it('emits fresh session snapshots and protects internal state from mutations', () => {
    const { bus, core } = createHarness();
    const snapshots = [] as Array<ReturnType<typeof core.snapshot>>;
    bus.on('session/changed', ({ snapshot }) => snapshots.push(snapshot));

    bus.emit('cmd/start', {});
    bus.emit('cmd/select-avatar', { avatarId: 'avatar-1' });

    expect(snapshots.length).toBeGreaterThanOrEqual(2);
    expect(snapshots[0]).not.toBe(snapshots[1]);

    snapshots[0]!.stats.score = 999;
    snapshots[0]!.npcs['mars-npc-01']!.attempts = 77;

    const current = core.snapshot();
    expect(current.stats.score).not.toBe(999);
    expect(current.npcs['mars-npc-01']?.attempts).toBe(0);
  });

  it('ignores invalid-state commands and unknown ids', () => {
    const { bus, core } = createHarness();
    const before = core.snapshot();

    expect(() => bus.emit('cmd/answer', { npcId: 'unknown', answerId: 'a' })).not.toThrow();
    expect(() => bus.emit('npc/proximity-enter', { npcId: 'unknown' })).not.toThrow();
    expect(() => bus.emit('cmd/select-avatar', { avatarId: 'avatar-1' })).not.toThrow();
    expect(() => bus.emit('cmd/select-planet', { planetId: 'venus' })).not.toThrow();

    const afterInvalid = core.snapshot();
    expect(afterInvalid).toEqual(before);

    bus.emit('cmd/start', {});
    bus.emit('cmd/select-avatar', { avatarId: 'avatar-1' });
    bus.emit('cmd/select-planet', { planetId: 'mars' });
    bus.emit('world/loaded', { planetId: 'mars' });

    expect(() => bus.emit('cmd/select-planet', { planetId: 'venus' as PlanetId })).not.toThrow();
    expect(() => bus.emit('npc/proximity-enter', { npcId: 'missing-npc' })).not.toThrow();
  });

  it('is deterministic with the same seed', () => {
    const left = createHarness(99);
    const right = createHarness(99);

    const leftOpened: Array<['a' | 'b' | 'c', 'a' | 'b' | 'c', 'a' | 'b' | 'c']> = [];
    const rightOpened: Array<['a' | 'b' | 'c', 'a' | 'b' | 'c', 'a' | 'b' | 'c']> = [];
    const leftFeedback: string[] = [];
    const rightFeedback: string[] = [];

    left.bus.on('conversation/opened', (event) => leftOpened.push(event.answerOrder));
    right.bus.on('conversation/opened', (event) => rightOpened.push(event.answerOrder));
    left.bus.on('conversation/answered', (event) => leftFeedback.push(event.feedback.es));
    right.bus.on('conversation/answered', (event) => rightFeedback.push(event.feedback.es));

    left.startExploring();
    right.startExploring();

    left.bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
    right.bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });

    left.bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'c' });
    right.bus.emit('cmd/answer', { npcId: 'mars-npc-01', answerId: 'c' });

    expect(leftOpened).toEqual(rightOpened);
    expect(leftFeedback).toEqual(rightFeedback);
  });
});
