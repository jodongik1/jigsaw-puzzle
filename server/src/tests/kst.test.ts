import { describe, it, expect } from 'vitest';
import { kstDate } from '../lib/kst.js';

describe('kstDate', () => {
  it('UTC 자정 직전 → 다음 KST 날짜', () => {
    // UTC 2026-05-14 15:00 = KST 2026-05-15 00:00
    expect(kstDate(new Date('2026-05-14T15:00:00Z'))).toBe('2026-05-15');
  });

  it('UTC 자정 직후 → 같은 KST 날짜', () => {
    // UTC 2026-05-15 00:00 = KST 2026-05-15 09:00
    expect(kstDate(new Date('2026-05-15T00:00:00Z'))).toBe('2026-05-15');
  });

  it('KST 23:59 → 같은 날', () => {
    // UTC 2026-05-15 14:59 = KST 2026-05-15 23:59
    expect(kstDate(new Date('2026-05-15T14:59:59Z'))).toBe('2026-05-15');
  });

  it('KST 00:00 직후 → 다음 날', () => {
    // UTC 2026-05-15 15:00 = KST 2026-05-16 00:00
    expect(kstDate(new Date('2026-05-15T15:00:00Z'))).toBe('2026-05-16');
  });

  it('월말 경계', () => {
    // UTC 2026-05-31 15:00 = KST 2026-06-01 00:00
    expect(kstDate(new Date('2026-05-31T15:00:00Z'))).toBe('2026-06-01');
  });
});
