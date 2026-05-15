import { Hono } from 'hono';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { signSession, signOAuthState, verifyOAuthState } from '../lib/jwt.js';
import { setSessionCookie, clearSessionCookie } from '../lib/cookie.js';
import { exchangeCodeForProfile, googleAuthUrl } from '../lib/google.js';
import { generateAnonymousNickname } from '../lib/nickname.js';
import { isGoogleOAuthConfigured, env, isAdminEmail } from '../env.js';
import { HttpError } from '../middleware/auth.js';
import type { ApiAnonymousResponse, ApiUser } from '../../../shared/api-types.js';
import type { UserRow } from '../db/schema.js';

const router = new Hono();

const anonymousSchema = z.object({
  deviceId: z.string().min(1).max(128),
});

function toApiUser(row: UserRow): ApiUser {
  return {
    id: row.id,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    isAnonymous: row.isAnonymous,
    isAdmin: row.isAdmin,
  };
}

router.post('/anonymous', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = anonymousSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, 'invalid request', parsed.error.flatten());
  }
  const { deviceId } = parsed.data;

  const existing = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.deviceId, deviceId))
    .limit(1);

  let user: UserRow;
  if (existing[0] && existing[0].isAnonymous) {
    user = existing[0];
    await db
      .update(schema.users)
      .set({ lastSeenAt: new Date() })
      .where(eq(schema.users.id, user.id));
  } else {
    const inserted = await db
      .insert(schema.users)
      .values({
        displayName: generateAnonymousNickname(),
        isAnonymous: true,
        deviceId,
      })
      .returning();
    user = inserted[0]!;
  }
  const token = await signSession({ uid: user.id, anon: true });
  setSessionCookie(c, token);
  const response: ApiAnonymousResponse = { user: toApiUser(user) };
  return c.json(response);
});

router.get('/google', async (c) => {
  if (!isGoogleOAuthConfigured) {
    throw new HttpError(503, 'Google OAuth is not configured on this server');
  }
  const returnTo = c.req.query('return_to') ?? '/';
  const state = await signOAuthState(returnTo);
  return c.redirect(googleAuthUrl(state), 302);
});

router.get('/google/callback', async (c) => {
  if (!isGoogleOAuthConfigured) {
    throw new HttpError(503, 'Google OAuth is not configured on this server');
  }
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!code || !state) {
    throw new HttpError(400, 'missing code or state');
  }
  const stateData = await verifyOAuthState(state);
  if (!stateData) {
    throw new HttpError(400, 'invalid or expired state');
  }
  let profile;
  try {
    profile = await exchangeCodeForProfile(code);
  } catch (err) {
    console.error('Google OAuth exchange failed:', err);
    throw new HttpError(502, 'Google authentication failed');
  }

  const shouldBeAdmin = isAdminEmail(profile.email);

  const found = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.googleSub, profile.sub))
    .limit(1);

  let user: UserRow;
  if (found[0]) {
    const updated = await db
      .update(schema.users)
      .set({
        email: profile.email,
        displayName: profile.name,
        avatarUrl: profile.picture ?? null,
        isAdmin: shouldBeAdmin || found[0].isAdmin,
        lastSeenAt: new Date(),
      })
      .where(eq(schema.users.id, found[0].id))
      .returning();
    user = updated[0]!;
  } else {
    const inserted = await db
      .insert(schema.users)
      .values({
        googleSub: profile.sub,
        email: profile.email,
        displayName: profile.name,
        avatarUrl: profile.picture ?? null,
        isAnonymous: false,
        isAdmin: shouldBeAdmin,
      })
      .returning();
    user = inserted[0]!;
  }

  // 익명 → 회원 병합: 게임 + 이미지 이관
  const anonUser = c.get('user');
  if (anonUser && anonUser.isAnonymous && anonUser.id !== user.id) {
    await db
      .update(schema.games)
      .set({ userId: user.id })
      .where(eq(schema.games.userId, anonUser.id));
    await db
      .update(schema.puzzleImages)
      .set({ uploaderId: user.id })
      .where(eq(schema.puzzleImages.uploaderId, anonUser.id));
    await db
      .update(schema.imageLikes)
      .set({ userId: user.id })
      .where(eq(schema.imageLikes.userId, anonUser.id));
    await db.delete(schema.users).where(eq(schema.users.id, anonUser.id));
  }

  const token = await signSession({ uid: user.id, anon: false });
  setSessionCookie(c, token);

  const safeReturn = stateData.returnTo.startsWith('/') ? stateData.returnTo : '/';
  return c.redirect(`${env.WEB_BASE_URL}${safeReturn}`, 302);
});

router.post('/logout', (c) => {
  clearSessionCookie(c);
  return c.json({ ok: true });
});

export default router;
