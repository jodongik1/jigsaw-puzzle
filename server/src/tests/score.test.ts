import { describe, it, expect } from 'vitest';
import { computeStars, computeScore, isPlausibleGame } from '../lib/score.js';

describe('computeStars (서버)', () => {
  it('60피스 ratio 0.5 → ★5', () => {
    expect(computeStars(150_000, 60)).toBe(5);
  });
  it('60피스 ratio 1.0 → ★3', () => {
    expect(computeStars(300_000, 60)).toBe(3);
  });
  it('60피스 ratio 2.0 → ★2', () => {
    expect(computeStars(600_000, 60)).toBe(2);
  });
  it('비정상 입력은 ★1', () => {
    expect(computeStars(-1, 60)).toBe(1);
    expect(computeStars(1000, 0)).toBe(1);
  });
});

describe('computeScore (서버)', () => {
  it('★3 × 60 = 180,000', () => {
    expect(computeScore(3, 60)).toBe(180_000);
  });
});

describe('isPlausibleGame (부정행위 차단)', () => {
  it('피스당 0.3초 미만 → false', () => {
    expect(isPlausibleGame(60 * 299, 60)).toBe(false);
  });
  it('피스당 0.3초 = 경계 → true', () => {
    expect(isPlausibleGame(60 * 300, 60)).toBe(true);
  });
  it('충분한 시간 → true', () => {
    expect(isPlausibleGame(60_000, 12)).toBe(true);
  });
  it('0 또는 음수 → false', () => {
    expect(isPlausibleGame(0, 60)).toBe(false);
    expect(isPlausibleGame(-100, 60)).toBe(false);
  });
});
