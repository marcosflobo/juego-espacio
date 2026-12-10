/**
 * Game session contract: screens, conversation rules, scoring and statistics.
 * Implemented by `src/core/` (pure TypeScript, no Three.js / DOM).
 */
import type { AnswerId, PlanetId } from './content';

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
