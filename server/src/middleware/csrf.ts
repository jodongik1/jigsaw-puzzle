import type { MiddlewareHandler } from 'hono';
import { env } from '../env.js';
import { HttpError } from './auth.js';

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Origin/Referer 기반 CSRF 방어.
 * 상태변경 요청에 대해 Origin 또는 Referer 헤더가 WEB_BASE_URL과 일치해야 함.
 *
 * 예외:
 * - GET 요청 전부
 * - /api/v1/auth/google/callback (Google이 이쪽으로 리다이렉트 — Origin 헤더 없음)
 */
export const csrfGuard: MiddlewareHandler = async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (!STATE_CHANGING.has(method)) return next();
  // OAuth 콜백은 우회 (Google 도메인에서 옴, state JWT로 보호)
  const path = new URL(c.req.url).pathname;
  if (path === '/api/v1/auth/google/callback') return next();

  const origin = c.req.header('Origin');
  const referer = c.req.header('Referer');
  if (origin && originMatches(origin)) return next();
  if (referer && originMatches(refererOrigin(referer))) return next();

  throw new HttpError(403, 'CSRF check failed: invalid Origin/Referer');
};

function originMatches(value: string): boolean {
  try {
    const u = new URL(value);
    const expected = new URL(env.WEB_BASE_URL);
    return u.protocol === expected.protocol && u.host === expected.host;
  } catch {
    return false;
  }
}

function refererOrigin(referer: string): string {
  try {
    const u = new URL(referer);
    return `${u.protocol}//${u.host}`;
  } catch {
    return '';
  }
}
