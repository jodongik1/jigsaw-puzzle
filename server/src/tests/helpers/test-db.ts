import { PGlite } from '@electric-sql/pglite';
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { _setDbForTests, schema, type Database } from '../../db/client.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface TestDbHandle {
  db: Database;
  client: PGlite;
  reset(): Promise<void>;
  destroy(): Promise<void>;
}

/**
 * pglite 인-메모리 Postgres + 마이그레이션 적용 + 전역 db 오버라이드.
 * 각 테스트 파일이 setup/teardown에서 사용.
 */
export async function createTestDb(): Promise<TestDbHandle> {
  const client = new PGlite();
  const db = pgliteDrizzle(client, { schema }) as unknown as Database;
  const migrationsFolder = resolve(__dirname, '..', '..', 'db', 'migrations');
  await migrate(db as never, { migrationsFolder });
  _setDbForTests(db);

  return {
    db,
    client,
    async reset() {
      // 모든 테이블 truncate (cascade)
      await client.query(
        'TRUNCATE TABLE games, image_likes, image_favorites, puzzle_images, image_categories, users RESTART IDENTITY CASCADE',
      );
    },
    async destroy() {
      await client.close();
    },
  };
}
