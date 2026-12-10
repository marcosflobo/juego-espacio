import type { GridCollider } from './collision';
import type { MoveIntent } from './input';
import { CriticallyDamped, damp, wrapAngle } from './math';

export interface PlayerTuning {
  forwardSpeed: number;
  backwardSpeed: number;
  /** Max angular velocity (rad/s). */
  turnSpeed: number;
  /** Exponential rates (1/s) for linear and angular velocity response. */
  acceleration: number;
  angularAcceleration: number;
  /** Smoothing time (s) for the visual height following the terrain. */
  heightSmoothTime: number;
}

export const DEFAULT_PLAYER_TUNING: PlayerTuning = {
  forwardSpeed: 3.2,
  backwardSpeed: 1.8,
  turnSpeed: 2.6,
  acceleration: 10,
  angularAcceleration: 12,
  heightSmoothTime: 0.08,
};

/**
 * Tank-style third-person mover: forward/back along the facing direction,
 * left/right change yaw with a smoothed angular velocity. Facing yaw 0 looks
 * down +Z (glTF forward), so forward = (sin yaw, 0, cos yaw).
 */
export class PlayerController {
  x = 0;
  z = 0;
  yaw = 0;
  /** Logical ground height from the collider. */
  ground = 0;
  /** Horizontal speed actually achieved last frame (m/s), for animation. */
  measuredSpeed = 0;
  /** Signed angular velocity (rad/s). */
  turnRate = 0;
  private speed = 0;
  private readonly visualY = new CriticallyDamped(0);

  constructor(
    private readonly collider: GridCollider,
    readonly tuning: PlayerTuning = DEFAULT_PLAYER_TUNING,
  ) {}

  get y(): number {
    return this.visualY.value;
  }

  teleport(x: number, z: number, yaw = this.yaw): void {
    // With footY = -Infinity every column blocks, so this yields the centre column height.
    const probeGround = this.collider.groundAt(x, z, Number.NEGATIVE_INFINITY);
    const resolved = this.collider.resolve(x, z, probeGround);
    this.x = resolved.x;
    this.z = resolved.z;
    this.yaw = wrapAngle(yaw);
    this.ground = this.collider.groundAt(this.x, this.z, probeGround);
    this.visualY.snap(this.ground);
    this.speed = 0;
    this.turnRate = 0;
    this.measuredSpeed = 0;
  }

  update(dt: number, intent: MoveIntent): void {
    const t = this.tuning;
    const targetTurn = intent.turn * t.turnSpeed;
    this.turnRate = damp(this.turnRate, targetTurn, t.angularAcceleration, dt);
    if (Math.abs(this.turnRate) < 1e-3 && intent.turn === 0) this.turnRate = 0;
    this.yaw = wrapAngle(this.yaw + this.turnRate * dt);

    const targetSpeed = intent.forward > 0 ? t.forwardSpeed : intent.forward < 0 ? -t.backwardSpeed : 0;
    this.speed = damp(this.speed, targetSpeed, t.acceleration, dt);
    if (Math.abs(this.speed) < 1e-3 && intent.forward === 0) this.speed = 0;

    const dx = Math.sin(this.yaw) * this.speed * dt;
    const dz = Math.cos(this.yaw) * this.speed * dt;
    const before = { x: this.x, z: this.z };
    const result = this.collider.move(this.x, this.z, this.ground, dx, dz);
    this.x = result.x;
    this.z = result.z;
    this.ground = result.ground;
    if (result.collided) {
      // Bleed speed into walls so releasing the key after a bump does not lurch.
      const achieved = Math.hypot(this.x - before.x, this.z - before.z) / Math.max(dt, 1e-6);
      this.speed = Math.sign(this.speed) * Math.min(Math.abs(this.speed), achieved + 0.5);
    }
    const actual = Math.hypot(this.x - before.x, this.z - before.z) / Math.max(dt, 1e-6);
    this.measuredSpeed = damp(this.measuredSpeed, actual, 15, dt);
    this.visualY.update(this.ground, t.heightSmoothTime, dt);
  }
}
