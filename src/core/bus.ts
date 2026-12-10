import type { BusKey, BusMap, EventBus } from '../contracts/events.ts';

type Handler<K extends BusKey> = (payload: BusMap[K]) => void;

export function createEventBus(): EventBus {
  const listeners = new Map<BusKey, Set<Handler<BusKey>>>();

  return {
    emit<K extends BusKey>(type: K, payload: BusMap[K]): void {
      const handlers = listeners.get(type);
      if (!handlers || handlers.size === 0) {
        return;
      }

      for (const handler of handlers) {
        (handler as Handler<K>)(payload);
      }
    },

    on<K extends BusKey>(type: K, handler: Handler<K>): () => void {
      let handlers = listeners.get(type);
      if (!handlers) {
        handlers = new Set<Handler<BusKey>>();
        listeners.set(type, handlers);
      }

      handlers.add(handler as Handler<BusKey>);

      return () => {
        const current = listeners.get(type);
        if (!current) {
          return;
        }

        current.delete(handler as Handler<BusKey>);
        if (current.size === 0) {
          listeners.delete(type);
        }
      };
    },
  };
}
