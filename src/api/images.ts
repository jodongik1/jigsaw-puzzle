import type {
  ApiImageLikeResponse,
  ApiImageListResponse,
  ApiPuzzleImage,
} from '../../shared/api-types';
import { apiFetch, ApiHttpError } from './client';

const BASE = '/api/v1';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
  });
  if (!res.ok) {
    let body: { error: string } = { error: `${res.status} ${res.statusText}` };
    try {
      body = (await res.json()) as { error: string };
    } catch {
      // ignore
    }
    throw new ApiHttpError(res.status, body);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) return undefined as unknown as T;
  return (await res.json()) as T;
}

export async function uploadImage(
  file: File,
  options: { isShared?: boolean } = {},
): Promise<ApiPuzzleImage> {
  const form = new FormData();
  form.set('file', file);
  if (options.isShared) form.set('isShared', 'true');
  const body = await fetchJson<{ image: ApiPuzzleImage }>(`${BASE}/images`, {
    method: 'POST',
    body: form,
    headers: { Origin: window.location.origin },
  });
  return body.image;
}

export function fetchMyImages(): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>('/images/my');
}

export function fetchSharedImages(sort: 'recent' | 'likes' = 'recent'): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>(`/images/shared?sort=${sort}`);
}

export function fetchImage(id: string): Promise<{ image: ApiPuzzleImage }> {
  return apiFetch<{ image: ApiPuzzleImage }>(`/images/${id}`);
}

export function patchImageShared(id: string, isShared: boolean): Promise<{ image: ApiPuzzleImage }> {
  return apiFetch<{ image: ApiPuzzleImage }>(`/images/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ isShared }),
  });
}

export function deleteImage(id: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/images/${id}`, { method: 'DELETE' });
}

export function toggleImageLike(id: string): Promise<ApiImageLikeResponse> {
  return apiFetch<ApiImageLikeResponse>(`/images/${id}/like`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
