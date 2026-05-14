import { describe, it, expect } from 'vitest';
import { generatePieceEdges, buildPiecePath, piecePathBounds } from './geometry';

describe('generatePieceEdges', () => {
  it('외곽 변은 모두 flat', () => {
    const grid = generatePieceEdges(4, 5, 42);
    // top row의 top edges
    for (let c = 0; c < 5; c++) expect(grid[0]![c]!.top).toBe('flat');
    // bottom row의 bottom edges
    for (let c = 0; c < 5; c++) expect(grid[3]![c]!.bottom).toBe('flat');
    // left column의 left edges
    for (let r = 0; r < 4; r++) expect(grid[r]![0]!.left).toBe('flat');
    // right column의 right edges
    for (let r = 0; r < 4; r++) expect(grid[r]![4]!.right).toBe('flat');
  });

  it('인접한 두 피스의 변은 정확히 반대 (tab ↔ slot)', () => {
    const grid = generatePieceEdges(3, 4, 12345);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        // 오른쪽 이웃과 비교
        if (c < 3) {
          const a = grid[r]![c]!.right;
          const b = grid[r]![c + 1]!.left;
          expect(a === 'flat' && b === 'flat').toBe(false);
          if (a === 'tab') expect(b).toBe('slot');
          if (a === 'slot') expect(b).toBe('tab');
        }
        // 아래쪽 이웃과 비교
        if (r < 2) {
          const a = grid[r]![c]!.bottom;
          const b = grid[r + 1]![c]!.top;
          if (a === 'tab') expect(b).toBe('slot');
          if (a === 'slot') expect(b).toBe('tab');
        }
      }
    }
  });

  it('같은 시드는 같은 결과 (결정론)', () => {
    const a = generatePieceEdges(4, 5, 999);
    const b = generatePieceEdges(4, 5, 999);
    expect(a).toEqual(b);
  });

  it('다른 시드는 다른 결과', () => {
    const a = generatePieceEdges(4, 5, 1);
    const b = generatePieceEdges(4, 5, 2);
    expect(a).not.toEqual(b);
  });
});

describe('buildPiecePath', () => {
  it('flat 변만 있는 피스는 사각형 path', () => {
    const path = buildPiecePath(
      { top: 'flat', right: 'flat', bottom: 'flat', left: 'flat' },
      100,
      100,
    );
    expect(path).toContain('M 0 0');
    expect(path).toContain('L 100 0');
    expect(path).toContain('L 100 100');
    expect(path).toContain('L 0 100');
    expect(path).toContain('Z');
  });

  it('tab 있으면 베지어 곡선 포함', () => {
    const path = buildPiecePath(
      { top: 'tab', right: 'flat', bottom: 'flat', left: 'flat' },
      100,
      100,
    );
    expect(path).toContain('C');
  });
});

describe('piecePathBounds', () => {
  it('flat만 있으면 0~w, 0~h', () => {
    const b = piecePathBounds(
      { top: 'flat', right: 'flat', bottom: 'flat', left: 'flat' },
      100,
      80,
    );
    expect(b).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 80 });
  });

  it('tab이 있으면 그쪽으로 확장', () => {
    const b = piecePathBounds(
      { top: 'tab', right: 'tab', bottom: 'tab', left: 'tab' },
      100,
      80,
    );
    expect(b.minX).toBeLessThan(0);
    expect(b.minY).toBeLessThan(0);
    expect(b.maxX).toBeGreaterThan(100);
    expect(b.maxY).toBeGreaterThan(80);
  });
});
