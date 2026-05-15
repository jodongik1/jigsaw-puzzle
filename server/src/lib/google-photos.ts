/**
 * Google Photos Picker API 래퍼.
 *
 * 2025-03-31 이후 photoslibrary.readonly 스코프는 신규/미검증 앱에서 차단됨.
 * 새 표준: Photos Picker API + photospicker.mediaitems.readonly 스코프.
 * 사용자가 Google이 호스팅하는 Picker UI에서 사진을 선택 → 우리 앱은 선택된 사진만 접근 가능.
 *
 * 본 모듈은 fetch를 직접 사용하므로 테스트에서 globalThis.fetch를 mock하면 됨.
 */

const TOKEN_INFO_URL = 'https://www.googleapis.com/oauth2/v1/tokeninfo';
const REQUIRED_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

const GOOGLE_PHOTOS_BASE_URL_HOSTS = new Set([
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'lh6.googleusercontent.com',
  'photos.googleusercontent.com',
]);

export class GooglePhotosError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * 토큰 유효성 + Picker 스코프 검증.
 */
export async function verifyAccessToken(accessToken: string): Promise<void> {
  const res = await fetch(`${TOKEN_INFO_URL}?access_token=${encodeURIComponent(accessToken)}`);
  if (!res.ok) {
    throw new GooglePhotosError(401, 'invalid or expired access token');
  }
  const body = (await res.json()) as { scope?: string };
  const scopes = (body.scope ?? '').split(/\s+/);
  if (!scopes.includes(REQUIRED_SCOPE)) {
    throw new GooglePhotosError(
      403,
      `token does not have ${REQUIRED_SCOPE} scope (got: ${body.scope ?? 'none'})`,
    );
  }
}

/**
 * baseUrl이 Google CDN인지 검증 (SSRF 방어).
 */
export function isAllowedBaseUrl(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== 'https:') return false;
    return GOOGLE_PHOTOS_BASE_URL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Picker API의 baseUrl에서 원본 다운로드.
 *
 * - baseUrl 끝에 "=d" (혹은 "=w<N>-h<N>" 리사이즈) 붙임
 * - Picker API는 Library API와 달리 **Authorization 헤더가 필수**
 */
export async function downloadPickedMediaBytes(
  accessToken: string,
  baseUrl: string,
  options: { maxBytes?: number; resizeTo?: number } = {},
): Promise<Buffer> {
  if (!isAllowedBaseUrl(baseUrl)) {
    throw new GooglePhotosError(400, 'baseUrl is not from Google Photos CDN');
  }
  const url = options.resizeTo
    ? `${baseUrl}=w${options.resizeTo}-h${options.resizeTo}`
    : `${baseUrl}=d`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new GooglePhotosError(res.status, `download failed: ${res.status}`);
  }
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  if (options.maxBytes && buf.byteLength > options.maxBytes) {
    throw new GooglePhotosError(413, `image too large (${buf.byteLength} > ${options.maxBytes})`);
  }
  return buf;
}
