/**
 * Google Photos Library API wrapper.
 * 본 모듈은 fetch를 직접 사용하므로 테스트에서 globalThis.fetch를 mock하면 됨.
 */

const TOKEN_INFO_URL = 'https://www.googleapis.com/oauth2/v1/tokeninfo';
const PHOTOS_API = 'https://photoslibrary.googleapis.com/v1';
const REQUIRED_SCOPE = 'https://www.googleapis.com/auth/photoslibrary.readonly';

export interface GoogleMediaItem {
  id: string;
  baseUrl: string;
  filename?: string;
  mimeType?: string;
  mediaMetadata?: { width?: string; height?: string };
}

export class GooglePhotosError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * 토큰 유효성 + 스코프 검증.
 * 만료/scope 불일치 시 throw.
 */
export async function verifyAccessToken(accessToken: string): Promise<void> {
  const res = await fetch(`${TOKEN_INFO_URL}?access_token=${encodeURIComponent(accessToken)}`);
  if (!res.ok) {
    throw new GooglePhotosError(401, 'invalid or expired access token');
  }
  const body = (await res.json()) as { scope?: string; expires_in?: number };
  const scopes = (body.scope ?? '').split(/\s+/);
  if (!scopes.includes(REQUIRED_SCOPE)) {
    throw new GooglePhotosError(403, 'token does not have photoslibrary.readonly scope');
  }
}

export async function getMediaItem(accessToken: string, id: string): Promise<GoogleMediaItem> {
  const res = await fetch(`${PHOTOS_API}/mediaItems/${id}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new GooglePhotosError(res.status, `mediaItems/${id} failed: ${res.status}`);
  }
  return (await res.json()) as GoogleMediaItem;
}

/**
 * baseUrl=d로 원본 다운로드. 너무 크면 호출자가 별도 폴백 처리.
 */
export async function downloadMediaBytes(
  baseUrl: string,
  options: { maxBytes?: number; resizeTo?: number } = {},
): Promise<Buffer> {
  const url = options.resizeTo
    ? `${baseUrl}=w${options.resizeTo}-h${options.resizeTo}`
    : `${baseUrl}=d`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new GooglePhotosError(res.status, `download failed: ${res.status}`);
  }
  // ArrayBuffer로 받음
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  if (options.maxBytes && buf.byteLength > options.maxBytes) {
    throw new GooglePhotosError(413, `image too large (${buf.byteLength} > ${options.maxBytes})`);
  }
  return buf;
}
