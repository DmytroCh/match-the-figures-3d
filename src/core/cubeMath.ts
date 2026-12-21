import type { Direction, FaceId, Mat3, Quaternion, Vec3 } from './types';

/**
 * Right-handed 3D coordinate system (+X right, +Y up, +Z toward viewer).
 *
 * Each cube face defines:
 * - normal: outward unit normal in cube-local space
 * - u: local column axis (points screen-right when face is upright in front)
 * - v: local row axis (points screen-down when face is upright in front)
 *
 * Invariant: u × (-v) = normal for every face.
 */
export interface FaceBasis {
  readonly id: FaceId;
  readonly normal: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
}

export const ALL_FACES: readonly FaceId[] = [
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom',
];

export const FACE_BASES: Readonly<Record<FaceId, FaceBasis>> = {
  front: {
    id: 'front',
    normal: { x: 0, y: 0, z: 1 },
    u: { x: 1, y: 0, z: 0 },
    v: { x: 0, y: -1, z: 0 },
  },
  back: {
    id: 'back',
    normal: { x: 0, y: 0, z: -1 },
    u: { x: -1, y: 0, z: 0 },
    v: { x: 0, y: -1, z: 0 },
  },
  right: {
    id: 'right',
    normal: { x: 1, y: 0, z: 0 },
    u: { x: 0, y: 0, z: -1 },
    v: { x: 0, y: -1, z: 0 },
  },
  left: {
    id: 'left',
    normal: { x: -1, y: 0, z: 0 },
    u: { x: 0, y: 0, z: 1 },
    v: { x: 0, y: -1, z: 0 },
  },
  top: {
    id: 'top',
    normal: { x: 0, y: 1, z: 0 },
    u: { x: 1, y: 0, z: 0 },
    v: { x: 0, y: 0, z: 1 },
  },
  bottom: {
    id: 'bottom',
    normal: { x: 0, y: -1, z: 0 },
    u: { x: 1, y: 0, z: 0 },
    v: { x: 0, y: 0, z: -1 },
  },
};

export const IDENTITY_MAT3: Mat3 = Object.freeze([
  1, 0, 0,
  0, 1, 0,
  0, 0, 1,
] as const);

/**
 * World-space 90-degree step matrices for rolling the cube when navigating
 * across a wall boundary in the given direction:
 * - 'right': Right face rolls to Front (-90 deg around +Y)
 * - 'left':  Left face rolls to Front (+90 deg around +Y)
 * - 'up':    Top face rolls to Front (+90 deg around +X)
 * - 'down':  Bottom face rolls to Front (-90 deg around +X)
 */
const STEP_ROTATIONS: Readonly<Record<Direction, Mat3>> = Object.freeze({
  right: Object.freeze([
    0, 0, -1,
    0, 1, 0,
    1, 0, 0,
  ] as const),
  left: Object.freeze([
    0, 0, 1,
    0, 1, 0,
    -1, 0, 0,
  ] as const),
  up: Object.freeze([
    1, 0, 0,
    0, 0, -1,
    0, 1, 0,
  ] as const),
  down: Object.freeze([
    1, 0, 0,
    0, 0, 1,
    0, -1, 0,
  ] as const),
});

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function multiplyMat3(a: Mat3, b: Mat3): Mat3 {
  return [
    normalizeZero(a[0] * b[0] + a[1] * b[3] + a[2] * b[6]),
    normalizeZero(a[0] * b[1] + a[1] * b[4] + a[2] * b[7]),
    normalizeZero(a[0] * b[2] + a[1] * b[5] + a[2] * b[8]),

    normalizeZero(a[3] * b[0] + a[4] * b[3] + a[5] * b[6]),
    normalizeZero(a[3] * b[1] + a[4] * b[4] + a[5] * b[7]),
    normalizeZero(a[3] * b[2] + a[4] * b[5] + a[5] * b[8]),

    normalizeZero(a[6] * b[0] + a[7] * b[3] + a[8] * b[6]),
    normalizeZero(a[6] * b[1] + a[7] * b[4] + a[8] * b[7]),
    normalizeZero(a[6] * b[2] + a[7] * b[5] + a[8] * b[8]),
  ];
}

export function transformVec3(m: Mat3, v: Vec3): Vec3 {
  return {
    x: normalizeZero(m[0] * v.x + m[1] * v.y + m[2] * v.z),
    y: normalizeZero(m[3] * v.x + m[4] * v.y + m[5] * v.z),
    z: normalizeZero(m[6] * v.x + m[7] * v.y + m[8] * v.z),
  };
}

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Rotates the cube by 90 degrees in world/screen space in the requested
 * navigation direction (zero gimbal lock, zero floating-point drift).
 */
export function rotateOrientation(current: Mat3, direction: Direction): Mat3 {
  return multiplyMat3(STEP_ROTATIONS[direction], current);
}

/**
 * Returns the FaceId currently facing the viewer (+Z in world space).
 */
export function getActiveFace(orientation: Mat3): FaceId {
  for (const faceId of ALL_FACES) {
    const worldNormal = transformVec3(orientation, FACE_BASES[faceId].normal);
    if (worldNormal.x === 0 && worldNormal.y === 0 && worldNormal.z === 1) {
      return faceId;
    }
  }
  throw new Error('Invalid cube orientation matrix: no face points toward +Z.');
}

export interface GridCoord {
  readonly row: number;
  readonly col: number;
}

function assertFrontPlaneAligned(orientation: Mat3, face: FaceId): FaceBasis {
  const basis = FACE_BASES[face];
  const normalWorld = transformVec3(orientation, basis.normal);
  if (normalWorld.x !== 0 || normalWorld.y !== 0 || normalWorld.z !== 1) {
    throw new Error(
      `Face "${face}" is not aligned with the front screen plane (normalWorld=${JSON.stringify(normalWorld)}).`,
    );
  }
  return basis;
}

/**
 * Maps a screen-space grid coordinate (screenRow, screenCol) on the currently
 * facing wall into that wall's fixed face-local (localRow, localCol).
 */
export function screenToLocalCoord(
  orientation: Mat3,
  face: FaceId,
  gridSize: number,
  screenRow: number,
  screenCol: number,
): GridCoord {
  const basis = assertFrontPlaneAligned(orientation, face);
  const uWorld = transformVec3(orientation, basis.u);
  const vWorld = transformVec3(orientation, basis.v);
  const half = (gridSize - 1) / 2;

  // Screen coordinates: +X is screenCol right, -Y is screenRow down
  const pWorld: Vec3 = {
    x: screenCol - half,
    y: -(screenRow - half),
    z: 0,
  };

  const localCol = Math.round(dotVec3(pWorld, uWorld) + half);
  const localRow = Math.round(dotVec3(pWorld, vWorld) + half);

  return { row: localRow, col: localCol };
}

/**
 * Inverse of screenToLocalCoord: maps face-local (localRow, localCol) of the
 * active wall to its visible screen-space (screenRow, screenCol).
 */
export function localToScreenCoord(
  orientation: Mat3,
  face: FaceId,
  gridSize: number,
  localRow: number,
  localCol: number,
): GridCoord {
  const basis = assertFrontPlaneAligned(orientation, face);
  const uWorld = transformVec3(orientation, basis.u);
  const vWorld = transformVec3(orientation, basis.v);
  const half = (gridSize - 1) / 2;

  const cu = localCol - half;
  const cv = localRow - half;

  const worldX = cu * uWorld.x + cv * vWorld.x;
  const worldY = cu * uWorld.y + cv * vWorld.y;

  const screenCol = Math.round(worldX + half);
  const screenRow = Math.round(-worldY + half);

  return { row: screenRow, col: screenCol };
}

export function makeCardId(face: FaceId, localRow: number, localCol: number): string {
  return `${face}-${String(localRow)}-${String(localCol)}`;
}

export type IconRotationDeg = 0 | 90 | 180 | 270;

export interface FocusTiltDeg {
  readonly rotateX: number;
  readonly rotateY: number;
}

/**
 * Computes symmetric 3D preview tilt angles (CSS rotateX / rotateY in degrees)
 * based on the focused cell so the cube leans to reveal the adjacent wall the
 * player is approaching:
 * - Top edge    -> negative rotateX (reveals Top wall)
 * - Bottom edge -> positive rotateX (reveals Bottom wall)
 * - Left edge   -> positive rotateY (reveals Left wall)
 * - Right edge  -> negative rotateY (reveals Right wall)
 */
export function computeFocusTilt(
  screenRow: number,
  screenCol: number,
  gridSize: number,
  maxTiltDeg = 12,
): FocusTiltDeg {
  if (gridSize <= 1) {
    return { rotateX: 0, rotateY: 0 };
  }
  const maxIndex = gridSize - 1;
  const normX = (screenCol / maxIndex) * 2 - 1; // -1 (left) .. +1 (right)
  const normY = (screenRow / maxIndex) * 2 - 1; // -1 (top)  .. +1 (bottom)
  return {
    rotateX: normalizeZero(normY * maxTiltDeg),
    rotateY: normalizeZero(-normX * maxTiltDeg),
  };
}

/**
 * Computes the clockwise CSS counter-rotation (in degrees) needed on SVG figures
 * inside the active front face so every icon always renders upright relative to
 * the viewer's screen regardless of which path or side was used to reach the wall.
 */
export function getFaceIconRotationDeg(
  orientation: Mat3,
  face: FaceId,
): IconRotationDeg {
  const basis = assertFrontPlaneAligned(orientation, face);
  const uWorld = transformVec3(orientation, basis.u);

  // Face local +X (u) in world space (+X right, +Y up):
  if (uWorld.x === 1 && uWorld.y === 0) {
    return 0;
  }
  if (uWorld.x === 0 && uWorld.y === -1) {
    // Wall is rolled +90 deg CW on screen -> counter-rotate 270 deg (-90 deg)
    return 270;
  }
  if (uWorld.x === -1 && uWorld.y === 0) {
    // Wall is upside down -> counter-rotate 180 deg
    return 180;
  }
  if (uWorld.x === 0 && uWorld.y === 1) {
    // Wall is rolled -90 deg CCW on screen -> counter-rotate 90 deg
    return 90;
  }

  throw new Error(
    `Face "${face}" is not aligned with the front screen plane (uWorld=${JSON.stringify(uWorld)}).`,
  );
}

/**
 * Converts a 3x3 rotation matrix (right-handed +Y up) to a unit quaternion
 * suitable for smooth SLERP interpolation in both CSS 3D and WebGL renderers.
 */
export function mat3ToQuaternion(m: Mat3): Quaternion {
  const m00 = m[0];
  const m01 = m[1];
  const m02 = m[2];
  const m10 = m[3];
  const m11 = m[4];
  const m12 = m[5];
  const m20 = m[6];
  const m21 = m[7];
  const m22 = m[8];

  const trace = m00 + m11 + m22;
  let x: number;
  let y: number;
  let z: number;
  let w: number;

  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }

  return {
    x: normalizeZero(x),
    y: normalizeZero(y),
    z: normalizeZero(z),
    w: normalizeZero(w),
  };
}

const HALF_SQRT2 = Math.SQRT1_2;

const STEP_QUATERNIONS: Readonly<Record<Direction, Quaternion>> = Object.freeze({
  right: Object.freeze({ x: 0, y: -HALF_SQRT2, z: 0, w: HALF_SQRT2 }),
  left: Object.freeze({ x: 0, y: HALF_SQRT2, z: 0, w: HALF_SQRT2 }),
  up: Object.freeze({ x: HALF_SQRT2, y: 0, z: 0, w: HALF_SQRT2 }),
  down: Object.freeze({ x: -HALF_SQRT2, y: 0, z: 0, w: HALF_SQRT2 }),
});

function multiplyQuaternions(a: Quaternion, b: Quaternion): Quaternion {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/**
 * Resolves the 180-degree antipodal sign ambiguity (`dot(from, target) ≈ 0`) so
 * rapid double-turns spin continuously along the intended rotation direction
 * rather than reversing direction.
 */
export function alignTargetQuaternionForDirection(
  from: Quaternion,
  target: Quaternion,
  direction?: Direction,
): Quaternion {
  const dot = from.x * target.x + from.y * target.y + from.z * target.z + from.w * target.w;
  if (Math.abs(dot) >= 1e-4 || !direction) {
    return target;
  }

  const expectedHalfway = multiplyQuaternions(STEP_QUATERNIONS[direction], from);
  const halfDot =
    target.x * expectedHalfway.x +
    target.y * expectedHalfway.y +
    target.z * expectedHalfway.z +
    target.w * expectedHalfway.w;

  if (halfDot < 0) {
    return {
      x: normalizeZero(-target.x),
      y: normalizeZero(-target.y),
      z: normalizeZero(-target.z),
      w: normalizeZero(-target.w),
    };
  }
  return target;
}

/**
 * Spherical linear interpolation (shortest arc) between two unit quaternions.
 */
export function slerpQuaternion(a: Quaternion, b: Quaternion, t: number): Quaternion {
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;

  // Preserve pre-aligned 180-degree hemisphere when dot is tiny negative float epsilon (-2.22e-16)
  if (dot < -1e-4) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    const rx = a.x + t * (bx - a.x);
    const ry = a.y + t * (by - a.y);
    const rz = a.z + t * (bz - a.z);
    const rw = a.w + t * (bw - a.w);
    const len = Math.hypot(rx, ry, rz, rw) || 1;
    return { x: rx / len, y: ry / len, z: rz / len, w: rw / len };
  }

  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinTheta0 = Math.sin(theta0);
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);

  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;

  return {
    x: s0 * a.x + s1 * bx,
    y: s0 * a.y + s1 * by,
    z: s0 * a.z + s1 * bz,
    w: s0 * a.w + s1 * bw,
  };
}

/**
 * Converts a unit quaternion (right-handed +Y up) into a CSS 3D `matrix3d(...)`
 * transform string (column-major, conjugated by diag(1, -1, 1) for CSS +Y down).
 */
export function quaternionToCssMatrix3d(q: Quaternion): string {
  const { x, y, z, w } = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  // Row-major right-handed (+Y up) rotation matrix
  const m00 = 1 - 2 * (yy + zz);
  const m01 = 2 * (xy - wz);
  const m02 = 2 * (xz + wy);

  const m10 = 2 * (xy + wz);
  const m11 = 1 - 2 * (xx + zz);
  const m12 = 2 * (yz - wx);

  const m20 = 2 * (xz - wy);
  const m21 = 2 * (yz + wx);
  const m22 = 1 - 2 * (xx + yy);

  // Conjugate by S = diag(1, -1, 1) for CSS (+Y down) and output column-major
  const c00 = m00;
  const c10 = -m10;
  const c20 = m20;

  const c01 = -m01;
  const c11 = m11;
  const c21 = -m21;

  const c02 = m02;
  const c12 = -m12;
  const c22 = m22;

  const fmt = (n: number): string => {
    const cleaned = Math.abs(n) < 1e-6 ? 0 : n;
    return Number(cleaned.toFixed(6)).toString();
  };

  return (
    `matrix3d(${fmt(c00)}, ${fmt(c10)}, ${fmt(c20)}, 0, ` +
    `${fmt(c01)}, ${fmt(c11)}, ${fmt(c21)}, 0, ` +
    `${fmt(c02)}, ${fmt(c12)}, ${fmt(c22)}, 0, ` +
    `0, 0, 0, 1)`
  );
}
