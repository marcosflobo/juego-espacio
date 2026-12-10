/**
 * Audio service contract implemented in `src/audio/`. Driven by `audio/cue` events and the UI controls.
 * Music and SFX are independent channels (mute + volume each). Requires a user gesture to start.
 */
export type AudioChannel = 'music' | 'sfx';

export interface AudioSettings {
  musicEnabled: boolean;
  sfxEnabled: boolean;
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
}

export interface AudioService {
  /** Resume the AudioContext; call from a user gesture (e.g. the EMPEZAR button). */
  unlock(): Promise<void>;
  preload(cueIds: string[]): Promise<void>;
  /** Crossfades to the given looping music cue. */
  playMusic(cueId: string, fadeSeconds?: number): void;
  stopMusic(fadeSeconds?: number): void;
  playSfx(cueId: string): void;
  getSettings(): AudioSettings;
  updateSettings(patch: Partial<AudioSettings>): void;
}
