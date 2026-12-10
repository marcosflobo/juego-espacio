import type { PerspectiveCamera } from 'three';
import type { VoxelTerrain } from './terrain';
import { CriticallyDamped } from './math';

export interface CameraTuning {
  /** Horizontal distance behind the target (m). */
  distance: number;
  /** Height above the target's feet (m). */
  height: number;
  /** Look-at height above the feet: roughly the chest (m). */
  lookHeight: number;
  /** Critically damped smoothing times (s). */
  yawSmoothTime: number;
  positionSmoothTime: number;
  /** Minimum clearance between the camera and the terrain (m). */
  groundClearance: number;
}

export const DEFAULT_CAMERA_TUNING: CameraTuning = {
  distance: 4.2,
  height: 1.9,
  lookHeight: 1.1,
  yawSmoothTime: 0.35,
  positionSmoothTime: 0.12,
  groundClearance: 0.4,
};

export interface FollowTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Third-person follow camera. The orbit yaw lags behind the avatar yaw so the
 * profile is visible while turning; position and look target are smoothed with
 * critically damped springs (no overshoot, no jumps). The desired position is
 * raised so the camera never goes below the terrain and keeps line of sight.
 */
export class ThirdPersonCamera {
  private readonly yaw = new CriticallyDamped(0);
  private readonly px = new CriticallyDamped(0);
  private readonly py = new CriticallyDamped(0);
  private readonly pz = new CriticallyDamped(0);
  private readonly lookY = new CriticallyDamped(0);

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly terrain: VoxelTerrain,
    readonly tuning: CameraTuning = DEFAULT_CAMERA_TUNING,
  ) {}

  snap(target: FollowTarget): void {
    this.yaw.snap(target.yaw);
    const desired = this.desired(target, target.yaw);
    this.px.snap(desired.x);
    this.py.snap(desired.y);
    this.pz.snap(desired.z);
    this.lookY.snap(target.y + this.tuning.lookHeight);
    this.apply(target);
  }

  update(dt: number, target: FollowTarget): void {
    const t = this.tuning;
    const yaw = this.yaw.updateAngle(target.yaw, t.yawSmoothTime, dt);
    const desired = this.desired(target, yaw);
    this.px.update(desired.x, t.positionSmoothTime, dt);
    this.py.update(desired.y, t.positionSmoothTime, dt);
    this.pz.update(desired.z, t.positionSmoothTime, dt);
    this.lookY.update(target.y + t.lookHeight, t.positionSmoothTime, dt);
    this.apply(target);
  }

  private desired(target: FollowTarget, yaw: number): { x: number; y: number; z: number } {
    const t = this.tuning;
    const x = target.x - Math.sin(yaw) * t.distance;
    const z = target.z - Math.cos(yaw) * t.distance;
    const lookY = target.y + t.lookHeight;
    let y = target.y + t.height;
    y = Math.max(y, this.terrain.maxHeightAround(x, z, 0.5) + t.groundClearance);
    // Raise the camera until the segment camera→chest clears intermediate terrain.
    for (let k = 1; k <= 6; k++) {
      const f = k / 7;
      const sx = target.x + (x - target.x) * f;
      const sz = target.z + (z - target.z) * f;
      const needed = this.terrain.maxHeightAround(sx, sz, 0.25) + 0.3;
      if (needed > lookY) y = Math.max(y, lookY + (needed - lookY) / f);
    }
    return { x, y: Math.min(y, lookY + 8), z };
  }

  private apply(target: FollowTarget): void {
    const cam = this.camera;
    // Hard floor in case smoothing lags behind a sudden rise in terrain.
    const floor = this.terrain.maxHeightAround(this.px.value, this.pz.value, 0.3) + cam.near + 0.15;
    cam.position.set(this.px.value, Math.max(this.py.value, floor), this.pz.value);
    cam.lookAt(target.x, this.lookY.value, target.z);
  }
}
