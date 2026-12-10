/**
 * Bridge between the engine (3D world) and the DOM UI layer.
 * The engine implements `WorldScreenBridge`; the UI consumes it only to place NPC speech bubbles.
 * `mountUi` is implemented in `src/ui/index.ts` and called once from `src/main.ts`.
 */
import type { DialogueFile, LocalizedText, PlanetContentFile } from './content';
import type { AssetManifest } from './assets';
import type { AudioService } from './audio';
import type { EventBus } from './events';
import type { GameSessionSnapshot } from './session';

export interface ScreenPoint {
  /** CSS pixels relative to the viewport. */
  x: number;
  y: number;
  /** False when behind the camera or outside the viewport. */
  visible: boolean;
}

export interface WorldScreenBridge {
  /** Screen position just above the NPC head, or null if the NPC is not in the current scene. */
  npcBubbleAnchor(npcId: string): ScreenPoint | null;
}

/** Player-visible interface strings: `data/common/ui.json` (owned by ui-engineer). */
export type UiStrings = Record<string, LocalizedText>;

export interface UiContext {
  root: HTMLElement;
  bus: EventBus;
  getSnapshot: () => GameSessionSnapshot;
  planets: PlanetContentFile[];
  dialogue: DialogueFile;
  manifest: AssetManifest;
  strings: UiStrings;
  bridge: WorldScreenBridge;
  /** Optional until the audio player exists; UI controls must tolerate its absence. */
  audio?: AudioService;
}

export interface UiHandle {
  dispose(): void;
}

export type MountUi = (ctx: UiContext) => UiHandle;
