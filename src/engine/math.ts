export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Wraps an angle to the range (-PI, PI]. */
export function wrapAngle(angle: number): number {
  let a = angle % TAU;
  if (a <= -Math.PI) a += TAU;
  else if (a > Math.PI) a -= TAU;
  return a;
}

export function shortestAngle(from: number, to: number): number {
  return wrapAngle(to - from);
}

/** Frame-rate independent exponential approach: `rate` is in 1/s. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

/**
 * Critically damped spring (Game Programming Gems 4, "SmoothDamp").
 * Keeps its own velocity, never overshoots and is stable for any dt.
 */
export class CriticallyDamped {
  velocity = 0;

  constructor(public value: number) {}

  update(target: number, smoothTime: number, dt: number): number {
    const st = Math.max(1e-4, smoothTime);
    const omega = 2 / st;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.value - target;
    const temp = (this.velocity + omega * change) * dt;
    this.velocity = (this.velocity - omega * temp) * decay;
    let next = target + (change + temp) * decay;
    if (target - this.value > 0 === next > target) {
      next = target;
      this.velocity = 0;
    }
    this.value = next;
    return next;
  }

  updateAngle(target: number, smoothTime: number, dt: number): number {
    const unwrapped = this.value + shortestAngle(this.value, target);
    const next = this.update(unwrapped, smoothTime, dt);
    this.value = wrapAngle(next);
    return this.value;
  }

  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}
