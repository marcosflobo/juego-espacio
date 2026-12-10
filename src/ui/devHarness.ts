import type { AudioService, AudioSettings } from '../contracts/audio.ts';
import type { EventBus } from '../contracts/events.ts';
import type { AssetManifest } from '../contracts/assets.ts';
import type { DialogueFile, PlanetContentFile } from '../contracts/content.ts';
import type { WorldScreenBridge } from '../contracts/ui-bridge.ts';
import { createGameCore } from '../core/index.ts';
import { mountUi } from './index.ts';
import dialogueFile from '../../data/common/dialogue.json';
import uiStrings from '../../data/common/ui.json';
import manifestFile from '../../public/assets/manifest.json';
import marsContent from '../../data/content/mars/content.json';

type HarnessApi = {
  bus: EventBus;
  snapshot: () => unknown;
};

class FakeBridge implements WorldScreenBridge {
  npcBubbleAnchor(): { x: number; y: number; visible: boolean } {
    return {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.32,
      visible: true,
    };
  }
}

class FakeAudio implements AudioService {
  private settings: AudioSettings = {
    musicEnabled: true,
    sfxEnabled: true,
    musicVolume: 0.7,
    sfxVolume: 0.8,
  };

  async unlock(): Promise<void> {}
  async preload(): Promise<void> {}
  playMusic(): void {}
  stopMusic(): void {}
  playSfx(): void {}
  getSettings(): AudioSettings {
    return this.settings;
  }
  updateSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
  }
}

const root = document.getElementById('ui-root');
if (!root) {
  throw new Error('Missing #ui-root');
}

const planets = [marsContent as unknown as PlanetContentFile];
const dialogue = dialogueFile as unknown as DialogueFile;
const manifest = manifestFile as unknown as AssetManifest;

const core = createGameCore({
  planets,
  dialogue,
  seed: 7,
});

const audio = new FakeAudio();
const ui = mountUi({
  root,
  bus: core.bus,
  getSnapshot: () => core.snapshot(),
  planets,
  dialogue,
  manifest,
  strings: uiStrings,
  bridge: new FakeBridge(),
  audio,
});

let worldLoadedForPlanet: string | null = null;
core.bus.on('session/changed', ({ snapshot }) => {
  if (snapshot.screen !== 'exploring' || !snapshot.planetId) {
    return;
  }
  if (worldLoadedForPlanet === snapshot.planetId) {
    return;
  }
  worldLoadedForPlanet = snapshot.planetId;
  core.bus.emit('world/loaded', { planetId: snapshot.planetId });
});

(window as unknown as { __uiHarness: HarnessApi }).__uiHarness = {
  bus: core.bus,
  snapshot: () => core.snapshot(),
};

window.addEventListener('beforeunload', () => {
  ui.dispose();
  core.dispose();
});
