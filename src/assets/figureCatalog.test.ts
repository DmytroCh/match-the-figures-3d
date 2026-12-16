import { describe, expect, it } from 'vitest';
import { TOTAL_UNIQUE_FIGURES } from '../core/presets';
import { FIGURE_CATALOG, getFigureById } from './figureCatalog';

describe('figureCatalog', () => {
  it('contains exactly 75 unique original geometric figures', () => {
    expect(FIGURE_CATALOG).toHaveLength(TOTAL_UNIQUE_FIGURES);

    const names = new Set<string>();
    const svgs = new Set<string>();

    for (let i = 0; i < TOTAL_UNIQUE_FIGURES; i += 1) {
      const fig = getFigureById(i);
      expect(fig.id).toBe(i);
      expect(fig.name.length).toBeGreaterThan(0);
      expect(fig.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(fig.svgMarkup).toContain('<svg viewBox="0 0 128 128"');
      expect(fig.svgMarkup).toContain('</svg>');
      // No external asset references or scripts in original SVGs
      expect(fig.svgMarkup).not.toMatch(/\b(href|src)\s*=/i);
      expect(fig.svgMarkup).not.toContain('<script');

      names.add(fig.name);
      svgs.add(fig.svgMarkup);
    }

    expect(names.size).toBe(TOTAL_UNIQUE_FIGURES);
    expect(svgs.size).toBe(TOTAL_UNIQUE_FIGURES);
  });

  it('throws on out-of-range figure IDs', () => {
    expect(() => getFigureById(-1)).toThrow(RangeError);
    expect(() => getFigureById(TOTAL_UNIQUE_FIGURES)).toThrow(RangeError);
  });
});
