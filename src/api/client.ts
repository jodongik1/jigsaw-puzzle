import type { ApiError } from '../../shared/api-types';

const API_BASE = '/api/v1';

export class ApiHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError,
  ) {
    super(body.error);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    let body: ApiError = { error: `${res.status} ${res.statusText}` };
    try {
      body = (await res.json()) as ApiError;
    } catch {
      // ignore
    }
    throw new ApiHttpError(res.status, body);
  }
  // 204 등의 경우
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    return undefined as unknown as T;
  }
  return (await res.json()) as T;
}

export function apiPostJson<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
