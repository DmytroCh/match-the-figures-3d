export type Rng = () => number;

/**
 * Returns a new array shuffled uniformly via the Fisher-Yates algorithm.
 * Never mutates the input array.
 */
export function fisherYatesShuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = result[i];
    const swapTarget = result[j];
    if (current !== undefined && swapTarget !== undefined) {
      result[i] = swapTarget;
      result[j] = current;
    }
  }
  return result;
}
