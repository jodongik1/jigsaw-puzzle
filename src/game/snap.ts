import type { Piece, Puzzle } from './types';

export const SNAP_THRESHOLD_PX = 24;
/** 잘못된 위치 펜널티 발동 거리: 정답에서 30~80px 떨어진 곳에 드롭하면 펜널티 */
export const WRONG_DROP_MIN_PX = 30;
export const WRONG_DROP_MAX_PX = 80;
/** 자유 회전 허용 오차 (0에 가까우면 자동으로 0으로 정렬) */
export const ROTATION_SNAP_TOLERANCE_DEG = 10;

export function pieceTargetPosition(piece: Piece, puzzle: Puzzle): { x: number; y: number } {
  return {
    x: puzzle.boardOriginX + piece.col * puzzle.pieceWidth,
    y: puzzle.boardOriginY + piece.row * puzzle.pieceHeight,
  };
}

export function isRotationNearZero(rotation: number): boolean {
  const r = normalizeRotation(rotation);
  return Math.abs(r) <= ROTATION_SNAP_TOLERANCE_DEG;
}

export function normalizeRotation(r: number): number {
  let n = r % 360;
  if (n > 180) n -= 360;
  if (n < -180) n += 360;
  return n;
}

export function shouldSnap(piece: Piece, puzzle: Puzzle): boolean {
  if (!isRotationNearZero(piece.rotation)) return false;
  const target = pieceTargetPosition(piece, puzzle);
  const dx = piece.x - target.x;
  const dy = piece.y - target.y;
  return Math.hypot(dx, dy) <= SNAP_THRESHOLD_PX;
}

/**
 * 흡착은 실패했지만 "정답에 가까웠던" 잘못된 드롭 → 펜널티 대상.
 * 30~80px 거리 + 회전이 0 근처일 때.
 */
export function isWrongDropNearTarget(piece: Piece, puzzle: Puzzle): boolean {
  if (!isRotationNearZero(piece.rotation)) return false;
  const target = pieceTargetPosition(piece, puzzle);
  const dx = piece.x - target.x;
  const dy = piece.y - target.y;
  const dist = Math.hypot(dx, dy);
  return dist > WRONG_DROP_MIN_PX && dist <= WRONG_DROP_MAX_PX;
}
