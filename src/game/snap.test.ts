import { describe, it, expect } from 'vitest';
import { shouldSnap, pieceTargetPosition, SNAP_THRESHOLD_PX } from './snap';
import type { Piece, Puzzle } from './types';

function makePuzzle(): Puzzle {
  return {
    id: 'test',
    imageDataUrl: '',
    imageWidth: 1000,
    imageHeight: 1000,
    rows: 4,
    cols: 5,
    pieceWidth: 100,
    pieceHeight: 100,
    boardOriginX: 200,
    boardOriginY: 100,
    stageWidth: 1000,
    stageHeight: 800,
    pieces: [],
    seed: 1,
  };
}

function makePiece(overrides: Partial<Piece> = {}): Piece {
  return {
    id: 0,
    row: 2,
    col: 3,
    edges: { top: 'flat', right: 'flat', bottom: 'flat', left: 'flat' },
    x: 0,
    y: 0,
    rotation: 0,
    isLocked: false,
    clusterId: 0,
    ...overrides,
  };
}

describe('pieceTargetPosition', () => {
  it('정답 위치는 보드 원점 + 격자 오프셋', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ row: 2, col: 3 });
    expect(pieceTargetPosition(piece, puzzle)).toEqual({
      x: 200 + 3 * 100,
      y: 100 + 2 * 100,
    });
  });
});

describe('shouldSnap', () => {
  it('정답 위치에 있으면 스냅', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500, y: 300, rotation: 0 });
    expect(shouldSnap(piece, puzzle)).toBe(true);
  });

  it('정답과 임계값(24px) 내면 스냅', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500 + 20, y: 300 + 10, rotation: 0 });
    expect(shouldSnap(piece, puzzle)).toBe(true);
  });

  it('정답과 임계값 밖이면 스냅 안 함', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500 + 30, y: 300, rotation: 0 });
    expect(shouldSnap(piece, puzzle)).toBe(false);
  });

  it('회전이 90도면 스냅 안 함 (허용 오차 밖)', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500, y: 300, rotation: 90 });
    expect(shouldSnap(piece, puzzle)).toBe(false);
  });

  it('회전이 ±10도 이내면 스냅 (자유 회전 자동 정렬)', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500, y: 300, rotation: 8 });
    expect(shouldSnap(piece, puzzle)).toBe(true);
  });

  it('회전이 ±10도 밖이면 스냅 안 함', () => {
    const puzzle = makePuzzle();
    const piece = makePiece({ x: 500, y: 300, rotation: 15 });
    expect(shouldSnap(piece, puzzle)).toBe(false);
  });

  it('SNAP_THRESHOLD 노출됨', () => {
    expect(SNAP_THRESHOLD_PX).toBe(24);
  });
});
