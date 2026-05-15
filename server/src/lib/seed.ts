import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { schema } from '../db/client.js';

const DEFAULT_CATEGORIES: Array<{ slug: string; name: string; displayOrder: number }> = [
  { slug: 'nature', name: '자연', displayOrder: 10 },
  { slug: 'animals', name: '동물', displayOrder: 20 },
  { slug: 'art', name: '예술', displayOrder: 30 },
  { slug: 'travel', name: '여행', displayOrder: 40 },
  { slug: 'food', name: '음식', displayOrder: 50 },
  { slug: 'abstract', name: '추상', displayOrder: 60 },
];

/**
 * 카테고리가 비어 있으면 기본 카테고리 시드.
 * 부트 시 1회 실행.
 */
export async function seedDefaultCategories(db: Database): Promise<{ seeded: number }> {
  const countRow = (
    await db.execute(sql`SELECT COUNT(*)::int AS c FROM image_categories`)
  ).rows[0] as { c: number } | undefined;
  if ((countRow?.c ?? 0) > 0) return { seeded: 0 };
  await db.insert(schema.imageCategories).values(DEFAULT_CATEGORIES);
  return { seeded: DEFAULT_CATEGORIES.length };
}
