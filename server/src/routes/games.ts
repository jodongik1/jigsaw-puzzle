import { Hono } from 'hono';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { requireUser, HttpError } from '../middleware/auth.js';
import { computeScore, computeStars, isPlausibleGame } from '../lib/score.js';
import { kstDate } from '../lib/kst.js';
import { PIECE_COUNT_PRESETS } from '../../../shared/api-types.js';
import type {
  ApiSubmitGameRequest,
  ApiSubmitGameResponse,
  Stars,
} from '../../../shared/api-types.js';

const router = new Hono();

const submitSchema = z.object({
  pieceCount: z.number().int().refine((n) => (PIECE_COUNT_PRESETS as readonly number[]).includes(n), {
    message: 'pieceCount must be one of 12/30/60/100',
  }),
  elapsedMs: z.number().int().positive().max(24 * 60 * 60 * 1000),
  imageId: z.string().uuid().nullable().optional(),
});

router.post('/', async (c) => {
  const user = requireUser(c);
  const body = (await c.req.json().catch(() => null)) as ApiSubmitGameRequest | null;
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, 'invalid request', parsed.error.flatten());
  }
  const { pieceCount, elapsedMs, imageId } = parsed.data;
  if (!isPlausibleGame(elapsedMs, pieceCount)) {
    throw new HttpError(400, 'implausible game submission');
  }
  // imageId가 있으면 해당 이미지가 존재하고 사용 가능한지 확인 (공유됐거나 본인 것)
  if (imageId) {
    const imgRows = await db
      .select()
      .from(schema.puzzleImages)
      .where(eq(schema.puzzleImages.id, imageId))
      .limit(1);
    const img = imgRows[0];
    if (!img || img.isDeleted) {
      throw new HttpError(400, 'invalid imageId');
    }
    if (!img.isShared && img.uploaderId !== user.id) {
      throw new HttpError(403, 'cannot use this image');
    }
  }
  const stars = computeStars(elapsedMs, pieceCount);
  const score = computeScore(stars, pieceCount);
  const rankingDate = kstDate();
  const now = new Date();
  const inserted = await db
    .insert(schema.games)
    .values({
      userId: user.id,
      imageId: imageId ?? null,
      pieceCount,
      elapsedMs,
      stars,
      score,
      rankingDate,
      playedAt: now,
    })
    .returning();
  const game = inserted[0]!;

  // play_count 증가 — 이미지가 있으면
  if (imageId) {
    await db
      .update(schema.puzzleImages)
      .set({ playCount: sql`${schema.puzzleImages.playCount} + 1` })
      .where(eq(schema.puzzleImages.id, imageId));
  }

  // 오늘 같은 피스수에서 내 베스트 + 순위 계산
  // 베스트: 같은 사용자의 오늘 게임 중 최대 score, 동률이면 최소 elapsedMs
  const myBestRow = await db
    .select({
      score: schema.games.score,
      elapsedMs: schema.games.elapsedMs,
    })
    .from(schema.games)
    .where(
      and(
        eq(schema.games.userId, user.id),
        eq(schema.games.rankingDate, rankingDate),
        eq(schema.games.pieceCount, pieceCount),
      ),
    )
    .orderBy(sql`${schema.games.score} desc, ${schema.games.elapsedMs} asc`)
    .limit(1);
  const myBest = myBestRow[0]!;

  // 내 베스트보다 점수가 높거나 (같은 점수이면 더 빠른) 사용자 수 + 1
  const aheadCountRows = await db.execute(sql<{ count: number }>`
    SELECT COUNT(*) FILTER (
      WHERE (best_score > ${myBest.score})
         OR (best_score = ${myBest.score} AND best_elapsed < ${myBest.elapsedMs})
    )::int AS count
    FROM (
      SELECT user_id, MAX(score) AS best_score,
             MIN(elapsed_ms) FILTER (WHERE score = (SELECT MAX(score) FROM games g2 WHERE g2.user_id = g1.user_id AND g2.ranking_date = ${rankingDate} AND g2.piece_count = ${pieceCount})) AS best_elapsed
      FROM games g1
      WHERE ranking_date = ${rankingDate} AND piece_count = ${pieceCount}
      GROUP BY user_id
    ) t
  `);
  const aheadCount = Number((aheadCountRows.rows?.[0] as { count?: number } | undefined)?.count ?? 0);

  // 전체 참가자 수
  const totalRows = await db.execute(sql<{ count: number }>`
    SELECT COUNT(DISTINCT user_id)::int AS count
    FROM games
    WHERE ranking_date = ${rankingDate} AND piece_count = ${pieceCount}
  `);
  const total = Number((totalRows.rows?.[0] as { count?: number } | undefined)?.count ?? 0);

  const response: ApiSubmitGameResponse = {
    game: {
      id: game.id,
      pieceCount: game.pieceCount,
      elapsedMs: game.elapsedMs,
      stars: game.stars as Stars,
      score: game.score,
      rankingDate: game.rankingDate,
      playedAt: game.playedAt.toISOString(),
      imageId: game.imageId,
    },
    todayRank: {
      rank: aheadCount + 1,
      total,
    },
  };

  // 같은 사용자가 같은 (rankingDate, pieceCount)에 여러 게임 기록 가능하지만,
  // 너무 많아지면 오래된 것은 정리할 수 있음 (지금은 그대로 둠)
  // 단, 사용자당 1일 1피스수별 최대 50개 — 그 이상은 가장 오래된 것 삭제
  const cleanupThreshold = 50;
  await db.execute(sql`
    DELETE FROM games
    WHERE id IN (
      SELECT id FROM games
      WHERE user_id = ${user.id}
        AND ranking_date = ${rankingDate}
        AND piece_count = ${pieceCount}
      ORDER BY played_at DESC
      OFFSET ${cleanupThreshold}
    )
  `);

  return c.json(response);
});

export default router;
