/**
 * Test/debug API exposed as `window.__game` only in development and E2E builds
 * (`import.meta.env.DEV` or `VITE_E2E=1`). Never shipped in the production bundle.
 */
import type { AnswerId, PlanetId } from './content';
import type { GameSessionSnapshot } from './session';

export interface FrameStats {
  fps: number;
  frameMsAvg: number;
  frameMsP95: number;
  drawCalls: number;
  triangles: number;
}

export interface GameDebugApi {
  snapshot(): GameSessionSnapshot;
  frameStats(): FrameStats;
  /** Skip screens: start exploring directly. */
  quickStart(avatarId: string, planetId: PlanetId): Promise<void>;
  /** Move the player instantly (bypasses input, respects collision ground height). */
  teleport(x: number, z: number): void;
  /** Teleport next to an NPC so the proximity trigger fires on the next frame. */
  teleportToNpc(npcId: string): void;
  answer(npcId: string, answerId: AnswerId): void;
  /** Deterministic RNG seed for answer shuffling and dialogue line selection. */
  setSeed(seed: number): void;
}

declare global {
  interface Window {
    __game?: GameDebugApi;
  }
}
