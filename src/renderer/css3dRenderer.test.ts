import { describe, expect, it } from 'vitest';
import { classifySwipeDirection, computeCubeSizePx } from './css3dRenderer';

describe('classifySwipeDirection', () => {
  it('ignores tiny taps/jitter below the swipe threshold', () => {
    expect(classifySwipeDirection(0, 0)).toBeNull();
    expect(classifySwipeDirection(15, -12)).toBeNull();
    expect(classifySwipeDirection(-29, 20)).toBeNull();
  });

  it('maps physical drag/swipe vectors to the adjacent wall rolling into view', () => {
    // Dragging left rolls the right face into view
    expect(classifySwipeDirection(-60, 8)).toBe('right');
    // Dragging right rolls the left face into view
    expect(classifySwipeDirection(55, -10)).toBe('left');
    // Dragging up rolls the bottom face into view
    expect(classifySwipeDirection(10, -50)).toBe('down');
    // Dragging down rolls the top face into view
    expect(classifySwipeDirection(-12, 48)).toBe('up');
  });
});

describe('computeCubeSizePx', () => {
  it('preserves exact 10-foot Smart TV cube sizing on 720p and 1080p viewports', () => {
    // 720p TV stage (~1152x490) -> floor(min(1152*0.62, 490*0.72)) = 352
    expect(computeCubeSizePx(1152, 490)).toBe(352);
    // 1080p TV stage (~1640x760) -> capped at 540
    expect(computeCubeSizePx(1640, 760)).toBe(540);
  });

  it('sizes cube to leave room for rotation arrows on mobile portrait and landscape', () => {
    // Mobile portrait (370x680) -> fits inside width with left/right arrows + tilt clearance
    const portrait = computeCubeSizePx(370, 680);
    expect(portrait).toBeGreaterThanOrEqual(240);
    expect(portrait).toBeLessThanOrEqual(370 - 108);

    // Mobile landscape (647x322) -> never overflows short vertical stage or HUD
    const landscape = computeCubeSizePx(647, 322);
    expect(landscape).toBeGreaterThanOrEqual(150);
    expect(landscape).toBeLessThanOrEqual(322 - 108);
  });
});
