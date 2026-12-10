import type { AudioService } from "../contracts/audio";
import type { EventBus } from "../contracts/events";
import type { PlanetContentFile } from "../contracts/content";

/** Connect event facts to locally declared music and sound cues. */
export function connectAudioToBus(
  bus: EventBus,
  audio: AudioService,
  planets: readonly PlanetContentFile[],
): () => void {
  const planetsById = new Map(planets.map((entry) => [entry.planet.id, entry]));
  const unsubscribers = [
    bus.on("world/loaded", ({ planetId }) => {
      const planet = planetsById.get(planetId);
      if (planet?.planet.audio.music) audio.playMusic(planet.planet.audio.music);
    }),
    bus.on("conversation/opened", () => audio.playSfx("sfx-npc-greet")),
    bus.on("conversation/answered", ({ correct }) => {
      audio.playSfx(correct ? "sfx-answer-correct" : "sfx-answer-wrong");
    }),
    bus.on("game/ended", () => {
      audio.stopMusic();
      audio.playSfx("sfx-game-end");
    }),
    bus.on("screen/changed", ({ screen }) => {
      if (screen === "landing") audio.stopMusic();
    }),
    bus.on("audio/cue", ({ cue, channel }) => {
      if (channel === "music") audio.playMusic(cue);
      else audio.playSfx(cue);
    }),
  ];
  return () => unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
}
