import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTestDb, type TestDbHandle } from '../helpers/test-db.js';
import { makeTestPng } from '../helpers/png.js';

let testDb: TestDbHandle;
let app: Hono;

const TEST_UPLOAD_DIR = resolve(process.cwd(), 'test-uploads-phase3');

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://unused';
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
  process.env.WEB_BASE_URL = 'http://localhost:5173';
  process.env.SESSION_COOKIE_NAME = 'puzzle_session';
  process.env.SESSION_DAYS = '30';
  process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;
  process.env.ADMIN_EMAILS = 'admin@test.com';
  testDb = await createTestDb();
  const { createApp } = await import('../../app.js');
  app = createApp();
});

afterAll(async () => {
  await testDb.destroy();
  if (existsSync(TEST_UPLOAD_DIR)) {
    await rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
  }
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
  const first = setCookie.split(',')[0] ?? '';
  const pair = first.split(';')[0] ?? '';
  return pair.trim();
}

async function anonymousSession(deviceId: string): Promise<string> {
  const res = await fetch('/api/v1/auth/anonymous', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  if (res.status !== 200) throw new Error('bootstrap failed');
  return extractCookie(res)!;
}

async function uploadImage(
  cookie: string,
  width: number,
  height: number,
  isShared = false,
): Promise<{ id: string; isShared: boolean; uploaderId: string }> {
  const png = makeTestPng(width, height);
  const form = new FormData();
  form.set('file', new Blob([png], { type: 'image/png' }), 'test.png');
  if (isShared) form.set('isShared', 'true');
  const res = await fetch('/api/v1/images', {
    method: 'POST',
    body: form,
    headers: { Cookie: cookie },
  });
  if (res.status !== 200) {
    const t = await res.text();
    throw new Error(`upload failed: ${res.status} ${t}`);
  }
  const body = (await res.json()) as { image: { id: string; isShared: boolean; uploaderId: string } };
  return body.image;
}

describe('이미지 업로드/조회', () => {
  it('PNG 업로드 → 200 + 메타', async () => {
    const cookie = await anonymousSession('img-1');
    const png = makeTestPng(600, 600);
    const form = new FormData();
    form.set('file', new Blob([png], { type: 'image/png' }), 'sky.png');
    const res = await fetch('/api/v1/images', {
      method: 'POST',
      body: form,
      headers: { Cookie: cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      image: { width: number; height: number; contentType: string; isShared: boolean };
    };
    expect(body.image.width).toBe(600);
    expect(body.image.height).toBe(600);
    expect(body.image.contentType).toBe('image/png');
    expect(body.image.isShared).toBe(false);
  });

  it('너무 작은 이미지 → 400', async () => {
    const cookie = await anonymousSession('img-2');
    const png = makeTestPng(300, 300);
    const form = new FormData();
    form.set('file', new Blob([png], { type: 'image/png' }), 'tiny.png');
    const res = await fetch('/api/v1/images', {
      method: 'POST',
      body: form,
      headers: { Cookie: cookie },
    });
    expect(res.status).toBe(400);
  });

  it('파일 시그니처 불일치 → 400', async () => {
    const cookie = await anonymousSession('img-3');
    const fakePng = Buffer.from('not a real png');
    const form = new FormData();
    form.set('file', new Blob([fakePng], { type: 'image/png' }), 'fake.png');
    const res = await fetch('/api/v1/images', {
      method: 'POST',
      body: form,
      headers: { Cookie: cookie },
    });
    expect(res.status).toBe(400);
  });

  it('내 이미지 목록', async () => {
    const cookie = await anonymousSession('img-4');
    await uploadImage(cookie, 600, 600);
    await uploadImage(cookie, 800, 600);
    const res = await fetch('/api/v1/images/my', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { total: number };
    expect(body.total).toBe(2);
  });

  it('공유 이미지 목록 — 공유한 것만', async () => {
    const cookieA = await anonymousSession('img-5a');
    await uploadImage(cookieA, 600, 600, false);
    await uploadImage(cookieA, 600, 700, true);
    const cookieB = await anonymousSession('img-5b');
    const res = await fetch('/api/v1/images/shared', { headers: { Cookie: cookieB } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { total: number; images: Array<{ isShared: boolean }> };
    expect(body.total).toBe(1);
    expect(body.images[0]!.isShared).toBe(true);
  });

  it('비공유 이미지 — 다른 사용자가 GET → 404', async () => {
    const cookieA = await anonymousSession('img-6a');
    const img = await uploadImage(cookieA, 600, 600, false);
    const cookieB = await anonymousSession('img-6b');
    const res = await fetch(`/api/v1/images/${img.id}`, { headers: { Cookie: cookieB } });
    expect(res.status).toBe(404);
  });
});

describe('좋아요', () => {
  it('공유 이미지에 좋아요 → likeCount 증가', async () => {
    const cookieA = await anonymousSession('like-a');
    const img = await uploadImage(cookieA, 600, 600, true);
    const cookieB = await anonymousSession('like-b');
    const res = await fetch(`/api/v1/images/${img.id}/like`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { liked: boolean; likeCount: number };
    expect(body.liked).toBe(true);
    expect(body.likeCount).toBe(1);
  });

  it('재호출 → 토글 해제', async () => {
    const cookieA = await anonymousSession('like-toggle-a');
    const img = await uploadImage(cookieA, 600, 600, true);
    const cookieB = await anonymousSession('like-toggle-b');
    await fetch(`/api/v1/images/${img.id}/like`, { method: 'POST', headers: { Cookie: cookieB } });
    const res = await fetch(`/api/v1/images/${img.id}/like`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    const body = (await res.json()) as { liked: boolean; likeCount: number };
    expect(body.liked).toBe(false);
    expect(body.likeCount).toBe(0);
  });

  it('비공유 이미지에 좋아요 → 403 (남의 것)', async () => {
    const cookieA = await anonymousSession('like-private-a');
    const img = await uploadImage(cookieA, 600, 600, false);
    const cookieB = await anonymousSession('like-private-b');
    const res = await fetch(`/api/v1/images/${img.id}/like`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    expect(res.status).toBe(403);
  });
});

describe('게임 imageId 연결', () => {
  it('imageId 있는 게임 제출 → 응답에 imageId 포함', async () => {
    const cookie = await anonymousSession('game-img-1');
    const img = await uploadImage(cookie, 600, 600);
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 300_000, imageId: img.id }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { game: { imageId: string | null } };
    expect(body.game.imageId).toBe(img.id);
  });

  it('남의 비공유 이미지로 게임 제출 → 403', async () => {
    const cookieA = await anonymousSession('game-img-a');
    const img = await uploadImage(cookieA, 600, 600, false);
    const cookieB = await anonymousSession('game-img-b');
    const res = await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 300_000, imageId: img.id }),
    });
    expect(res.status).toBe(403);
  });

  it('/me/games/best — 이미지+피스수별 베스트 그룹', async () => {
    const cookie = await anonymousSession('best-1');
    const img = await uploadImage(cookie, 600, 600);
    // 60p 2번, 30p 1번
    await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 300_000, imageId: img.id }),
    });
    await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 200_000, imageId: img.id }),
    });
    await fetch('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ pieceCount: 30, elapsedMs: 100_000, imageId: img.id }),
    });
    const res = await fetch('/api/v1/me/games/best', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      entries: Array<{ pieceCount: number; bestScore: number; totalPlays: number }>;
    };
    expect(body.entries).toHaveLength(2);
    const sixty = body.entries.find((e) => e.pieceCount === 60)!;
    expect(sixty.totalPlays).toBe(2);
    // 200_000ms는 60p의 best score 후보
    expect(sixty.bestScore).toBeGreaterThan(0);
  });
});

describe('어드민', () => {
  it('비-어드민 → /admin/users → 403', async () => {
    const cookie = await anonymousSession('not-admin');
    const res = await fetch('/api/v1/admin/users', { headers: { Cookie: cookie } });
    expect(res.status).toBe(403);
  });

  // 어드민 권한은 Google OAuth로만 부여되므로 직접 테스트는 DB 수정 필요.
  it('DB에서 admin 부여 후 /admin/users → 200', async () => {
    const cookie = await anonymousSession('soon-admin');
    // 직접 DB 수정해서 admin 부여
    await testDb.client.query(`UPDATE users SET is_admin = true WHERE device_id = 'soon-admin'`);
    const res = await fetch('/api/v1/admin/users', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { users: unknown[] };
    expect(Array.isArray(body.users)).toBe(true);
  });

  it('어드민 → /admin/stats → 200', async () => {
    const cookie = await anonymousSession('stats-admin');
    await testDb.client.query(`UPDATE users SET is_admin = true WHERE device_id = 'stats-admin'`);
    const res = await fetch('/api/v1/admin/stats', { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totalUsers: number; totalGames: number };
    expect(body.totalUsers).toBeGreaterThanOrEqual(1);
    expect(typeof body.totalGames).toBe('number');
  });
});
