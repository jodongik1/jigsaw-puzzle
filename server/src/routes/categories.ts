import { Hono } from 'hono';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { HttpError, requireAdmin } from '../middleware/auth.js';
import type { ApiCategoriesResponse, ApiCategory } from '../../../shared/api-types.js';
import type { ImageCategoryRow } from '../db/schema.js';

const router = new Hono();

function toApiCategory(row: ImageCategoryRow): ApiCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    displayOrder: row.displayOrder,
  };
}

router.get('/', async (c) => {
  const rows = await db
    .select()
    .from(schema.imageCategories)
    .orderBy(asc(schema.imageCategories.displayOrder), asc(schema.imageCategories.name));
  const response: ApiCategoriesResponse = { categories: rows.map(toApiCategory) };
  return c.json(response);
});

const createSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug must be lowercase alphanumeric + hyphens'),
  name: z.string().min(1).max(60),
  displayOrder: z.coerce.number().int().optional(),
});

router.post('/', async (c) => {
  requireAdmin(c);
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, 'invalid body', parsed.error.flatten());
  try {
    const inserted = await db
      .insert(schema.imageCategories)
      .values({
        slug: parsed.data.slug,
        name: parsed.data.name,
        displayOrder: parsed.data.displayOrder ?? 100,
      })
      .returning();
    return c.json({ category: toApiCategory(inserted[0]!) });
  } catch (err) {
    if (err instanceof Error && /duplicate key/i.test(err.message)) {
      throw new HttpError(409, 'slug already exists');
    }
    throw err;
  }
});

const patchSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  slug: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9][a-z0-9-]*$/)
    .optional(),
  displayOrder: z.coerce.number().int().optional(),
});

router.patch('/:id', async (c) => {
  requireAdmin(c);
  const id = c.req.param('id');
  const parsed = patchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, 'invalid body');
  const updated = await db
    .update(schema.imageCategories)
    .set({
      name: parsed.data.name,
      slug: parsed.data.slug,
      displayOrder: parsed.data.displayOrder,
    })
    .where(eq(schema.imageCategories.id, id))
    .returning();
  if (!updated[0]) throw new HttpError(404, 'category not found');
  return c.json({ category: toApiCategory(updated[0]) });
});

router.delete('/:id', async (c) => {
  requireAdmin(c);
  const id = c.req.param('id');
  await db.delete(schema.imageCategories).where(eq(schema.imageCategories.id, id));
  return c.json({ ok: true });
});

export default router;
