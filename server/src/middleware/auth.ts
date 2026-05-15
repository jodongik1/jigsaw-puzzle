import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { verifySession } from '../lib/jwt.js';
import { env } from '../env.js';
import type { UserRow } from '../db/schema.js';

declare module 'hono' {
  interface ContextVariableMap {
    user: UserRow | null;
  }
}

/**
 * 세션 쿠키를 읽어서 현재 사용자를 context에 부착.
 * 인증 실패는 401을 던지지 않음 — 라우트에서 필요시 requireUser 사용.
 */
export const sessionMiddleware: MiddlewareHandler = async (c, next) => {
  const token = getCookie(c, env.SESSION_COOKIE_NAME);
  if (!token) {
    c.set('user', null);
    return next();
  }
  const payload = await verifySession(token);
  if (!payload) {
    c.set('user', null);
    return next();
  }
  const found = await db.select().from(schema.users).where(eq(schema.users.id, payload.uid)).limit(1);
  const user = found[0] ?? null;
  c.set('user', user);
  return next();
};

/** 라우트에서 인증 필요 시 호출 */
export function requireUser(c: Context): UserRow {
  const user = c.get('user');
  if (!user) {
    throw new HttpError(401, 'authentication required');
  }
  return user;
}

/** 어드민만 진입 가능 */
export function requireAdmin(c: Context): UserRow {
  const user = requireUser(c);
  if (!user.isAdmin) {
    throw new HttpError(403, 'admin only');
  }
  return user;
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly bodyMessage: string,
    public readonly details?: unknown,
  ) {
    super(bodyMessage);
  }
}
