import type { AssetManifest } from './contracts/assets.ts';
import type { AnswerId, DialogueFile, PlanetContentFile, PlanetId } from './contracts/content.ts';
import type { FrameStats, GameDebugApi } from './contracts/debug.ts';
import type { GameSessionSnapshot } from './contracts/session.ts';
import type { EventBus } from './contracts/events.ts';
import type { ScreenPoint, UiStrings } from './contracts/ui-bridge.ts';
import { mountUi } from './ui/index.ts';
import uiStrings from '../data/common/ui.json';
import { connectAudioToBus } from './audio/autoCues.ts';
import { createAudioService } from './audio/index.ts';
import { createGameCore } from './core/index.ts';
import { mountDevConversationInput } from './engine/devConversationInput.ts';
import { createGameEngine } from './engine/index.ts';
import type { DebugTeleportResult, FramingReport } from './engine/index.ts';
import { createRuntimeSceneManager, runtimeSceneModules } from './scenes/runtime/index.ts';
import dialogueFile from '../data/common/dialogue.json';

const app = document.getElementById('app');

if (app) {
  void bootstrap(app);
}

async function bootstrap(appRoot: HTMLElement): Promise<void> {
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  Object.assign(appRoot.style, { position: 'fixed', inset: '0' });

  const isDebugBuild = import.meta.env.DEV || import.meta.env.VITE_E2E === '1';
  const hasDevInputFlag = new URLSearchParams(window.location.search).has('devinput');

  // A planet is playable only when its content is complete (reviewed) and its scene module is registered.
  const contentFiles = import.meta.glob<PlanetContentFile>('../data/content/*/content.json', { eager: true, import: 'default' });
  const registeredScenes = new Set(runtimeSceneModules.map((m) => m.id));
  const planets: PlanetContentFile[] = Object.values(contentFiles)
    .filter((file) => file.status === 'complete' && registeredScenes.has(file.planet.environment.sceneModule))
    .sort((a, b) => a.planet.order - b.planet.order);
  const dialogue = dialogueFile as unknown as DialogueFile;
  const manifest = await fetchJson<AssetManifest>('assets/manifest.json');

  const core = createGameCore({
    planets,
    dialogue,
    seed: 42,
  });

  const sceneManager = createRuntimeSceneManager();
  const engine = createGameEngine({
    container: appRoot,
    bus: core.bus,
    getSnapshot: () => core.snapshot(),
    sceneManager,
    planets,
    manifest,
  });

  const devInput = isDebugBuild && hasDevInputFlag ? mountDevConversationInput(core.bus, () => core.snapshot()) : null;

  const uiRoot = ensureUiRoot();

  const audio = createAudioService({ manifest, baseUrl: import.meta.env.BASE_URL });
  const disconnectAudio = connectAudioToBus(core.bus, audio, planets);

  const ui = mountUi({
    root: uiRoot,
    bus: core.bus,
    getSnapshot: () => core.snapshot(),
    planets,
    dialogue,
    manifest,
    strings: uiStrings as unknown as UiStrings,
    bridge: engine.bridge,
    audio,
  });

  if (isDebugBuild) {
    const debugApi: GameDebugApi & {
      playerPosition(): { x: number; z: number } | null;
      cameraPosition(): { x: number; y: number; z: number } | null;
      npcBubbleAnchor(npcId: string): ScreenPoint | null;
      worldReady(): boolean;
      closeConversation(npcId: string): void;
      settleCamera(): FramingReport | null;
      teleportToNpc(npcId: string): DebugTeleportResult;
      endGame(): void;
      debugTimings(): ReturnType<typeof engine.debugTimings>;
    } = {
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
      teleportToNpc(npcId: string): DebugTeleportResult {
        return engine.teleportToNpc(npcId);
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
      cameraPosition(): { x: number; y: number; z: number } | null {
        return engine.cameraPosition();
      },
      npcBubbleAnchor(npcId: string): ScreenPoint | null {
        return engine.bridge.npcBubbleAnchor(npcId);
      },
      worldReady(): boolean {
        return engine.worldReady();
      },
      closeConversation(npcId: string): void {
        core.bus.emit('cmd/close-conversation', { npcId });
      },
      settleCamera(): FramingReport | null {
        return engine.settleCamera();
      },
      endGame(): void {
        core.bus.emit('cmd/end-game', {});
      },
      debugTimings() {
        return engine.debugTimings();
      },
    };

    window.__game = debugApi;
    mountDevOverlay(uiRoot, core.bus, () => core.snapshot(), () => engine.frameStats());
  }

  window.addEventListener('beforeunload', () => {
    disconnectAudio();
    ui.dispose();
    devInput?.dispose();
    engine.dispose();
    core.dispose();
  });
}

function ensureUiRoot(): HTMLElement {
  const existing = document.getElementById('ui-root');
  if (existing) return existing;
  const root = document.createElement('div');
  root.id = 'ui-root';
  Object.assign(root.style, {
    position: 'fixed',
    inset: '0',
  });
  document.body.appendChild(root);
  return root;
}

async function fetchJson<T>(path: string): Promise<T> {
  const normalized = path.startsWith('/') ? path.slice(1) : path;
  const response = await fetch(import.meta.env.BASE_URL + normalized);
  if (!response.ok) throw new Error('Failed to load ' + normalized + ': ' + response.status);
  return (await response.json()) as T;
}

function mountDevOverlay(
  container: HTMLElement,
  bus: EventBus,
  snapshot: () => GameSessionSnapshot,
  stats: () => FrameStats,
): void {
  const overlay = document.createElement('pre');
  Object.assign(overlay.style, {
    position: 'fixed',
    bottom: '8px',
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
    overlay.style.display = s.screen === 'exploring' ? 'block' : 'none';
    overlay.textContent =
      'screen ' +
      s.screen +
      '  exploration ' +
      s.exploration +
      '  planet ' +
      (s.planetId ?? '-') +
      '  npc ' +
      (s.activeNpcId ?? '-') +
      '\n' +
      'score ' +
      s.stats.score +
      '  answers ' +
      s.stats.totalAnswers +
      '  accuracy ' +
      (s.stats.accuracyPercent?.toFixed(1) ?? '—') +
      '\n' +
      'fps ' +
      f.fps.toFixed(0) +
      '  p95 ' +
      f.frameMsP95.toFixed(2) +
      ' ms  calls ' +
      f.drawCalls +
      '  tris ' +
      f.triangles;
  };

  const timer = window.setInterval(refresh, 200);
  const offScreenChanged = bus.on('screen/changed', refresh);
  const offSessionChanged = bus.on('session/changed', refresh);
  refresh();

  window.addEventListener(
    'beforeunload',
    () => {
      window.clearInterval(timer);
      offScreenChanged();
      offSessionChanged();
      overlay.remove();
    },
    { once: true },
  );
}
