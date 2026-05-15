import { Hono } from 'hono';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { HttpError, requireUser } from '../middleware/auth.js';
import {
  downloadPickedMediaBytes,
  GooglePhotosError,
  isAllowedBaseUrl,
  verifyAccessToken,
} from '../lib/google-photos.js';
import {
  imageDimensionsFromBytes,
  storeImage,
  StorageValidationError,
} from '../lib/storage.js';
import { env } from '../env.js';
import type { ApiPuzzleImage, ApiCategory } from '../../../shared/api-types.js';

const router = new Hono();

const itemSchema = z.object({
  baseUrl: z.string().url(),
  mimeType: z.string().min(1),
  filename: z.string().max(200).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  hashtags: z.string().max(500).optional(),
  isOfficial: z.boolean().optional(),
});

const importSchema = z.object({
  accessToken: z.string().min(10),
  items: z.array(itemSchema).min(1).max(20),
});

interface ImportFailure {
  baseUrl: string;
  error: string;
}

function normalizeHashtags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\s]+/)
    .map((t) => t.trim().replace(/^#/, '').toLowerCase())
    .filter((t) => t.length > 0 && t.length <= 30)
    .filter((t) => /^[a-z0-9가-힣_-]+$/i.test(t))
    .slice(0, 20);
}

async function attemptDownload(accessToken: string, baseUrl: string): Promise<Buffer> {
  try {
    return await downloadPickedMediaBytes(accessToken, baseUrl, {
      maxBytes: env.MAX_UPLOAD_BYTES,
    });
  } catch (err) {
    if (err instanceof GooglePhotosError && err.status === 413) {
      // 폴백: 2000px로 리사이즈 요청
      return await downloadPickedMediaBytes(accessToken, baseUrl, {
        maxBytes: env.MAX_UPLOAD_BYTES,
        resizeTo: 2000,
      });
    }
    throw err;
  }
}

router.post('/', async (c) => {
  const user = requireUser(c);
  const parsed = importSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, 'invalid body', parsed.error.flatten());
  const { accessToken, items } = parsed.data;

  // 1. 토큰의 picker 스코프 검증
  try {
    await verifyAccessToken(accessToken);
  } catch (err) {
    if (err instanceof GooglePhotosError) {
      throw new HttpError(err.status === 403 ? 403 : 401, err.message);
    }
    throw err;
  }

  const imported: ApiPuzzleImage[] = [];
  const failed: ImportFailure[] = [];

  for (const item of items) {
    try {
      if (!isAllowedBaseUrl(item.baseUrl)) {
        failed.push({ baseUrl: item.baseUrl, error: 'baseUrl이 Google Photos CDN이 아닙니다' });
        continue;
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(item.mimeType)) {
        failed.push({ baseUrl: item.baseUrl, error: '지원하지 않는 포맷입니다' });
        continue;
      }

      const buf = await attemptDownload(accessToken, item.baseUrl);
      let stored;
      try {
        stored = await storeImage(buf, item.mimeType);
      } catch (err) {
        if (err instanceof StorageValidationError) {
          failed.push({ baseUrl: item.baseUrl, error: err.message });
          continue;
        }
        throw err;
      }
      const dims = imageDimensionsFromBytes(buf) ?? (item.width && item.height ? { width: item.width, height: item.height } : null);
      if (!dims || dims.width < 600 || dims.height < 600) {
        failed.push({
          baseUrl: item.baseUrl,
          error: '이미지가 너무 작거나 크기 정보가 없습니다',
        });
        continue;
      }

      // 카테고리 검증
      let categoryId: string | null = null;
      if (item.categoryId) {
        const found = await db
          .select({ id: schema.imageCategories.id })
          .from(schema.imageCategories)
          .where(eq(schema.imageCategories.id, item.categoryId))
          .limit(1);
        if (found[0]) categoryId = found[0].id;
      }

      const isOfficial = item.isOfficial === true && user.isAdmin;
      const isShared = isOfficial;

      const hashtags = normalizeHashtags(item.hashtags);
      const originalName = (item.filename ?? 'google_photo.jpg').slice(0, 200);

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
      let category: ApiCategory | null = null;
      if (categoryId) {
        const cat = await db
          .select()
          .from(schema.imageCategories)
          .where(eq(schema.imageCategories.id, categoryId))
          .limit(1);
        if (cat[0]) {
          category = {
            id: cat[0].id,
            slug: cat[0].slug,
            name: cat[0].name,
            displayOrder: cat[0].displayOrder,
          };
        }
      }
      imported.push({
        id: row.id,
        uploaderId: row.uploaderId,
        uploaderName: user.displayName,
        originalName: row.originalName,
        contentType: row.contentType,
        width: row.width,
        height: row.height,
        byteSize: row.byteSize,
        isShared: row.isShared,
        isMine: true,
        likeCount: 0,
        isLikedByMe: false,
        isFavoritedByMe: false,
        category,
        hashtags: row.hashtags ?? [],
        isOfficial: row.isOfficial,
        playCount: 0,
        createdAt: row.createdAt.toISOString(),
        url: `/api/v1/images/${row.id}/file`,
      });
    } catch (err) {
      console.error(`Google Photos import failed for ${item.baseUrl}:`, err);
      failed.push({
        baseUrl: item.baseUrl,
        error: err instanceof Error ? err.message : '알 수 없는 오류',
      });
    }
  }

  return c.json({ imported, failed });
});

export default router;
