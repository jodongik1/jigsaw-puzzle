import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { requireUser, HttpError } from '../middleware/auth.js';
import {
  imageDimensionsFromBytes,
  readStoredImage,
  storeImage,
  StorageValidationError,
  deleteStoredImageFile,
} from '../lib/storage.js';
import type {
  ApiCategory,
  ApiImageFavoriteResponse,
  ApiImageListResponse,
  ApiImageSearchResponse,
  ApiPuzzleImage,
} from '../../../shared/api-types.js';
import type { ImageCategoryRow, PuzzleImageRow, UserRow } from '../db/schema.js';

const router = new Hono();

const MAX_HASHTAGS = 20;
const MAX_TAG_LEN = 30;

function normalizeHashtags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\s]+/)
    .map((t) => t.trim().replace(/^#/, '').toLowerCase())
    .filter((t) => t.length > 0 && t.length <= MAX_TAG_LEN)
    .filter((t) => /^[a-z0-9가-힣_-]+$/i.test(t))
    .slice(0, MAX_HASHTAGS);
}

interface ImageContext {
  row: PuzzleImageRow;
  uploaderName: string;
  likeCount: number;
  likedByMe: boolean;
  favoritedByMe: boolean;
  category: ApiCategory | null;
}

function toApi(ctx: ImageContext, me: UserRow | null): ApiPuzzleImage {
  return {
    id: ctx.row.id,
    uploaderId: ctx.row.uploaderId,
    uploaderName: ctx.uploaderName,
    originalName: ctx.row.originalName,
    contentType: ctx.row.contentType,
    width: ctx.row.width,
    height: ctx.row.height,
    byteSize: ctx.row.byteSize,
    isShared: ctx.row.isShared,
    isMine: !!me && me.id === ctx.row.uploaderId,
    likeCount: ctx.likeCount,
    isLikedByMe: ctx.likedByMe,
    isFavoritedByMe: ctx.favoritedByMe,
    category: ctx.category,
    hashtags: ctx.row.hashtags ?? [],
    isOfficial: ctx.row.isOfficial,
    playCount: ctx.row.playCount,
    createdAt: ctx.row.createdAt.toISOString(),
    url: `/api/v1/images/${ctx.row.id}/file`,
  };
}

async function loadContexts(rows: PuzzleImageRow[], meId: string | null): Promise<ImageContext[]> {
  if (rows.length === 0) return [];
  const uploaderIds = Array.from(new Set(rows.map((r) => r.uploaderId)));
  const imageIds = rows.map((r) => r.id);
  const categoryIds = Array.from(
    new Set(rows.map((r) => r.categoryId).filter((x): x is string => !!x)),
  );

  const idList = sql.join(imageIds.map((id) => sql`${id}`), sql.raw(', '));

  const uploaders = await db
    .select({ id: schema.users.id, name: schema.users.displayName })
    .from(schema.users)
    .where(inArray(schema.users.id, uploaderIds));
  const uploaderMap = new Map(uploaders.map((u) => [u.id, u.name]));

  let categoryMap = new Map<string, ImageCategoryRow>();
  if (categoryIds.length > 0) {
    const cats = await db
      .select()
      .from(schema.imageCategories)
      .where(inArray(schema.imageCategories.id, categoryIds));
    categoryMap = new Map(cats.map((c) => [c.id, c]));
  }

  const likeCountsRows = (
    await db.execute(sql`
      SELECT image_id::text AS image_id, COUNT(*)::int AS count
      FROM image_likes
      WHERE image_id IN (${idList})
      GROUP BY image_id
    `)
  ).rows as Array<{ image_id: string; count: number }>;
  const likeCountMap = new Map(likeCountsRows.map((r) => [r.image_id, Number(r.count)]));

  let likedSet = new Set<string>();
  let favoritedSet = new Set<string>();
  if (meId) {
    const myLikes = (
      await db.execute(sql`
        SELECT image_id::text AS image_id FROM image_likes
        WHERE user_id = ${meId} AND image_id IN (${idList})
      `)
    ).rows as Array<{ image_id: string }>;
    likedSet = new Set(myLikes.map((r) => r.image_id));
    const myFavs = (
      await db.execute(sql`
        SELECT image_id::text AS image_id FROM image_favorites
        WHERE user_id = ${meId} AND image_id IN (${idList})
      `)
    ).rows as Array<{ image_id: string }>;
    favoritedSet = new Set(myFavs.map((r) => r.image_id));
  }

  return rows.map((r) => ({
    row: r,
    uploaderName: uploaderMap.get(r.uploaderId) ?? '???',
    likeCount: likeCountMap.get(r.id) ?? 0,
    likedByMe: likedSet.has(r.id),
    favoritedByMe: favoritedSet.has(r.id),
    category: r.categoryId && categoryMap.get(r.categoryId)
      ? {
          id: categoryMap.get(r.categoryId)!.id,
          slug: categoryMap.get(r.categoryId)!.slug,
          name: categoryMap.get(r.categoryId)!.name,
          displayOrder: categoryMap.get(r.categoryId)!.displayOrder,
        }
      : null,
  }));
}

/* ===== Cursor encode/decode ===== */
export function encodeCursor(parts: (string | number)[]): string {
  return Buffer.from(parts.join('|')).toString('base64url');
}
export function decodeCursor(s: string | undefined | null): string[] | null {
  if (!s) return null;
  try {
    const decoded = Buffer.from(s, 'base64url').toString('utf8');
    return decoded.split('|');
  } catch {
    return null;
  }
}

/* ===== POST /images (업로드) ===== */
router.post('/', async (c) => {
  const user = requireUser(c);
  const form = await c.req.formData().catch(() => null);
  if (!form) throw new HttpError(400, 'invalid multipart body');
  const file = form.get('file');
  if (!(file instanceof File)) {
    throw new HttpError(400, 'file field required');
  }
  const isSharedRaw = form.get('isShared');
  const isOfficialRaw = form.get('isOfficial');
  const categoryIdRaw = form.get('categoryId');
  const hashtagsRaw = form.get('hashtags');

  const isOfficial = isOfficialRaw === 'true' && user.isAdmin;
  const isShared = isSharedRaw === 'true' || isOfficial;
  let categoryId: string | null = null;
  if (typeof categoryIdRaw === 'string' && categoryIdRaw.length > 0) {
    const found = await db
      .select({ id: schema.imageCategories.id })
      .from(schema.imageCategories)
      .where(eq(schema.imageCategories.id, categoryIdRaw))
      .limit(1);
    if (!found[0]) throw new HttpError(400, 'invalid categoryId');
    categoryId = found[0].id;
  }
  const hashtags = normalizeHashtags(typeof hashtagsRaw === 'string' ? hashtagsRaw : null);

  const buf = Buffer.from(await file.arrayBuffer());
  let stored;
  try {
    stored = await storeImage(buf, file.type);
  } catch (err) {
    if (err instanceof StorageValidationError) throw new HttpError(400, err.message);
    throw err;
  }
  const dims = imageDimensionsFromBytes(buf);
  if (!dims) throw new HttpError(400, '이미지 크기를 읽을 수 없습니다.');
  if (dims.width < 600 || dims.height < 600) {
    throw new HttpError(400, '이미지 최소 크기는 600×600입니다.');
  }
  const originalName = typeof file.name === 'string' ? file.name.slice(0, 200) : null;
  const inserted = await db
    .insert(schema.puzzleImages)
    .values({
      uploaderId: user.id,
      sha256: stored.sha256,
      storagePath: stored.storagePath,
      contentType: stored.contentType,
      width: dims.width,
      height: dims.height,
      byteSize: stored.byteSize,
      originalName,
      isShared,
      isOfficial,
      categoryId,
      hashtags: hashtags.length > 0 ? hashtags : null,
    })
    .returning();
  const row = inserted[0]!;
  const ctxs = await loadContexts([row], user.id);
  return c.json({ image: toApi(ctxs[0]!, user) });
});

/* ===== GET /images/my ===== */
const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.get('/my', async (c) => {
  const user = requireUser(c);
  const parsed = listSchema.safeParse({ limit: c.req.query('limit') });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(
      and(eq(schema.puzzleImages.uploaderId, user.id), eq(schema.puzzleImages.isDeleted, false)),
    )
    .orderBy(desc(schema.puzzleImages.createdAt))
    .limit(parsed.data.limit);
  const ctxs = await loadContexts(rows, user.id);
  const response: ApiImageListResponse = {
    total: rows.length,
    images: ctxs.map((c2) => toApi(c2, user)),
  };
  return c.json(response);
});

/* ===== GET /images/shared (legacy) ===== */
router.get('/shared', async (c) => {
  const me = c.get('user');
  const parsed = listSchema.safeParse({ limit: c.req.query('limit') });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(and(eq(schema.puzzleImages.isShared, true), eq(schema.puzzleImages.isDeleted, false)))
    .orderBy(desc(schema.puzzleImages.createdAt))
    .limit(parsed.data.limit);
  const ctxs = await loadContexts(rows, me?.id ?? null);
  const response: ApiImageListResponse = {
    total: rows.length,
    images: ctxs.map((c2) => toApi(c2, me)),
  };
  return c.json(response);
});

/* ===== GET /images/search ===== */
const searchSchema = z.object({
  q: z.string().max(100).optional(),
  categoryId: z.string().uuid().optional(),
  tag: z.string().max(30).optional(),
  sort: z.enum(['recent', 'likes', 'popular']).default('recent'),
  official: z.enum(['true', 'false', 'all']).default('all'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

router.get('/search', async (c) => {
  const me = c.get('user');
  const parsed = searchSchema.safeParse({
    q: c.req.query('q') ?? undefined,
    categoryId: c.req.query('categoryId') ?? undefined,
    tag: c.req.query('tag') ?? undefined,
    sort: c.req.query('sort') ?? undefined,
    official: c.req.query('official') ?? undefined,
    cursor: c.req.query('cursor') ?? undefined,
    limit: c.req.query('limit') ?? undefined,
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query', parsed.error.flatten());
  const { q, categoryId, tag, sort, official, cursor, limit } = parsed.data;
  const decoded = decodeCursor(cursor);

  const conds: ReturnType<typeof sql>[] = [
    sql`pi.is_shared = true`,
    sql`pi.is_deleted = false`,
  ];
  if (q && q.trim().length > 0) {
    const like = `%${q.trim().toLowerCase()}%`;
    conds.push(
      sql`(lower(pi.original_name) LIKE ${like} OR EXISTS(SELECT 1 FROM unnest(COALESCE(pi.hashtags, ARRAY[]::text[])) AS t WHERE t LIKE ${like}))`,
    );
  }
  if (categoryId) conds.push(sql`pi.category_id = ${categoryId}`);
  if (tag) conds.push(sql`${tag.toLowerCase()} = ANY(COALESCE(pi.hashtags, ARRAY[]::text[]))`);
  if (official === 'true') conds.push(sql`pi.is_official = true`);
  if (official === 'false') conds.push(sql`pi.is_official = false`);

  let orderBy: ReturnType<typeof sql>;
  let cursorCondition: ReturnType<typeof sql> | null = null;
  if (sort === 'recent') {
    orderBy = sql`pi.created_at DESC, pi.id DESC`;
    if (decoded && decoded.length >= 2) {
      const [createdAt, id] = decoded;
      cursorCondition = sql`(pi.created_at, pi.id) < (${createdAt}::timestamptz, ${id}::uuid)`;
    }
  } else if (sort === 'likes') {
    orderBy = sql`like_count DESC, pi.created_at DESC, pi.id DESC`;
    if (decoded && decoded.length >= 3) {
      const [lc, createdAt, id] = decoded;
      cursorCondition = sql`(like_count, pi.created_at, pi.id) < (${Number(lc)}::int, ${createdAt}::timestamptz, ${id}::uuid)`;
    }
  } else {
    orderBy = sql`pi.play_count DESC, pi.created_at DESC, pi.id DESC`;
    if (decoded && decoded.length >= 3) {
      const [pc, createdAt, id] = decoded;
      cursorCondition = sql`(pi.play_count, pi.created_at, pi.id) < (${Number(pc)}::int, ${createdAt}::timestamptz, ${id}::uuid)`;
    }
  }
  if (cursorCondition) conds.push(cursorCondition);

  const whereSql = sql.join(conds, sql` AND `);
  const result = await db.execute(sql`
    SELECT pi.*,
      COALESCE((SELECT COUNT(*) FROM image_likes il WHERE il.image_id = pi.id), 0)::int AS like_count
    FROM puzzle_images pi
    WHERE ${whereSql}
    ORDER BY ${orderBy}
    LIMIT ${limit + 1}
  `);
  const rawRows = result.rows as unknown as Array<{
    id: string;
    uploader_id: string;
    sha256: string;
    storage_path: string;
    original_name: string | null;
    content_type: string;
    width: number;
    height: number;
    byte_size: number;
    is_shared: boolean;
    is_deleted: boolean;
    category_id: string | null;
    hashtags: string[] | null;
    is_official: boolean;
    play_count: number;
    created_at: string | Date;
    like_count: number;
  }>;
  const rows: Array<PuzzleImageRow & { like_count: number }> = rawRows.map((r) => ({
    id: r.id,
    uploaderId: r.uploader_id,
    sha256: r.sha256,
    storagePath: r.storage_path,
    originalName: r.original_name,
    contentType: r.content_type,
    width: r.width,
    height: r.height,
    byteSize: r.byte_size,
    isShared: r.is_shared,
    isDeleted: r.is_deleted,
    categoryId: r.category_id,
    hashtags: r.hashtags ?? null,
    isOfficial: r.is_official,
    playCount: Number(r.play_count),
    createdAt: r.created_at instanceof Date ? r.created_at : new Date(r.created_at),
    like_count: Number(r.like_count),
  }));

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const ctxs = await loadContexts(items, me?.id ?? null);
  const apiItems = ctxs.map((c2) => toApi(c2, me));
  let nextCursor: string | null = null;
  if (hasMore && items.length > 0) {
    const last = items[items.length - 1]!;
    if (sort === 'recent') {
      nextCursor = encodeCursor([last.createdAt.toISOString(), last.id]);
    } else if (sort === 'likes') {
      nextCursor = encodeCursor([last.like_count, last.createdAt.toISOString(), last.id]);
    } else {
      nextCursor = encodeCursor([last.playCount, last.createdAt.toISOString(), last.id]);
    }
  }
  const response: ApiImageSearchResponse = { items: apiItems, nextCursor };
  return c.json(response);
});

/* ===== GET /images/:id ===== */
router.get('/:id', async (c) => {
  const id = c.req.param('id');
  const me = c.get('user');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (!row.isShared && (!me || row.uploaderId !== me.id) && !me?.isAdmin) {
    throw new HttpError(404, 'image not found');
  }
  const ctxs = await loadContexts([row], me?.id ?? null);
  return c.json({ image: toApi(ctxs[0]!, me) });
});

/* ===== GET /images/:id/file ===== */
router.get('/:id/file', async (c) => {
  const id = c.req.param('id');
  const me = c.get('user');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (!row.isShared && (!me || row.uploaderId !== me.id) && !me?.isAdmin) {
    throw new HttpError(404, 'image not found');
  }
  const { buf } = await readStoredImage(row.storagePath);
  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': row.contentType,
      'Content-Length': String(buf.byteLength),
      'Cache-Control': row.isShared ? 'public, max-age=86400' : 'private, max-age=86400',
    },
  });
});

/* ===== PATCH /images/:id ===== */
const patchSchema = z.object({
  isShared: z.boolean().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  hashtagsRaw: z.string().optional(),
});

router.patch('/:id', async (c) => {
  const user = requireUser(c);
  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as unknown;
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'invalid body', parsed.error.flatten());
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (row.uploaderId !== user.id && !user.isAdmin) throw new HttpError(403, 'forbidden');
  const patch: Partial<PuzzleImageRow> = {};
  if (parsed.data.isShared !== undefined) patch.isShared = parsed.data.isShared;
  if (parsed.data.categoryId !== undefined) patch.categoryId = parsed.data.categoryId;
  if (parsed.data.hashtagsRaw !== undefined) {
    const tags = normalizeHashtags(parsed.data.hashtagsRaw);
    patch.hashtags = tags.length > 0 ? tags : null;
  }
  const updated = await db
    .update(schema.puzzleImages)
    .set(patch)
    .where(eq(schema.puzzleImages.id, id))
    .returning();
  const ctxs = await loadContexts([updated[0]!], user.id);
  return c.json({ image: toApi(ctxs[0]!, user) });
});

/* ===== DELETE /images/:id ===== */
router.delete('/:id', async (c) => {
  const user = requireUser(c);
  const id = c.req.param('id');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (row.uploaderId !== user.id && !user.isAdmin) throw new HttpError(403, 'forbidden');
  await db
    .update(schema.puzzleImages)
    .set({ isDeleted: true })
    .where(eq(schema.puzzleImages.id, id));
  const others = await db
    .select({ id: schema.puzzleImages.id })
    .from(schema.puzzleImages)
    .where(
      and(eq(schema.puzzleImages.sha256, row.sha256), eq(schema.puzzleImages.isDeleted, false)),
    )
    .limit(1);
  if (others.length === 0) {
    await deleteStoredImageFile(row.storagePath);
  }
  return c.json({ ok: true });
});

/* ===== POST /images/:id/like ===== */
router.post('/:id/like', async (c) => {
  const user = requireUser(c);
  const id = c.req.param('id');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (!row.isShared && row.uploaderId !== user.id) {
    throw new HttpError(403, 'only shared images can be liked');
  }
  const existing = await db
    .select()
    .from(schema.imageLikes)
    .where(and(eq(schema.imageLikes.imageId, id), eq(schema.imageLikes.userId, user.id)))
    .limit(1);
  let liked: boolean;
  if (existing.length > 0) {
    await db
      .delete(schema.imageLikes)
      .where(and(eq(schema.imageLikes.imageId, id), eq(schema.imageLikes.userId, user.id)));
    liked = false;
  } else {
    await db.insert(schema.imageLikes).values({ imageId: id, userId: user.id });
    liked = true;
  }
  const countRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS count FROM image_likes WHERE image_id = ${id}`)
  ).rows[0] as { count: number } | undefined;
  return c.json({ liked, likeCount: Number(countRow?.count ?? 0) });
});

/* ===== POST /images/:id/favorite ===== */
router.post('/:id/favorite', async (c) => {
  const user = requireUser(c);
  const id = c.req.param('id');
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, id))
    .limit(1);
  const row = rows[0];
  if (!row || row.isDeleted) throw new HttpError(404, 'image not found');
  if (!row.isShared && row.uploaderId !== user.id) {
    throw new HttpError(403, 'cannot favorite this image');
  }
  const existing = await db
    .select()
    .from(schema.imageFavorites)
    .where(
      and(eq(schema.imageFavorites.imageId, id), eq(schema.imageFavorites.userId, user.id)),
    )
    .limit(1);
  let favorited: boolean;
  if (existing.length > 0) {
    await db
      .delete(schema.imageFavorites)
      .where(
        and(eq(schema.imageFavorites.imageId, id), eq(schema.imageFavorites.userId, user.id)),
      );
    favorited = false;
  } else {
    await db.insert(schema.imageFavorites).values({ imageId: id, userId: user.id });
    favorited = true;
  }
  const response: ApiImageFavoriteResponse = { favorited };
  return c.json(response);
});

export default router;
