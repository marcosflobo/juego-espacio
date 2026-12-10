/**
 * Event bus contract. All cross-module communication (core ↔ engine ↔ UI ↔ audio) goes through
 * these typed events. Modules must not reach into each other's internals.
 */
import type { AnswerId, LocalizedText, PlanetId } from './content';
import type { GameSessionSnapshot, Screen, SessionStats } from './session';

/** Commands: requested by UI or input, handled by the core. */
export interface CommandMap {
  'cmd/start': Record<string, never>;
  'cmd/select-avatar': { avatarId: string };
  'cmd/select-planet': { planetId: PlanetId };
  'cmd/answer': { npcId: string; answerId: AnswerId };
  'cmd/close-conversation': { npcId: string };
  'cmd/end-game': Record<string, never>;
  'cmd/back-to-landing': Record<string, never>;
  'cmd/new-game': Record<string, never>;
}

/** Facts: emitted by the core/engine after state changes. Consumers react (render, UI, audio). */
export interface EventMap {
  'screen/changed': { screen: Screen };
  'session/changed': { snapshot: GameSessionSnapshot };
  /** Emitted by the engine when the planet scene is ready; the core then starts the play clock. */
  'world/loaded': { planetId: PlanetId };
  /** Emitted by the engine (proximity system); consumed by the core. */
  'npc/proximity-enter': { npcId: string };
  'npc/proximity-exit': { npcId: string };
  'conversation/opened': { npcId: string; alreadySolved: boolean; answerOrder: [AnswerId, AnswerId, AnswerId] };
  /** `feedback` is the dialogue line chosen by the core (seeded RNG) from the shared + NPC pools. */
  'conversation/answered': {
    npcId: string;
    answerId: AnswerId;
    correct: boolean;
    attempt: number;
    points: number;
    feedback: LocalizedText;
  };
  'conversation/closed': { npcId: string; reason: 'solved' | 'cancelled' | 'game-ended' };
  'game/ended': { stats: SessionStats };
  'audio/cue': { cue: string; channel: 'music' | 'sfx' };
}

export type BusMap = CommandMap & EventMap;
export type BusKey = keyof BusMap;

export interface EventBus {
  emit<K extends BusKey>(type: K, payload: BusMap[K]): void;
  on<K extends BusKey>(type: K, handler: (payload: BusMap[K]) => void): () => void;
}
