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

export const DIFFICULTY_PRESETS: Readonly<Record<DifficultyId, DifficultyPreset>> = {
  easy: {
    id: 'easy',
    label: 'Easy (2×2)',
    gridSize: 2,
    faceCount: CUBE_FACE_COUNT,
    totalCards: 24,
    totalPairs: 12,
  },
  medium: {
    id: 'medium',
    label: 'Medium (3×3)',
    gridSize: 3,
    faceCount: CUBE_FACE_COUNT,
    totalCards: 54,
    totalPairs: 27,
  },
  hard: {
    id: 'hard',
    label: 'Hard (4×4)',
    gridSize: 4,
    faceCount: CUBE_FACE_COUNT,
    totalCards: 96,
    totalPairs: 48,
  },
  // Storage key stays 'expert' for backwards compatibility; shown as 'Very Hard' in UI
  expert: {
    id: 'expert',
    label: 'Very Hard (5×5)',
    gridSize: 5,
    faceCount: CUBE_FACE_COUNT,
    totalCards: 150,
    totalPairs: 75,
  },
};

export const DIFFICULTY_ORDER: readonly DifficultyId[] = [
  'easy',
  'medium',
  'hard',
  'expert',
];

export function getDifficultyPreset(id: DifficultyId): DifficultyPreset {
  return DIFFICULTY_PRESETS[id];
}
