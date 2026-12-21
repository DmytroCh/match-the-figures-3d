import { describe, expect, it } from 'vitest';
import { formatElapsedTime } from './formatTime';

describe('formatElapsedTime', () => {
  it('formats sub-hour durations as MM:SS and hour+ durations as HH:MM:SS', () => {
    expect(formatElapsedTime(0)).toBe('00:00');
    expect(formatElapsedTime(-500)).toBe('00:00');
    expect(formatElapsedTime(9_900)).toBe('00:09');
    expect(formatElapsedTime(65_000)).toBe('01:05');
    expect(formatElapsedTime(3_599_000)).toBe('59:59');
    expect(formatElapsedTime(3_661_000)).toBe('01:01:01');
  });

  it('guards non-finite inputs cleanly without returning NaN or Infinity strings', () => {
    expect(formatElapsedTime(Number.NaN)).toBe('00:00');
    expect(formatElapsedTime(Number.POSITIVE_INFINITY)).toBe('00:00');
    expect(formatElapsedTime(Number.NEGATIVE_INFINITY)).toBe('00:00');
  });
});
