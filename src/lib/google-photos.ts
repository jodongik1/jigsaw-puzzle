/// <reference types="vite/client" />
/**
 * 클라이언트측 Google Photos Picker API.
 *
 * 흐름:
 *   1. requestPickerAccessToken() — picker 스코프 토큰 발급
 *   2. createPickerSession(token) — 세션 생성, pickerUri 반환
 *   3. window.open(pickerUri) — 사용자 Google UI에서 사진 선택
 *   4. pollPickerSession() — mediaItemsSet=true 까지 폴링
 *   5. listPickedMediaItems() — 선택된 사진 메타 조회
 *   6. 백엔드 /import-google-photos 호출 — 다운로드 + 저장
 *   7. deletePickerSession() — 정리
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';
const PICKER_API = 'https://photospicker.googleapis.com/v1';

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

export async function requestPickerAccessToken(options: { forceConsent?: boolean } = {}): Promise<string> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId || clientId === 'your-google-client-id.apps.googleusercontent.com') {
    throw new GooglePhotosClientError(
      'VITE_GOOGLE_CLIENT_ID가 설정돼 있지 않거나 placeholder입니다. 루트 .env에 실제 client ID를 넣고 vite를 재시작하세요.',
    );
  }
  await loadGoogleIdentityServices();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new GooglePhotosClientError('GIS not available');
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: PICKER_SCOPE,
      callback: (resp) => {
        if (resp.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new GooglePhotosClientError(resp.error ?? '권한 거절됨'));
        }
      },
      error_callback: (err) => {
        const msg =
          err && typeof err === 'object' && 'type' in err
            ? String((err as { type: unknown }).type)
            : '권한 요청 실패';
        reject(new GooglePhotosClientError(msg));
      },
    });
    client.requestAccessToken({ prompt: options.forceConsent ? 'consent' : '' });
  });
}

export interface PickerSession {
  id: string;
  pickerUri: string;
  expireTime: string;
  mediaItemsSet: boolean;
  pollingConfig?: {
    pollInterval?: string; // e.g. "2s"
    timeoutIn?: string; // e.g. "1800s"
  };
}

async function pickerFetch<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${PICKER_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new GooglePhotosClientError(`Picker API ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export function createPickerSession(token: string): Promise<PickerSession> {
  return pickerFetch<PickerSession>(token, '/sessions', { method: 'POST', body: '{}' });
}

export function getPickerSession(token: string, sessionId: string): Promise<PickerSession> {
  return pickerFetch<PickerSession>(token, `/sessions/${sessionId}`);
}

export function deletePickerSession(token: string, sessionId: string): Promise<void> {
  return pickerFetch<void>(token, `/sessions/${sessionId}`, { method: 'DELETE' });
}

export interface PickedMediaItem {
  id: string;
  createTime: string;
  type: 'PHOTO' | 'VIDEO' | 'TYPE_UNSPECIFIED';
  mediaFile: {
    baseUrl: string;
    mimeType: string;
    filename?: string;
    mediaFileMetadata?: {
      width?: string;
      height?: string;
    };
  };
}

interface ListMediaItemsResponse {
  mediaItems?: Array<{
    id: string;
    createTime: string;
    type?: PickedMediaItem['type'];
    mediaFile: PickedMediaItem['mediaFile'];
  }>;
  nextPageToken?: string;
}

export async function listPickedMediaItems(
  token: string,
  sessionId: string,
): Promise<PickedMediaItem[]> {
  const all: PickedMediaItem[] = [];
  let pageToken: string | undefined;
  do {
    const path = `/mediaItems?sessionId=${encodeURIComponent(sessionId)}&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const body = await pickerFetch<ListMediaItemsResponse>(token, path);
    for (const m of body.mediaItems ?? []) {
      if (m.type === 'PHOTO' || m.type === undefined) {
        all.push({
          id: m.id,
          createTime: m.createTime,
          type: m.type ?? 'PHOTO',
          mediaFile: m.mediaFile,
        });
      }
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
  return all;
}

/**
 * 폴링: 사용자가 Picker에서 선택을 완료할 때까지 (mediaItemsSet=true) 또는 timeout까지 대기.
 *
 * @param onTick 매 폴 사이클마다 호출 (취소 신호 확인용)
 */
export async function pollPickerSession(
  token: string,
  sessionId: string,
  options: {
    intervalMs?: number;
    timeoutMs?: number;
    onTick?: () => boolean; // false 반환 시 폴링 중단
  } = {},
): Promise<PickerSession> {
  const interval = options.intervalMs ?? 2000;
  const timeout = options.timeoutMs ?? 5 * 60 * 1000; // 5분
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (options.onTick && options.onTick() === false) {
      throw new GooglePhotosClientError('사용자가 취소했습니다');
    }
    const sess = await getPickerSession(token, sessionId);
    if (sess.mediaItemsSet) return sess;
    // pollingConfig.pollInterval은 "2s" 형태 — 첫 응답 후 적용
    let actualInterval = interval;
    if (sess.pollingConfig?.pollInterval) {
      const m = sess.pollingConfig.pollInterval.match(/^(\d+(?:\.\d+)?)s$/);
      if (m) actualInterval = Math.max(500, Math.floor(parseFloat(m[1]!) * 1000));
    }
    await new Promise((r) => setTimeout(r, actualInterval));
  }
  throw new GooglePhotosClientError('Picker 세션 시간 초과 (5분)');
}

/**
 * 팝업창을 띄우는 유틸. 차단되면 null 반환.
 */
export function openPickerPopup(pickerUri: string): Window | null {
  const w = 480;
  const h = 720;
  const left = window.screenX + (window.outerWidth - w) / 2;
  const top = window.screenY + (window.outerHeight - h) / 2;
  const features = `width=${w},height=${h},left=${left},top=${top},popup=yes,noopener=no,noreferrer=no`;
  const win = window.open(pickerUri, 'puzzle-gpicker', features);
  if (!win) return null;
  try {
    win.focus();
  } catch {
    // ignore
  }
  return win;
}
