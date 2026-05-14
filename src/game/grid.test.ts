import { describe, it, expect } from 'vitest';
import { computeGrid } from './grid';

describe('computeGrid', () => {
  it('가로 이미지(16:9)에서 격자가 가로로 길어진다', () => {
    const { rows, cols } = computeGrid(1920, 1080, 60);
    expect(cols).toBeGreaterThan(rows);
    expect(Math.abs(rows * cols - 60)).toBeLessThanOrEqual(4);
  });

  it('세로 이미지(9:16)에서 격자가 세로로 길어진다', () => {
    const { rows, cols } = computeGrid(1080, 1920, 60);
    expect(rows).toBeGreaterThan(cols);
    expect(Math.abs(rows * cols - 60)).toBeLessThanOrEqual(4);
  });

  it('정사각 이미지에서 격자도 거의 정사각', () => {
    const { rows, cols } = computeGrid(1000, 1000, 100);
    expect(Math.abs(rows - cols)).toBeLessThanOrEqual(1);
  });

  it('12 피스 + 16:9 가로 → 4×3 또는 비슷', () => {
    const { rows, cols } = computeGrid(1920, 1080, 12);
    expect(rows * cols).toBeGreaterThanOrEqual(10);
    expect(rows * cols).toBeLessThanOrEqual(14);
    expect(cols).toBeGreaterThan(rows);
  });

  it('잘못된 입력에 throw', () => {
    expect(() => computeGrid(0, 100, 12)).toThrow();
    expect(() => computeGrid(100, 100, 2)).toThrow();
  });
});
