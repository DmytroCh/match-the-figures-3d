export type Rng = () => number;

/**
 * Returns a new array shuffled uniformly via the Fisher-Yates algorithm.
 * Never mutates the input array.
 */
export function fisherYatesShuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const sample = rng();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError(
        `RNG must return a finite number in [0, 1); received ${String(sample)}.`,
      );
    }
    const j = Math.floor(sample * (i + 1));
    const current = result[i] as T;
    result[i] = result[j] as T;
    result[j] = current;
  }
  return result;
}
