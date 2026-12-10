/**
 * Game session contract: screens, conversation rules, scoring and statistics.
 * Implemented by `src/core/` (pure TypeScript, no Three.js / DOM).
 */
import type { AnswerId, DialogueFile, PlanetContentFile, PlanetId } from './content';
import type { EventBus } from './events';

export type Screen = 'landing' | 'avatar-select' | 'planet-select' | 'exploring' | 'results';

/** Exploring sub-state. Movement is blocked while a conversation is open or the game ended. */
export type ExplorationState = 'free' | 'conversation' | 'ended';

/** Points by attempt number (1-based). Attempt 4+ scores 0. No negative points. */
export const POINTS_BY_ATTEMPT: readonly number[] = [5, 3, 1];

export function pointsForAttempt(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 1) throw new RangeError(`Invalid attempt: ${attempt}`);
  return POINTS_BY_ATTEMPT[attempt - 1] ?? 0;
}

/** Default proximity radius in world units (metres). Configurable per planet if needed. */
export const DEFAULT_PROXIMITY_RADIUS = 2.5;

export interface NpcProgress {
  npcId: string;
  /** An interaction has started at least once ("NPC encontrado"). */
  encountered: boolean;
  /** Wrong + right answers given so far (persisted while the conversation is closed). */
  attempts: number;
  solved: boolean;
  pointsAwarded: number;
  /**
   * Answer display order, shuffled once per NPC per game and reused on every retry
   * so the player sees exactly the same three options in the same positions.
   */
  answerOrder: [AnswerId, AnswerId, AnswerId] | null;
  /**
   * True after the player closes the conversation while inside the radius.
   * Auto-start is suppressed until the player leaves the radius.
   */
  suppressedUntilExit: boolean;
}

export interface SessionStats {
  /** Milliseconds since exploration started (pauses are not subtracted). */
  playTimeMs: number;
  score: number;
  npcsEncountered: number;
  npcsDiscovered: number;
  questionsPassed: number;
  firstTryCorrect: number;
  wrongAnswers: number;
  totalAnswers: number;
  /** Percentage 0..100, or null when there are no answers ("Sin respuestas"). */
  accuracyPercent: number | null;
}

export interface GameSessionSnapshot {
  screen: Screen;
  exploration: ExplorationState;
  avatarId: string | null;
  planetId: PlanetId | null;
  activeNpcId: string | null;
  npcs: Record<string, NpcProgress>;
  stats: SessionStats;
}

export function accuracyPercent(correct: number, total: number): number | null {
  return total === 0 ? null : (correct / total) * 100;
}

/**
 * Core game session API, implemented by `createGameCore` in `src/core/index.ts`.
 *
 * Behaviour (normative, tested by QA):
 * - Listens to `cmd/*` and to `npc/proximity-enter|exit` and `world/loaded` on the bus; emits facts.
 * - Screen flow: landing → avatar-select → planet-select → exploring → results.
 *   `cmd/new-game` → avatar-select with a fresh session; `cmd/back-to-landing` → landing with a fresh session.
 * - Play time counts from `world/loaded` until `cmd/end-game` (frozen afterwards).
 * - Proximity-enter on an NPC while `exploration === 'free'` opens a conversation unless
 *   `suppressedUntilExit`; marks the NPC `encountered`. Solved NPCs open with `alreadySolved: true`.
 * - Answer order is shuffled once per NPC per game (seeded) and reused on every retry.
 * - `cmd/answer`: wrong → `wrongAnswers++`, same question stays open; right → points by attempt, solved.
 * - `cmd/close-conversation`: reason `solved` if solved, else `cancelled`; if still inside the radius,
 *   sets `suppressedUntilExit` (cleared by the next proximity-exit).
 * - `cmd/end-game`: closes any open conversation (`game-ended`), sets `exploration = 'ended'`,
 *   emits `game/ended`, then switches to `results`.
 * - Every state change emits `session/changed` with a fresh snapshot (never a mutable reference).
 */
export interface GameCore {
  readonly bus: EventBus;
  snapshot(): GameSessionSnapshot;
  /** Deterministic RNG reseed (answer shuffling and dialogue line selection). */
  setSeed(seed: number): void;
  dispose(): void;
}

export interface GameCoreOptions {
  /** Content of every available planet (status draft or complete). */
  planets: PlanetContentFile[];
  dialogue: DialogueFile;
  bus?: EventBus;
  seed?: number;
  /** Monotonic clock in ms; defaults to `performance.now`. Injected in tests. */
  now?: () => number;
}

export type CreateGameCore = (options: GameCoreOptions) => GameCore;
