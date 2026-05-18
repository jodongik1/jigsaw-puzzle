/**
 * 사용자 발견 + 매치 이력 + 위치 갱신.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { HttpError, requireUser } from '../middleware/auth.js';
import { distanceKm } from '../lib/match-logic.js';
import { isOnline, onlineUserIds } from '../lib/presence.js';
import { kstDate } from '../lib/kst.js';
import type {
  ApiDiscoveredUser,
  ApiDiscoverResponse,
  ApiLocationRequest,
  ApiMyMatchesResponse,
  ApiMatchSummary,
  MatchStatus,
} from '../../../shared/api-types.js';

const router = new Hono();

const discoverQuerySchema = z.object({
  tab: z.enum(['ranking', 'recent', 'nearby']).default('ranking'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.get('/discover', async (c) => {
  const me = requireUser(c);
  const parsed = discoverQuerySchema.safeParse({
    tab: c.req.query('tab'),
    limit: c.req.query('limit'),
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { tab, limit } = parsed.data;
  const onlineSet = onlineUserIds();

  let users: ApiDiscoveredUser[] = [];

  if (tab === 'ranking') {
    const today = kstDate();
    const result = await db.execute(sql`
      SELECT u.id::text AS id,
             u.display_name AS display_name,
             u.avatar_url AS avatar_url,
             u.is_anonymous AS is_anonymous,
             u.last_seen_at::text AS last_seen_at,
             COALESCE(MAX(g.score), 0)::int AS top_score
      FROM users u
      LEFT JOIN games g ON g.user_id = u.id AND g.ranking_date = ${today}
      WHERE u.id != ${me.id}
      GROUP BY u.id
      ORDER BY top_score DESC, u.last_seen_at DESC
      LIMIT ${limit}
    `);
    const rows = result.rows as Array<{
      id: string;
      display_name: string;
      avatar_url: string | null;
      is_anonymous: boolean;
      last_seen_at: string;
      top_score: number;
    }>;
    users = rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      isAnonymous: r.is_anonymous,
      isOnline: onlineSet.has(r.id),
      lastSeenAt: r.last_seen_at,
      topScoreToday: Number(r.top_score) > 0 ? Number(r.top_score) : undefined,
    }));
  } else if (tab === 'recent') {
    const cutoff = new Date(Date.now() - 30 * 60 * 1000);
    const rows = await db
      .select()
      .from(schema.users)
      .where(and(ne(schema.users.id, me.id), gt(schema.users.lastSeenAt, cutoff)))
      .orderBy(desc(schema.users.lastSeenAt))
      .limit(limit);
    users = rows.map((u) => ({
      id: u.id,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      isAnonymous: u.isAnonymous,
      isOnline: onlineSet.has(u.id),
      lastSeenAt: u.lastSeenAt.toISOString(),
    }));
  } else {
    // nearby
    if (me.lastLat == null || me.lastLng == null) {
      // 본인 위치 없으면 빈 결과
      const response: ApiDiscoverResponse = { users: [] };
      return c.json(response);
    }
    const rows = await db
      .select()
      .from(schema.users)
      .where(
        and(
          ne(schema.users.id, me.id),
          eq(schema.users.locationVisible, true),
        ),
      )
      .limit(500); // 후처리 정렬 — 본인 위치 없는 user는 제외
    const withDistance: Array<ApiDiscoveredUser & { _km: number }> = [];
    for (const u of rows) {
      if (u.lastLat == null || u.lastLng == null) continue;
      const km = distanceKm(me.lastLat, me.lastLng, u.lastLat, u.lastLng);
      withDistance.push({
        id: u.id,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        isAnonymous: u.isAnonymous,
        isOnline: onlineSet.has(u.id),
        lastSeenAt: u.lastSeenAt.toISOString(),
        distanceKm: km,
        _km: km,
      });
    }
    withDistance.sort((a, b) => a._km - b._km);
    users = withDistance.slice(0, limit).map((u) => {
      const { _km, ...rest } = u;
      void _km;
      return rest;
    });
  }

  const response: ApiDiscoverResponse = { users };
  return c.json(response);
});

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  visible: z.boolean(),
});

router.patch('/location', async (c) => {
  const me = requireUser(c);
  const body = (await c.req.json().catch(() => null)) as ApiLocationRequest | null;
  const parsed = locationSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'invalid body', parsed.error.flatten());
  // 정밀도 낮춤 (소수점 2자리 ≈ 1.1km 단위)
  const lat = Math.round(parsed.data.lat * 100) / 100;
  const lng = Math.round(parsed.data.lng * 100) / 100;
  await db
    .update(schema.users)
    .set({
      lastLat: lat,
      lastLng: lng,
      locationVisible: parsed.data.visible,
      locationUpdatedAt: new Date(),
    })
    .where(eq(schema.users.id, me.id));
  return c.json({ ok: true, lat, lng, visible: parsed.data.visible });
});

const matchesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

router.get('/matches', async (c) => {
  const me = requireUser(c);
  const parsed = matchesQuerySchema.safeParse({
    limit: c.req.query('limit'),
    cursor: c.req.query('cursor'),
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { limit, cursor } = parsed.data;
  const conds: ReturnType<typeof sql>[] = [
    sql`(m.requester_id = ${me.id} OR m.opponent_id = ${me.id})`,
  ];
  if (cursor) {
    try {
      const decoded = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
      if (decoded.length >= 2) {
        const [createdAt, id] = decoded;
        conds.push(sql`(m.created_at, m.id) < (${createdAt}::timestamptz, ${id}::uuid)`);
      }
    } catch {
      // ignore bad cursor
    }
  }
  const result = await db.execute(sql`
    SELECT m.*,
           ru.display_name AS requester_name,
           ou.display_name AS opponent_name,
           pi.original_name AS image_name
    FROM matches m
    JOIN users ru ON ru.id = m.requester_id
    JOIN users ou ON ou.id = m.opponent_id
    LEFT JOIN puzzle_images pi ON pi.id = m.image_id
    WHERE ${sql.join(conds, sql` AND `)}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT ${limit + 1}
  `);
  type Raw = {
    id: string;
    requester_id: string;
    opponent_id: string;
    image_id: string;
    piece_count: number;
    status: MatchStatus;
    created_at: string | Date;
    started_at: string | Date | null;
    ended_at: string | Date | null;
    winner_user_id: string | null;
    requester_elapsed_ms: number | null;
    opponent_elapsed_ms: number | null;
    requester_score: number | null;
    opponent_score: number | null;
    requester_name: string;
    opponent_name: string;
    image_name: string | null;
  };
  const raw = result.rows as unknown as Raw[];
  const hasMore = raw.length > limit;
  const items = hasMore ? raw.slice(0, limit) : raw;

  const matches: ApiMatchSummary[] = items.map((r) => ({
    id: r.id,
    requester: { id: r.requester_id, displayName: r.requester_name },
    opponent: { id: r.opponent_id, displayName: r.opponent_name },
    image: r.image_id
      ? {
          id: r.image_id,
          url: `/api/v1/images/${r.image_id}/file`,
          originalName: r.image_name,
        }
      : null,
    pieceCount: r.piece_count,
    status: r.status,
    winnerUserId: r.winner_user_id,
    requesterElapsedMs: r.requester_elapsed_ms,
    opponentElapsedMs: r.opponent_elapsed_ms,
    requesterScore: r.requester_score,
    opponentScore: r.opponent_score,
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : new Date(r.created_at).toISOString(),
    startedAt:
      r.started_at instanceof Date
        ? r.started_at.toISOString()
        : r.started_at
          ? new Date(r.started_at).toISOString()
          : null,
    endedAt:
      r.ended_at instanceof Date
        ? r.ended_at.toISOString()
        : r.ended_at
          ? new Date(r.ended_at).toISOString()
          : null,
  }));

  let nextCursor: string | null = null;
  if (hasMore && items.length > 0) {
    const last = items[items.length - 1]!;
    const createdAtIso =
      last.created_at instanceof Date ? last.created_at.toISOString() : last.created_at;
    nextCursor = Buffer.from(`${createdAtIso}|${last.id}`).toString('base64url');
  }
  const response: ApiMyMatchesResponse = { matches, nextCursor };
  return c.json(response);
});

void isOnline;

export default router;
