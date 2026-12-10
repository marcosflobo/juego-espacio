import type { Object3D } from 'three';

export interface CharacterMotion {
  /** Horizontal speed (m/s). */
  speed: number;
  /** Angular velocity (rad/s). */
  turnRate: number;
}

/** A placed character, either loaded from GLB or built procedurally. */
export interface CharacterInstance {
  readonly object: Object3D;
  readonly source: 'glb' | 'procedural';
  update(dt: number, motion: CharacterMotion): void;
}
