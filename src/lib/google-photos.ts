/// <reference types="vite/client" />
/**
 * 클라이언트측 Google Identity Services + Photos Library 호출.
 * 백엔드의 import 엔드포인트와 연동.
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const PHOTOS_SCOPE = 'https://www.googleapis.com/auth/photoslibrary.readonly';
const PHOTOS_API = 'https://photoslibrary.googleapis.com/v1';

let gisLoadPromise: Promise<void> | null = null;

interface GoogleAccountsOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (resp: { access_token?: string; error?: string }) => void;
    error_callback?: (err: unknown) => void;
  }): { requestAccessToken: (opts?: { prompt?: string }) => void };
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleAccountsOAuth2 } };
  }
}

export interface GooglePhotoItem {
  id: string;
  baseUrl: string;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
}

export class GooglePhotosClientError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export function loadGoogleIdentityServices(): Promise<void> {
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new GooglePhotosClientError('Google Identity Services script load failed'));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

export async function requestPhotosAccessToken(): Promise<string> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new GooglePhotosClientError(
      'VITE_GOOGLE_CLIENT_ID 환경변수가 설정돼 있지 않습니다. server/.env가 아닌 puzzle/.env에 VITE_GOOGLE_CLIENT_ID=... 추가가 필요합니다.',
    );
  }
  await loadGoogleIdentityServices();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new GooglePhotosClientError('GIS not available');
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: PHOTOS_SCOPE,
      callback: (resp) => {
        if (resp.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new GooglePhotosClientError(resp.error ?? '권한 거절됨'));
        }
      },
      error_callback: (err) => {
        const msg = err && typeof err === 'object' && 'type' in err ? String((err as { type: unknown }).type) : '권한 요청 실패';
        reject(new GooglePhotosClientError(msg));
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

interface MediaItemsListResponse {
  mediaItems?: Array<{
    id: string;
    baseUrl: string;
    filename: string;
    mimeType: string;
    mediaMetadata?: { width?: string; height?: string };
  }>;
  nextPageToken?: string;
}

export async function listRecentPhotos(
  accessToken: string,
  pageSize = 50,
): Promise<GooglePhotoItem[]> {
  const res = await fetch(`${PHOTOS_API}/mediaItems?pageSize=${pageSize}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new GooglePhotosClientError(`Google Photos API ${res.status}: ${text.slice(0, 200)}`);
  }
  const body = (await res.json()) as MediaItemsListResponse;
  const items = body.mediaItems ?? [];
  return items
    .filter((m) => m.mimeType?.startsWith('image/'))
    .map((m) => ({
      id: m.id,
      baseUrl: m.baseUrl,
      filename: m.filename,
      mimeType: m.mimeType,
      width: Number(m.mediaMetadata?.width ?? 0),
      height: Number(m.mediaMetadata?.height ?? 0),
    }));
}
