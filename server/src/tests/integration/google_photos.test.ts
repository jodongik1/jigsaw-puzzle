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

const PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

/**
 * 글로벌 fetch를 mock해서 Google API 호출을 가로챔.
 */
function mockGoogleApi(opts: {
  tokenValid?: boolean;
  tokenScopes?: string;
  downloads: Record<string, Buffer>; // baseUrl prefix → png bytes
}) {
  const originalFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = url.toString();
    if (u.includes('oauth2/v1/tokeninfo')) {
      if (opts.tokenValid === false) {
        return new Response('invalid', { status: 400 });
      }
      const scope = opts.tokenScopes ?? PICKER_SCOPE;
      return new Response(JSON.stringify({ scope, expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    // Picker API의 baseUrl 다운로드 — Authorization 헤더 필수
    for (const [prefix, bytes] of Object.entries(opts.downloads)) {
      if (u.startsWith(prefix) || u.startsWith(`${prefix}=`)) {
        const authHeader = (init?.headers as Record<string, string> | undefined)?.['Authorization'];
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          return new Response('missing auth', { status: 401 });
        }
        return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
      }
    }
    return originalFetch(url, init);
  });
}

describe('Google Photos Picker import', () => {
  it('정상 import → puzzle_images 생성', async () => {
    const cookie = await anonymousSession('gp-1');
    const png = makeTestPng(600, 600);
    const baseUrl = 'https://lh3.googleusercontent.com/picker-1';
    mockGoogleApi({ downloads: { [baseUrl]: png } });

    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'picker-access-token-fake',
        items: [
          {
            baseUrl,
            mimeType: 'image/png',
            filename: 'photo1.png',
            width: 600,
            height: 600,
          },
        ],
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
    mockGoogleApi({ tokenValid: false, downloads: {} });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'expired-token-here',
        items: [
          {
            baseUrl: 'https://lh3.googleusercontent.com/x',
            mimeType: 'image/png',
          },
        ],
      }),
    });
    expect(res.status).toBe(401);
  });

  it('Picker 스코프 없는 토큰 → 403', async () => {
    const cookie = await anonymousSession('gp-3');
    mockGoogleApi({
      tokenScopes: 'openid email profile',
      downloads: {},
    });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'wrong-scope-token',
        items: [
          { baseUrl: 'https://lh3.googleusercontent.com/x', mimeType: 'image/png' },
        ],
      }),
    });
    expect(res.status).toBe(403);
  });

  it('Google CDN이 아닌 baseUrl → failed', async () => {
    const cookie = await anonymousSession('gp-4');
    mockGoogleApi({ downloads: {} });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'picker-token-fake-test',
        items: [
          { baseUrl: 'https://evil.example.com/photo', mimeType: 'image/png' },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { imported: unknown[]; failed: Array<{ error: string }> };
    expect(body.imported).toHaveLength(0);
    expect(body.failed).toHaveLength(1);
    expect(body.failed[0]!.error).toContain('Google Photos CDN');
  });

  it('지원 안 하는 mimeType → failed', async () => {
    const cookie = await anonymousSession('gp-5');
    mockGoogleApi({ downloads: {} });
    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'picker-token-fake-test',
        items: [
          { baseUrl: 'https://lh3.googleusercontent.com/x', mimeType: 'image/gif' },
        ],
      }),
    });
    const body = (await res.json()) as { failed: Array<{ error: string }> };
    expect(body.failed).toHaveLength(1);
    expect(body.failed[0]!.error).toContain('지원하지 않는');
  });

  it('여러 개 중 일부 실패 — 부분 성공', async () => {
    const cookie = await anonymousSession('gp-6');
    const png = makeTestPng(600, 600);
    const goodUrl = 'https://lh3.googleusercontent.com/good';
    mockGoogleApi({ downloads: { [goodUrl]: png } });

    const res = await fetchApp('/api/v1/images/import-google-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        accessToken: 'picker-token-fake-test',
        items: [
          { baseUrl: goodUrl, mimeType: 'image/png', width: 600, height: 600 },
          { baseUrl: 'https://lh3.googleusercontent.com/bad', mimeType: 'image/gif' },
        ],
      }),
    });
    const body = (await res.json()) as { imported: unknown[]; failed: unknown[] };
    expect(body.imported).toHaveLength(1);
    expect(body.failed).toHaveLength(1);
  });
});
