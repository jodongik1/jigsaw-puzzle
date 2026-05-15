import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { env } from '../env.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
export { schema };

let _db: Database | null = null;
let _pool: pg.Pool | null = null;

function init(): Database {
  if (_db) return _db;
  _pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  _db = drizzle(_pool, { schema });
  return _db;
}

/**
 * 라우트/미들웨어 코드는 `import { db }`로 쓰지만,
 * 실제 접근 시점에 lazy 초기화. 테스트에서 `_setDbForTests`로 override 가능.
 */
export const db: Database = new Proxy({} as Database, {
  get(_t, prop, recv) {
    return Reflect.get(init() as object, prop, recv);
  },
});

export function _setDbForTests(testDb: Database): void {
  _db = testDb;
}

export async function closeDb(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
    _db = null;
  }
}
