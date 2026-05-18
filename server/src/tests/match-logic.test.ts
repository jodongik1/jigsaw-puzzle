import { describe, it, expect } from 'vitest';
import { computeMatchOutcome, distanceKm } from '../lib/match-logic.js';

describe('computeMatchOutcome', () => {
  const base = {
    requesterId: 'A',
    opponentId: 'B',
    pieceCount: 60,
  };

  it('둘 다 완료 — 짧은 쪽 승', () => {
    const r = computeMatchOutcome({
      ...base,
      requesterElapsedMs: 200_000,
      opponentElapsedMs: 250_000,
    });
    expect(r.winnerUserId).toBe('A');
    expect(r.requesterScore).toBeGreaterThan(0);
    expect(r.opponentScore).toBeGreaterThan(0);
  });

  it('한 쪽만 완료 — 완료한 쪽 승', () => {
    const r = computeMatchOutcome({
      ...base,
      requesterElapsedMs: null,
      opponentElapsedMs: 300_000,
    });
    expect(r.winnerUserId).toBe('B');
    expect(r.requesterScore).toBe(0);
    expect(r.opponentScore).toBeGreaterThan(0);
  });

  it('둘 다 미완료 — winner null', () => {
    const r = computeMatchOutcome({
      ...base,
      requesterElapsedMs: null,
      opponentElapsedMs: null,
    });
    expect(r.winnerUserId).toBeNull();
    expect(r.requesterScore).toBe(0);
    expect(r.opponentScore).toBe(0);
  });

  it('동률 — winner null', () => {
    const r = computeMatchOutcome({
      ...base,
      requesterElapsedMs: 200_000,
      opponentElapsedMs: 200_000,
    });
    expect(r.winnerUserId).toBeNull();
    expect(r.requesterScore).toBe(r.opponentScore);
  });
});

describe('distanceKm', () => {
  it('서울-부산 ≈ 325km', () => {
    // 서울 37.5665, 126.9780 / 부산 35.1796, 129.0756
    const km = distanceKm(37.5665, 126.978, 35.1796, 129.0756);
    expect(km).toBeGreaterThan(310);
    expect(km).toBeLessThan(340);
  });

  it('같은 점 → 0', () => {
    expect(distanceKm(37, 127, 37, 127)).toBe(0);
  });
});
