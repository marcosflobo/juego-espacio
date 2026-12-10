import type { FrameStatsSnapshot } from './frameStats';

export interface SpikeStats extends FrameStatsSnapshot {
  drawCalls: number;
  triangles: number;
  /** 'glb' when real assets loaded, 'procedural' when using the fallback, 'loading' before. */
  characterSource: 'glb' | 'procedural' | 'loading';
}

export interface SpikePlayerState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface SpikeRockInfo {
  x: number;
  z: number;
  halfSize: number;
}

/** Automation hooks for Playwright; not part of any game contract. */
export interface SpikeDebugApi {
  stats(): SpikeStats;
  readonly player: SpikePlayerState;
  /** Moves the player (and snaps the camera). Optional yaw in radians, 0 = facing +Z. */
  teleport(x: number, z: number, yaw?: number): void;
  /** Terrain column height (m) at a world point. */
  heightAt(x: number, z: number): number;
  rocks(): SpikeRockInfo[];
  readonly terrain: { readonly width: number; readonly depth: number; readonly cellSize: number };
}

declare global {
  interface Window {
    __spike?: SpikeDebugApi;
  }
}
