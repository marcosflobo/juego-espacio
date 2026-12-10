import { DEFAULT_PROXIMITY_RADIUS } from '../contracts/session.ts';
import type { EventBus } from '../contracts/events.ts';
import type { NpcActor } from './npcActor.ts';

export class ProximitySystem {
  private readonly inside = new Set<string>();

  constructor(
    private readonly bus: EventBus,
    private readonly radius = DEFAULT_PROXIMITY_RADIUS,
  ) {}

  update(playerX: number, playerZ: number, actorsByNpcId: ReadonlyMap<string, NpcActor>): void {
    const seen = new Set<string>();

    for (const [npcId, actor] of actorsByNpcId) {
      const dx = actor.object.position.x - playerX;
      const dz = actor.object.position.z - playerZ;
      const isInside = Math.hypot(dx, dz) <= this.radius;
      seen.add(npcId);
      const wasInside = this.inside.has(npcId);
      if (isInside && !wasInside) {
        this.inside.add(npcId);
        this.bus.emit('npc/proximity-enter', { npcId });
      } else if (!isInside && wasInside) {
        this.inside.delete(npcId);
        this.bus.emit('npc/proximity-exit', { npcId });
      }
    }

    for (const npcId of Array.from(this.inside)) {
      if (!seen.has(npcId)) {
        this.inside.delete(npcId);
      }
    }
  }

  reset(): void {
    this.inside.clear();
  }
}
