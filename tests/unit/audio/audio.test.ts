import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssetManifest } from "../../../src/contracts/assets.ts";
import type { AudioService } from "../../../src/contracts/audio.ts";
import type { PlanetContentFile } from "../../../src/contracts/content.ts";
import { createEventBus } from "../../../src/core/bus.ts";
import { connectAudioToBus } from "../../../src/audio/autoCues.ts";
import { createAudioService } from "../../../src/audio/index.ts";

class FakeParam {
  value = 1;
  values: Array<{ value: number; time: number }> = [];
  cancelScheduledValues(_time: number): void {}
  setValueAtTime(value: number, time: number): AudioParam {
    this.value = value;
    this.values.push({ value, time });
    return this as unknown as AudioParam;
  }
  linearRampToValueAtTime(value: number, time: number): AudioParam {
    this.value = value;
    this.values.push({ value, time });
    return this as unknown as AudioParam;
  }
}

class FakeGain {
  gain = new FakeParam();
  connections: unknown[] = [];
  connect(destination: unknown): unknown { this.connections.push(destination); return destination; }
  disconnect(): void {}
}

class FakeSource {
  buffer: AudioBuffer | null = null;
  loop = false;
  connections: unknown[] = [];
  startCalls: number[] = [];
  stopCalls: number[] = [];
  connect(destination: unknown): unknown { this.connections.push(destination); return destination; }
  disconnect(): void {}
  start(when = 0): void { this.startCalls.push(when); }
  stop(when = 0): void { this.stopCalls.push(when); }
}

class FakeContext {
  state: AudioContextState = "suspended";
  currentTime = 10;
  destination = {} as AudioDestinationNode;
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  async resume(): Promise<void> { this.state = "running"; }
  createGain(): GainNode {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain as unknown as GainNode;
  }
  createBufferSource(): AudioBufferSourceNode {
    const source = new FakeSource();
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }
  async decodeAudioData(_data: ArrayBuffer): Promise<AudioBuffer> {
    return { duration: 2 } as AudioBuffer;
  }
}

const manifest = {
  version: 1,
  avatars: [],
  humanoidAnimations: "",
  robotAnimations: "",
  robotVariants: [],
  audio: [
    { id: "music-a", src: "music-a.ogg", channel: "music", loop: true },
    { id: "music-b", src: "music-b.ogg", channel: "music", loop: true, gain: 0.7 },
    { id: "sfx-test", src: "sfx.ogg", channel: "sfx", loop: false },
  ],
} as AssetManifest;

const flush = async (): Promise<void> => {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
};

afterEach(() => vi.unstubAllGlobals());

describe("audio service", () => {
  it("does not create the context or throw for calls before unlock", () => {
    const context = new FakeContext();
    const factory = vi.fn(() => context as unknown as AudioContext);
    const audio = createAudioService({ manifest, baseUrl: "/assets/audio", context: factory });
    expect(() => {
      audio.playMusic("music-a");
      audio.playSfx("sfx-test");
      audio.stopMusic();
      audio.updateSettings({ musicEnabled: false });
    }).not.toThrow();
    expect(factory).not.toHaveBeenCalled();
  });

  it("applies independent mute and volume controls and starts looping music with crossfades", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 })));
    const context = new FakeContext();
    const audio = createAudioService({ manifest, baseUrl: "/assets/audio", context: () => context as unknown as AudioContext });
    expect(audio.getSettings()).toEqual({ musicEnabled: true, sfxEnabled: true, musicVolume: 0.6, sfxVolume: 0.8 });
    await audio.unlock();
    await audio.preload(["music-a", "music-b", "sfx-test"]);

    audio.playMusic("music-a", 1);
    await flush();
    audio.playMusic("music-b", 2);
    await flush();
    expect(context.sources).toHaveLength(2);
    expect(context.sources.map((source) => source.loop)).toEqual([true, true]);
    expect(context.sources[0]?.stopCalls).toEqual([12]);
    const oldMusicGain = context.sources[0]?.connections[0] as FakeGain;
    expect(oldMusicGain.gain.values.at(-1)).toEqual({ value: 0, time: 12 });

    audio.updateSettings({ musicEnabled: false, sfxEnabled: false, musicVolume: 0.25, sfxVolume: 0.3 });
    expect(context.gains[0]?.gain.value).toBe(0);
    expect(context.gains[1]?.gain.value).toBe(0);
    audio.updateSettings({ musicEnabled: true, sfxEnabled: true });
    expect(context.gains[0]?.gain.value).toBe(0.25);
    expect(context.gains[1]?.gain.value).toBe(0.3);
  });

  it("warns at most once for an absent cue id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const audio = createAudioService({ manifest, baseUrl: "/assets/audio", context: () => new FakeContext() as unknown as AudioContext });
    audio.playSfx("absent");
    audio.playMusic("absent");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("automatic audio cues", () => {
  it("routes bus events, answer result, planet music and screen/game exits", () => {
    const bus = createEventBus();
    const audio: AudioService = {
      unlock: vi.fn(async () => undefined),
      preload: vi.fn(async () => undefined),
      playMusic: vi.fn(),
      stopMusic: vi.fn(),
      playSfx: vi.fn(),
      getSettings: vi.fn(() => ({ musicEnabled: true, sfxEnabled: true, musicVolume: 0.6, sfxVolume: 0.8 })),
      updateSettings: vi.fn(),
    };
    const mars = { planet: { id: "mars", audio: { music: "music-a", ambience: [] } } } as unknown as PlanetContentFile;
    const unsubscribe = connectAudioToBus(bus, audio, [mars]);
    bus.emit("world/loaded", { planetId: "mars" });
    bus.emit("conversation/opened", { npcId: "bot", alreadySolved: false, answerOrder: ["a", "b", "c"] });
    bus.emit("conversation/answered", { npcId: "bot", answerId: "a", correct: true, attempt: 1, points: 5, feedback: { es: "bien" } });
    bus.emit("conversation/answered", { npcId: "bot", answerId: "b", correct: false, attempt: 1, points: 0, feedback: { es: "otra" } });
    bus.emit("audio/cue", { cue: "sfx-test", channel: "sfx" });
    bus.emit("game/ended", { stats: { playTimeMs: 1, score: 0, npcsEncountered: 0, npcsDiscovered: 0, questionsPassed: 0, firstTryCorrect: 0, wrongAnswers: 0, totalAnswers: 0, accuracyPercent: null } });
    bus.emit("screen/changed", { screen: "landing" });
    expect(audio.playMusic).toHaveBeenCalledWith("music-a");
    expect(audio.playSfx).toHaveBeenCalledWith("sfx-npc-greet");
    expect(audio.playSfx).toHaveBeenCalledWith("sfx-answer-correct");
    expect(audio.playSfx).toHaveBeenCalledWith("sfx-answer-wrong");
    expect(audio.playSfx).toHaveBeenCalledWith("sfx-test");
    expect(audio.playSfx).toHaveBeenCalledWith("sfx-game-end");
    expect(audio.stopMusic).toHaveBeenCalledTimes(2);
    unsubscribe();
    bus.emit("conversation/opened", { npcId: "bot", alreadySolved: true, answerOrder: ["a", "b", "c"] });
    expect(audio.playSfx).toHaveBeenCalledTimes(5);
  });
});
