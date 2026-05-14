import { describe, it, expect } from 'vitest';
import { computeStars, computeScore, BASE_SEC_PER_PIECE } from './score';

describe('computeStars', () => {
  // 60 pieces → baseline = 60 * 5 * 1000 = 300_000 ms
  it('★5: ratio ≤ 0.5', () => {
    expect(computeStars(150_000, 60)).toBe(5); // ratio 0.5
    expect(computeStars(100_000, 60)).toBe(5);
  });

  it('★4: 0.5 < ratio ≤ 0.8', () => {
    expect(computeStars(151_000, 60)).toBe(4);
    expect(computeStars(240_000, 60)).toBe(4); // ratio 0.8
  });

  it('★3: 0.8 < ratio ≤ 1.2', () => {
    expect(computeStars(300_000, 60)).toBe(3); // ratio 1.0
    expect(computeStars(360_000, 60)).toBe(3); // ratio 1.2
  });

  it('★2: 1.2 < ratio ≤ 2.0', () => {
    expect(computeStars(361_000, 60)).toBe(2);
    expect(computeStars(600_000, 60)).toBe(2); // ratio 2.0
  });

  it('★1: ratio > 2.0', () => {
    expect(computeStars(601_000, 60)).toBe(1);
    expect(computeStars(10_000_000, 60)).toBe(1);
  });

  it('비정상 입력은 ★1로 fallback', () => {
    expect(computeStars(-1, 60)).toBe(1);
    expect(computeStars(1000, 0)).toBe(1);
  });
});

describe('computeScore', () => {
  it('점수 = stars × 1000 × pieceCount', () => {
    expect(computeScore(5, 60)).toBe(300_000);
    expect(computeScore(3, 12)).toBe(36_000);
    expect(computeScore(1, 100)).toBe(100_000);
  });
});

describe('상수', () => {
  it('피스당 기준 시간 = 5초', () => {
    expect(BASE_SEC_PER_PIECE).toBe(5);
  });
});
