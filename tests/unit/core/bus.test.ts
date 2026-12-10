import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from '../../../src/core/bus.ts';

describe('createEventBus', () => {
  it('emits payloads and supports unsubscribe', () => {
    const bus = createEventBus();
    const handler = vi.fn();

    const off = bus.on('cmd/start', handler);
    bus.emit('cmd/start', {});
    off();
    bus.emit('cmd/start', {});

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('supports multiple listeners per event', () => {
    const bus = createEventBus();
    const first = vi.fn();
    const second = vi.fn();

    bus.on('audio/cue', first);
    bus.on('audio/cue', second);

    bus.emit('audio/cue', { cue: 'music-mars', channel: 'music' });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
