import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTestDb, type TestDbHandle } from '../helpers/test-db.js';
import { makeTestPng } from '../helpers/png.js';

let testDb: TestDbHandle;
let app: Hono;

const TEST_UPLOAD_DIR = resolve(process.cwd(), 'test-uploads-phase3_5');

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
  // 카테고리 시드 (테스트마다 reset되니 매번 새로 생성)
  await testDb.client.query(`
    INSERT INTO image_categories (slug, name, display_order)
    VALUES ('nature', '자연', 10), ('animals', '동물', 20), ('food', '음식', 30)
  `);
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

async function adminSession(deviceId: string): Promise<string> {
  const cookie = await anonymousSession(deviceId);
  await testDb.client.query(`UPDATE users SET is_admin = true WHERE device_id = '${deviceId}'`);
  return cookie;
}

async function uploadImage(
  cookie: string,
  opts: {
    width?: number;
    height?: number;
    isShared?: boolean;
    isOfficial?: boolean;
    categoryId?: string;
    hashtags?: string;
  } = {},
): Promise<{ id: string }> {
  const w = opts.width ?? 600;
  const h = opts.height ?? 600;
  const png = makeTestPng(w, h);
  const form = new FormData();
  form.set('file', new Blob([png], { type: 'image/png' }), 'test.png');
  if (opts.isShared) form.set('isShared', 'true');
  if (opts.isOfficial) form.set('isOfficial', 'true');
  if (opts.categoryId) form.set('categoryId', opts.categoryId);
  if (opts.hashtags) form.set('hashtags', opts.hashtags);
  const res = await fetch('/api/v1/images', {
    method: 'POST',
    body: form,
    headers: { Cookie: cookie },
  });
  if (res.status !== 200) throw new Error(`upload failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { image: { id: string } };
  return body.image;
}

async function firstCategoryId(): Promise<string> {
  const r = (await testDb.client.query(`SELECT id FROM image_categories ORDER BY display_order LIMIT 1`)).rows[0] as { id: string };
  return r.id;
}

describe('카테고리', () => {
  it('GET /categories → 시드 카테고리 3개', async () => {
    const res = await fetch('/api/v1/categories');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { categories: Array<{ slug: string }> };
    expect(body.categories).toHaveLength(3);
    expect(body.categories[0]!.slug).toBe('nature');
  });

  it('비-어드민이 카테고리 POST → 403', async () => {
    const cookie = await anonymousSession('cat-1');
    const res = await fetch('/api/v1/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ slug: 'test', name: '테스트' }),
    });
    expect(res.status).toBe(403);
  });

  it('어드민이 카테고리 POST → 201/200', async () => {
    const cookie = await adminSession('cat-admin');
    const res = await fetch('/api/v1/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ slug: 'sky', name: '하늘' }),
    });
    expect(res.status).toBe(200);
  });
});

describe('이미지 업로드 — 카테고리/해쉬태그/공식', () => {
  it('카테고리 + 해쉬태그 업로드 → 메타에 포함', async () => {
    const cookie = await anonymousSession('upload-1');
    const cid = await firstCategoryId();
    const img = await uploadImage(cookie, {
      categoryId: cid,
      hashtags: '바다, 휴가, beach',
      isShared: true,
    });
    const res = await fetch(`/api/v1/images/${img.id}`, { headers: { Cookie: cookie } });
    const body = (await res.json()) as {
      image: { hashtags: string[]; category: { slug: string } | null; isOfficial: boolean };
    };
    expect(body.image.hashtags).toContain('바다');
    expect(body.image.hashtags).toContain('휴가');
    expect(body.image.hashtags).toContain('beach');
    expect(body.image.category?.slug).toBe('nature');
    expect(body.image.isOfficial).toBe(false);
  });

  it('일반 사용자는 isOfficial 무시됨', async () => {
    const cookie = await anonymousSession('upload-2');
    const img = await uploadImage(cookie, { isOfficial: true, isShared: true });
    const res = await fetch(`/api/v1/images/${img.id}`, { headers: { Cookie: cookie } });
    const body = (await res.json()) as { image: { isOfficial: boolean } };
    expect(body.image.isOfficial).toBe(false);
  });

  it('어드민의 isOfficial → 자동 공유', async () => {
    const cookie = await adminSession('upload-admin');
    const img = await uploadImage(cookie, { isOfficial: true });
    const res = await fetch(`/api/v1/images/${img.id}`, { headers: { Cookie: cookie } });
    const body = (await res.json()) as { image: { isOfficial: boolean; isShared: boolean } };
    expect(body.image.isOfficial).toBe(true);
    expect(body.image.isShared).toBe(true);
  });
});

describe('검색', () => {
  it('태그 필터', async () => {
    const cookie = await anonymousSession('search-a');
    await uploadImage(cookie, { isShared: true, hashtags: '바다' });
    await uploadImage(cookie, { isShared: true, hashtags: '산', width: 600, height: 700 });
    const res = await fetch('/api/v1/images/search?tag=바다', { headers: { Cookie: cookie } });
    const body = (await res.json()) as { items: Array<{ hashtags: string[] }> };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.hashtags).toContain('바다');
  });

  it('카테고리 필터', async () => {
    const cookie = await anonymousSession('search-b');
    const cid = await firstCategoryId();
    await uploadImage(cookie, { isShared: true, categoryId: cid });
    await uploadImage(cookie, { isShared: true, width: 600, height: 700 });
    const res = await fetch(`/api/v1/images/search?categoryId=${cid}`, { headers: { Cookie: cookie } });
    const body = (await res.json()) as { items: unknown[] };
    expect(body.items).toHaveLength(1);
  });

  it('정렬 — 좋아요순', async () => {
    const cookieA = await anonymousSession('s-a');
    const img1 = await uploadImage(cookieA, { isShared: true });
    const img2 = await uploadImage(cookieA, { isShared: true, width: 700, height: 600 });
    const cookieB = await anonymousSession('s-b');
    await fetch(`/api/v1/images/${img2.id}/like`, { method: 'POST', headers: { Cookie: cookieB } });
    const res = await fetch('/api/v1/images/search?sort=likes');
    const body = (await res.json()) as { items: Array<{ id: string; likeCount: number }> };
    expect(body.items[0]!.id).toBe(img2.id);
    expect(body.items[1]!.id).toBe(img1.id);
  });

  it('커서 페이징', async () => {
    const cookie = await anonymousSession('paging');
    // 5개 업로드 (다른 dimensions로 SHA가 달라야 함)
    for (let i = 0; i < 5; i++) {
      await uploadImage(cookie, { isShared: true, width: 600 + i, height: 600 });
    }
    const r1 = await fetch('/api/v1/images/search?limit=2');
    const b1 = (await r1.json()) as { items: unknown[]; nextCursor: string | null };
    expect(b1.items).toHaveLength(2);
    expect(b1.nextCursor).not.toBeNull();
    const r2 = await fetch(`/api/v1/images/search?limit=2&cursor=${b1.nextCursor}`);
    const b2 = (await r2.json()) as { items: unknown[]; nextCursor: string | null };
    expect(b2.items).toHaveLength(2);
  });
});

describe('즐겨찾기', () => {
  it('토글 + /me/favorites 목록', async () => {
    const cookieA = await anonymousSession('fav-a');
    const img = await uploadImage(cookieA, { isShared: true });
    const cookieB = await anonymousSession('fav-b');
    const r1 = await fetch(`/api/v1/images/${img.id}/favorite`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as { favorited: boolean };
    expect(b1.favorited).toBe(true);
    const myFavs = await fetch('/api/v1/me/favorites', { headers: { Cookie: cookieB } });
    const fb = (await myFavs.json()) as { total: number };
    expect(fb.total).toBe(1);
    // 토글 해제
    const r2 = await fetch(`/api/v1/images/${img.id}/favorite`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    const b2 = (await r2.json()) as { favorited: boolean };
    expect(b2.favorited).toBe(false);
  });
});

describe('play_count 증가', () => {
  it('imageId 게임 제출 시 play_count + 1', async () => {
    const cookie = await anonymousSession('play-1');
    const img = await uploadImage(cookie, { isShared: true });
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
    const res = await fetch(`/api/v1/images/${img.id}`, { headers: { Cookie: cookie } });
    const body = (await res.json()) as { image: { playCount: number } };
    expect(body.image.playCount).toBe(2);
  });
});

describe('/admin/images 페이징', () => {
  it('cursor로 다음 페이지', async () => {
    const adminCookie = await adminSession('admin-paging');
    for (let i = 0; i < 5; i++) {
      await uploadImage(adminCookie, { isShared: true, width: 600 + i, height: 600 });
    }
    const r1 = await fetch('/api/v1/admin/images?limit=2', { headers: { Cookie: adminCookie } });
    const b1 = (await r1.json()) as { images: unknown[]; nextCursor: string | null };
    expect(b1.images).toHaveLength(2);
    expect(b1.nextCursor).not.toBeNull();
    const r2 = await fetch(`/api/v1/admin/images?limit=2&cursor=${b1.nextCursor}`, {
      headers: { Cookie: adminCookie },
    });
    const b2 = (await r2.json()) as { images: unknown[]; nextCursor: string | null };
    expect(b2.images.length).toBeGreaterThanOrEqual(2);
  });
});
