import type { FrameStats as FrameStatsContract } from '../contracts/debug.ts';

interface RawSnapshot {
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
}

export class FrameStatsCollector {
  private readonly frames: Float64Array;
  private count = 0;
  private head = 0;

  constructor(readonly windowSize = 120) {
    this.frames = new Float64Array(windowSize);
  }

  record(frameMs: number): void {
    this.frames[this.head] = frameMs;
    this.head = (this.head + 1) % this.windowSize;
    this.count = Math.min(this.count + 1, this.windowSize);
  }

  raw(): RawSnapshot {
    const n = this.count;
    if (n === 0) return { avgFrameMs: 0, p95FrameMs: 0, fps: 0 };
    const values = Array.from(this.frames.subarray(0, n)).sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      sum += values[i] ?? 0;
    }
    const avg = sum / n;
    const p95 = values[Math.min(n - 1, Math.ceil(n * 0.95) - 1)] ?? avg;
    return { avgFrameMs: avg, p95FrameMs: p95, fps: avg > 0 ? 1000 / avg : 0 };
  }

  toContract(drawCalls: number, triangles: number): FrameStatsContract {
    const s = this.raw();
    return {
      fps: s.fps,
      frameMsAvg: s.avgFrameMs,
      frameMsP95: s.p95FrameMs,
      drawCalls,
      triangles,
    };
  }
}
