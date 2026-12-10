export interface FrameStatsSnapshot {
  /** Number of frame intervals in the window. */
  samples: number;
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
  /** Average CPU time spent in update + render per frame (ms). */
  avgCpuMs: number;
}

/** Rolling-window frame timing (frame interval and CPU work per frame). */
export class FrameStats {
  private readonly frames: Float64Array;
  private readonly cpu: Float64Array;
  private count = 0;
  private head = 0;

  constructor(readonly windowSize = 240) {
    this.frames = new Float64Array(windowSize);
    this.cpu = new Float64Array(windowSize);
  }

  record(frameMs: number, cpuMs: number): void {
    this.frames[this.head] = frameMs;
    this.cpu[this.head] = cpuMs;
    this.head = (this.head + 1) % this.windowSize;
    this.count = Math.min(this.count + 1, this.windowSize);
  }

  snapshot(): FrameStatsSnapshot {
    const n = this.count;
    if (n === 0) return { samples: 0, avgFrameMs: 0, p95FrameMs: 0, fps: 0, avgCpuMs: 0 };
    const frames = Array.from(this.frames.subarray(0, n)).sort((a, b) => a - b);
    let sum = 0;
    let cpuSum = 0;
    for (let k = 0; k < n; k++) {
      sum += frames[k] ?? 0;
      cpuSum += this.cpu[k] ?? 0;
    }
    const avg = sum / n;
    const p95 = frames[Math.min(n - 1, Math.ceil(n * 0.95) - 1)] ?? avg;
    return { samples: n, avgFrameMs: avg, p95FrameMs: p95, fps: avg > 0 ? 1000 / avg : 0, avgCpuMs: cpuSum / n };
  }
}
