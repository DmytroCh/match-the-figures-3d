export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';

export interface DifficultyPreset {
  readonly id: DifficultyId;
  readonly label: string;
  readonly gridSize: number;
  readonly faceCount: 6;
  readonly totalCards: number;
  readonly totalPairs: number;
}

export const CUBE_FACE_COUNT = 6 as const;
export const TOTAL_UNIQUE_FIGURES = 75 as const;
export const DEFAULT_DIFFICULTY: DifficultyId = 'easy';

function createPreset(
  id: DifficultyId,
  label: string,
  gridSize: number,
): DifficultyPreset {
  const totalCards = CUBE_FACE_COUNT * gridSize * gridSize;
  return Object.freeze({
    id,
    label,
    gridSize,
    faceCount: CUBE_FACE_COUNT,
    totalCards,
    totalPairs: totalCards / 2,
  });
}

export const DIFFICULTY_PRESETS: Readonly<Record<DifficultyId, DifficultyPreset>> =
  Object.freeze({
    easy: createPreset('easy', 'Easy (2×2)', 2),
    medium: createPreset('medium', 'Medium (3×3)', 3),
    hard: createPreset('hard', 'Hard (4×4)', 4),
    // Storage key stays 'expert' for backwards compatibility; shown as 'Very Hard' in UI
    expert: createPreset('expert', 'Very Hard (5×5)', 5),
  });

export const DIFFICULTY_ORDER: readonly DifficultyId[] = Object.freeze([
  'easy',
  'medium',
  'hard',
  'expert',
]);

export function getDifficultyPreset(id: DifficultyId): DifficultyPreset {
  if (!Object.prototype.hasOwnProperty.call(DIFFICULTY_PRESETS, id)) {
    throw new RangeError(`Unknown difficulty preset: ${String(id)}`);
  }
  return DIFFICULTY_PRESETS[id];
}
