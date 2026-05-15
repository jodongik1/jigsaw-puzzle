import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { schema } from '../db/client.js';
import { adminEmails } from '../env.js';

const STALE_DAYS = 30;
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6시간

/**
 * 30일 이상 미접속 익명 사용자 + 그 게임 삭제.
 * 외래키 cascade로 games는 자동 정리됨.
 */
export async function cleanupStaleAnonymousUsers(db: Database): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000);
  const result = await db
    .delete(schema.users)
    .where(and(eq(schema.users.isAnonymous, true), lt(schema.users.lastSeenAt, cutoff)))
    .returning({ id: schema.users.id });
  return { deleted: result.length };
}

/**
 * ADMIN_EMAILS 환경변수에 매칭되는 (이메일 소문자 일치) 회원 사용자를 모두 어드민으로 승격.
 * 부트 시 1회 실행 — 재로그인 없이도 admin 권한 부여.
 */
export async function promoteConfiguredAdmins(db: Database): Promise<{ promoted: number }> {
  if (adminEmails.size === 0) return { promoted: 0 };
  const list = Array.from(adminEmails);
  const rows = await db
    .update(schema.users)
    .set({ isAdmin: true })
    .where(
      and(
        eq(schema.users.isAnonymous, false),
        eq(schema.users.isAdmin, false),
        inArray(sql`lower(${schema.users.email})`, list),
      ),
    )
    .returning({ id: schema.users.id, email: schema.users.email });
  return { promoted: rows.length };
}

/**
 * 서버 부트 시 호출 — 비동기로 백그라운드 시작 + 주기적 반복.
 */
export function scheduleCleanup(db: Database): { cancel: () => void } {
  let cancelled = false;
  let timerId: NodeJS.Timeout | null = null;

  async function run() {
    if (cancelled) return;
    try {
      const { deleted } = await cleanupStaleAnonymousUsers(db);
      if (deleted > 0) {
        console.log(`🧹 익명 사용자 ${deleted}명 청소`);
      }
    } catch (err) {
      console.error('cleanup 실패:', err);
    }
    if (!cancelled) {
      timerId = setTimeout(run, CLEANUP_INTERVAL_MS);
    }
  }

  // 부트 후 5초 뒤 첫 실행 (요청 처리에 영향 안 주도록)
  timerId = setTimeout(run, 5000);

  return {
    cancel() {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    },
  };
}

// Unused import 방지 (sql는 미래 SQL 직접 사용 대비)
void sql;
