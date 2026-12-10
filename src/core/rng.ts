export interface SeededRng {
  setSeed(seed: number): void;
  next(): number;
  nextInt(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
}

function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    return 0;
  }
  return Math.trunc(seed) >>> 0;
}

function mulberry32(seed: number): () => number {
  let value = normalizeSeed(seed);
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), value | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeededRng(seed = 0): SeededRng {
  let random = mulberry32(seed);

  return {
    setSeed(seedValue: number): void {
      random = mulberry32(seedValue);
    },

    next(): number {
      return random();
    },

    nextInt(maxExclusive: number): number {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new RangeError('maxExclusive must be a positive integer, got ' + String(maxExclusive));
      }
      return Math.floor(random() * maxExclusive);
    },

    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new RangeError('Cannot pick from an empty collection');
      }
      return items[this.nextInt(items.length)] as T;
    },

    shuffle<T>(items: readonly T[]): T[] {
      const clone = [...items];
      for (let i = clone.length - 1; i > 0; i -= 1) {
        const j = this.nextInt(i + 1);
        const current = clone[i];
        clone[i] = clone[j] as T;
        clone[j] = current as T;
      }
      return clone;
    },
  };
}
