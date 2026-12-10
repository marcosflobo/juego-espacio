import type { AnswerId, PlanetId } from '../contracts/content.ts';
import type { BusMap } from '../contracts/events.ts';
import {
  accuracyPercent,
  pointsForAttempt,
  type CreateGameCore,
  type ExplorationState,
  type GameSessionSnapshot,
  type NpcProgress,
  type SessionStats,
} from '../contracts/session.ts';
import { createEventBus } from './bus.ts';
import { indexContent } from './content.ts';
import { createSeededRng } from './rng.ts';

const ANSWER_IDS: readonly AnswerId[] = ['a', 'b', 'c'];

type MutableState = {
  screen: GameSessionSnapshot['screen'];
  exploration: ExplorationState;
  avatarId: string | null;
  planetId: PlanetId | null;
  activeNpcId: string | null;
  npcs: Record<string, NpcProgress>;
  stats: Omit<SessionStats, 'playTimeMs' | 'accuracyPercent'>;
};

const BASE_STATS: Omit<SessionStats, 'playTimeMs' | 'accuracyPercent'> = {
  score: 0,
  npcsEncountered: 0,
  npcsDiscovered: 0,
  questionsPassed: 0,
  firstTryCorrect: 0,
  wrongAnswers: 0,
  totalAnswers: 0,
};

function cloneNpcProgress(progress: NpcProgress): NpcProgress {
  return {
    npcId: progress.npcId,
    encountered: progress.encountered,
    attempts: progress.attempts,
    solved: progress.solved,
    pointsAwarded: progress.pointsAwarded,
    answerOrder: progress.answerOrder ? ([...progress.answerOrder] as [AnswerId, AnswerId, AnswerId]) : null,
    suppressedUntilExit: progress.suppressedUntilExit,
  };
}

function cloneStateSnapshot(state: MutableState, playTimeMs: number): GameSessionSnapshot {
  const npcs: Record<string, NpcProgress> = {};
  for (const [npcId, progress] of Object.entries(state.npcs)) {
    npcs[npcId] = cloneNpcProgress(progress);
  }

  return {
    screen: state.screen,
    exploration: state.exploration,
    avatarId: state.avatarId,
    planetId: state.planetId,
    activeNpcId: state.activeNpcId,
    npcs,
    stats: {
      playTimeMs,
      score: state.stats.score,
      npcsEncountered: state.stats.npcsEncountered,
      npcsDiscovered: state.stats.npcsDiscovered,
      questionsPassed: state.stats.questionsPassed,
      firstTryCorrect: state.stats.firstTryCorrect,
      wrongAnswers: state.stats.wrongAnswers,
      totalAnswers: state.stats.totalAnswers,
      accuracyPercent: accuracyPercent(state.stats.questionsPassed, state.stats.totalAnswers),
    },
  };
}

function createNpcState(npcIds: readonly string[]): Record<string, NpcProgress> {
  const npcs: Record<string, NpcProgress> = {};
  for (const npcId of npcIds) {
    npcs[npcId] = {
      npcId,
      encountered: false,
      attempts: 0,
      solved: false,
      pointsAwarded: 0,
      answerOrder: null,
      suppressedUntilExit: false,
    };
  }
  return npcs;
}

export const createGameCore: CreateGameCore = (options) => {
  const indexed = indexContent(options.planets, options.dialogue);
  const bus = options.bus ?? createEventBus();
  const rng = createSeededRng(options.seed ?? 0);
  const now = options.now ?? (() => performance.now());

  const allNpcIds = [...indexed.npcsById.keys()];

  const state: MutableState = {
    screen: 'landing',
    exploration: 'free',
    avatarId: null,
    planetId: null,
    activeNpcId: null,
    npcs: createNpcState(allNpcIds),
    stats: { ...BASE_STATS },
  };

  const npcsInRange = new Set<string>();
  let playClockStartedAtMs: number | null = null;
  let frozenPlayTimeMs = 0;

  const currentPlayTimeMs = (): number => {
    if (playClockStartedAtMs === null) {
      return frozenPlayTimeMs;
    }
    return frozenPlayTimeMs + Math.max(0, now() - playClockStartedAtMs);
  };

  const snapshot = (): GameSessionSnapshot => cloneStateSnapshot(state, currentPlayTimeMs());

  const emitSessionChanged = (): void => {
    bus.emit('session/changed', { snapshot: snapshot() });
  };

  const setScreen = (screen: GameSessionSnapshot['screen']): void => {
    if (state.screen === screen) {
      return;
    }
    state.screen = screen;
    bus.emit('screen/changed', { screen });
  };

  const resetRuntimeState = (targetScreen: GameSessionSnapshot['screen']): void => {
    state.screen = targetScreen;
    state.exploration = 'free';
    state.avatarId = null;
    state.planetId = null;
    state.activeNpcId = null;
    state.npcs = createNpcState(allNpcIds);
    state.stats = { ...BASE_STATS };
    npcsInRange.clear();
    playClockStartedAtMs = null;
    frozenPlayTimeMs = 0;
  };

  const freezePlayClock = (): void => {
    if (playClockStartedAtMs === null) {
      return;
    }
    frozenPlayTimeMs += Math.max(0, now() - playClockStartedAtMs);
    playClockStartedAtMs = null;
  };

  const isNpcKnownForCurrentPlanet = (npcId: string): boolean => {
    const npc = indexed.npcsById.get(npcId);
    return !!npc && npc.planetId === state.planetId;
  };

  const openConversation = (npcId: string): void => {
    if (state.screen !== 'exploring' || state.exploration !== 'free') {
      return;
    }
    if (!isNpcKnownForCurrentPlanet(npcId)) {
      return;
    }

    const progress = state.npcs[npcId];
    if (!progress || progress.suppressedUntilExit) {
      return;
    }

    if (!progress.answerOrder) {
      progress.answerOrder = rng.shuffle(ANSWER_IDS) as [AnswerId, AnswerId, AnswerId];
    }

    if (!progress.encountered) {
      progress.encountered = true;
      state.stats.npcsEncountered += 1;
    }

    state.activeNpcId = npcId;
    state.exploration = 'conversation';

    bus.emit('conversation/opened', {
      npcId,
      alreadySolved: progress.solved,
      answerOrder: [...progress.answerOrder] as [AnswerId, AnswerId, AnswerId],
    });

    emitSessionChanged();
  };

  const handleStart = (): void => {
    if (state.screen !== 'landing') {
      return;
    }
    setScreen('avatar-select');
    emitSessionChanged();
  };

  const handleSelectAvatar = (payload: BusMap['cmd/select-avatar']): void => {
    if (state.screen !== 'avatar-select') {
      return;
    }

    state.avatarId = payload.avatarId;
    setScreen('planet-select');
    emitSessionChanged();
  };

  const handleSelectPlanet = (payload: BusMap['cmd/select-planet']): void => {
    if (state.screen !== 'planet-select') {
      return;
    }
    if (!indexed.planetsById.has(payload.planetId)) {
      return;
    }

    state.planetId = payload.planetId;
    state.exploration = 'free';
    state.activeNpcId = null;
    npcsInRange.clear();
    playClockStartedAtMs = null;
    frozenPlayTimeMs = 0;

    setScreen('exploring');
    emitSessionChanged();
  };

  const handleWorldLoaded = (payload: BusMap['world/loaded']): void => {
    if (state.screen !== 'exploring' || state.exploration === 'ended') {
      return;
    }
    if (state.planetId !== payload.planetId) {
      return;
    }
    if (playClockStartedAtMs !== null) {
      return;
    }

    playClockStartedAtMs = now();
    emitSessionChanged();
  };

  const handleProximityEnter = (payload: BusMap['npc/proximity-enter']): void => {
    if (!isNpcKnownForCurrentPlanet(payload.npcId)) {
      return;
    }

    npcsInRange.add(payload.npcId);
    if (state.exploration === 'free') {
      openConversation(payload.npcId);
    }
  };

  const handleProximityExit = (payload: BusMap['npc/proximity-exit']): void => {
    if (!isNpcKnownForCurrentPlanet(payload.npcId)) {
      return;
    }

    npcsInRange.delete(payload.npcId);
    const progress = state.npcs[payload.npcId];
    if (!progress || !progress.suppressedUntilExit) {
      return;
    }

    progress.suppressedUntilExit = false;
    emitSessionChanged();
  };

  const handleAnswer = (payload: BusMap['cmd/answer']): void => {
    if (state.screen !== 'exploring' || state.exploration !== 'conversation') {
      return;
    }
    if (state.activeNpcId !== payload.npcId) {
      return;
    }
    if (!isNpcKnownForCurrentPlanet(payload.npcId)) {
      return;
    }

    const progress = state.npcs[payload.npcId];
    const question = indexed.questionsByNpcId.get(payload.npcId);
    if (!progress || !question || progress.solved) {
      return;
    }

    const attempt = progress.attempts + 1;
    progress.attempts = attempt;
    state.stats.totalAnswers += 1;

    const isCorrect = payload.answerId === question.correctAnswerId;
    const pools = indexed.dialoguePoolsForNpc(payload.npcId);

    if (isCorrect) {
      const points = pointsForAttempt(attempt);
      progress.solved = true;
      progress.pointsAwarded = points;
      state.stats.score += points;
      state.stats.npcsDiscovered += 1;
      state.stats.questionsPassed += 1;
      if (attempt === 1) {
        state.stats.firstTryCorrect += 1;
      }

      bus.emit('conversation/answered', {
        npcId: payload.npcId,
        answerId: payload.answerId,
        correct: true,
        attempt,
        points,
        feedback: rng.pick(pools.correct),
      });
    } else {
      state.stats.wrongAnswers += 1;

      bus.emit('conversation/answered', {
        npcId: payload.npcId,
        answerId: payload.answerId,
        correct: false,
        attempt,
        points: 0,
        feedback: rng.pick(pools.incorrect),
      });
    }

    emitSessionChanged();
  };

  const handleCloseConversation = (payload: BusMap['cmd/close-conversation']): void => {
    if (state.screen !== 'exploring' || state.exploration !== 'conversation') {
      return;
    }
    if (state.activeNpcId !== payload.npcId) {
      return;
    }

    const progress = state.npcs[payload.npcId];
    if (!progress) {
      return;
    }

    const reason = progress.solved ? 'solved' : 'cancelled';

    state.activeNpcId = null;
    state.exploration = 'free';

    if (npcsInRange.has(payload.npcId)) {
      progress.suppressedUntilExit = true;
    }

    bus.emit('conversation/closed', { npcId: payload.npcId, reason });
    emitSessionChanged();
  };

  const handleEndGame = (): void => {
    if (state.screen !== 'exploring' || state.exploration === 'ended') {
      return;
    }

    const activeNpcId = state.activeNpcId;
    if (activeNpcId) {
      bus.emit('conversation/closed', {
        npcId: activeNpcId,
        reason: 'game-ended',
      });
    }

    state.activeNpcId = null;
    state.exploration = 'ended';
    freezePlayClock();
    emitSessionChanged();

    bus.emit('game/ended', { stats: snapshot().stats });

    setScreen('results');
    emitSessionChanged();
  };

  const handleNewGame = (): void => {
    resetRuntimeState('avatar-select');
    bus.emit('screen/changed', { screen: 'avatar-select' });
    emitSessionChanged();
  };

  const handleBackToLanding = (): void => {
    resetRuntimeState('landing');
    bus.emit('screen/changed', { screen: 'landing' });
    emitSessionChanged();
  };

  const unsubscribers = [
    bus.on('cmd/start', handleStart),
    bus.on('cmd/select-avatar', handleSelectAvatar),
    bus.on('cmd/select-planet', handleSelectPlanet),
    bus.on('world/loaded', handleWorldLoaded),
    bus.on('npc/proximity-enter', handleProximityEnter),
    bus.on('npc/proximity-exit', handleProximityExit),
    bus.on('cmd/answer', handleAnswer),
    bus.on('cmd/close-conversation', handleCloseConversation),
    bus.on('cmd/end-game', handleEndGame),
    bus.on('cmd/new-game', handleNewGame),
    bus.on('cmd/back-to-landing', handleBackToLanding),
  ];

  return {
    bus,
    snapshot,
    setSeed(seed: number): void {
      rng.setSeed(seed);
    },
    dispose(): void {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
      unsubscribers.length = 0;
    },
  };
};
