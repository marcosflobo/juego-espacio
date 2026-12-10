import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../../src/core/rng.ts';

describe('createSeededRng', () => {
  it('is deterministic with the same seed', () => {
    const a = createSeededRng(1234);
    const b = createSeededRng(1234);

    expect(a.next()).toBe(b.next());
    expect(a.next()).toBe(b.next());
    expect(a.shuffle(['a', 'b', 'c'])).toEqual(b.shuffle(['a', 'b', 'c']));
  });

  it('can be reseeded', () => {
    const rng = createSeededRng(1);
    const first = rng.next();
    rng.setSeed(1);
    expect(rng.next()).toBe(first);
  });
});
