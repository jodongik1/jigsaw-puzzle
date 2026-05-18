import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTestDb, type TestDbHandle } from '../helpers/test-db.js';
import { makeTestPng } from '../helpers/png.js';

let testDb: TestDbHandle;
let app: Hono;

const TEST_UPLOAD_DIR = resolve(process.cwd(), 'test-uploads-phase4');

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

async function anonymousSession(deviceId: string): Promise<{ cookie: string; userId: string }> {
  const res = await fetchApp('/api/v1/auth/anonymous', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  const cookie = extractCookie(res)!;
  const body = (await res.json()) as { user: { id: string } };
  return { cookie, userId: body.user.id };
}

async function uploadImage(cookie: string, shared = true): Promise<{ id: string }> {
  const png = makeTestPng(600, 600);
  const form = new FormData();
  form.set('file', new Blob([png], { type: 'image/png' }), 'test.png');
  if (shared) form.set('isShared', 'true');
  const res = await fetchApp('/api/v1/images', {
    method: 'POST',
    body: form,
    headers: { Cookie: cookie },
  });
  if (res.status !== 200) throw new Error(`upload failed: ${res.status}`);
  const body = (await res.json()) as { image: { id: string } };
  return body.image;
}

describe('Phase 4 — 사용자 발견', () => {
  it('랭킹 탭 — 게임 기록 있는 사용자 우선', async () => {
    const a = await anonymousSession('a');
    const b = await anonymousSession('b');
    const c = await anonymousSession('c');
    // a가 게임 제출
    const img = await uploadImage(a.cookie);
    await fetchApp('/api/v1/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: a.cookie },
      body: JSON.stringify({ pieceCount: 60, elapsedMs: 200_000, imageId: img.id }),
    });
    const res = await fetchApp('/api/v1/users/discover?tab=ranking', {
      headers: { Cookie: b.cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { users: Array<{ id: string; topScoreToday?: number }> };
    // a, c가 있어야 함 (b는 자기 자신이라 제외)
    expect(body.users.length).toBeGreaterThanOrEqual(2);
    const first = body.users[0]!;
    // 가장 첫 결과가 a (점수 있음)
    expect(first.id).toBe(a.userId);
    expect(first.topScoreToday).toBeGreaterThan(0);
    void c;
  });

  it('최근 탭 — 30분 내 활동만', async () => {
    const me = await anonymousSession('me-recent');
    const other = await anonymousSession('other-recent');
    const res = await fetchApp('/api/v1/users/discover?tab=recent', {
      headers: { Cookie: me.cookie },
    });
    const body = (await res.json()) as { users: Array<{ id: string }> };
    expect(body.users.some((u) => u.id === other.userId)).toBe(true);
    expect(body.users.some((u) => u.id === me.userId)).toBe(false);
  });

  it('근처 탭 — 본인 위치 없으면 빈 결과', async () => {
    const me = await anonymousSession('me-nearby');
    const res = await fetchApp('/api/v1/users/discover?tab=nearby', {
      headers: { Cookie: me.cookie },
    });
    const body = (await res.json()) as { users: unknown[] };
    expect(body.users).toEqual([]);
  });

  it('근처 탭 — 본인 + 상대 위치 있을 때 거리순', async () => {
    const me = await anonymousSession('me-near2');
    const near = await anonymousSession('near');
    const far = await anonymousSession('far');
    // 본인 서울
    await fetchApp('/api/v1/me/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: me.cookie },
      body: JSON.stringify({ lat: 37.5, lng: 127.0, visible: true }),
    });
    // 가까운 사람 — 같은 좌표
    await fetchApp('/api/v1/me/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: near.cookie },
      body: JSON.stringify({ lat: 37.5, lng: 127.0, visible: true }),
    });
    // 먼 사람 — 부산
    await fetchApp('/api/v1/me/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: far.cookie },
      body: JSON.stringify({ lat: 35.18, lng: 129.08, visible: true }),
    });
    const res = await fetchApp('/api/v1/users/discover?tab=nearby', {
      headers: { Cookie: me.cookie },
    });
    const body = (await res.json()) as { users: Array<{ id: string; distanceKm?: number }> };
    expect(body.users[0]!.id).toBe(near.userId);
    expect(body.users[0]!.distanceKm).toBeLessThan(1);
    expect(body.users[1]!.id).toBe(far.userId);
    expect(body.users[1]!.distanceKm).toBeGreaterThan(300);
  });
});

describe('Phase 4 — 위치 갱신', () => {
  it('정상 위치 갱신 → 200', async () => {
    const me = await anonymousSession('loc1');
    const res = await fetchApp('/api/v1/me/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: me.cookie },
      body: JSON.stringify({ lat: 37.5665, lng: 126.978, visible: true }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lat: number; lng: number };
    // 정밀도 낮춤 적용 확인
    expect(body.lat).toBeCloseTo(37.57, 1);
    expect(body.lng).toBeCloseTo(126.98, 1);
  });

  it('잘못된 좌표 → 400', async () => {
    const me = await anonymousSession('loc2');
    const res = await fetchApp('/api/v1/me/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: me.cookie },
      body: JSON.stringify({ lat: 200, lng: 0, visible: true }),
    });
    expect(res.status).toBe(400);
  });
});

describe('Phase 4 — 매치 이력', () => {
  it('빈 이력 → 빈 배열', async () => {
    const me = await anonymousSession('hist1');
    const res = await fetchApp('/api/v1/me/matches', { headers: { Cookie: me.cookie } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { matches: unknown[]; nextCursor: string | null };
    expect(body.matches).toEqual([]);
    expect(body.nextCursor).toBeNull();
  });

  it('매치 생성 후 /me/matches에 포함', async () => {
    const a = await anonymousSession('hist-a');
    const b = await anonymousSession('hist-b');
    const img = await uploadImage(a.cookie);
    // 직접 DB에 매치 1개 삽입 (createInvite은 WS handler에서만 호출되므로 raw insert)
    await testDb.client.query(`
      INSERT INTO matches (requester_id, opponent_id, image_id, piece_count, seed, status)
      VALUES ('${a.userId}', '${b.userId}', '${img.id}', 60, 12345, 'pending')
    `);
    const res = await fetchApp('/api/v1/me/matches', { headers: { Cookie: a.cookie } });
    const body = (await res.json()) as { matches: Array<{ requester: { id: string }; status: string }> };
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0]!.requester.id).toBe(a.userId);
    expect(body.matches[0]!.status).toBe('pending');
    // b 입장에서도 보임
    const res2 = await fetchApp('/api/v1/me/matches', { headers: { Cookie: b.cookie } });
    const body2 = (await res2.json()) as { matches: unknown[] };
    expect(body2.matches).toHaveLength(1);
  });
});

describe('Phase 4 — 매치 서비스 (단위)', () => {
  it('match-service: createInvite + acceptInvite 흐름', async () => {
    const a = await anonymousSession('svc-a');
    const b = await anonymousSession('svc-b');
    const img = await uploadImage(a.cookie);
    const { createInvite, acceptInvite, findMatch } = await import('../../lib/match-service.js');
    const m = await createInvite({
      requesterId: a.userId,
      opponentId: b.userId,
      imageId: img.id,
      pieceCount: 60,
    });
    expect(m.status).toBe('pending');
    expect(m.seed).toBeGreaterThan(0);
    const accepted = await acceptInvite(m.id, b.userId);
    expect(accepted.status).toBe('active');
    expect(accepted.startedAt).not.toBeNull();
    const reloaded = await findMatch(m.id);
    expect(reloaded!.status).toBe('active');
  });

  it('match-service: 자기 자신 초대 거부', async () => {
    const a = await anonymousSession('svc-self');
    const img = await uploadImage(a.cookie);
    const { createInvite, MatchError } = await import('../../lib/match-service.js');
    await expect(
      createInvite({
        requesterId: a.userId,
        opponentId: a.userId,
        imageId: img.id,
        pieceCount: 60,
      }),
    ).rejects.toBeInstanceOf(MatchError);
  });

  it('match-service: 비공유 이미지 거부', async () => {
    const a = await anonymousSession('svc-priv-a');
    const b = await anonymousSession('svc-priv-b');
    const img = await uploadImage(b.cookie, false); // b의 비공개 이미지
    const { createInvite, MatchError } = await import('../../lib/match-service.js');
    await expect(
      createInvite({
        requesterId: a.userId,
        opponentId: b.userId,
        imageId: img.id,
        pieceCount: 60,
      }),
    ).rejects.toBeInstanceOf(MatchError);
  });

  it('match-service: recordCompletion 양쪽 완료 시 finalize', async () => {
    const a = await anonymousSession('svc-end-a');
    const b = await anonymousSession('svc-end-b');
    const img = await uploadImage(a.cookie);
    const { createInvite, acceptInvite, recordCompletion } = await import(
      '../../lib/match-service.js'
    );
    const m = await createInvite({
      requesterId: a.userId,
      opponentId: b.userId,
      imageId: img.id,
      pieceCount: 60,
    });
    await acceptInvite(m.id, b.userId);
    // a가 먼저 완료
    const r1 = await recordCompletion({
      matchId: m.id,
      userId: a.userId,
      elapsedMs: 200_000,
      penaltyMs: 0,
    });
    expect(r1.ended).toBe(false);
    expect(r1.row.status).toBe('active');
    // b가 늦게 완료
    const r2 = await recordCompletion({
      matchId: m.id,
      userId: b.userId,
      elapsedMs: 250_000,
      penaltyMs: 0,
    });
    expect(r2.ended).toBe(true);
    expect(r2.row.status).toBe('completed');
    expect(r2.row.winnerUserId).toBe(a.userId);
  });

  it('match-service: abandon으로 상대 자동 승리', async () => {
    const a = await anonymousSession('svc-ab-a');
    const b = await anonymousSession('svc-ab-b');
    const img = await uploadImage(a.cookie);
    const { createInvite, acceptInvite, recordCompletion, abandonMatch } = await import(
      '../../lib/match-service.js'
    );
    const m = await createInvite({
      requesterId: a.userId,
      opponentId: b.userId,
      imageId: img.id,
      pieceCount: 60,
    });
    await acceptInvite(m.id, b.userId);
    // a가 완료
    await recordCompletion({
      matchId: m.id,
      userId: a.userId,
      elapsedMs: 200_000,
      penaltyMs: 0,
    });
    // b가 포기 → a가 승자, status=completed
    const ended = await abandonMatch(m.id, b.userId);
    expect(ended.status).toBe('completed');
    expect(ended.winnerUserId).toBe(a.userId);
  });
});
