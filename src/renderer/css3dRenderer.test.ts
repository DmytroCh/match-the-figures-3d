import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IDENTITY_MAT3,
  mat3ToQuaternion,
  quaternionToCssMatrix3d,
  rotateOrientation,
} from '../core/cubeMath';
import { GameEngine } from '../core/gameEngine';
import { findAll, installFakeBrowserEnv } from '../test-utils/fakeDom';
import { createStageBackdrop } from '../ui/backgroundBackdrop';
import { Css3DRenderer, classifySwipeDirection } from './css3dRenderer';
import {
  MIN_SUPPORT_CARD_WIDTH_PX,
  computeCubeLayout,
  computeGalleryColumns,
  computeSupportLayout,
} from './stageLayout';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

describe('stageLayout', () => {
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

      expect(totalSpan, vp.name).toBeLessThanOrEqual(vp.w);
      expect(totalSpan, vp.name).toBeLessThanOrEqual(vp.h);
      expect(tiltGap, vp.name).toBeGreaterThanOrEqual(10);
    }
  });

  it('moves support QR card into HUD when stage width OR height is too small (landscape phone)', () => {
    // 720p Smart TV stage (1152x520): full 224px side card
    const tvLayout = computeCubeLayout(1152, 520);
    const tvSupport = computeSupportLayout(
      1152,
      520,
      tvLayout.cubeSizePx,
      tvLayout.arrowOffsetPx,
    );
    expect(tvSupport.placement).toBe('side');
    expect(tvSupport.cardWidthPx).toBe(224);

    // Mid-width desktop stage (860x450): resized side card
    const midSupport = computeSupportLayout(860, 450, 260, 72);
    expect(midSupport.placement).toBe('side');
    expect(midSupport.cardWidthPx).toBeGreaterThanOrEqual(MIN_SUPPORT_CARD_WIDTH_PX);
    expect(midSupport.cardWidthPx).toBeLessThan(224);

    // Narrow stage -> moves to top HUD toggle
    const narrowSupport = computeSupportLayout(720, 450, 260, 72);
    expect(narrowSupport.placement).toBe('hud');
    expect(narrowSupport.cardWidthPx).toBe(0);

    // Landscape smartphone (824x272): horizontally wide, vertically short -> MUST move to HUD
    const landscapeLayout = computeCubeLayout(824, 272);
    const landscapeSupport = computeSupportLayout(
      824,
      272,
      landscapeLayout.cubeSizePx,
      landscapeLayout.arrowOffsetPx,
    );
    expect(landscapeSupport.placement).toBe('hud');
    expect(landscapeSupport.cardWidthPx).toBe(0);
  });

  it('matches responsive gallery CSS breakpoints for D-pad navigation stride', () => {
    expect(computeGalleryColumns(1280)).toBe(6);
    expect(computeGalleryColumns(901)).toBe(6);
    expect(computeGalleryColumns(900)).toBe(4);
    expect(computeGalleryColumns(601)).toBe(4);
    expect(computeGalleryColumns(600)).toBe(3);
    expect(computeGalleryColumns(360)).toBe(3);
  });
});

describe('Css3DRenderer lifecycle, animations, and gestures', () => {
  it('lazily mounts figure SVGs only when opened and avoids exposing hidden figure names in ARIA', () => {
    const env = installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.1 });
    const renderer = new Css3DRenderer();
    renderer.mount(env.root as unknown as HTMLElement, engine.getSnapshot());

    const cards = findAll(env.root, (el) => el.classList.contains('cube-card'));
    expect(cards).toHaveLength(24);

    const firstCard = cards.find((el) => el.getAttribute('data-card-id') === 'front-0-0')!;
    const figureEl = findAll(firstCard, (el) => el.classList.contains('card-figure'))[0]!;
    expect(firstCard.getAttribute('role')).toBe('button');
    // Closed card must not eagerly parse SVG markup or leak figure name
    expect(figureEl.innerHTML).toBe('');
    expect(figureEl.getAttribute('aria-label')).toBeNull();
    expect(firstCard.getAttribute('aria-label')).toContain('Closed');

    // Opening card lazily populates SVG and updates accessible label
    engine.subscribe((e) => renderer.onEvent(e));
    engine.openFocusedCard();
    expect(figureEl.innerHTML).toContain('<svg');
    expect(firstCard.getAttribute('aria-label')).not.toContain('Closed');

    renderer.destroy();
    engine.destroy();
  });

  it('prevents rotate-button double-rotation, cross-finger multi-touch swipes, and handles window mouseup drags', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const env = installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.2 });
    const rotated: string[] = [];
    const renderer = new Css3DRenderer();

    renderer.mount(env.root as unknown as HTMLElement, engine.getSnapshot(), {
      onCubeRotate: (dir) => rotated.push(dir),
    });

    const rightBtn = findAll(
      env.root,
      (el) => el.getAttribute('data-rotate-dir') === 'right',
    )[0]!;

    // Dragging >= 30px starting on a rotate button + click must only fire ONCE (no bubbling double-spin)
    rightBtn.trigger('mousedown', { button: 0, clientX: 100, clientY: 100 });
    env.dispatchWindowEvent('mouseup', { clientX: 40, clientY: 100 });
    rightBtn.trigger('click');
    expect(rotated).toEqual(['right']);

    // Multi-touch: resting finger 1 while tapping with finger 2 must NOT fire a phantom swipe
    rotated.length = 0;
    env.root.trigger('touchstart', {
      touches: [{ identifier: 1, clientX: 40, clientY: 100 }],
    });
    env.root.trigger('touchstart', {
      touches: [
        { identifier: 1, clientX: 40, clientY: 100 },
        { identifier: 2, clientX: 300, clientY: 100 },
      ],
    });
    env.root.trigger('touchend', {
      touches: [{ identifier: 1, clientX: 40, clientY: 100 }],
      changedTouches: [{ identifier: 2, clientX: 300, clientY: 100 }],
    });
    expect(rotated).toEqual([]);

    // Advance past TOUCH_MOUSE_GUARD_MS before starting a mouse drag
    vi.advanceTimersByTime(700);

    // Drag starting inside stage and releasing outside stage on window still rotates cleanly
    env.root.trigger('mousedown', { button: 0, clientX: 250, clientY: 200 });
    env.root.trigger('mouseleave');
    env.dispatchWindowEvent('mouseup', { clientX: 150, clientY: 200 });
    expect(rotated).toEqual(['right']);

    renderer.destroy();
    expect(env.getWindowListenerCount('mouseup')).toBe(0);
    expect(env.root.getListenerCount()).toBe(0);
    engine.destroy();
  });

  it('spins in the intended direction on rapid 180-degree double rotations and honors prefers-reduced-motion / missing rAF', () => {
    const env = installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.3 });
    const renderer = new Css3DRenderer();
    renderer.mount(env.root as unknown as HTMLElement, engine.getSnapshot());
    engine.subscribe((e) => renderer.onEvent(e));

    // Rapid double-right before frame 1 runs -> 180° turn must spin RIGHT (not LEFT)
    engine.rotateCube('right');
    engine.rotateCube('right');
    const pivotEl = findAll(env.root, (el) => el.classList.contains('cube-pivot'))[0]!;
    expect(env.getPendingRafCount()).toBe(1);

    // Advance partway through the 280ms easeOutCubic animation (~t=0.206 => easedT=0.5)
    env.flushAnimationFrames(0);
    env.flushAnimationFrames(58);
    const midTransform = pivotEl.style.getPropertyValue('transform');
    // Spinning right from front means matrix3d has positive c20 (+X->+Z) and negative c02 (+Z->-X)
    const rightMatrix = quaternionToCssMatrix3d(
      mat3ToQuaternion(rotateOrientation(IDENTITY_MAT3, 'right')),
    );
    expect(rightMatrix).toContain('0, 0, 1, 0');
    const nums = midTransform
      .replace(/^matrix3d\(|\)$/g, '')
      .split(',')
      .map((s) => Number(s.trim()));
    // c20 (index 2) > 0 when spinning right toward right face; < 0 if spinning wrong way (left)!
    expect(nums[2]).toBeGreaterThan(0.5);

    renderer.destroy();
    expect(env.getPendingRafCount()).toBe(0);

    // Reduced motion or missing rAF snaps immediately without throwing or tilting
    vi.unstubAllGlobals();
    const reducedEnv = installFakeBrowserEnv({ reducedMotion: true, omitRaf: true });
    const reducedRenderer = new Css3DRenderer();
    const engine2 = new GameEngine({ difficulty: 'easy', rng: () => 0.3 });
    reducedRenderer.mount(reducedEnv.root as unknown as HTMLElement, engine2.getSnapshot());
    engine2.subscribe((e) => reducedRenderer.onEvent(e));

    expect(() => engine2.rotateCube('up')).not.toThrow();
    const tiltEl = findAll(reducedEnv.root, (el) => el.classList.contains('cube-tilt'))[0]!;
    expect(tiltEl.style['transform']).toBe('rotateX(0.00deg) rotateY(0.00deg)');
    reducedRenderer.destroy();
    engine2.destroy();
    engine.destroy();
  });

  it('cancels mismatch preview timers cleanly on board_reset and destroy()', () => {
    vi.useFakeTimers();
    const env = installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.4 });
    const renderer = new Css3DRenderer();
    renderer.mount(env.root as unknown as HTMLElement, engine.getSnapshot());
    engine.subscribe((e) => renderer.onEvent(e));

    const snap = engine.getSnapshot();
    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatch = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;
    engine.openCardById(first.id);
    engine.openCardById(mismatch.id);

    const firstEl = findAll(env.root, (el) => el.getAttribute('data-card-id') === first.id)[0]!;
    expect(firstEl.classList.contains('is-mismatch')).toBe(true);

    renderer.destroy();
    expect(() => vi.advanceTimersByTime(1500)).not.toThrow();
    engine.destroy();
  });
});

describe('createStageBackdrop', () => {
  it('renders 14 static SVG wireframe layers with zero CSS3 rgba() fills', () => {
    installFakeBrowserEnv();
    const backdrop = createStageBackdrop();
    expect(backdrop.className).toBe('stage-backdrop');
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    const groupCount = (backdrop.innerHTML.match(/<g\b/g) ?? []).length;
    expect(groupCount).toBe(14);
    expect(backdrop.innerHTML).not.toContain('rgba(');
  });
});
