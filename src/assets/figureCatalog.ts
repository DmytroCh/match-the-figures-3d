import { TOTAL_UNIQUE_FIGURES } from '../core/presets';

export interface FigureDefinition {
  readonly id: number;
  readonly name: string;
  readonly color: string;
  readonly svgBody: string;
  readonly svgMarkup: string;
}

interface RawFigureSpec {
  readonly name: string;
  readonly color: string;
  readonly body: string;
}

/**
 * Helper to generate regular polygon vertex strings centered at (64, 64).
 */
function regularPolygonPoints(
  sides: number,
  radius: number,
  startAngleDeg = -90,
  cx = 64,
  cy = 64,
): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i += 1) {
    const rad = ((startAngleDeg + (360 / sides) * i) * Math.PI) / 180;
    const x = Number((cx + radius * Math.cos(rad)).toFixed(2));
    const y = Number((cy + radius * Math.sin(rad)).toFixed(2));
    pts.push(`${String(x)},${String(y)}`);
  }
  return pts.join(' ');
}

/**
 * Helper to generate star polygon vertex strings centered at (64, 64).
 */
function starPolygonPoints(
  points: number,
  outerRadius: number,
  innerRadius: number,
  startAngleDeg = -90,
): string {
  const pts: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const rad = ((startAngleDeg + (360 / total) * i) * Math.PI) / 180;
    const x = Number((64 + r * Math.cos(rad)).toFixed(2));
    const y = Number((64 + r * Math.sin(rad)).toFixed(2));
    pts.push(`${String(x)},${String(y)}`);
  }
  return pts.join(' ');
}

function wrapFigureSvg(color: string, body: string): string {
  return (
    `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" ` +
    `fill="none" stroke="${color}" stroke-width="5" ` +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
    `${body}</svg>`
  );
}

/**
 * Fixed catalog of 75 100% original geometric & isometric wireframe figures.
 *
 * IDs 0-9 establish the 10 core geometric shapes (baseline strokes: #cc0000, #e69138,
 * #f1c232, #6aa84f, #a61c00, #45818e, #3c78d8, #3d85c6, #674ea7, #a64d79),
 * refined for high 10-foot Smart TV contrast on dark card faces.
 * IDs 10-74 expand to 75 structurally unique silhouettes covering Easy (12),
 * Medium (27), Hard (48), and Very Hard (75) cube presets.
 */
const RAW_FIGURES: readonly RawFigureSpec[] = [
  // --- Group A: 10 Core Geometric Shapes (IDs 0-9) ---
  {
    name: 'Circle',
    color: '#ef5350',
    body: '<circle cx="64" cy="64" r="44"/>',
  },
  {
    name: 'Triangle',
    color: '#ff9800',
    body: '<polygon points="64,18 110,108 18,108"/>',
  },
  {
    name: 'Trapezoid',
    color: '#ffd54f',
    body: '<polygon points="40,22 88,22 110,106 18,106"/>',
  },
  {
    name: 'Diamond',
    color: '#66bb6a',
    body: '<polygon points="64,16 112,64 64,112 16,64"/>',
  },
  {
    name: 'Pentagon',
    color: '#ff7043',
    body: `<polygon points="${regularPolygonPoints(5, 46, -90)}"/>`,
  },
  {
    name: 'Square',
    color: '#26c6da',
    body: '<rect x="22" y="22" width="84" height="84" rx="4"/>',
  },
  {
    name: 'Parallelogram',
    color: '#42a5f5',
    body: '<polygon points="38,24 112,24 90,104 16,104"/>',
  },
  {
    name: 'Hexagon',
    color: '#29b6f6',
    body: `<polygon points="${regularPolygonPoints(6, 46, 0)}"/>`,
  },
  {
    name: 'Right Triangle',
    color: '#9575cd',
    body: '<polygon points="22,20 22,108 108,108"/>',
  },
  {
    name: 'Isometric Cube',
    color: '#ec407a',
    body:
      '<polygon points="20,44 44,20 108,20 84,44" fill="#ffffff" fill-opacity="0.14" stroke="none"/>' +
      '<polygon points="84,44 108,20 108,84 84,108" fill="#ffffff" fill-opacity="0.06" stroke="none"/>' +
      '<rect x="20" y="44" width="64" height="64"/>' +
      '<polyline points="20,44 44,20 108,20 108,84 84,108"/>' +
      '<line x1="84" y1="44" x2="108" y2="20"/>',
  },

  // --- Group B: 14 Distinct Geometric & Isometric Wireframes (IDs 10-23) ---
  {
    name: 'Five-Point Star',
    color: '#ffee58',
    body: `<polygon points="${starPolygonPoints(5, 48, 21)}"/>`,
  },
  {
    name: 'Octagon',
    color: '#4db6ac',
    body: `<polygon points="${regularPolygonPoints(8, 46, -67.5)}"/>`,
  },
  {
    name: 'Crescent',
    color: '#b39ddb',
    body: '<path d="M84,22 A44,44 0 1,0 84,106 A42,42 0 1,1 84,22 Z"/>',
  },
  {
    name: 'Plus Cross',
    color: '#ff5252',
    body: '<polygon points="50,18 78,18 78,50 110,50 110,78 78,78 78,110 50,110 50,78 18,78 18,50 50,50"/>',
  },
  {
    name: 'Hourglass',
    color: '#ffa726',
    body: '<polygon points="24,20 104,20 64,64 104,108 24,108 64,64"/>',
  },
  {
    name: 'Four-Point Spark',
    color: '#81d4fa',
    body: `<polygon points="${starPolygonPoints(4, 48, 17)}"/>`,
  },
  {
    name: 'Concentric Target',
    color: '#81c784',
    body: '<circle cx="64" cy="64" r="44"/><circle cx="64" cy="64" r="22"/><circle cx="64" cy="64" r="4" fill="#81c784"/>',
  },
  {
    name: 'Shield',
    color: '#7986cb',
    body: '<path d="M24,22 L104,22 L104,64 C104,88 84,104 64,112 C44,104 24,88 24,64 Z"/>',
  },
  {
    name: 'Up Arrow',
    color: '#4dd0e1',
    body: '<polygon points="64,16 106,58 80,58 80,110 48,110 48,58 22,58"/>',
  },
  {
    name: 'Double Chevron',
    color: '#f06292',
    body: '<polyline points="24,58 64,22 104,58"/><polyline points="24,96 64,60 104,96"/>',
  },
  {
    name: 'Isometric Pyramid',
    color: '#ffb74d',
    body:
      '<polygon points="64,16 20,92 64,110" fill="#ffffff" fill-opacity="0.12" stroke="none"/>' +
      '<polygon points="64,16 64,110 108,92" fill="#ffffff" fill-opacity="0.04" stroke="none"/>' +
      '<polygon points="64,16 20,92 64,110 108,92"/>' +
      '<line x1="64" y1="16" x2="64" y2="110"/>',
  },
  {
    name: 'Cylinder',
    color: '#64b5f6',
    body:
      '<ellipse cx="64" cy="30" rx="38" ry="13" fill="#ffffff" fill-opacity="0.12"/>' +
      '<line x1="26" y1="30" x2="26" y2="96"/>' +
      '<line x1="102" y1="30" x2="102" y2="96"/>' +
      '<path d="M26,96 A38,13 0 0,0 102,96"/>',
  },
  {
    name: 'Crystal Octahedron',
    color: '#ce93d8',
    body:
      '<polygon points="64,14 106,64 64,114 22,64"/>' +
      '<polyline points="22,64 64,52 106,64"/>' +
      '<line x1="64" y1="14" x2="64" y2="114"/>',
  },
  {
    name: 'Geometric Heart',
    color: '#ff6e6e',
    body: '<path d="M64,108 L20,64 A27,27 0 0,1 64,36 A27,27 0 0,1 108,64 Z"/>',
  },

  // --- Group C: 24 Distinct Compound & Emblem Figures (IDs 24-47) ---
  {
    name: 'Crosshair Circle',
    color: '#26a69a',
    body:
      '<circle cx="64" cy="64" r="36"/>' +
      '<line x1="64" y1="14" x2="64" y2="114"/>' +
      '<line x1="14" y1="64" x2="114" y2="64"/>',
  },
  {
    name: 'Eye Triangle',
    color: '#ffca28',
    body:
      '<polygon points="64,18 110,106 18,106"/>' +
      '<circle cx="64" cy="76" r="14"/>',
  },
  {
    name: 'Bowtie',
    color: '#ab47bc',
    body: '<polygon points="20,24 64,64 20,104"/><polygon points="108,24 64,64 108,104"/>',
  },
  {
    name: 'Nested Squares',
    color: '#5c6bc0',
    body: '<rect x="18" y="18" width="92" height="92"/><rect x="40" y="40" width="48" height="48"/>',
  },
  {
    name: 'Isometric Cone',
    color: '#ffd740',
    body:
      '<ellipse cx="64" cy="96" rx="40" ry="14" fill="#ffffff" fill-opacity="0.12"/>' +
      '<polyline points="24,96 64,18 104,96"/>',
  },
  {
    name: 'Spoked Wheel',
    color: '#ff8a65',
    body:
      '<circle cx="64" cy="64" r="44"/>' +
      '<circle cx="64" cy="64" r="14"/>' +
      '<line x1="64" y1="20" x2="64" y2="50"/>' +
      '<line x1="64" y1="78" x2="64" y2="108"/>' +
      '<line x1="20" y1="64" x2="50" y2="64"/>' +
      '<line x1="78" y1="64" x2="108" y2="64"/>',
  },
  {
    name: 'Infinity Loop',
    color: '#4fc3f7',
    body: '<path d="M40,42 C24,42 16,52 16,64 C16,76 24,86 40,86 C56,86 72,42 88,42 C104,42 112,52 112,64 C112,76 104,86 88,86 C72,86 56,42 40,42 Z"/>',
  },
  {
    name: 'Lightning Bolt',
    color: '#fff176',
    body: '<polygon points="74,14 26,70 60,70 50,114 102,56 68,56"/>',
  },
  {
    name: 'Crown',
    color: '#ffb300',
    body: '<polygon points="18,98 18,40 44,66 64,28 84,66 110,40 110,98"/>',
  },
  {
    name: 'Square Spiral',
    color: '#26c6da',
    body: '<polyline points="20,20 108,20 108,108 28,108 28,40 88,40 88,88 48,88 48,60 68,60"/>',
  },
  {
    name: 'Arch Gate',
    color: '#aed581',
    body: '<path d="M24,108 L24,58 A40,40 0 0,1 104,58 L104,108 Z"/><path d="M44,108 L44,64 A20,20 0 0,1 84,64 L84,108"/>',
  },
  {
    name: 'Three-Quarter Disc',
    color: '#f48fb1',
    body: '<path d="M64,64 L108,64 A44,44 0 1,1 64,20 Z"/>',
  },
  {
    name: 'Saltire X',
    color: '#e57373',
    body: '<polygon points="22,34 34,22 64,52 94,22 106,34 76,64 106,94 94,106 64,76 34,106 22,94 52,64"/>',
  },
  {
    name: 'Triple Bars',
    color: '#4db6ac',
    body:
      '<rect x="20" y="22" width="88" height="18" rx="4"/>' +
      '<rect x="20" y="55" width="88" height="18" rx="4"/>' +
      '<rect x="20" y="88" width="88" height="18" rx="4"/>',
  },
  {
    name: 'Vesica Leaf',
    color: '#9ccc65',
    body: '<path d="M24,104 C24,48 56,24 104,24 C104,72 80,104 24,104 Z"/><line x1="24" y1="104" x2="88" y2="40"/>',
  },
  {
    name: 'Keyhole Emblem',
    color: '#ba68c8',
    body: '<path d="M44,60 A24,24 0 1,1 84,60 L92,108 L36,108 Z"/>',
  },
  {
    name: 'Triangular Prism',
    color: '#4dd0e1',
    body:
      '<polygon points="20,98 52,30 84,98"/>' +
      '<polyline points="52,30 78,20 108,86 84,98"/>',
  },
  {
    name: 'Hexagonal Gem',
    color: '#7e57c2',
    body:
      `<polygon points="${regularPolygonPoints(6, 46, -90)}"/>` +
      `<polygon points="${regularPolygonPoints(6, 22, -90)}"/>` +
      '<line x1="64" y1="18" x2="64" y2="42"/>' +
      '<line x1="64" y1="86" x2="64" y2="110"/>',
  },
  {
    name: 'Stepped Block',
    color: '#ff7043',
    body: '<polygon points="20,108 20,76 48,76 48,48 76,48 76,20 108,20 108,108"/>',
  },
  {
    name: 'Cut Brilliant',
    color: '#80deea',
    body:
      '<polygon points="36,22 92,22 112,50 64,108 16,50"/>' +
      '<line x1="16" y1="50" x2="112" y2="50"/>' +
      '<polyline points="36,22 48,50 64,108 80,50 92,22"/>',
  },
  {
    name: 'Compass Diamond',
    color: '#ffcc80',
    body:
      '<polygon points="64,14 114,64 64,114 14,64"/>' +
      '<circle cx="64" cy="64" r="16"/>',
  },
  {
    name: 'Overlapping Rings',
    color: '#90caf9',
    body: '<circle cx="46" cy="64" r="32"/><circle cx="82" cy="64" r="32"/>',
  },
  {
    name: 'Four-Pane Grid',
    color: '#a5d6a7',
    body:
      '<rect x="20" y="20" width="38" height="38" rx="4"/>' +
      '<rect x="70" y="20" width="38" height="38" rx="4"/>' +
      '<rect x="20" y="70" width="38" height="38" rx="4"/>' +
      '<rect x="70" y="70" width="38" height="38" rx="4"/>',
  },
  {
    name: 'Hex Ring',
    color: '#f48fb1',
    body:
      `<polygon points="${regularPolygonPoints(6, 46, 0)}"/>` +
      '<circle cx="64" cy="64" r="20"/>',
  },

  // --- Group D: 27 Additional Geometric & Isometric Figures for Expert 5x5 (IDs 48-74) ---
  {
    name: 'U-Channel',
    color: '#ff8a65',
    body: '<path d="M22,20 L46,20 L46,68 A18,18 0 0,0 82,68 L82,20 L106,20 L106,68 A42,42 0 0,1 22,68 Z"/>',
  },
  {
    name: 'Wireframe Sphere',
    color: '#4fc3f7',
    body:
      '<circle cx="64" cy="64" r="44"/>' +
      '<ellipse cx="64" cy="64" rx="44" ry="18"/>' +
      '<ellipse cx="64" cy="64" rx="18" ry="44"/>',
  },
  {
    name: 'Nested Capsule',
    color: '#ba68c8',
    body:
      '<rect x="34" y="16" width="60" height="96" rx="30"/>' +
      '<rect x="48" y="34" width="32" height="60" rx="16"/>',
  },
  {
    name: 'Zigzag Wave',
    color: '#ffd54f',
    body:
      '<polyline points="16,52 36,28 56,52 76,28 96,52 112,34"/>' +
      '<polyline points="16,94 36,70 56,94 76,70 96,94 112,76"/>',
  },
  {
    name: 'Corner Frame',
    color: '#81c784',
    body:
      '<polyline points="18,44 18,18 44,18"/>' +
      '<polyline points="84,18 110,18 110,44"/>' +
      '<polyline points="110,84 110,110 84,110"/>' +
      '<polyline points="44,110 18,110 18,84"/>' +
      '<circle cx="64" cy="64" r="12"/>',
  },
  {
    name: 'Triple Circles',
    color: '#4dd0e1',
    body:
      '<circle cx="64" cy="38" r="20"/>' +
      '<circle cx="38" cy="84" r="20"/>' +
      '<circle cx="90" cy="84" r="20"/>',
  },
  {
    name: 'H-Frame Pillars',
    color: '#7986cb',
    body:
      '<polygon points="22,20 44,20 44,54 84,54 84,20 106,20 106,108 84,108 84,74 44,74 44,108 22,108"/>',
  },
  {
    name: 'Eight-Point Star',
    color: '#ffee58',
    body: `<polygon points="${starPolygonPoints(8, 46, 22)}"/>`,
  },
  {
    name: 'Nested Diamonds',
    color: '#66bb6a',
    body:
      '<polygon points="64,14 114,64 64,114 14,64"/>' +
      '<polygon points="64,36 92,64 64,92 36,64"/>',
  },
  {
    name: 'Slashed Square',
    color: '#42a5f5',
    body:
      '<rect x="20" y="20" width="88" height="88" rx="4"/>' +
      '<line x1="20" y1="64" x2="64" y2="20"/>' +
      '<line x1="20" y1="108" x2="108" y2="20"/>' +
      '<line x1="64" y1="108" x2="108" y2="64"/>',
  },
  {
    name: 'Radial Fan',
    color: '#f06292',
    body:
      '<path d="M64,104 L20,44 A54,54 0 0,1 108,44 Z"/>' +
      '<line x1="64" y1="104" x2="64" y2="28"/>' +
      '<line x1="64" y1="104" x2="40" y2="34"/>' +
      '<line x1="64" y1="104" x2="88" y2="34"/>',
  },
  {
    name: 'Double Arrow',
    color: '#26c6da',
    body:
      '<polygon points="14,64 42,36 42,52 86,52 86,36 114,64 86,92 86,76 42,76 42,92"/>',
  },
  {
    name: 'Triad Triangles',
    color: '#ffb74d',
    body:
      '<polygon points="64,16 86,54 42,54"/>' +
      '<polygon points="38,68 60,106 16,106"/>' +
      '<polygon points="90,68 112,106 68,106"/>',
  },
  {
    name: 'Quatrefoil',
    color: '#81c784',
    body:
      '<circle cx="64" cy="36" r="20"/>' +
      '<circle cx="64" cy="92" r="20"/>' +
      '<circle cx="36" cy="64" r="20"/>' +
      '<circle cx="92" cy="64" r="20"/>',
  },
  {
    name: 'Hexa-Cube Y',
    color: '#ec407a',
    body:
      `<polygon points="${regularPolygonPoints(6, 46, -90)}"/>` +
      '<line x1="64" y1="64" x2="64" y2="110"/>' +
      '<line x1="64" y1="64" x2="24" y2="41"/>' +
      '<line x1="64" y1="64" x2="104" y2="41"/>',
  },
  {
    name: 'Quartered Circle',
    color: '#ef5350',
    body:
      '<circle cx="64" cy="64" r="44"/>' +
      '<line x1="33" y1="33" x2="95" y2="95"/>' +
      '<line x1="95" y1="33" x2="33" y2="95"/>',
  },
  {
    name: 'L-Block',
    color: '#29b6f6',
    body: '<polygon points="28,18 58,18 58,78 102,78 102,108 28,108"/>',
  },
  {
    name: 'T-Block',
    color: '#ab47bc',
    body: '<polygon points="18,22 110,22 110,52 79,52 79,108 49,108 49,52 18,52"/>',
  },
  {
    name: 'Z-Block',
    color: '#66bb6a',
    body: '<polygon points="20,24 78,24 78,56 108,56 108,104 50,104 50,72 20,72"/>',
  },
  {
    name: 'Swallowtail Pennant',
    color: '#ffa726',
    body: '<polygon points="20,24 108,24 88,64 108,104 20,104"/>',
  },
  {
    name: 'Stacked Rings',
    color: '#64b5f6',
    body: '<circle cx="64" cy="40" r="24"/><circle cx="64" cy="88" r="24"/>',
  },
  {
    name: 'Pentagon Core',
    color: '#ff7043',
    body:
      `<polygon points="${regularPolygonPoints(5, 46, -90)}"/>` +
      '<circle cx="64" cy="68" r="16"/>',
  },
  {
    name: 'Octagon Core',
    color: '#4db6ac',
    body:
      `<polygon points="${regularPolygonPoints(8, 46, -67.5)}"/>` +
      '<polygon points="64,40 88,64 64,88 40,64"/>',
  },
  {
    name: 'Nested Triangles',
    color: '#ffd740',
    body:
      '<polygon points="64,16 112,108 16,108"/>' +
      '<polygon points="64,50 88,94 40,94"/>',
  },
  {
    name: 'Honeycomb Trio',
    color: '#9575cd',
    body:
      `<polygon points="${regularPolygonPoints(6, 22, -90, 64, 43)}"/>` +
      `<polygon points="${regularPolygonPoints(6, 22, -90, 45, 76)}"/>` +
      `<polygon points="${regularPolygonPoints(6, 22, -90, 83, 76)}"/>`,
  },
  {
    name: 'Truss Brace',
    color: '#80deea',
    body:
      '<rect x="20" y="20" width="88" height="88"/>' +
      '<line x1="20" y1="20" x2="108" y2="108"/>' +
      '<line x1="108" y1="20" x2="20" y2="108"/>',
  },
  {
    name: 'Gear Wheel',
    color: '#ffb300',
    body:
      `<polygon points="${starPolygonPoints(8, 48, 35)}"/>` +
      '<circle cx="64" cy="64" r="17"/>',
  },
];

export const FIGURE_CATALOG: readonly FigureDefinition[] = Object.freeze(
  RAW_FIGURES.map(
    (spec, index): FigureDefinition =>
      Object.freeze({
        id: index,
        name: spec.name,
        color: spec.color,
        svgBody: spec.body,
        svgMarkup: wrapFigureSvg(spec.color, spec.body),
      }),
  ),
);

if (FIGURE_CATALOG.length !== TOTAL_UNIQUE_FIGURES) {
  throw new Error(
    `Expected ${String(TOTAL_UNIQUE_FIGURES)} figures, found ${String(FIGURE_CATALOG.length)}.`,
  );
}

export function getFigureById(figureId: number): FigureDefinition {
  if (!Number.isInteger(figureId)) {
    throw new RangeError(`Unknown figureId: ${String(figureId)}`);
  }
  const figure = FIGURE_CATALOG[figureId];
  if (!figure) {
    throw new RangeError(`Unknown figureId: ${String(figureId)}`);
  }
  return figure;
}
