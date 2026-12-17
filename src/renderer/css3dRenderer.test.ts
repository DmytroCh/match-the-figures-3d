import { describe, expect, it } from 'vitest';
import {
  MIN_SUPPORT_CARD_WIDTH_PX,
  classifySwipeDirection,
  computeCubeLayout,
  computeSupportLayout,
} from './css3dRenderer';

describe('classifySwipeDirection', () => {
  it('ignores tiny taps/jitter below the swipe threshold', () => {
    expect(classifySwipeDirection(0, 0)).toBeNull();
    expect(classifySwipeDirection(15, -12)).toBeNull();
    expect(classifySwipeDirection(-29, 20)).toBeNull();
  });

  it('maps physical drag/swipe vectors to the adjacent wall rolling into view', () => {
    expect(classifySwipeDirection(-60, 8)).toBe('right');
    expect(classifySwipeDirection(55, -10)).toBe('left');
    expect(classifySwipeDirection(10, -50)).toBe('down');
    expect(classifySwipeDirection(-12, 48)).toBe('up');
  });
});

describe('computeCubeLayout', () => {
  it('fits cube + tilted arrow offsets strictly inside the stage across TV, desktop, and mobile viewports', () => {
    const viewports: ReadonlyArray<{ readonly name: string; readonly w: number; readonly h: number }> = [
      { name: 'Smart TV 720p', w: 1152, h: 520 },
      { name: 'Smart TV 1080p', w: 1640, h: 800 },
      { name: 'Mid browser pane', w: 800, h: 450 },
      { name: 'Mobile portrait', w: 370, h: 680 },
      { name: 'Mobile landscape', w: 647, h: 315 },
    ];

    for (const vp of viewports) {
      const layout = computeCubeLayout(vp.w, vp.h);
      const totalSpan = layout.cubeSizePx + layout.arrowOffsetPx * 2;
      const tiltGap = layout.arrowOffsetPx - layout.arrowBtnSizePx;

      // Total cube + both opposite rotation arrows must never overflow stage width or height
      expect(totalSpan, vp.name).toBeLessThanOrEqual(vp.w);
      expect(totalSpan, vp.name).toBeLessThanOrEqual(vp.h);

      // Gap from flat cube face to arrow button must clear the 12-degree 3D tilt overhang
      expect(tiltGap, vp.name).toBeGreaterThanOrEqual(
        Math.floor(layout.cubeSizePx * 0.1),
      );
    }
  });
});

describe('computeSupportLayout', () => {
  it('keeps side card full size on 720p/1080p TVs, resizes smoothly on mid-width panes, and moves to HUD when too small', () => {
    // 720p Smart TV stage (1152px wide): full 224px side card
    const tvLayout = computeCubeLayout(1152, 520);
    const tvSupport = computeSupportLayout(1152, tvLayout.cubeSizePx, tvLayout.arrowOffsetPx);
    expect(tvSupport.placement).toBe('side');
    expect(tvSupport.cardWidthPx).toBe(224);

    // Mid-width desktop stage where left space is between MIN_SUPPORT_CARD_WIDTH_PX and 224px
    const midCube = 260;
    const midArrow = 72;
    // Left half = 430; cubeHalf + arrow + 16 gap = 130 + 72 + 16 = 218 -> 212px free -> resized side card
    const midSupport = computeSupportLayout(860, midCube, midArrow);
    expect(midSupport.placement).toBe('side');
    expect(midSupport.cardWidthPx).toBeGreaterThanOrEqual(MIN_SUPPORT_CARD_WIDTH_PX);
    expect(midSupport.cardWidthPx).toBeLessThan(224);

    // Narrow stage where left space < MIN_SUPPORT_CARD_WIDTH_PX -> moves to top HUD toggle
    const narrowSupport = computeSupportLayout(720, midCube, midArrow);
    expect(narrowSupport.placement).toBe('hud');
    expect(narrowSupport.cardWidthPx).toBe(0);
  });
});
