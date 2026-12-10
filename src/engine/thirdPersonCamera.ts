import type { PerspectiveCamera } from 'three';
import type { CollisionProvider } from '../contracts/planet-scene.ts';
import { clamp, CriticallyDamped } from './math.ts';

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

const MAX_CAMERA_LIFT = 8;

export interface FollowTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ConversationTarget {
  x: number;
  y: number;
  z: number;
}

export class ThirdPersonCamera {
  private readonly yaw = new CriticallyDamped(0);
  private readonly px = new CriticallyDamped(0);
  private readonly py = new CriticallyDamped(0);
  private readonly pz = new CriticallyDamped(0);
  private readonly lookX = new CriticallyDamped(0);
  private readonly lookY = new CriticallyDamped(0);
  private readonly lookZ = new CriticallyDamped(0);
  private conversationTarget: ConversationTarget | null = null;

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly collision: CollisionProvider,
    readonly tuning: CameraTuning = DEFAULT_CAMERA_TUNING,
  ) {}

  setConversationTarget(target: ConversationTarget | null): void {
    this.conversationTarget = target ? { x: target.x, y: target.y, z: target.z } : null;
  }

  snap(target: FollowTarget): void {
    this.yaw.snap(target.yaw);
    const desired = this.conversationTarget
      ? this.desiredConversation(target, this.conversationTarget)
      : this.desiredFollow(target, target.yaw);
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
    const desired = this.conversationTarget
      ? this.desiredConversation(target, this.conversationTarget)
      : this.desiredFollow(target, this.yaw.updateAngle(target.yaw, t.yawSmoothTime, dt));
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
    for (const pair of GROUND_SAMPLE_OFFSETS) {
      const h = this.collision.groundHeight(x + pair[0], z + pair[1]);
      if (h != null && h > max) max = h;
    }
    return max == -Infinity ? 0 : max;
  }

  private desiredFollow(target: FollowTarget, yaw: number): { camera: ConversationTarget; look: ConversationTarget } {
    const t = this.tuning;
    const x = target.x - Math.sin(yaw) * t.distance;
    const z = target.z - Math.cos(yaw) * t.distance;
    const look = { x: target.x, y: target.y + t.lookHeight, z: target.z };
    const y = this.enforceGroundAndSight(x, z, Math.max(target.y + t.height, this.sampleGround(x, z) + t.groundClearance), look);

    return {
      camera: { x, y, z },
      look,
    };
  }

  private desiredConversation(player: FollowTarget, npc: ConversationTarget): { camera: ConversationTarget; look: ConversationTarget } {
    const dx = npc.x - player.x;
    const dz = npc.z - player.z;
    const dist = Math.hypot(dx, dz);
    const inv = dist > 1e-4 ? 1 / dist : 0;
    const dirX = dist > 1e-4 ? dx * inv : Math.sin(player.yaw);
    const dirZ = dist > 1e-4 ? dz * inv : Math.cos(player.yaw);
    const sideX = dirZ;
    const sideZ = -dirX;

    const focus = {
      x: player.x + dx * 0.62,
      y: Math.max(player.y + this.tuning.lookHeight, npc.y + 1.05) + 0.25,
      z: player.z + dz * 0.62,
    };
    const cameraDistance = clamp(2.8 + dist * 0.6, 3.2, 5.2);
    const camera = {
      x: focus.x - dirX * cameraDistance + sideX * 1.1,
      y: focus.y + 0.65,
      z: focus.z - dirZ * cameraDistance + sideZ * 1.1,
    };

    camera.y = this.enforceGroundAndSight(
      camera.x,
      camera.z,
      Math.max(camera.y, Math.max(player.y, npc.y) + 1.8),
      focus,
    );

    return { camera, look: focus };
  }

  private enforceGroundAndSight(
    cameraX: number,
    cameraZ: number,
    cameraY: number,
    look: ConversationTarget,
  ): number {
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
    const floor = this.sampleGround(this.px.value, this.pz.value) + this.camera.near + 0.15;
    this.camera.position.set(this.px.value, Math.max(this.py.value, floor), this.pz.value);
    this.camera.lookAt(this.lookX.value, this.lookY.value, this.lookZ.value);
  }
}
