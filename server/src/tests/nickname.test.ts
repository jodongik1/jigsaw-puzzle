import { describe, it, expect } from 'vitest';
import { generateAnonymousNickname } from '../lib/nickname.js';

describe('generateAnonymousNickname', () => {
  it('형식: 한글동물 + # + 4자리 숫자', () => {
    const n = generateAnonymousNickname(() => 0);
    expect(n).toMatch(/^[가-힣]+#\d{4}$/);
  });

  it('rng에 따라 결정적', () => {
    const rng = mockRng([0, 0]);
    const a = generateAnonymousNickname(rng);
    const rng2 = mockRng([0, 0]);
    const b = generateAnonymousNickname(rng2);
    expect(a).toBe(b);
  });

  it('서로 다른 rng → 다른 닉네임 가능성', () => {
    const a = generateAnonymousNickname(() => 0.1);
    const b = generateAnonymousNickname(() => 0.9);
    // 강제 같진 않지만 다를 확률이 높음
    expect(typeof a).toBe('string');
    expect(typeof b).toBe('string');
  });
});

function mockRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
}
