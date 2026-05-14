// 프론트엔드 src/game/score.ts와 동일한 로직을 복제.
// 백엔드에서 클라이언트 제출값을 신뢰하지 않고 재계산하기 위함.

import type { Stars } from '../../../shared/api-types.js';

export const BASE_SEC_PER_PIECE = 5;

export function computeStars(elapsedMs: number, pieceCount: number): Stars {
  if (elapsedMs < 0 || pieceCount <= 0) return 1;
  const baselineMs = pieceCount * BASE_SEC_PER_PIECE * 1000;
  const ratio = elapsedMs / baselineMs;
  if (ratio <= 0.5) return 5;
  if (ratio <= 0.8) return 4;
  if (ratio <= 1.2) return 3;
  if (ratio <= 2.0) return 2;
  return 1;
}

export function computeScore(stars: Stars, pieceCount: number): number {
  return stars * 1000 * pieceCount;
}

/** 부정행위 차단: 피스당 0.3초 미만은 거부 */
export function isPlausibleGame(elapsedMs: number, pieceCount: number): boolean {
  if (elapsedMs <= 0 || pieceCount <= 0) return false;
  const minMs = pieceCount * 300;
  return elapsedMs >= minMs;
}
