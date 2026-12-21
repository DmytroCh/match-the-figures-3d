import { describe, expect, it } from 'vitest';
import { fisherYatesShuffle } from './shuffle';

describe('fisherYatesShuffle', () => {
  it('returns a new shuffled copy without mutating the input array', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const snapshot = input.slice();
    let step = 0;
    const rng = (): number => {
      step += 1;
      return ((step * 37) % 100) / 100;
    };

    const shuffled = fisherYatesShuffle(input, rng);
    expect(input).toEqual(snapshot);
    expect(shuffled).not.toBe(input);
    expect(shuffled.slice().sort((a, b) => a - b)).toEqual(snapshot);
  });

  it('handles empty and single-element arrays safely', () => {
    expect(fisherYatesShuffle([])).toEqual([]);
    expect(fisherYatesShuffle([42])).toEqual([42]);
  });

  it('correctly shuffles generic arrays containing undefined elements', () => {
    const input: Array<string | undefined> = [undefined, 'a', undefined, 'b'];
    // Always pick index 0 so index 3 ('b') swaps with index 0 (undefined), etc.
    const shuffled = fisherYatesShuffle(input, () => 0);
    expect(shuffled).toEqual(['a', undefined, 'b', undefined]);
  });

  it('rejects out-of-range or non-finite RNG outputs with RangeError', () => {
    expect(() => fisherYatesShuffle([1, 2, 3], () => 1)).toThrow(RangeError);
    expect(() => fisherYatesShuffle([1, 2, 3], () => -0.01)).toThrow(RangeError);
    expect(() => fisherYatesShuffle([1, 2, 3], () => Number.NaN)).toThrow(RangeError);
    expect(() => fisherYatesShuffle([1, 2, 3], () => Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
  });
});
