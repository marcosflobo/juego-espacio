import type { CollisionProvider } from '../contracts/planet-scene.ts';
import type { MoveIntent } from './input.ts';
import { CriticallyDamped, damp, wrapAngle } from './math.ts';

const EPS = 1e-4;

export interface PlayerTuning {
  forwardSpeed: number;
  backwardSpeed: number;
  turnSpeed: number;
  acceleration: number;
  angularAcceleration: number;
  heightSmoothTime: number;
  radius: number;
}

export const DEFAULT_PLAYER_TUNING: PlayerTuning = {
  forwardSpeed: 3.2,
  backwardSpeed: 1.8,
  turnSpeed: 2.6,
  acceleration: 10,
  angularAcceleration: 12,
  heightSmoothTime: 0.08,
  radius: 0.3,
};

export class PlayerController {
  x = 0;
  z = 0;
  yaw = 0;
  ground = 0;
  measuredForwardSpeed = 0;
  turnRate = 0;
  private speed = 0;
  private readonly visualY = new CriticallyDamped(0);

  constructor(
    private readonly collision: CollisionProvider,
    readonly tuning: PlayerTuning = DEFAULT_PLAYER_TUNING,
  ) {}

  get y(): number {
    return this.visualY.value;
  }

  teleport(x: number, z: number, yaw = this.yaw): void {
    const ground = this.collision.groundHeight(x, z);
    if (ground == null) {
      return;
    }
    if (this.collision.isBlocked(x, z, this.tuning.radius, ground)) {
      return;
    }
    this.x = x;
    this.z = z;
    this.yaw = wrapAngle(yaw);
    this.ground = ground;
    this.visualY.snap(ground);
    this.speed = 0;
    this.turnRate = 0;
    this.measuredForwardSpeed = 0;
  }

  update(dt: number, intent: MoveIntent): void {
    const t = this.tuning;

    const targetTurn = intent.turn * t.turnSpeed;
    this.turnRate = damp(this.turnRate, targetTurn, t.angularAcceleration, dt);
    if (Math.abs(this.turnRate) < 1e-3 && intent.turn == 0) this.turnRate = 0;
    this.yaw = wrapAngle(this.yaw + this.turnRate * dt);

    const targetSpeed = intent.forward > 0 ? t.forwardSpeed : intent.forward < 0 ? -t.backwardSpeed : 0;
    this.speed = damp(this.speed, targetSpeed, t.acceleration, dt);
    if (Math.abs(this.speed) < 1e-3 && intent.forward == 0) this.speed = 0;

    const requestedDx = Math.sin(this.yaw) * this.speed * dt;
    const requestedDz = Math.cos(this.yaw) * this.speed * dt;

    const beforeX = this.x;
    const beforeZ = this.z;
    const beforeGround = this.ground;

    const movedX = this.tryMoveAxis(this.x + requestedDx, this.z, this.ground);
    this.x = movedX.x;
    this.z = movedX.z;
    this.ground = movedX.ground;

    const movedZ = this.tryMoveAxis(this.x, this.z + requestedDz, this.ground);
    this.x = movedZ.x;
    this.z = movedZ.z;
    this.ground = movedZ.ground;

    const finalGround = this.collision.groundHeight(this.x, this.z);
    if (finalGround != null) {
      this.ground = finalGround;
    } else {
      this.x = beforeX;
      this.z = beforeZ;
      this.ground = beforeGround;
    }

    const dx = this.x - beforeX;
    const dz = this.z - beforeZ;
    const dist = Math.hypot(dx, dz);
    const forwardX = Math.sin(this.yaw);
    const forwardZ = Math.cos(this.yaw);
    const signed = dt > 1e-6 ? (dx * forwardX + dz * forwardZ) / dt : 0;

    if (dist < EPS && Math.abs(this.speed) > 0) {
      this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - 2 * dt);
    }

    this.measuredForwardSpeed = damp(this.measuredForwardSpeed, signed, 14, dt);
    this.visualY.update(this.ground, t.heightSmoothTime, dt);
  }

  private tryMoveAxis(nextX: number, nextZ: number, currentGround: number): { x: number; z: number; ground: number } {
    const nextGround = this.collision.groundHeight(nextX, nextZ);
    if (nextGround == null) return { x: this.x, z: this.z, ground: currentGround };

    const maxStep = this.collision.maxStepHeight;
    if (nextGround - currentGround > maxStep + EPS) {
      return { x: this.x, z: this.z, ground: currentGround };
    }

    const standY = Math.max(currentGround, nextGround);
    const blocked = this.collision.isBlocked(nextX, nextZ, this.tuning.radius, standY);
    if (!blocked) {
      return { x: nextX, z: nextZ, ground: nextGround };
    }

    const stepUpCandidate = nextGround > currentGround && nextGround - currentGround <= maxStep + EPS;
    if (stepUpCandidate && !this.collision.isBlocked(nextX, nextZ, this.tuning.radius, nextGround + 0.02)) {
      return { x: nextX, z: nextZ, ground: nextGround };
    }

    return { x: this.x, z: this.z, ground: currentGround };
  }
}
