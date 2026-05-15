import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTestDb, type TestDbHandle } from '../helpers/test-db.js';
import { makeTestPng } from '../helpers/png.js';

let testDb: TestDbHandle;
let app: Hono;

const TEST_UPLOAD_DIR = resolve(process.cwd(), 'test-uploads-google-photos');

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://unused';
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
  process.env.WEB_BASE_URL = 'http://localhost:5173';
  process.env.SESSION_COOKIE_NAME = 'puzzle_session';
  process.env.SESSION_DAYS = '30';
  process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;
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

afterEach(() => {
  vi.restoreAllMocks();
});

async function fetchApp(path: string, init: RequestInit = {}): Promise<Response> {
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
  const res = await fetchApp('/api/v1/auth/anonymous', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  return extractCookie(res)!;
}

/**
 * 글로벌 fetch를 mock해서 Google API 호출을 가로챔.
 */
function mockGoogleApi(opts: {
  tokenValid?: boolean;
  tokenScopes?: string;
  photos: Record<string, { mimeType: string; baseUrl: string; filename?: string }>;
  downloads: Record<string, Buffer>; // baseUrl prefix → png bytes
}) {
  const originalFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = url.toString();
    if (u.includes('oauth2/v1/tokeninfo')) {
      if (opts.tokenValid === false) {
        return new Response('invalid', { status: 400 });
      }
      const scope = opts.tokenScopes ?? 'https://www.googleapis.com/auth/photoslibrary.readonly';
      return new Response(JSON.stringify({ scope, expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.startsWith('https://photoslibrary.googleapis.com/v1/mediaItems/')) {
      const id = u.split('/').pop()!;
      const photo = opts.photos[id];
      if (!photo) return new Response('not found', { status: 404 });
      return new Response(
        JSON.stringify({
          id,
          baseUrl: photo.baseUrl,
          filename: photo.filename ?? `photo-${id}.png`,
          mimeType: photo.mimeType,
          mediaMetadata: { width: '600', height: '600' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    // baseUrl 다운로드 — baseUrl=d 또는 =w...-h... 형태
    for (const [prefix, bytes] of Object.entries(opts.downloads)) {
      if (u.startsWith(prefix)) {
        return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
      }
    }
    // fall through: 원본 fetch (테스트 외 호출)
    return originalFetch(url, init);
  });
}

describe('Google Photos import', () => {
  it('정상 import → puzzle_images 생성', async () => {
    const cookie = await anonymousSession('gp-1');
    const png = makeTestPng(600, 600);
    mockGoogleApi({
      photos: {
        'media-1': { mimeType: 'image/png', baseUrl: 'https://lh3.googleusercontent.com/foo', filename: 'photo1.png' },
      },
      downloads: { 'https://lh3.googleusercontent.com/foo': png },
    });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'fake-token-1',
        items: [{ mediaItemId: 'media-1' }],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      imported: Array<{ id: string; originalName: string | null }>;
      failed: unknown[];
    };
    expect(body.imported).toHaveLength(1);
    expect(body.failed).toHaveLength(0);
    expect(body.imported[0]!.originalName).toBe('photo1.png');
  });

  it('만료/잘못된 토큰 → 401', async () => {
    const cookie = await anonymousSession('gp-2');
    mockGoogleApi({ tokenValid: false, photos: {}, downloads: {} });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ accessToken: 'expired-token-here', items: [{ mediaItemId: 'x' }] }),
    });
    expect(res.status).toBe(401);
  });

  it('스코프 부족 → 403', async () => {
    const cookie = await anonymousSession('gp-3');
    mockGoogleApi({
      tokenScopes: 'openid email',
      photos: {},
      downloads: {},
    });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ accessToken: 'wrong-scope-token', items: [{ mediaItemId: 'x' }] }),
    });
    expect(res.status).toBe(403);
  });

  it('이미지가 아닌 mediaItem → failed에 기록', async () => {
    const cookie = await anonymousSession('gp-4');
    mockGoogleApi({
      photos: {
        'vid-1': { mimeType: 'video/mp4', baseUrl: 'https://lh3.googleusercontent.com/vid' },
      },
      downloads: {},
    });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ accessToken: 'tok-fake-test-token', items: [{ mediaItemId: 'vid-1' }] }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { imported: unknown[]; failed: Array<{ error: string }> };
    expect(body.imported).toHaveLength(0);
    expect(body.failed).toHaveLength(1);
    expect(body.failed[0]!.error).toContain('이미지가 아닙니다');
  });

  it('여러 개 중 일부 실패 — 부분 성공', async () => {
    const cookie = await anonymousSession('gp-5');
    const png = makeTestPng(600, 600);
    mockGoogleApi({
      photos: {
        'ok-1': { mimeType: 'image/png', baseUrl: 'https://lh3/ok1' },
        'bad-1': { mimeType: 'image/gif', baseUrl: 'https://lh3/bad1' },
      },
      downloads: { 'https://lh3/ok1': png },
    });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'tok-fake-test-token',
        items: [{ mediaItemId: 'ok-1' }, { mediaItemId: 'bad-1' }],
      }),
    });
    const body = (await res.json()) as { imported: unknown[]; failed: unknown[] };
    expect(body.imported).toHaveLength(1);
    expect(body.failed).toHaveLength(1);
  });
});
