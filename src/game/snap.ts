import type { Piece, Puzzle } from './types';

export const SNAP_THRESHOLD_PX = 24;

export function pieceTargetPosition(piece: Piece, puzzle: Puzzle): { x: number; y: number } {
  return {
    x: puzzle.boardOriginX + piece.col * puzzle.pieceWidth,
    y: puzzle.boardOriginY + piece.row * puzzle.pieceHeight,
  };
}

export function shouldSnap(piece: Piece, puzzle: Puzzle): boolean {
  if (piece.rotation !== 0) return false;
  const target = pieceTargetPosition(piece, puzzle);
  const dx = piece.x - target.x;
  const dy = piece.y - target.y;
  return Math.hypot(dx, dy) <= SNAP_THRESHOLD_PX;
}
