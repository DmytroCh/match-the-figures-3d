import { describe, expect, it } from 'vitest';
import {
  CUBE_FACE_COUNT,
  DEFAULT_DIFFICULTY,
  DIFFICULTY_ORDER,
  DIFFICULTY_PRESETS,
  TOTAL_UNIQUE_FIGURES,
  getDifficultyPreset,
} from './presets';

describe('Difficulty Presets', () => {
  it('exposes exactly 4 fixed difficulty presets in ascending order', () => {
    expect(DIFFICULTY_ORDER).toEqual(['easy', 'medium', 'hard', 'expert']);
    expect(Object.keys(DIFFICULTY_PRESETS)).toHaveLength(4);
  });

  it('defaults to Easy (2x2)', () => {
    const preset = getDifficultyPreset(DEFAULT_DIFFICULTY);
    expect(preset.id).toBe('easy');
    expect(preset.gridSize).toBe(2);
    expect(preset.totalPairs).toBe(12);
  });

  it('satisfies exact 6-wall cube card and pair math for every preset', () => {
    for (const id of DIFFICULTY_ORDER) {
      const preset = getDifficultyPreset(id);
      const expectedCards = CUBE_FACE_COUNT * preset.gridSize * preset.gridSize;
      expect(preset.faceCount).toBe(6);
      expect(preset.totalCards).toBe(expectedCards);
      expect(preset.totalCards % 2).toBe(0);
      expect(preset.totalPairs).toBe(expectedCards / 2);
      expect(preset.totalPairs).toBeLessThanOrEqual(TOTAL_UNIQUE_FIGURES);
    }
  });

  it('matches the fixed 75-figure asset ceiling on Expert (5x5)', () => {
    expect(getDifficultyPreset('expert').gridSize).toBe(5);
    expect(getDifficultyPreset('expert').totalCards).toBe(150);
    expect(getDifficultyPreset('expert').totalPairs).toBe(TOTAL_UNIQUE_FIGURES);
  });
});
