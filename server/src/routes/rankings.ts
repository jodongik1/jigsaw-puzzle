import { Hono } from 'hono';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { kstDate } from '../lib/kst.js';
import { PIECE_COUNT_PRESETS } from '../../../shared/api-types.js';
import type {
  ApiDailyRankingResponse,
  ApiMyRankResponse,
  ApiRankingEntry,
  Stars,
} from '../../../shared/api-types.js';
import { HttpError } from '../middleware/auth.js';

const router = new Hono();

const querySchema = z.object({
  pieceCount: z.coerce.number().int().refine((n) => (PIECE_COUNT_PRESETS as readonly number[]).includes(n)),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

router.get('/daily', async (c) => {
  const parsed = querySchema.safeParse({
    pieceCount: c.req.query('pieceCount'),
    date: c.req.query('date'),
    limit: c.req.query('limit'),
  });
  if (!parsed.success) {
    throw new HttpError(400, 'invalid query', parsed.error.flatten());
  }
  const { pieceCount, date: dateParam, limit = 50 } = parsed.data;
  const date = dateParam ?? kstDate();
  const me = c.get('user');

  // 사용자별 베스트(최고 score, 동률이면 최단 elapsedMs) 추출 후 정렬
  const rows = (await db.execute(sql`
    WITH best AS (
      SELECT
        g.user_id,
        g.score,
        g.elapsed_ms,
        g.stars,
        ROW_NUMBER() OVER (
          PARTITION BY g.user_id
          ORDER BY g.score DESC, g.elapsed_ms ASC, g.played_at ASC
        ) AS rn
      FROM games g
      WHERE g.ranking_date = ${date}
        AND g.piece_count = ${pieceCount}
    )
    SELECT b.user_id, b.score, b.elapsed_ms, b.stars,
           u.display_name
    FROM best b
    JOIN users u ON u.id = b.user_id
    WHERE b.rn = 1
    ORDER BY b.score DESC, b.elapsed_ms ASC
    LIMIT ${limit}
  `)).rows as Array<{
    user_id: string;
    score: number;
    elapsed_ms: number;
    stars: number;
    display_name: string;
  }>;

  const totalRow = (await db.execute(sql`
    SELECT COUNT(DISTINCT user_id)::int AS count
    FROM games
    WHERE ranking_date = ${date} AND piece_count = ${pieceCount}
  `)).rows[0] as { count: number } | undefined;
  const total = Number(totalRow?.count ?? 0);

  const entries: ApiRankingEntry[] = rows.map((r, i) => ({
    rank: i + 1,
    userId: r.user_id,
    displayName: r.display_name,
    isMe: !!me && me.id === r.user_id,
    stars: r.stars as Stars,
    score: Number(r.score),
    elapsedMs: Number(r.elapsed_ms),
  }));

  const response: ApiDailyRankingResponse = {
    date,
    pieceCount,
    total,
    entries,
  };
  return c.json(response);
});

router.get('/me', async (c) => {
  const parsed = querySchema.safeParse({
    pieceCount: c.req.query('pieceCount'),
    date: c.req.query('date'),
  });
  if (!parsed.success) {
    throw new HttpError(400, 'invalid query', parsed.error.flatten());
  }
  const { pieceCount, date: dateParam } = parsed.data;
  const date = dateParam ?? kstDate();
  const me = c.get('user');
  if (!me) {
    throw new HttpError(401, 'authentication required');
  }

  const myBestRow = (await db.execute(sql`
    SELECT score, elapsed_ms, stars
    FROM games
    WHERE user_id = ${me.id}
      AND ranking_date = ${date}
      AND piece_count = ${pieceCount}
    ORDER BY score DESC, elapsed_ms ASC, played_at ASC
    LIMIT 1
  `)).rows[0] as { score: number; elapsed_ms: number; stars: number } | undefined;

  const totalRow = (await db.execute(sql`
    SELECT COUNT(DISTINCT user_id)::int AS count
    FROM games
    WHERE ranking_date = ${date} AND piece_count = ${pieceCount}
  `)).rows[0] as { count: number } | undefined;
  const total = Number(totalRow?.count ?? 0);

  if (!myBestRow) {
    const response: ApiMyRankResponse = { date, pieceCount, total, myBest: null };
    return c.json(response);
  }

  const aheadRow = (await db.execute(sql`
    WITH best AS (
      SELECT user_id,
             MAX(score) AS best_score,
             MIN(elapsed_ms) FILTER (
               WHERE score = (SELECT MAX(score) FROM games g2 WHERE g2.user_id = g1.user_id AND g2.ranking_date = ${date} AND g2.piece_count = ${pieceCount})
             ) AS best_elapsed
      FROM games g1
      WHERE ranking_date = ${date} AND piece_count = ${pieceCount}
      GROUP BY user_id
    )
    SELECT COUNT(*)::int AS count FROM best
    WHERE best_score > ${myBestRow.score}
       OR (best_score = ${myBestRow.score} AND best_elapsed < ${myBestRow.elapsed_ms})
  `)).rows[0] as { count: number } | undefined;
  const ahead = Number(aheadRow?.count ?? 0);

  const response: ApiMyRankResponse = {
    date,
    pieceCount,
    total,
    myBest: {
      rank: ahead + 1,
      score: Number(myBestRow.score),
      elapsedMs: Number(myBestRow.elapsed_ms),
      stars: myBestRow.stars as Stars,
    },
  };
  return c.json(response);
});

export default router;
