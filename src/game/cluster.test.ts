import { describe, it, expect } from 'vitest';
import { canCluster, findRoot, mergeClusters, tryAttachToNeighbor, translateCluster } from './cluster';
import type { Piece, Puzzle } from './types';

function makePuzzle(): Puzzle {
  return {
    id: 'test',
    imageDataUrl: '',
    imageWidth: 600,
    imageHeight: 400,
    rows: 4,
    cols: 6,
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

function p(id: number, row: number, col: number, x: number, y: number, rotation = 0): Piece {
  return {
    id,
    row,
    col,
    edges: { top: 'flat', right: 'flat', bottom: 'flat', left: 'flat' },
    x,
    y,
    rotation,
    isLocked: false,
    clusterId: id,
  };
}

describe('findRoot', () => {
  it('초기 상태에선 자기 id가 root', () => {
    const pieces = [p(0, 0, 0, 0, 0), p(1, 0, 1, 100, 0)];
    expect(findRoot(pieces, 0)).toBe(0);
    expect(findRoot(pieces, 1)).toBe(1);
  });
});

describe('canCluster', () => {
  const puzzle = makePuzzle();
  it('인접 + 정답 상대 위치 일치 → true', () => {
    const a = p(0, 0, 0, 100, 100);
    const b = p(1, 0, 1, 200, 100);
    expect(canCluster(a, b, puzzle)).toBe(true);
  });
  it('인접하지만 위치 어긋남 → false', () => {
    const a = p(0, 0, 0, 100, 100);
    const b = p(1, 0, 1, 250, 100);
    expect(canCluster(a, b, puzzle)).toBe(false);
  });
  it('인접 아님 → false', () => {
    const a = p(0, 0, 0, 100, 100);
    const b = p(2, 0, 2, 300, 100);
    expect(canCluster(a, b, puzzle)).toBe(false);
  });
  it('회전 큰 차이 → false', () => {
    const a = p(0, 0, 0, 100, 100, 0);
    const b = p(1, 0, 1, 200, 100, 30);
    expect(canCluster(a, b, puzzle)).toBe(false);
  });
});

describe('translateCluster', () => {
  it('같은 클러스터의 피스만 이동', () => {
    const pieces = [
      { ...p(0, 0, 0, 100, 100), clusterId: 0 },
      { ...p(1, 0, 1, 200, 100), clusterId: 0 },
      { ...p(2, 0, 2, 300, 100), clusterId: 2 },
    ];
    const moved = translateCluster(pieces, 0, 50, 0);
    expect(moved[0]!.x).toBe(150);
    expect(moved[1]!.x).toBe(250);
    expect(moved[2]!.x).toBe(300); // 다른 클러스터, 그대로
  });
});

describe('mergeClusters', () => {
  it('두 클러스터를 작은 root로 통합', () => {
    const pieces = [p(0, 0, 0, 0, 0), p(1, 0, 1, 100, 0)];
    const merged = mergeClusters(pieces, 0, 1);
    expect(findRoot(merged, 0)).toBe(0);
    expect(findRoot(merged, 1)).toBe(0);
  });
});

describe('tryAttachToNeighbor', () => {
  const puzzle = makePuzzle();
  it('정답 위치 근처에 놓으면 인접 피스와 결합', () => {
    const pieces = [p(0, 0, 0, 100, 100), p(1, 0, 1, 195, 102)];
    // pieceId=1을 (195, 102)에 드롭 → (200, 100) 정답과 결합 가능?
    const result = tryAttachToNeighbor(pieces, 1, puzzle);
    expect(result).not.toBeNull();
    const r = result!;
    // 결합 후 같은 root
    expect(findRoot(r, 0)).toBe(findRoot(r, 1));
    // 위치 정확히 정렬
    expect(r[1]!.x).toBe(200);
    expect(r[1]!.y).toBe(100);
  });

  it('너무 멀면 결합 안 함', () => {
    const pieces = [p(0, 0, 0, 100, 100), p(1, 0, 1, 300, 100)];
    expect(tryAttachToNeighbor(pieces, 1, puzzle)).toBeNull();
  });
});
