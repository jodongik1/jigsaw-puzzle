import { SignJWT, jwtVerify } from 'jose';
import { env } from '../env.js';

const SECRET = new TextEncoder().encode(env.JWT_SECRET);
const ALG = 'HS256';

export interface SessionPayload {
  uid: string;
  anon: boolean;
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ uid: payload.uid, anon: payload.anon })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(`${env.SESSION_DAYS}d`)
    .sign(SECRET);
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET, { algorithms: [ALG] });
    if (typeof payload.uid !== 'string' || typeof payload.anon !== 'boolean') return null;
    return { uid: payload.uid, anon: payload.anon };
  } catch {
    return null;
  }
}

/** OAuth state 토큰 (짧은 수명) */
export async function signOAuthState(returnTo: string): Promise<string> {
  return await new SignJWT({ rt: returnTo, kind: 'oauth_state' })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(SECRET);
}

export async function verifyOAuthState(token: string): Promise<{ returnTo: string } | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET, { algorithms: [ALG] });
    if (payload.kind !== 'oauth_state') return null;
    const rt = typeof payload.rt === 'string' ? payload.rt : '/';
    return { returnTo: rt };
  } catch {
    return null;
  }
}
