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

export interface CameraPose {
  camera: { x: number; y: number; z: number };
  look: { x: number; y: number; z: number };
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

const MAX_CAMERA_LIFT = 8;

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
  private readonly lookX = new CriticallyDamped(0);
  private readonly lookY = new CriticallyDamped(0);
  private readonly lookZ = new CriticallyDamped(0);
  private framingPose: CameraPose | null = null;

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly collision: CollisionProvider,
    readonly tuning: CameraTuning = DEFAULT_CAMERA_TUNING,
  ) {}

  setFramingPose(pose: CameraPose | null): void {
    this.framingPose = pose ? { camera: { ...pose.camera }, look: { ...pose.look } } : null;
  }

  snap(target: FollowTarget): void {
    this.yaw.snap(target.yaw);
    const desired = this.framingPose ?? this.desiredFollow(target, target.yaw);
    this.px.snap(desired.camera.x);
    this.py.snap(desired.camera.y);
    this.pz.snap(desired.camera.z);
    this.lookX.snap(desired.look.x);
    this.lookY.snap(desired.look.y);
    this.lookZ.snap(desired.look.z);
    this.apply();
  }

  update(dt: number, target: FollowTarget): void {
    const t = this.tuning;
    const desired = this.framingPose ?? this.desiredFollow(target, this.yaw.updateAngle(target.yaw, t.yawSmoothTime, dt));
    this.px.update(desired.camera.x, t.positionSmoothTime, dt);
    this.py.update(desired.camera.y, t.positionSmoothTime, dt);
    this.pz.update(desired.camera.z, t.positionSmoothTime, dt);
    this.lookX.update(desired.look.x, t.positionSmoothTime, dt);
    this.lookY.update(desired.look.y, t.positionSmoothTime, dt);
    this.lookZ.update(desired.look.z, t.positionSmoothTime, dt);
    this.apply();
  }

  private sampleGround(x: number, z: number): number {
    let max = -Infinity;
    for (const [ox, oz] of GROUND_SAMPLE_OFFSETS) {
      const h = this.collision.groundHeight(x + ox, z + oz);
      if (h != null && h > max) max = h;
    }
    return max == -Infinity ? 0 : max;
  }

  private desiredFollow(target: FollowTarget, yaw: number): CameraPose {
    const t = this.tuning;
    const x = target.x - Math.sin(yaw) * t.distance;
    const z = target.z - Math.cos(yaw) * t.distance;
    const look = { x: target.x, y: target.y + t.lookHeight, z: target.z };
    const y = this.enforceGroundAndSight(x, z, Math.max(target.y + t.height, this.sampleGround(x, z) + t.groundClearance), look);
    return { camera: { x, y, z }, look };
  }

  private enforceGroundAndSight(cameraX: number, cameraZ: number, cameraY: number, look: { x: number; y: number; z: number }): number {
    const floor = this.sampleGround(cameraX, cameraZ) + this.tuning.groundClearance;
    let y = Math.max(cameraY, floor);

    for (let i = 1; i <= 8; i += 1) {
      const f = i / 8;
      const sx = look.x + (cameraX - look.x) * f;
      const sz = look.z + (cameraZ - look.z) * f;
      const terrainY = this.sampleGround(sx, sz) + 0.3;
      const lineY = look.y + (y - look.y) * f;
      if (lineY < terrainY && f > 0) {
        const required = look.y + (terrainY - look.y) / f;
        if (required > y) y = required;
      }
    }

    return Math.min(y, look.y + MAX_CAMERA_LIFT);
  }

  private apply(): void {
    const floor = this.sampleGround(this.px.value, this.pz.value) + this.tuning.groundClearance;
    this.camera.position.set(this.px.value, Math.max(this.py.value, floor), this.pz.value);
    this.camera.lookAt(this.lookX.value, this.lookY.value, this.lookZ.value);
  }
}
