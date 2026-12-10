import type { AnswerId, DialogueFile, PlanetContentFile, PlanetId } from './contracts/content.ts';
import type { FrameStats, GameDebugApi } from './contracts/debug.ts';
import type { GameSessionSnapshot } from './contracts/session.ts';
import { createGameCore } from './core/index.ts';
import { createGameEngine } from './engine/index.ts';
import { mountDevConversationInput } from './engine/devConversationInput.ts';
import { createRuntimeSceneManager } from './scenes/runtime/index.ts';
import marsContent from '../data/content/mars/content.json';
import dialogueFile from '../data/common/dialogue.json';

const app = document.getElementById('app');

if (app) {
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  Object.assign(app.style, { position: 'fixed', inset: '0' });

  const planets: PlanetContentFile[] = [marsContent as unknown as PlanetContentFile];
  const dialogue = dialogueFile as unknown as DialogueFile;

  const core = createGameCore({
    planets,
    dialogue,
    seed: 42,
  });

  const sceneManager = createRuntimeSceneManager();
  const engine = createGameEngine({
    container: app,
    bus: core.bus,
    getSnapshot: () => core.snapshot(),
    sceneManager,
    planets,
  });

  const devInput = mountDevConversationInput(core.bus, () => core.snapshot());

  const isDebugBuild = import.meta.env.DEV || import.meta.env.VITE_E2E === '1';

  if (isDebugBuild) {
    const debugApi: GameDebugApi & { playerPosition(): { x: number; z: number } | null; endGame(): void } = {
      snapshot: () => core.snapshot(),
      frameStats: () => engine.frameStats(),
      async quickStart(avatarId: string, planetId: PlanetId): Promise<void> {
        const current = core.snapshot();
        if (current.screen !== 'landing') {
          core.bus.emit('cmd/back-to-landing', {});
        }
        core.bus.emit('cmd/start', {});
        core.bus.emit('cmd/select-avatar', { avatarId });

        const loaded = new Promise<void>((resolve) => {
          const off = core.bus.on('world/loaded', ({ planetId: loadedPlanet }) => {
            if (loadedPlanet !== planetId) return;
            off();
            resolve();
          });
        });

        core.bus.emit('cmd/select-planet', { planetId });
        await loaded;
      },
      teleport(x: number, z: number): void {
        engine.teleport(x, z);
      },
      teleportToNpc(npcId: string): void {
        engine.teleportToNpc(npcId);
      },
      answer(npcId: string, answerId: AnswerId): void {
        core.bus.emit('cmd/answer', { npcId, answerId });
      },
      setSeed(seed: number): void {
        core.setSeed(seed);
      },
      playerPosition(): { x: number; z: number } | null {
        return engine.playerPosition();
      },
      endGame(): void {
        core.bus.emit('cmd/end-game', {});
      },
    };

    window.__game = debugApi;
    mountDevOverlay(app, () => core.snapshot(), () => engine.frameStats());
  }

  window.addEventListener('beforeunload', () => {
    devInput.dispose();
    engine.dispose();
    core.dispose();
  });
}

function mountDevOverlay(
  container: HTMLElement,
  snapshot: () => GameSessionSnapshot,
  stats: () => FrameStats,
): void {
  const overlay = document.createElement('pre');
  Object.assign(overlay.style, {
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
    zIndex: '20',
  });
  overlay.dataset.testid = 'dev-state';
  container.appendChild(overlay);

  const refresh = (): void => {
    const s = snapshot();
    const f = stats();
    overlay.textContent =
      `screen ${s.screen}  exploration ${s.exploration}  planet ${s.planetId ?? '-'}  npc ${s.activeNpcId ?? '-'}
` +
      `score ${s.stats.score}  answers ${s.stats.totalAnswers}  accuracy ${s.stats.accuracyPercent?.toFixed(1) ?? '—'}
` +
      `fps ${f.fps.toFixed(0)}  p95 ${f.frameMsP95.toFixed(2)} ms  calls ${f.drawCalls}  tris ${f.triangles}`;
  };

  const timer = window.setInterval(refresh, 200);
  refresh();

  window.addEventListener(
    'beforeunload',
    () => {
      window.clearInterval(timer);
      overlay.remove();
    },
    { once: true },
  );
}
