import type { ApiAnonymousResponse, ApiMeResponse } from '../../shared/api-types';
import { apiFetch, apiPostJson, ApiHttpError } from './client';

const DEVICE_ID_KEY = 'puzzle.deviceId.v1';

function ensureDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export async function getMe(): Promise<ApiMeResponse | null> {
  try {
    return await apiFetch<ApiMeResponse>('/me');
  } catch (err) {
    if (err instanceof ApiHttpError && err.status === 401) return null;
    throw err;
  }
}

export async function bootstrapAnonymous(): Promise<ApiAnonymousResponse> {
  const deviceId = ensureDeviceId();
  return await apiPostJson<ApiAnonymousResponse>('/auth/anonymous', { deviceId });
}

export async function logout(): Promise<void> {
  await apiPostJson<{ ok: boolean }>('/auth/logout', {});
}

export function googleLoginUrl(returnTo: string = window.location.pathname): string {
  const search = new URLSearchParams({ return_to: returnTo });
  return `/api/v1/auth/google?${search.toString()}`;
}
