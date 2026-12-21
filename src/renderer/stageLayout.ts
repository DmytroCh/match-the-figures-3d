const MIN_CUBE_SIZE_PX = 140;
const MAX_CUBE_SIZE_PX = 540;
const COMPACT_STAGE_WIDTH_PX = 780;
const COMPACT_STAGE_HEIGHT_PX = 360;
const DESKTOP_ARROW_BTN_PX = 44;
const COMPACT_ARROW_BTN_PX = 38;
const DESKTOP_TILT_OVERHANG_RATIO = 0.115;
const COMPACT_TILT_OVERHANG_RATIO = 0.06;

export const DESKTOP_FOCUS_TILT_MAX_DEG = 12;
export const COMPACT_FOCUS_TILT_MAX_DEG = 6;

export const MIN_SUPPORT_CARD_WIDTH_PX = 168;
const MIN_SUPPORT_STAGE_HEIGHT_PX = 360;
const MAX_SUPPORT_CARD_WIDTH_720_PX = 224;
const MAX_SUPPORT_CARD_WIDTH_1080_PX = 264;
const SUPPORT_STAGE_GAP_PX = 16;

export interface CubeLayout {
  readonly cubeSizePx: number;
  readonly arrowBtnSizePx: number;
  readonly arrowOffsetPx: number;
  readonly isCompact: boolean;
  readonly focusTiltMaxDeg: number;
}

export interface SupportLayout {
  readonly placement: 'side' | 'hud';
  readonly cardWidthPx: number;
}

/**
 * Solves cube size and rotation-arrow offsets so the tilted 3D cube and all 4
 * rotation buttons always fit strictly inside the stage without overlapping the
 * cube, HUD, or bottom legend.
 */
export function computeCubeLayout(width: number, height: number): CubeLayout {
  const safeW = Math.max(240, width);
  const safeH = Math.max(200, height);
  const minDim = Math.min(safeW, safeH);
  const isCompact = safeW < COMPACT_STAGE_WIDTH_PX || safeH < COMPACT_STAGE_HEIGHT_PX;
  const arrowBtnSizePx = isCompact ? COMPACT_ARROW_BTN_PX : DESKTOP_ARROW_BTN_PX;
  const edgeMarginPx = isCompact ? 6 : 10;
  const minTiltGapPx = isCompact ? 10 : 16;
  const tiltOverhangRatio = isCompact
    ? COMPACT_TILT_OVERHANG_RATIO
    : DESKTOP_TILT_OVERHANG_RATIO;
  const focusTiltMaxDeg = isCompact
    ? COMPACT_FOCUS_TILT_MAX_DEG
    : DESKTOP_FOCUS_TILT_MAX_DEG;

  const rawCube = Math.floor(
    (minDim - 2 * (arrowBtnSizePx + edgeMarginPx)) / (1 + 2 * tiltOverhangRatio),
  );
  let cubeSizePx = Math.max(MIN_CUBE_SIZE_PX, Math.min(MAX_CUBE_SIZE_PX, rawCube));
  let tiltGapPx = Math.max(minTiltGapPx, Math.ceil(cubeSizePx * tiltOverhangRatio));
  let arrowOffsetPx = arrowBtnSizePx + tiltGapPx;

  const overflow = cubeSizePx + 2 * arrowOffsetPx - (minDim - 2 * edgeMarginPx);
  if (overflow > 0) {
    cubeSizePx = Math.max(MIN_CUBE_SIZE_PX, cubeSizePx - overflow);
    tiltGapPx = Math.max(minTiltGapPx, Math.ceil(cubeSizePx * tiltOverhangRatio));
    arrowOffsetPx = arrowBtnSizePx + tiltGapPx;
  }

  return { cubeSizePx, arrowBtnSizePx, arrowOffsetPx, isCompact, focusTiltMaxDeg };
}

/**
 * Determines whether the Support QR card fits cleanly beside the cube + left
 * rotation arrow within both available stage width AND stage height; otherwise
 * moves support into the top HUD as an expandable Buy Me a Coffee button.
 */
export function computeSupportLayout(
  stageWidth: number,
  stageHeight: number,
  cubeSizePx: number,
  arrowOffsetPx: number,
): SupportLayout {
  if (stageHeight < MIN_SUPPORT_STAGE_HEIGHT_PX) {
    return { placement: 'hud', cardWidthPx: 0 };
  }

  const maxWidth =
    stageWidth >= 1400 ? MAX_SUPPORT_CARD_WIDTH_1080_PX : MAX_SUPPORT_CARD_WIDTH_720_PX;
  const leftSpace = Math.floor(
    stageWidth / 2 - (cubeSizePx / 2 + arrowOffsetPx) - SUPPORT_STAGE_GAP_PX,
  );
  // Card height scales roughly as 1.28 * width + 80px (badge + square QR + caption + padding)
  const heightLimitedWidth = Math.floor((stageHeight - 80) / 1.28);
  const availableWidth = Math.min(maxWidth, leftSpace, heightLimitedWidth);

  if (availableWidth < MIN_SUPPORT_CARD_WIDTH_PX) {
    return { placement: 'hud', cardWidthPx: 0 };
  }

  return {
    placement: 'side',
    cardWidthPx: availableWidth,
  };
}

/**
 * Computes the Figures Gallery column count matching responsive CSS breakpoints
 * (`ui.css`: 6 cols desktop/TV, 4 cols <= 900px, 3 cols <= 600px).
 */
export function computeGalleryColumns(viewportWidth: number): number {
  if (viewportWidth <= 600) {
    return 3;
  }
  if (viewportWidth <= 900) {
    return 4;
  }
  return 6;
}
