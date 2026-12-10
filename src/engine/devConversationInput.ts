import type { EventBus } from '../contracts/events.ts';
import type { GameSessionSnapshot } from '../contracts/session.ts';

export interface DevConversationInputHandle {
  dispose(): void;
}

const ANSWER_KEYS: Readonly<Record<string, 0 | 1 | 2>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
};

export function mountDevConversationInput(
  bus: EventBus,
  getSnapshot: () => GameSessionSnapshot,
  target: Window = window,
): DevConversationInputHandle {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    const snapshot = getSnapshot();
    const activeNpcId = snapshot.activeNpcId;
    if (!activeNpcId || snapshot.exploration !== 'conversation') {
      return;
    }

    if (event.code === 'Escape') {
      event.preventDefault();
      bus.emit('cmd/close-conversation', { npcId: activeNpcId });
      return;
    }

    const answerIndex = ANSWER_KEYS[event.code];
    if (answerIndex == null) return;
    const answerOrder = snapshot.npcs[activeNpcId]?.answerOrder;
    const answerId = answerOrder?.[answerIndex];
    if (!answerId) return;

    event.preventDefault();
    bus.emit('cmd/answer', { npcId: activeNpcId, answerId });
  };

  target.addEventListener('keydown', onKeyDown);

  return {
    dispose(): void {
      target.removeEventListener('keydown', onKeyDown);
    },
  };
}
