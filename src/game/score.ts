import type { Stars } from './types';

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
