import { describe, expect, it } from 'vitest';
import { accuracyPercent, pointsForAttempt } from '../../src/contracts/session.ts';

describe('pointsForAttempt', () => {
  it.each([
    [1, 5],
    [2, 3],
    [3, 1],
    [4, 0],
    [10, 0],
  ])('attempt %i scores %i', (attempt, points) => {
    expect(pointsForAttempt(attempt)).toBe(points);
  });

  it.each([0, -1, 1.5])('rejects invalid attempt %d', (attempt) => {
    expect(() => pointsForAttempt(attempt)).toThrow(RangeError);
  });
});

describe('accuracyPercent', () => {
  it('is null when there are no answers', () => {
    expect(accuracyPercent(0, 0)).toBeNull();
  });

  it('is a 0..100 percentage', () => {
    expect(accuracyPercent(3, 4)).toBe(75);
  });
});
