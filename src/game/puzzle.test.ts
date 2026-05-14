import { describe, it, expect } from 'vitest';
import { initPuzzle } from './puzzle';

describe('initPuzzle', () => {
  const baseArgs = {
    imageDataUrl: 'data:image/png;base64,xxx',
    imageWidth: 1600,
    imageHeight: 900,
    rows: 6,
    cols: 10,
    stageWidth: 1280,
    stageHeight: 720,
    seed: 12345,
  };

  it('rows × cols 개의 피스 생성', () => {
    const p = initPuzzle(baseArgs);
    expect(p.pieces).toHaveLength(60);
  });

  it('각 피스는 고유한 (row, col) 가짐', () => {
    const p = initPuzzle(baseArgs);
    const seen = new Set<string>();
    for (const pc of p.pieces) {
      const key = `${pc.row},${pc.col}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(60);
  });

  it('같은 시드는 같은 퍼즐 (결정론)', () => {
    const a = initPuzzle(baseArgs);
    const b = initPuzzle(baseArgs);
    // id는 uuid라 다를 수 있어서 pieces만 비교
    expect(a.pieces.map((p) => ({ ...p }))).toEqual(b.pieces.map((p) => ({ ...p })));
  });

  it('회전은 0/90/180/270 중 하나', () => {
    const p = initPuzzle(baseArgs);
    for (const pc of p.pieces) {
      expect([0, 90, 180, 270]).toContain(pc.rotation);
    }
  });

  it('처음엔 모든 피스가 unlocked', () => {
    const p = initPuzzle(baseArgs);
    for (const pc of p.pieces) {
      expect(pc.isLocked).toBe(false);
    }
  });

  it('보드 크기는 양수, 스테이지 안에 들어감', () => {
    const p = initPuzzle(baseArgs);
    expect(p.pieceWidth).toBeGreaterThan(0);
    expect(p.pieceHeight).toBeGreaterThan(0);
    expect(p.boardOriginX).toBeGreaterThanOrEqual(0);
    expect(p.boardOriginY).toBeGreaterThanOrEqual(0);
    expect(p.boardOriginX + p.cols * p.pieceWidth).toBeLessThanOrEqual(p.stageWidth);
    expect(p.boardOriginY + p.rows * p.pieceHeight).toBeLessThanOrEqual(p.stageHeight);
  });
});
