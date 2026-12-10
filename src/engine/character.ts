import type { Object3D } from 'three';

export interface CharacterMotion {
  /** Signed forward speed (m/s): positive forward, negative backward. */
  forwardSpeed: number;
  /** Angular velocity (rad/s). */
  turnRate: number;
}

export interface CharacterInstance {
  readonly object: Object3D;
  readonly source: 'glb' | 'procedural';
  update(dt: number, motion: CharacterMotion): void;
  dispose?(): void;
}
