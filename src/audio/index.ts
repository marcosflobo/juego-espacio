import type { AudioService, AudioSettings } from "../contracts/audio";
import type { AssetManifest, AudioCueEntry } from "../contracts/assets";

export interface AudioServiceOptions {
  manifest: AssetManifest;
  baseUrl: string;
  context?: () => AudioContext;
}

interface ActiveMusic {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const DEFAULT_SETTINGS: AudioSettings = {
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.6,
  sfxVolume: 0.8,
};

const clampVolume = (value: number): number => Math.max(0, Math.min(1, value));

/** Local-file Web Audio implementation. The context is intentionally created only by unlock(). */
export function createAudioService(opts: AudioServiceOptions): AudioService {
  const cues = new Map<string, AudioCueEntry>(opts.manifest.audio.map((cue) => [cue.id, cue]));
  const bytes = new Map<string, Promise<ArrayBuffer>>();
  const decoded = new Map<string, Promise<AudioBuffer>>();
  const warned = new Set<string>();
  let context: AudioContext | undefined;
  let musicBus: GainNode | undefined;
  let sfxBus: GainNode | undefined;
  let settings: AudioSettings = { ...DEFAULT_SETTINGS };
  let currentMusic: ActiveMusic | undefined;
  let requestedMusic: string | undefined;
  let musicRequest = 0;

  const warnOnce = (id: string, reason: string): void => {
    if (warned.has(id)) return;
    warned.add(id);
    console.warn(`Audio cue "${id}" ${reason}`);
  };

  const cueFor = (id: string): AudioCueEntry | undefined => {
    const cue = cues.get(id);
    if (!cue) warnOnce(id, "is not present in the asset manifest.");
    return cue;
  };

  const setGain = (gain: GainNode | undefined, value: number): void => {
    if (gain) gain.gain.value = value;
  };

  const applySettings = (): void => {
    setGain(musicBus, settings.musicEnabled ? settings.musicVolume : 0);
    setGain(sfxBus, settings.sfxEnabled ? settings.sfxVolume : 0);
  };

  const ensureContext = (): AudioContext | undefined => {
    if (context) return context;
    try {
      const createContext = opts.context ?? (() => new AudioContext());
      context = createContext();
      musicBus = context.createGain();
      sfxBus = context.createGain();
      musicBus.connect(context.destination);
      sfxBus.connect(context.destination);
      applySettings();
      return context;
    } catch {
      context = undefined;
      musicBus = undefined;
      sfxBus = undefined;
      return undefined;
    }
  };

  const fetchBytes = (cue: AudioCueEntry): Promise<ArrayBuffer> => {
    let result = bytes.get(cue.id);
    if (!result) {
      result = (async () => {
        try {
          const base = opts.baseUrl.endsWith("/") ? opts.baseUrl : `${opts.baseUrl}/`;
          const url = new URL(cue.src, new URL(base, globalThis.location?.href ?? "http://localhost/"));
          const response = await fetch(url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return await response.arrayBuffer();
        } catch (error) {
          warnOnce(cue.id, `could not be loaded (${error instanceof Error ? error.message : "load failed"}).`);
          throw error;
        }
      })();
      bytes.set(cue.id, result);
      void result.catch(() => {
        if (bytes.get(cue.id) === result) bytes.delete(cue.id);
      });
    }
    return result;
  };

  const getDecoded = async (cue: AudioCueEntry): Promise<AudioBuffer> => {
    const audioContext = context;
    if (!audioContext) throw new Error("AudioContext is locked");
    let result = decoded.get(cue.id);
    if (!result) {
      result = fetchBytes(cue).then((data) => audioContext.decodeAudioData(data.slice(0)));
      decoded.set(cue.id, result);
      void result.catch(() => {
        if (decoded.get(cue.id) === result) decoded.delete(cue.id);
        warnOnce(cue.id, "could not be decoded.");
      });
    }
    return result;
  };

  const scheduleGain = (gain: GainNode, from: number, to: number, start: number, duration: number): void => {
    const param = gain.gain;
    param.cancelScheduledValues(start);
    param.setValueAtTime(from, start);
    if (duration > 0) param.linearRampToValueAtTime(to, start + duration);
    else param.setValueAtTime(to, start);
  };

  const startMusic = async (id: string, fadeSeconds: number, request: number): Promise<void> => {
    const cue = cueFor(id);
    if (!cue || cue.channel !== "music") return;
    const audioContext = ensureContext();
    if (!audioContext || !musicBus) return;
    try {
      const buffer = await getDecoded(cue);
      if (request !== musicRequest || !context || !musicBus) return;
      const nextSource = context.createBufferSource();
      const nextGain = context.createGain();
      nextSource.buffer = buffer;
      nextSource.loop = cue.loop;
      nextSource.connect(nextGain);
      nextGain.connect(musicBus);
      const now = context.currentTime;
      const duration = Math.max(0, Number.isFinite(fadeSeconds) ? fadeSeconds : 0);
      const target = cue.gain ?? 1;
      scheduleGain(nextGain, duration > 0 ? 0 : target, target, now, duration);
      const previous = currentMusic;
      currentMusic = { source: nextSource, gain: nextGain };
      nextSource.start(now);
      if (previous) {
        scheduleGain(previous.gain, previous.gain.gain.value, 0, now, duration);
        try { previous.source.stop(now + duration); } catch { /* Already stopped. */ }
      }
    } catch {
      // Load and decode failures must not interrupt game flow.
    }
  };

  const service: AudioService = {
    async unlock(): Promise<void> {
      const audioContext = ensureContext();
      if (!audioContext) return;
      try {
        if (audioContext.state === "suspended") await audioContext.resume();
      } catch {
        return;
      }
      await Promise.all([...cues.values()].filter((cue) => bytes.has(cue.id)).map(async (cue) => {
        try { await getDecoded(cue); } catch { /* Reported once by loader. */ }
      }));
      if (requestedMusic) void startMusic(requestedMusic, 0.8, musicRequest);
    },

    async preload(cueIds: string[]): Promise<void> {
      await Promise.all(cueIds.map(async (id) => {
        const cue = cueFor(id);
        if (!cue) return;
        try {
          await fetchBytes(cue);
          if (context) await getDecoded(cue);
        } catch { /* Best effort; game flow continues without the asset. */ }
      }));
    },

    playMusic(cueId: string, fadeSeconds = 0.8): void {
      if (!cueFor(cueId)) return;
      requestedMusic = cueId;
      const request = ++musicRequest;
      if (!context) return;
      void startMusic(cueId, fadeSeconds, request);
    },

    stopMusic(fadeSeconds = 0.5): void {
      requestedMusic = undefined;
      const request = ++musicRequest;
      const previous = currentMusic;
      currentMusic = undefined;
      if (!previous || !context) return;
      const duration = Math.max(0, Number.isFinite(fadeSeconds) ? fadeSeconds : 0);
      const now = context.currentTime;
      scheduleGain(previous.gain, previous.gain.gain.value, 0, now, duration);
      try { previous.source.stop(now + duration); } catch { /* Stop is idempotent. */ }
      musicRequest = request;
    },

    playSfx(cueId: string): void {
      const cue = cueFor(cueId);
      if (!cue || cue.channel !== "sfx" || !context || !sfxBus) return;
      void getDecoded(cue).then((buffer) => {
        if (!context || !sfxBus) return;
        try {
          const source = context.createBufferSource();
          const gain = context.createGain();
          source.buffer = buffer;
          source.loop = false;
          gain.gain.value = cue.gain ?? 1;
          source.connect(gain);
          gain.connect(sfxBus);
          source.start();
        } catch { /* SFX are best effort. */ }
      }).catch(() => undefined);
    },

    getSettings(): AudioSettings { return { ...settings }; },

    updateSettings(patch: Partial<AudioSettings>): void {
      if (typeof patch.musicEnabled === "boolean") settings.musicEnabled = patch.musicEnabled;
      if (typeof patch.sfxEnabled === "boolean") settings.sfxEnabled = patch.sfxEnabled;
      if (typeof patch.musicVolume === "number" && Number.isFinite(patch.musicVolume)) settings.musicVolume = clampVolume(patch.musicVolume);
      if (typeof patch.sfxVolume === "number" && Number.isFinite(patch.sfxVolume)) settings.sfxVolume = clampVolume(patch.sfxVolume);
      applySettings();
    },
  };
  return service;
}
