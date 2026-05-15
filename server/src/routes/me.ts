import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { requireUser } from '../middleware/auth.js';
import { db, schema } from '../db/client.js';
import type {
  ApiImageListResponse,
  ApiMeResponse,
  ApiMyRecordsResponse,
  ApiMyRecordEntry,
  ApiPuzzleImage,
  Stars,
} from '../../../shared/api-types.js';
import { HttpError } from '../middleware/auth.js';
import type { ImageCategoryRow, PuzzleImageRow } from '../db/schema.js';

const router = new Hono();

router.get('/', (c) => {
  const user = requireUser(c);
  const response: ApiMeResponse = {
    user: {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      isAnonymous: user.isAnonymous,
      isAdmin: user.isAdmin,
    },
  };
  return c.json(response);
});

const gamesQuerySchema = z.object({
  imageId: z.string().uuid().optional(),
  pieceCount: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

router.get('/games', async (c) => {
  const user = requireUser(c);
  const parsed = gamesQuerySchema.safeParse({
    imageId: c.req.query('imageId') ?? undefined,
    pieceCount: c.req.query('pieceCount') ?? undefined,
    limit: c.req.query('limit') ?? undefined,
  });
  if (!parsed.success) {
    return c.json({ error: 'invalid query' }, 400);
  }
  const { imageId, pieceCount, limit } = parsed.data;
  const conditions = [eq(schema.games.userId, user.id)];
  if (imageId) conditions.push(eq(schema.games.imageId, imageId));
  if (pieceCount) conditions.push(eq(schema.games.pieceCount, pieceCount));
  const rows = await db
    .select()
    .from(schema.games)
    .where(and(...conditions))
    .orderBy(desc(schema.games.playedAt))
    .limit(limit);
  return c.json({
    games: rows.map((g) => ({
      id: g.id,
      pieceCount: g.pieceCount,
      elapsedMs: g.elapsedMs,
      stars: g.stars,
      score: g.score,
      rankingDate: g.rankingDate,
      playedAt: g.playedAt.toISOString(),
      imageId: g.imageId,
    })),
  });
});

interface BestRow {
  image_id: string | null;
  piece_count: number;
  best_score: number;
  best_elapsed_ms: number;
  best_stars: number;
  played_at: string;
  total_plays: number;
}

router.get('/games/best', async (c) => {
  const user = requireUser(c);
  const result = await db.execute(sql`
    WITH ranked AS (
      SELECT
        image_id,
        piece_count,
        score,
        elapsed_ms,
        stars,
        played_at,
        COUNT(*) OVER (PARTITION BY image_id, piece_count) AS total_plays,
        ROW_NUMBER() OVER (
          PARTITION BY image_id, piece_count
          ORDER BY score DESC, elapsed_ms ASC, played_at ASC
        ) AS rn
      FROM games
      WHERE user_id = ${user.id}
    )
    SELECT
      image_id::text AS image_id,
      piece_count,
      score AS best_score,
      elapsed_ms AS best_elapsed_ms,
      stars AS best_stars,
      played_at::text AS played_at,
      total_plays::int AS total_plays
    FROM ranked
    WHERE rn = 1
    ORDER BY played_at DESC
  `);
  const rows = result.rows as unknown as BestRow[];
  const imageIds = Array.from(
    new Set(rows.map((r) => r.image_id).filter((x): x is string => !!x)),
  );
  let imageMap: Map<string, ApiPuzzleImage> = new Map();
  if (imageIds.length > 0) {
    const imgs = await db
      .select()
      .from(schema.puzzleImages)
      .where(inArray(schema.puzzleImages.id, imageIds));
    const uploaderIds = Array.from(new Set(imgs.map((i) => i.uploaderId)));
    const uploaders = await db
      .select({ id: schema.users.id, name: schema.users.displayName })
      .from(schema.users)
      .where(inArray(schema.users.id, uploaderIds));
    const uMap = new Map(uploaders.map((u) => [u.id, u.name]));
    const idList = sql.join(
      imageIds.map((id) => sql`${id}`),
      sql.raw(', '),
    );
    const likeCountsRows = (
      await db.execute(sql`
        SELECT image_id::text AS image_id, COUNT(*)::int AS count
        FROM image_likes
        WHERE image_id IN (${idList})
        GROUP BY image_id
      `)
    ).rows as Array<{ image_id: string; count: number }>;
    const countMap = new Map(likeCountsRows.map((r) => [r.image_id, Number(r.count)]));
    const myLikes = (
      await db.execute(sql`
        SELECT image_id::text AS image_id
        FROM image_likes
        WHERE user_id = ${user.id} AND image_id IN (${idList})
      `)
    ).rows as Array<{ image_id: string }>;
    const likedSet = new Set(myLikes.map((r) => r.image_id));
    imageMap = new Map(
      imgs.map((row) => [
        row.id,
        {
          id: row.id,
          uploaderId: row.uploaderId,
          uploaderName: uMap.get(row.uploaderId) ?? '???',
          originalName: row.originalName,
          contentType: row.contentType,
          width: row.width,
          height: row.height,
          byteSize: row.byteSize,
          isShared: row.isShared,
          isMine: row.uploaderId === user.id,
          likeCount: countMap.get(row.id) ?? 0,
          isLikedByMe: likedSet.has(row.id),
          isFavoritedByMe: false,
          category: null,
          hashtags: row.hashtags ?? [],
          isOfficial: row.isOfficial,
          playCount: row.playCount,
          createdAt: row.createdAt.toISOString(),
          url: `/api/v1/images/${row.id}/file`,
        },
      ]),
    );
  }
  const entries: ApiMyRecordEntry[] = rows.map((r) => ({
    image: r.image_id ? imageMap.get(r.image_id) ?? null : null,
    pieceCount: Number(r.piece_count),
    bestScore: Number(r.best_score),
    bestElapsedMs: Number(r.best_elapsed_ms),
    bestStars: Number(r.best_stars) as Stars,
    playedAt: r.played_at,
    totalPlays: Number(r.total_plays),
  }));
  const response: ApiMyRecordsResponse = { entries };
  return c.json(response);
});

const favoritesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.get('/favorites', async (c) => {
  const user = requireUser(c);
  const parsed = favoritesQuerySchema.safeParse({ limit: c.req.query('limit') });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const favRows = await db
    .select({
      imageId: schema.imageFavorites.imageId,
      createdAt: schema.imageFavorites.createdAt,
    })
    .from(schema.imageFavorites)
    .where(eq(schema.imageFavorites.userId, user.id))
    .orderBy(desc(schema.imageFavorites.createdAt))
    .limit(parsed.data.limit);
  const imageIds = favRows.map((r) => r.imageId);
  if (imageIds.length === 0) {
    const empty: ApiImageListResponse = { total: 0, images: [] };
    return c.json(empty);
  }
  const imgs = await db
    .select()
    .from(schema.puzzleImages)
    .where(
      and(
        inArray(schema.puzzleImages.id, imageIds),
        eq(schema.puzzleImages.isDeleted, false),
      ),
    );
  // 즐겨찾기 추가 순서 유지
  const imgMap = new Map(imgs.map((i) => [i.id, i]));
  const ordered: PuzzleImageRow[] = imageIds
    .map((id) => imgMap.get(id))
    .filter((x): x is PuzzleImageRow => !!x);

  // 우리는 이미지 컨텍스트가 필요하지만 me.ts에서 다시 만들기엔 무거움.
  // 단순화: routes/images.ts의 loadContexts를 재사용하기 어려우니
  // 인라인으로 핵심만.
  const uploaderIds = Array.from(new Set(ordered.map((i) => i.uploaderId)));
  const categoryIds = Array.from(new Set(ordered.map((i) => i.categoryId).filter((x): x is string => !!x)));
  const uploaders = await db
    .select({ id: schema.users.id, name: schema.users.displayName })
    .from(schema.users)
    .where(inArray(schema.users.id, uploaderIds));
  const uMap = new Map(uploaders.map((u) => [u.id, u.name]));
  let cats: ImageCategoryRow[] = [];
  if (categoryIds.length > 0) {
    cats = await db
      .select()
      .from(schema.imageCategories)
      .where(inArray(schema.imageCategories.id, categoryIds));
  }
  const cMap = new Map(cats.map((c2) => [c2.id, c2]));
  const idList = sql.join(ordered.map((i) => sql`${i.id}`), sql.raw(', '));
  const likeCountsRows = (
    await db.execute(sql`
      SELECT image_id::text AS image_id, COUNT(*)::int AS count
      FROM image_likes WHERE image_id IN (${idList}) GROUP BY image_id
    `)
  ).rows as Array<{ image_id: string; count: number }>;
  const lcMap = new Map(likeCountsRows.map((r) => [r.image_id, Number(r.count)]));
  const myLikes = (
    await db.execute(sql`
      SELECT image_id::text AS image_id FROM image_likes
      WHERE user_id = ${user.id} AND image_id IN (${idList})
    `)
  ).rows as Array<{ image_id: string }>;
  const likedSet = new Set(myLikes.map((r) => r.image_id));

  const images: ApiPuzzleImage[] = ordered.map((row) => ({
    id: row.id,
    uploaderId: row.uploaderId,
    uploaderName: uMap.get(row.uploaderId) ?? '???',
    originalName: row.originalName,
    contentType: row.contentType,
    width: row.width,
    height: row.height,
    byteSize: row.byteSize,
    isShared: row.isShared,
    isMine: row.uploaderId === user.id,
    likeCount: lcMap.get(row.id) ?? 0,
    isLikedByMe: likedSet.has(row.id),
    isFavoritedByMe: true,
    category: row.categoryId && cMap.get(row.categoryId)
      ? {
          id: cMap.get(row.categoryId)!.id,
          slug: cMap.get(row.categoryId)!.slug,
          name: cMap.get(row.categoryId)!.name,
          displayOrder: cMap.get(row.categoryId)!.displayOrder,
        }
      : null,
    hashtags: row.hashtags ?? [],
    isOfficial: row.isOfficial,
    playCount: row.playCount,
    createdAt: row.createdAt.toISOString(),
    url: `/api/v1/images/${row.id}/file`,
  }));
  const response: ApiImageListResponse = { total: images.length, images };
  return c.json(response);
});

export default router;
