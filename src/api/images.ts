import type {
  ApiCategoriesResponse,
  ApiImageFavoriteResponse,
  ApiImageLikeResponse,
  ApiImageListResponse,
  ApiImageSearchResponse,
  ApiPuzzleImage,
} from '../../shared/api-types';
import { apiFetch, ApiHttpError } from './client';

const BASE = '/api/v1';

async function fetchJsonRaw<T>(url: string, init?: RequestInit): Promise<T> {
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

export interface UploadOptions {
  isShared?: boolean;
  isOfficial?: boolean;
  categoryId?: string;
  hashtags?: string;
}

export async function uploadImage(file: File, options: UploadOptions = {}): Promise<ApiPuzzleImage> {
  const form = new FormData();
  form.set('file', file);
  if (options.isShared) form.set('isShared', 'true');
  if (options.isOfficial) form.set('isOfficial', 'true');
  if (options.categoryId) form.set('categoryId', options.categoryId);
  if (options.hashtags) form.set('hashtags', options.hashtags);
  const body = await fetchJsonRaw<{ image: ApiPuzzleImage }>(`${BASE}/images`, {
    method: 'POST',
    body: form,
    headers: { Origin: window.location.origin },
  });
  return body.image;
}

export function fetchMyImages(): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>('/images/my');
}

export function fetchSharedImages(): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>('/images/shared');
}

export interface SearchParams {
  q?: string;
  categoryId?: string;
  tag?: string;
  sort?: 'recent' | 'likes' | 'popular';
  official?: 'true' | 'false' | 'all';
  cursor?: string;
  limit?: number;
}

export function searchImages(params: SearchParams = {}): Promise<ApiImageSearchResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.categoryId) search.set('categoryId', params.categoryId);
  if (params.tag) search.set('tag', params.tag);
  if (params.sort) search.set('sort', params.sort);
  if (params.official) search.set('official', params.official);
  if (params.cursor) search.set('cursor', params.cursor);
  if (params.limit) search.set('limit', String(params.limit));
  return apiFetch<ApiImageSearchResponse>(`/images/search?${search.toString()}`);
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

export function toggleImageFavorite(id: string): Promise<ApiImageFavoriteResponse> {
  return apiFetch<ApiImageFavoriteResponse>(`/images/${id}/favorite`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function fetchMyFavorites(): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>('/me/favorites');
}

export function fetchCategories(): Promise<ApiCategoriesResponse> {
  return apiFetch<ApiCategoriesResponse>('/categories');
}
