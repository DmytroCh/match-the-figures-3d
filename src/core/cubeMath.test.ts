import { describe, expect, it } from 'vitest';
import {
  ALL_FACES,
  FACE_BASES,
  IDENTITY_MAT3,
  alignTargetQuaternionForDirection,
  computeFocusTilt,
  getActiveFace,
  getFaceIconRotationDeg,
  localToScreenCoord,
  mat3ToQuaternion,
  quaternionToCssMatrix3d,
  rotateOrientation,
  screenToLocalCoord,
  slerpQuaternion,
  transformVec3,
} from './cubeMath';
import type { Direction, Mat3 } from './types';

function determinant(m: Mat3): number {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  );
}

function collectAllReachableOrientations(): Mat3[] {
  const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];
  const seen = new Map<string, Mat3>();
  const queue: Mat3[] = [IDENTITY_MAT3];
  seen.set(IDENTITY_MAT3.join(','), IDENTITY_MAT3);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    for (const dir of directions) {
      const next = rotateOrientation(current, dir);
      const key = next.join(',');
      if (!seen.has(key)) {
        seen.set(key, next);
        queue.push(next);
      }
    }
  }

  return Array.from(seen.values());
}

describe('cubeMath', () => {
  it('generates exactly the 24 valid right-handed cube orientations with no drift', () => {
    const orientations = collectAllReachableOrientations();
    expect(orientations).toHaveLength(24);

    for (const m of orientations) {
      expect(determinant(m)).toBe(1);
      for (const entry of m) {
        expect([-1, 0, 1]).toContain(entry);
      }
      // Every orientation exposes a valid active face
      expect(['front', 'back', 'left', 'right', 'top', 'bottom']).toContain(
        getActiveFace(m),
      );
    }
  });

  it('returns to identity after 4 consecutive 90-degree rolls in any direction', () => {
    const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];
    for (const dir of directions) {
      let m: Mat3 = IDENTITY_MAT3;
      for (let i = 0; i < 4; i += 1) {
        m = rotateOrientation(m, dir);
      }
      expect(m).toEqual(IDENTITY_MAT3);
    }
  });

  it('maps expected faces on single 90-degree turns from identity', () => {
    expect(getActiveFace(IDENTITY_MAT3)).toBe('front');
    expect(getActiveFace(rotateOrientation(IDENTITY_MAT3, 'right'))).toBe('right');
    expect(getActiveFace(rotateOrientation(IDENTITY_MAT3, 'left'))).toBe('left');
    expect(getActiveFace(rotateOrientation(IDENTITY_MAT3, 'up'))).toBe('top');
    expect(getActiveFace(rotateOrientation(IDENTITY_MAT3, 'down'))).toBe('bottom');
    expect(
      getActiveFace(rotateOrientation(rotateOrientation(IDENTITY_MAT3, 'right'), 'right')),
    ).toBe('back');
  });

  it('has exact bijection between screenToLocalCoord and localToScreenCoord across all 24 orientations and grid sizes', () => {
    const orientations = collectAllReachableOrientations();
    for (const gridSize of [2, 3, 4, 5]) {
      for (const orientation of orientations) {
        const face = getActiveFace(orientation);
        const seenLocal = new Set<string>();

        for (let r = 0; r < gridSize; r += 1) {
          for (let c = 0; c < gridSize; c += 1) {
            const local = screenToLocalCoord(orientation, face, gridSize, r, c);
            expect(local.row).toBeGreaterThanOrEqual(0);
            expect(local.row).toBeLessThan(gridSize);
            expect(local.col).toBeGreaterThanOrEqual(0);
            expect(local.col).toBeLessThan(gridSize);
            seenLocal.add(`${String(local.row)},${String(local.col)}`);

            const roundTrip = localToScreenCoord(
              orientation,
              face,
              gridSize,
              local.row,
              local.col,
            );
            expect(roundTrip).toEqual({ row: r, col: c });
          }
        }

        expect(seenLocal.size).toBe(gridSize * gridSize);
      }
    }
  });

  it('converts orientation matrices to unit quaternions, SLERPs cleanly, and formats CSS matrix3d', () => {
    const qIdentity = mat3ToQuaternion(IDENTITY_MAT3);
    expect(quaternionToCssMatrix3d(qIdentity)).toBe(
      'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)',
    );

    const mRight = rotateOrientation(IDENTITY_MAT3, 'right');
    const qRight = mat3ToQuaternion(mRight);
    const len = Math.hypot(qRight.x, qRight.y, qRight.z, qRight.w);
    expect(len).toBeCloseTo(1, 6);

    const qStart = slerpQuaternion(qIdentity, qRight, 0);
    const qEnd = slerpQuaternion(qIdentity, qRight, 1);
    const qMid = slerpQuaternion(qIdentity, qRight, 0.5);

    expect(quaternionToCssMatrix3d(qStart)).toBe(quaternionToCssMatrix3d(qIdentity));
    expect(quaternionToCssMatrix3d(qEnd)).toBe(quaternionToCssMatrix3d(qRight));
    expect(Math.hypot(qMid.x, qMid.y, qMid.z, qMid.w)).toBeCloseTo(1, 6);

    // Turning 'right' brings CSS +X to +Z and +Z to -X
    expect(quaternionToCssMatrix3d(qRight)).toBe(
      'matrix3d(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1)',
    );

    // Turning 'up' brings CSS Top (0, -1, 0) to Front (0, 0, +1)
    const qUp = mat3ToQuaternion(rotateOrientation(IDENTITY_MAT3, 'up'));
    expect(quaternionToCssMatrix3d(qUp)).toBe(
      'matrix3d(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1)',
    );
  });

  it('keeps figure icons strictly upright in screen space across all 24 cube orientations', () => {
    const orientations = collectAllReachableOrientations();
    expect(orientations).toHaveLength(24);

    for (const orientation of orientations) {
      const face = getActiveFace(orientation);
      const deg = getFaceIconRotationDeg(orientation, face);
      expect([0, 90, 180, 270]).toContain(deg);

      const rad = (deg * Math.PI) / 180;
      const cos = Math.round(Math.cos(rad));
      const sin = Math.round(Math.sin(rad));

      // World-space axes of the face's local (u = right, v = down)
      const uWorld = transformVec3(orientation, FACE_BASES[face].u);
      const vWorld = transformVec3(orientation, FACE_BASES[face].v);

      // CSS rotate(deg) transforms SVG right (1,0) -> (cos, sin) and down (0,1) -> (-sin, cos)
      const svgRightWorld = {
        x: cos * uWorld.x + sin * vWorld.x || 0,
        y: cos * uWorld.y + sin * vWorld.y || 0,
        z: cos * uWorld.z + sin * vWorld.z || 0,
      };
      const svgDownWorld = {
        x: -sin * uWorld.x + cos * vWorld.x || 0,
        y: -sin * uWorld.y + cos * vWorld.y || 0,
        z: -sin * uWorld.z + cos * vWorld.z || 0,
      };

      // Every figure on the active wall must point strictly screen-right (+X) and screen-down (-Y)
      expect(svgRightWorld).toEqual({ x: 1, y: 0, z: 0 });
      expect(svgDownWorld).toEqual({ x: 0, y: -1, z: 0 });
    }
  });

  it('produces non-zero counter-rotation after a 3D holonomy loop (right -> up -> left)', () => {
    let m: Mat3 = IDENTITY_MAT3;
    m = rotateOrientation(m, 'right');
    m = rotateOrientation(m, 'up');
    m = rotateOrientation(m, 'left');

    const face = getActiveFace(m);
    const deg = getFaceIconRotationDeg(m, face);
    expect(deg).not.toBe(0);
  });

  it('tilts symmetrically toward the upcoming adjacent wall at all 4 corners and stays flat at center', () => {
    // 4x4 corners: Top-Left reveals Top (-X) & Left (+Y); Bottom-Right reveals Bottom (+X) & Right (-Y)
    expect(computeFocusTilt(0, 0, 4, 12)).toEqual({ rotateX: -12, rotateY: 12 });
    expect(computeFocusTilt(0, 3, 4, 12)).toEqual({ rotateX: -12, rotateY: -12 });
    expect(computeFocusTilt(3, 0, 4, 12)).toEqual({ rotateX: 12, rotateY: 12 });
    expect(computeFocusTilt(3, 3, 4, 12)).toEqual({ rotateX: 12, rotateY: -12 });

    // Center cell on odd grids (3x3, 5x5) is completely balanced
    expect(computeFocusTilt(1, 1, 3, 12)).toEqual({ rotateX: 0, rotateY: 0 });
    expect(computeFocusTilt(2, 2, 5, 12)).toEqual({ rotateX: 0, rotateY: 0 });
    // Degenerate 1x1 grid stays centered with zero tilt
    expect(computeFocusTilt(0, 0, 1, 12)).toEqual({ rotateX: 0, rotateY: 0 });
  });

  it('freezes IDENTITY_MAT3 and validates front-plane alignment on all non-active faces', () => {
    expect(Object.isFrozen(IDENTITY_MAT3)).toBe(true);

    const orientations = collectAllReachableOrientations();
    for (const orientation of orientations) {
      const active = getActiveFace(orientation);
      for (const face of ALL_FACES) {
        if (face === active) {
          continue;
        }
        expect(() => getFaceIconRotationDeg(orientation, face)).toThrow(/not aligned/);
        expect(() => screenToLocalCoord(orientation, face, 3, 0, 0)).toThrow(/not aligned/);
        expect(() => localToScreenCoord(orientation, face, 3, 0, 0)).toThrow(/not aligned/);
      }
    }

    const zeroMat: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(() => getActiveFace(zeroMat)).toThrow(/Invalid cube orientation/);
  });

  it('converts all 24 orientations across every Shepperd branch to exact CSS matrix3d and handles all SLERP branches', () => {
    const orientations = collectAllReachableOrientations();
    expect(orientations).toHaveLength(24);

    for (const m of orientations) {
      const q = mat3ToQuaternion(m);
      expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 6);

      // Reconstruct expected CSS matrix3d directly from S * m * S (column-major)
      const fmt = (n: number): string => (n === 0 ? '0' : String(n));
      const expected =
        `matrix3d(${fmt(m[0])}, ${fmt(-m[3])}, ${fmt(m[6])}, 0, ` +
        `${fmt(-m[1])}, ${fmt(m[4])}, ${fmt(-m[7])}, 0, ` +
        `${fmt(m[2])}, ${fmt(-m[5])}, ${fmt(m[8])}, 0, ` +
        `0, 0, 0, 1)`;
      expect(quaternionToCssMatrix3d(q)).toBe(expected);
    }

    // Antipodal double-cover branch (dot < 0)
    const qId = mat3ToQuaternion(IDENTITY_MAT3);
    const qNegId = { x: -qId.x, y: -qId.y, z: -qId.z, w: -qId.w };
    const qAntiMid = slerpQuaternion(qId, qNegId, 0.5);
    expect(quaternionToCssMatrix3d(qAntiMid)).toBe(quaternionToCssMatrix3d(qId));

    // Near-identical NLERP branch (dot > 0.9995)
    const qTiny = { x: 0, y: 0.005, z: 0, w: Math.sqrt(1 - 0.005 * 0.005) };
    const qNlerp = slerpQuaternion(qId, qTiny, 0.5);
    expect(Math.hypot(qNlerp.x, qNlerp.y, qNlerp.z, qNlerp.w)).toBeCloseTo(1, 6);

    // 180-degree double-turn disambiguation across ALL 24 orientations x 4 directions (96 cases)
    const directions: readonly Direction[] = ['left', 'right', 'up', 'down'];
    for (const startMat of orientations) {
      const qStart = mat3ToQuaternion(startMat);
      for (const dir of directions) {
        const m1 = rotateOrientation(startMat, dir);
        const m2 = rotateOrientation(m1, dir);
        const q1 = mat3ToQuaternion(m1);
        const q2Aligned = alignTargetQuaternionForDirection(qStart, mat3ToQuaternion(m2), dir);
        const qHalf = slerpQuaternion(qStart, q2Aligned, 0.5);
        expect(quaternionToCssMatrix3d(qHalf)).toBe(quaternionToCssMatrix3d(q1));
      }
    }
  });
});
