/**
 * Asset contract: the manifest the engine reads to find characters, animations and audio.
 * Lives at `public/assets/manifest.json` (aggregated by the orchestrator from each owner's entries).
 * Technical rules for GLB files are defined in `docs/art/PIPELINE.md` and enforced by `npm run validate:assets`.
 */
import type { LocalizedText } from './content';

/** Clip names shared by every humanoid (avatars) via `animations.glb`. */
export type HumanoidClip = 'idle' | 'walk' | 'turn';
/** Clip names shared by every NPC robot via its animations file. */
export type RobotClip = 'idle' | 'turn' | 'talk';

export interface AvatarEntry {
  id: string;
  name: LocalizedText;
  /** Mesh + armature, no animations. */
  model: string;
  thumbnail?: string;
}

export interface RobotVariantEntry {
  id: string;
  /** Base robot GLB plus optional part GLBs (head, screen, accessory) attached to named sockets. */
  base: string;
  parts?: Record<string, string>;
  /** Palette overrides: palette slot → hex colour. */
  palette?: Record<string, string>;
}

export interface AudioCueEntry {
  id: string;
  src: string;
  channel: 'music' | 'sfx';
  loop: boolean;
  /** Linear gain applied on top of the channel volume, 0..1. */
  gain?: number;
}

export interface AssetManifest {
  version: 1;
  avatars: AvatarEntry[];
  humanoidAnimations: string;
  robotAnimations: string;
  robotVariants: RobotVariantEntry[];
  audio: AudioCueEntry[];
}
