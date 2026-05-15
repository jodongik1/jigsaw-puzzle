import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { requireUser, HttpError } from '../middleware/auth.js';
import { imageDimensionsFromBytes, readStoredImage, storeImage, StorageValidationError, deleteStoredImageFile } from '../lib/storage.js';
import type {
  ApiImageLikeResponse,
  ApiImageListResponse,
  ApiPuzzleImage,
} from '../../../shared/api-types.js';
import type { PuzzleImageRow, UserRow } from '../db/schema.js';

const router = new Hono();

function imageRowToApi(
  row: PuzzleImageRow,
  uploaderName: string,
  likeCount: number,
  isLikedByMe: boolean,
  me: UserRow | null,
): ApiPuzzleImage {
  return {
    id: row.id,
    uploaderId: row.uploaderId,
    uploaderName,
    originalName: row.originalName,
    contentType: row.contentType,
    width: row.width,
    height: row.height,
    byteSize: row.byteSize,
    isShared: row.isShared,
    isMine: !!me && me.id === row.uploaderId,
    likeCount,
    isLikedByMe,
    createdAt: row.createdAt.toISOString(),
    url: `/api/v1/images/${row.id}/file`,
  };
}

interface ImageWithMeta {
  image: PuzzleImageRow;
  uploaderName: string;
  likeCount: number;
  likedByMe: boolean;
}

async function loadImagesWithMeta(
  rows: PuzzleImageRow[],
  meId: string | null,
): Promise<ImageWithMeta[]> {
  if (rows.length === 0) return [];
  const uploaderIds = Array.from(new Set(rows.map((r) => r.uploaderId)));
  const imageIds = rows.map((r) => r.id);
  const uploaders = await db
    .select({ id: schema.users.id, name: schema.users.displayName })
    .from(schema.users)
    .where(inArray(schema.users.id, uploaderIds));
  const uploaderMap = new Map(uploaders.map((u) => [u.id, u.name]));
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
  let likedSet = new Set<string>();
  if (meId) {
    const myLikes = (
      await db.execute(sql`
        SELECT image_id::text AS image_id
        FROM image_likes
        WHERE user_id = ${meId} AND image_id IN (${idList})
      `)
    ).rows as Array<{ image_id: string }>;
    likedSet = new Set(myLikes.map((r) => r.image_id));
  }
  return rows.map((r) => ({
    image: r,
    uploaderName: uploaderMap.get(r.uploaderId) ?? '???',
    likeCount: countMap.get(r.id) ?? 0,
    likedByMe: likedSet.has(r.id),
  }));
}

router.post('/', async (c) => {
  const user = requireUser(c);
  const form = await c.req.formData().catch(() => null);
  if (!form) throw new HttpError(400, 'invalid multipart body');
  const file = form.get('file');
  if (!(file instanceof File)) {
    throw new HttpError(400, 'file field required');
  }
  const isSharedRaw = form.get('isShared');
  const isShared = isSharedRaw === 'true';
  const buf = Buffer.from(await file.arrayBuffer());
  let stored;
  try {
    stored = await storeImage(buf, file.type);
  } catch (err) {
    if (err instanceof StorageValidationError) {
      throw new HttpError(400, err.message);
    }
    throw err;
  }
  const dims = imageDimensionsFromBytes(buf);
  if (!dims) {
    throw new HttpError(400, '이미지 크기를 읽을 수 없습니다.');
  }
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
    })
    .returning();
  const row = inserted[0]!;
  const enriched = await loadImagesWithMeta([row], user.id);
  const m = enriched[0]!;
  return c.json({ image: imageRowToApi(m.image, m.uploaderName, m.likeCount, m.likedByMe, user) });
});

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sort: z.enum(['recent', 'likes']).default('recent'),
});

router.get('/my', async (c) => {
  const user = requireUser(c);
  const parsed = listSchema.safeParse({
    limit: c.req.query('limit'),
    sort: c.req.query('sort'),
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { limit } = parsed.data;
  const rows = await db
    .select()
    .from(schema.puzzleImages)
    .where(
      and(eq(schema.puzzleImages.uploaderId, user.id), eq(schema.puzzleImages.isDeleted, false)),
    )
    .orderBy(desc(schema.puzzleImages.createdAt))
    .limit(limit);
  const enriched = await loadImagesWithMeta(rows, user.id);
  const response: ApiImageListResponse = {
    total: rows.length,
    images: enriched.map((m) =>
      imageRowToApi(m.image, m.uploaderName, m.likeCount, m.likedByMe, user),
    ),
  };
  return c.json(response);
});

router.get('/shared', async (c) => {
  const me = c.get('user');
  const parsed = listSchema.safeParse({
    limit: c.req.query('limit'),
    sort: c.req.query('sort'),
  });
  if (!parsed.success) throw new HttpError(400, 'invalid query');
  const { limit, sort } = parsed.data;
  let rows: PuzzleImageRow[];
  if (sort === 'likes') {
    const r = (
      await db.execute(sql`
        SELECT pi.*, COALESCE(lc.count, 0) AS like_count
        FROM puzzle_images pi
        LEFT JOIN (
          SELECT image_id, COUNT(*) AS count FROM image_likes GROUP BY image_id
        ) lc ON lc.image_id = pi.id
        WHERE pi.is_shared = true AND pi.is_deleted = false
        ORDER BY like_count DESC, pi.created_at DESC
        LIMIT ${limit}
      `)
    ).rows as unknown as Array<PuzzleImageRow & { like_count: number }>;
    rows = r.map((x) => ({
      id: x.id,
      uploaderId: x.uploaderId,
      sha256: x.sha256,
      storagePath: x.storagePath,
      originalName: x.originalName,
      contentType: x.contentType,
      width: x.width,
      height: x.height,
      byteSize: x.byteSize,
      isShared: x.isShared,
      isDeleted: x.isDeleted,
      createdAt: x.createdAt instanceof Date ? x.createdAt : new Date(x.createdAt as unknown as string),
    }));
  } else {
    rows = await db
      .select()
      .from(schema.puzzleImages)
      .where(
        and(eq(schema.puzzleImages.isShared, true), eq(schema.puzzleImages.isDeleted, false)),
      )
      .orderBy(desc(schema.puzzleImages.createdAt))
      .limit(limit);
  }
  const enriched = await loadImagesWithMeta(rows, me?.id ?? null);
  const response: ApiImageListResponse = {
    total: rows.length,
    images: enriched.map((m) =>
      imageRowToApi(m.image, m.uploaderName, m.likeCount, m.likedByMe, me),
    ),
  };
  return c.json(response);
});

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
  const enriched = await loadImagesWithMeta([row], me?.id ?? null);
  const m = enriched[0]!;
  return c.json({ image: imageRowToApi(m.image, m.uploaderName, m.likeCount, m.likedByMe, me) });
});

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

const patchSchema = z.object({
  isShared: z.boolean().optional(),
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
  if (row.uploaderId !== user.id && !user.isAdmin) {
    throw new HttpError(403, 'forbidden');
  }
  const updated = await db
    .update(schema.puzzleImages)
    .set({ isShared: parsed.data.isShared ?? row.isShared })
    .where(eq(schema.puzzleImages.id, id))
    .returning();
  const enriched = await loadImagesWithMeta([updated[0]!], user.id);
  const m = enriched[0]!;
  return c.json({ image: imageRowToApi(m.image, m.uploaderName, m.likeCount, m.likedByMe, user) });
});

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
  if (row.uploaderId !== user.id && !user.isAdmin) {
    throw new HttpError(403, 'forbidden');
  }
  // 같은 sha256을 가진 다른 이미지 row가 없으면 디스크 파일도 삭제
  await db
    .update(schema.puzzleImages)
    .set({ isDeleted: true })
    .where(eq(schema.puzzleImages.id, id));
  const otherWithSameSha = await db
    .select({ id: schema.puzzleImages.id })
    .from(schema.puzzleImages)
    .where(and(eq(schema.puzzleImages.sha256, row.sha256), eq(schema.puzzleImages.isDeleted, false)))
    .limit(1);
  if (otherWithSameSha.length === 0) {
    await deleteStoredImageFile(row.storagePath);
  }
  return c.json({ ok: true });
});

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
  const likeCount = Number(countRow?.count ?? 0);
  const response: ApiImageLikeResponse = { liked, likeCount };
  return c.json(response);
});

export default router;
