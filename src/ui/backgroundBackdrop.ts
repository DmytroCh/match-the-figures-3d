import { getFigureById } from '../assets/figureCatalog';

interface BackdropPlacement {
  readonly figureId: number;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rotateDeg: number;
  readonly opacity: number;
}

/**
 * Curated 16:9 perimeter composition showcasing original 3D & geometric figures
 * from FIGURE_CATALOG while keeping the center 3D cube zone calm and high-contrast.
 */
const BACKDROP_LAYOUT: readonly BackdropPlacement[] = [
  // Left perimeter
  { figureId: 9, x: -20, y: -10, size: 220, rotateDeg: -14, opacity: 0.16 }, // Isometric Cube
  { figureId: 7, x: 190, y: 65, size: 155, rotateDeg: 12, opacity: 0.13 }, // Hexagon
  { figureId: 12, x: 18, y: 245, size: 165, rotateDeg: -18, opacity: 0.14 }, // Crescent
  { figureId: 19, x: 240, y: 315, size: 120, rotateDeg: -24, opacity: 0.1 }, // Double Chevron
  { figureId: 20, x: 40, y: 460, size: 245, rotateDeg: 10, opacity: 0.16 }, // Isometric Pyramid
  { figureId: 72, x: 285, y: 550, size: 165, rotateDeg: -8, opacity: 0.14 }, // Honeycomb Trio

  // Top & bottom subtle center framing
  { figureId: 43, x: 545, y: -55, size: 195, rotateDeg: 8, opacity: 0.11 }, // Cut Brilliant
  { figureId: 30, x: 548, y: 585, size: 185, rotateDeg: -6, opacity: 0.11 }, // Infinity Loop

  // Right perimeter
  { figureId: 10, x: 875, y: 55, size: 150, rotateDeg: -16, opacity: 0.14 }, // Five-Point Star
  { figureId: 49, x: 1055, y: -35, size: 255, rotateDeg: 15, opacity: 0.15 }, // Wireframe Sphere
  { figureId: 21, x: 920, y: 305, size: 135, rotateDeg: 18, opacity: 0.11 }, // Cylinder
  { figureId: 22, x: 1090, y: 240, size: 190, rotateDeg: 14, opacity: 0.14 }, // Crystal Octahedron
  { figureId: 16, x: 835, y: 555, size: 160, rotateDeg: 0, opacity: 0.13 }, // Concentric Target
  { figureId: 74, x: 1030, y: 465, size: 245, rotateDeg: -20, opacity: 0.15 }, // Gear Wheel
];

function extractSvgInnerMarkup(svgMarkup: string): string {
  const openEnd = svgMarkup.indexOf('>');
  const closeStart = svgMarkup.lastIndexOf('</svg>');
  if (openEnd === -1 || closeStart === -1 || closeStart <= openEnd) {
    return '';
  }
  return svgMarkup.slice(openEnd + 1, closeStart);
}

/**
 * Generates a 100% original ambient geometric wireframe backdrop using our
 * expanded 75-figure catalog on a dark wireframe stage (#121418 / #000000).
 * Rendered once as a single static inline SVG for near-zero TV GPU overhead.
 */
export function createStageBackdrop(): HTMLDivElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'stage-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const layers = BACKDROP_LAYOUT.map((item) => {
    const fig = getFigureById(item.figureId);
    const cx = item.x + item.size / 2;
    const cy = item.y + item.size / 2;
    const scale = item.size / 128;
    // Keep visual line weight crisp and delicate (~2px) regardless of figure scale
    const strokeWidth = Number((2.2 / scale).toFixed(2));
    const inner = extractSvgInnerMarkup(fig.svgMarkup);

    return (
      `<g opacity="${String(item.opacity)}" ` +
      `transform="translate(${String(cx)}, ${String(cy)}) rotate(${String(item.rotateDeg)}) scale(${scale.toFixed(4)}) translate(-64, -64)" ` +
      `stroke="${fig.color}" stroke-width="${String(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">` +
      `${inner}</g>`
    );
  }).join('');

  backdrop.innerHTML =
    `<svg viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" fill="none">` +
    `${layers}</svg>`;

  return backdrop;
}
