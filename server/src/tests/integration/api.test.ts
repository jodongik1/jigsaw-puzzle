import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { createTestDb, type TestDbHandle } from '../helpers/test-db.js';

let testDb: TestDbHandle;
let app: Hono;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://unused';
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
  process.env.WEB_BASE_URL = 'http://localhost:5173';
  process.env.SESSION_COOKIE_NAME = 'puzzle_session';
  process.env.SESSION_DAYS = '30';
  testDb = await createTestDb();
  const { createApp } = await import('../../app.js');
  app = createApp();
});

afterAll(async () => {
  await testDb.destroy();
});

beforeEach(async () => {
  await testDb.reset();
});

async function fetch(path: string, init: RequestInit = {}): Promise<Response> {
  return app.request(path, {
    ...init,
    headers: {
      Origin: 'http://localhost:5173',
      ...(init.headers ?? {}),
    },
  });
}

function extractCookie(res: Response): string | null {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  // 첫 번째 cookie의 name=value만 추출
  const first = setCookie.split(',')[0] ?? '';
  const pair = first.split(';')[0] ?? '';
  return pair.trim();
}

describe('익명 사용자 부트스트랩', () => {
  it('POST /auth/anonymous → user + 세션 쿠키', async () => {
    const res = await fetch('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-1' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string; isAnonymous: boolean } };
    expect(body.user.isAnonymous).toBe(true);
    expect(body.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(extractCookie(res)).toMatch(/puzzle_session=/);
  });

  it('같은 deviceId 재호출 → 같은 사용자', async () => {
    const r1 = await fetch('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-2' }),
    });
    const r2 = await fetch('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-2' }),
    });
    const u1 = (await r1.json()) as { user: { id: string } };
    const u2 = (await r2.json()) as { user: { id: string } };
    expect(u1.user.id).toBe(u2.user.id);
  });
});

describe('GET /me', () => {
  it('세션 없으면 401', async () => {
    const res = await fetch('/api/v1/me');
    expect(res.status).toBe(401);
  });

  it('세션 있으면 200 + user', async () => {
    const bootstrap = await fetch('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-3' }),
    });
    const cookie = extractCookie(bootstrap)!;
    const res = await fetch('/api/v1/me', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
  });
});

describe('POST /games', () => {
  async function withSession() {
    const r = await fetch('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-4' }),
    });
    return extractCookie(r)!;
  }

  it('정상 게임 제출 → 200, 서버가 stars/score 재계산', async () => {
    const cookie = await withSession();
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 300_000 }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { game: { stars: number; score: number }; todayRank: { rank: number; total: number } };
    expect(body.game.stars).toBe(3); // ratio 1.0
    expect(body.game.score).toBe(180_000);
    expect(body.todayRank.rank).toBe(1);
    expect(body.todayRank.total).toBe(1);
  });

  it('부정 게임 (피스당 0.3초 미만) → 400', async () => {
    const cookie = await withSession();
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 100, elapsedMs: 500 }),
    });
    expect(res.status).toBe(400);
  });

  it('잘못된 pieceCount → 400', async () => {
    const cookie = await withSession();
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 7, elapsedMs: 100_000 }),
    });
    expect(res.status).toBe(400);
  });

  it('세션 없이 → 401', async () => {
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 300_000 }),
    });
    expect(res.status).toBe(401);
  });
});

describe('GET /rankings/daily', () => {
  it('빈 랭킹은 0명', async () => {
    const res = await fetch('/api/v1/rankings/daily?pieceCount=60');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { total: number; entries: unknown[] };
    expect(body.total).toBe(0);
    expect(body.entries).toEqual([]);
  });

  it('여러 사용자가 같은 피스수로 풀면 점수순 정렬', async () => {
    // 사용자 A: 60p 200000ms → ★4 240000
    const cookieA = await (async () => {
      const r = await fetch('/api/v1/auth/anonymous', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: 'A' }),
      });
      return extractCookie(r)!;
    })();
    await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 200_000 }),
    });

    // 사용자 B: 60p 100000ms → ★5 300000
    const cookieB = await (async () => {
      const r = await fetch('/api/v1/auth/anonymous', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: 'B' }),
      });
      return extractCookie(r)!;
    })();
    await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 100_000 }),
    });

    const res = await fetch('/api/v1/rankings/daily?pieceCount=60');
    const body = (await res.json()) as { total: number; entries: Array<{ score: number; rank: number }> };
    expect(body.total).toBe(2);
    expect(body.entries[0]!.rank).toBe(1);
    expect(body.entries[0]!.score).toBe(300_000); // B
    expect(body.entries[1]!.score).toBe(240_000); // A
  });
});

describe('CSRF', () => {
  it('Origin 헤더 없이 POST → 403', async () => {
    const res = await app.request('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'no-origin' }),
    });
    expect(res.status).toBe(403);
  });

  it('잘못된 Origin → 403', async () => {
    const res = await app.request('/api/v1/auth/anonymous', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://evil.com',
      },
      body: JSON.stringify({ deviceId: 'bad-origin' }),
    });
    expect(res.status).toBe(403);
  });

  it('GET은 CSRF 검증 안 함', async () => {
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);
  });
});
