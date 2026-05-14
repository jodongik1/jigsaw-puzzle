import { env, isGoogleOAuthConfigured } from '../env.js';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified?: boolean;
  name: string;
  picture?: string;
}

export function googleAuthUrl(state: string): string {
  if (!isGoogleOAuthConfigured) {
    throw new Error('Google OAuth not configured');
  }
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: env.GOOGLE_REDIRECT_URL!,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeCodeForProfile(code: string): Promise<GoogleProfile> {
  if (!isGoogleOAuthConfigured) {
    throw new Error('Google OAuth not configured');
  }
  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID!,
    client_secret: env.GOOGLE_CLIENT_SECRET!,
    redirect_uri: env.GOOGLE_REDIRECT_URL!,
    grant_type: 'authorization_code',
  });
  const tokenRes = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${tokenRes.status} ${text}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error('Google did not return access_token');
  }
  const profileRes = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!profileRes.ok) {
    throw new Error(`Google userinfo failed: ${profileRes.status}`);
  }
  const profile = (await profileRes.json()) as {
    sub: string;
    email: string;
    email_verified?: boolean;
    name: string;
    picture?: string;
  };
  return {
    sub: profile.sub,
    email: profile.email,
    emailVerified: profile.email_verified,
    name: profile.name,
    picture: profile.picture,
  };
}
