import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, inArray, sql, or, ilike } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { HttpError, requireAdmin } from '../middleware/auth.js';
import { kstDate } from '../lib/kst.js';
import type {
  ApiAdminStats,
  ApiAdminUserRow,
  ApiAdminUsersResponse,
  ApiImageListResponse,
  ApiPuzzleImage,
} from '../../../shared/api-types.js';
import { deleteStoredImageFile } from '../lib/storage.js';

const router = new Hono();

const usersQuerySchema = z.object({
  q: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

router.get('/users', async (c) => {
  requireAdmin(c);
  const parsed = usersQuerySchema.safeParse({
    q: c.req.query('q') ?? undefined,
    limit: c.req.query('limit') ?? undefined,
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { q, limit } = parsed.data;
  const conditions = [];
  if (q && q.trim().length > 0) {
    const like = `%${q.trim()}%`;
    conditions.push(or(ilike(schema.users.displayName, like), ilike(schema.users.email, like))!);
  }
  const rows = await db
    .select()
    .from(schema.users)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(schema.users.createdAt))
    .limit(limit);
  // 각 사용자별 게임 수 + 이미지 수
  const userIds = rows.map((r) => r.id);
  const counts: { user_id: string; games: number; images: number }[] = userIds.length
    ? await (async () => {
        const idList = sql.join(
          userIds.map((id) => sql`${id}`),
          sql.raw(', '),
        );
        return (
          await db.execute(sql`
            SELECT u.id::text AS user_id,
              (SELECT COUNT(*) FROM games WHERE user_id = u.id)::int AS games,
              (SELECT COUNT(*) FROM puzzle_images WHERE uploader_id = u.id AND is_deleted = false)::int AS images
            FROM users u
            WHERE u.id IN (${idList})
          `)
        ).rows as Array<{ user_id: string; games: number; images: number }>;
      })()
    : [];
  const countMap = new Map(counts.map((c) => [c.user_id, c]));
  const apiUsers: ApiAdminUserRow[] = rows.map((u) => ({
    id: u.id,
    displayName: u.displayName,
    email: u.email,
    isAnonymous: u.isAnonymous,
    isAdmin: u.isAdmin,
    gameCount: Number(countMap.get(u.id)?.games ?? 0),
    imageCount: Number(countMap.get(u.id)?.images ?? 0),
    createdAt: u.createdAt.toISOString(),
    lastSeenAt: u.lastSeenAt.toISOString(),
  }));
  const response: ApiAdminUsersResponse = { total: apiUsers.length, users: apiUsers };
  return c.json(response);
});

const imagesQuerySchema = z.object({
  status: z.enum(['all', 'shared', 'private', 'deleted']).default('all'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

router.get('/images', async (c) => {
  const admin = requireAdmin(c);
  const parsed = imagesQuerySchema.safeParse({
    status: c.req.query('status') ?? undefined,
    limit: c.req.query('limit') ?? undefined,
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { status, limit } = parsed.data;
  const conditions = [];
  if (status === 'shared') conditions.push(eq(schema.puzzleImages.isShared, true));
  if (status === 'private') conditions.push(eq(schema.puzzleImages.isShared, false));
  if (status === 'deleted') conditions.push(eq(schema.puzzleImages.isDeleted, true));
  else conditions.push(eq(schema.puzzleImages.isDeleted, false));

  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(and(...conditions))
    .orderBy(desc(schema.puzzleImages.createdAt))
    .limit(limit);

  const uploaderIds = Array.from(new Set(rows.map((r) => r.uploaderId)));
  const uploaders = uploaderIds.length
    ? await db
        .select({ id: schema.users.id, name: schema.users.displayName })
        .from(schema.users)
        .where(inArray(schema.users.id, uploaderIds))
    : [];
  const uMap = new Map(uploaders.map((u) => [u.id, u.name]));
  const imageIds = rows.map((r) => r.id);
  const likeRows = imageIds.length
    ? await (async () => {
        const idList = sql.join(
          imageIds.map((id) => sql`${id}`),
          sql.raw(', '),
        );
        return (
          await db.execute(sql`
            SELECT image_id::text AS image_id, COUNT(*)::int AS count
            FROM image_likes
            WHERE image_id IN (${idList})
            GROUP BY image_id
          `)
        ).rows as Array<{ image_id: string; count: number }>;
      })()
    : [];
  const countMap = new Map(likeRows.map((r) => [r.image_id, Number(r.count)]));

  const images: ApiPuzzleImage[] = rows.map((r) => ({
    id: r.id,
    uploaderId: r.uploaderId,
    uploaderName: uMap.get(r.uploaderId) ?? '???',
    originalName: r.originalName,
    contentType: r.contentType,
    width: r.width,
    height: r.height,
    byteSize: r.byteSize,
    isShared: r.isShared,
    isMine: r.uploaderId === admin.id,
    likeCount: countMap.get(r.id) ?? 0,
    isLikedByMe: false, // admin view에선 스킵
    createdAt: r.createdAt.toISOString(),
    url: `/api/v1/images/${r.id}/file`,
  }));
  const response: ApiImageListResponse = { total: images.length, images };
  return c.json(response);
});

const patchImageSchema = z.object({
  isShared: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
});

router.patch('/images/:id', async (c) => {
  requireAdmin(c);
  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as unknown;
  const parsed = patchImageSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'invalid body');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new HttpError(404, 'image not found');
  const patch: Partial<{ isShared: boolean; isDeleted: boolean }> = {};
  if (parsed.data.isShared !== undefined) patch.isShared = parsed.data.isShared;
  if (parsed.data.isDeleted !== undefined) patch.isDeleted = parsed.data.isDeleted;
  const updated = await db
    .update(schema.puzzleImages)
    .set(patch)
    .where(eq(schema.puzzleImages.id, id))
    .returning();
  // 새로 삭제됐고, 같은 sha256의 살아있는 이미지가 더 없으면 파일도 삭제
  if (parsed.data.isDeleted === true) {
    const others = await db
      .select({ id: schema.puzzleImages.id })
      .from(schema.puzzleImages)
      .where(and(eq(schema.puzzleImages.sha256, row.sha256), eq(schema.puzzleImages.isDeleted, false)))
      .limit(1);
    if (others.length === 0) {
      await deleteStoredImageFile(row.storagePath);
    }
  }
  return c.json({ ok: true, image: updated[0] });
});

router.get('/stats', async (c) => {
  requireAdmin(c);
  const today = kstDate();
  const totalUsersRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM users`)
  ).rows[0] as { c: number };
  const anonUsersRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM users WHERE is_anonymous = true`)
  ).rows[0] as { c: number };
  const totalGamesRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM games`)
  ).rows[0] as { c: number };
  const totalImagesRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM puzzle_images WHERE is_deleted = false`)
  ).rows[0] as { c: number };
  const sharedImagesRow = (
    await db.execute(
      sql`SELECT COUNT(*)::int AS c FROM puzzle_images WHERE is_deleted = false AND is_shared = true`,
    )
  ).rows[0] as { c: number };
  const activeTodayRow = (
    await db.execute(
      sql`SELECT COUNT(DISTINCT user_id)::int AS c FROM games WHERE ranking_date = ${today}`,
    )
  ).rows[0] as { c: number };
  const gamesTodayRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM games WHERE ranking_date = ${today}`)
  ).rows[0] as { c: number };
  const stats: ApiAdminStats = {
    totalUsers: Number(totalUsersRow.c),
    anonymousUsers: Number(anonUsersRow.c),
    registeredUsers: Number(totalUsersRow.c) - Number(anonUsersRow.c),
    totalGames: Number(totalGamesRow.c),
    totalImages: Number(totalImagesRow.c),
    totalSharedImages: Number(sharedImagesRow.c),
    activeUsersToday: Number(activeTodayRow.c),
    gamesToday: Number(gamesTodayRow.c),
  };
  return c.json(stats);
});

export default router;
