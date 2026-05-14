import { beforeAll, describe, it, expect } from 'vitest';

// env 모듈은 import 시점에 process.env를 검증하므로,
// 테스트에서 env를 import 하기 전에 필수 변수를 세팅한다.
beforeAll(() => {
  process.env.NODE_ENV ??= 'test';
  process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
  process.env.JWT_SECRET ??= 'test-secret-test-secret-test-secret';
});

describe('JWT', () => {
  it('서명한 토큰을 검증할 수 있다', async () => {
    const { signSession, verifySession } = await import('../lib/jwt.js');
    const token = await signSession({ uid: 'u1', anon: true });
    const payload = await verifySession(token);
    expect(payload).toEqual({ uid: 'u1', anon: true });
  });

  it('잘못된 토큰은 null', async () => {
    const { verifySession } = await import('../lib/jwt.js');
    const payload = await verifySession('not-a-token');
    expect(payload).toBeNull();
  });

  it('OAuth state 토큰', async () => {
    const { signOAuthState, verifyOAuthState } = await import('../lib/jwt.js');
    const token = await signOAuthState('/somewhere');
    const data = await verifyOAuthState(token);
    expect(data).toEqual({ returnTo: '/somewhere' });
  });

  it('세션 토큰을 state로 검증하면 거부', async () => {
    const { signSession, verifyOAuthState } = await import('../lib/jwt.js');
    const token = await signSession({ uid: 'u1', anon: true });
    const data = await verifyOAuthState(token);
    expect(data).toBeNull();
  });
});
