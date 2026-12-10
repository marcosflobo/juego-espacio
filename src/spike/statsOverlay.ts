import type { SpikeStats } from './debugApi';

/** Small developer overlay (top-left corner). Not player-facing UI. */
export class StatsOverlay {
  private readonly element = document.createElement('pre');
  private elapsed = 0;

  constructor(container: HTMLElement, private readonly refreshSeconds = 0.25) {
    Object.assign(this.element.style, {
      position: 'fixed',
      top: '8px',
      left: '8px',
      margin: '0',
      padding: '6px 8px',
      font: '12px/1.35 ui-monospace, Menlo, Consolas, monospace',
      color: '#e8f4ff',
      background: 'rgba(0, 0, 0, 0.55)',
      borderRadius: '4px',
      pointerEvents: 'none',
      zIndex: '10',
    });
    this.element.dataset.testid = 'spike-stats';
    container.appendChild(this.element);
  }

  update(dt: number, read: () => SpikeStats): void {
    this.elapsed += dt;
    if (this.elapsed < this.refreshSeconds) return;
    this.elapsed = 0;
    const s = read();
    this.element.textContent =
      `FPS ${s.fps.toFixed(0)}  avg ${s.avgFrameMs.toFixed(2)} ms  p95 ${s.p95FrameMs.toFixed(2)} ms\n` +
      `CPU ${s.avgCpuMs.toFixed(2)} ms  calls ${s.drawCalls}  tris ${s.triangles}\n` +
      `characters: ${s.characterSource}`;
  }

  dispose(): void {
    this.element.remove();
  }
}
