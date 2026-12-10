import type { PerspectiveCamera } from 'three';
import type { CollisionProvider } from '../contracts/planet-scene.ts';
import { CriticallyDamped } from './math.ts';

export interface CameraTuning {
  distance: number;
  height: number;
  lookHeight: number;
  yawSmoothTime: number;
  positionSmoothTime: number;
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

const GROUND_SAMPLE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.3, 0],
  [-0.3, 0],
  [0, 0.3],
  [0, -0.3],
];

export interface FollowTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class ThirdPersonCamera {
  private readonly yaw = new CriticallyDamped(0);
  private readonly px = new CriticallyDamped(0);
  private readonly py = new CriticallyDamped(0);
  private readonly pz = new CriticallyDamped(0);
  private readonly lookY = new CriticallyDamped(0);

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly collision: CollisionProvider,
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

  private sampleGround(x: number, z: number): number {
    let max = -Infinity;
    for (const [ox, oz] of GROUND_SAMPLE_OFFSETS) {
      const h = this.collision.groundHeight(x + ox, z + oz);
      if (h != null && h > max) max = h;
    }
    return max == -Infinity ? 0 : max;
  }

  private desired(target: FollowTarget, yaw: number): { x: number; y: number; z: number } {
    const t = this.tuning;
    const x = target.x - Math.sin(yaw) * t.distance;
    const z = target.z - Math.cos(yaw) * t.distance;
    const lookY = target.y + t.lookHeight;
    let y = Math.max(target.y + t.height, this.sampleGround(x, z) + t.groundClearance);

    // Keep distance and raise the camera if terrain occludes the avatar (D-004).
    for (let i = 1; i <= 8; i += 1) {
      const f = i / 8;
      const sx = target.x + (x - target.x) * f;
      const sz = target.z + (z - target.z) * f;
      const terrainY = this.sampleGround(sx, sz) + 0.3;
      const lineY = lookY + (y - lookY) * f;
      if (lineY < terrainY && f > 0) {
        const required = lookY + (terrainY - lookY) / f;
        if (required > y) y = required;
      }
    }

    return { x, y: Math.min(y, lookY + 8), z };
  }

  private apply(target: FollowTarget): void {
    const floor = this.sampleGround(this.px.value, this.pz.value) + this.camera.near + 0.15;
    this.camera.position.set(this.px.value, Math.max(this.py.value, floor), this.pz.value);
    this.camera.lookAt(target.x, this.lookY.value, target.z);
  }
}
