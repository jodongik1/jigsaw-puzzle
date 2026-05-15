import type {
  ApiAdminStats,
  ApiAdminUsersResponse,
  ApiImageListResponse,
  ApiPuzzleImage,
} from '../../shared/api-types';
import { apiFetch } from './client';

export function fetchAdminStats(): Promise<ApiAdminStats> {
  return apiFetch<ApiAdminStats>('/admin/stats');
}

export function fetchAdminUsers(q?: string): Promise<ApiAdminUsersResponse> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  const qs = params.toString();
  return apiFetch<ApiAdminUsersResponse>(`/admin/users${qs ? `?${qs}` : ''}`);
}

export function fetchAdminImages(
  status: 'all' | 'shared' | 'private' | 'deleted' = 'all',
): Promise<ApiImageListResponse> {
  return apiFetch<ApiImageListResponse>(`/admin/images?status=${status}`);
}

export function adminPatchImage(
  id: string,
  patch: { isShared?: boolean; isDeleted?: boolean },
): Promise<{ ok: boolean; image: ApiPuzzleImage }> {
  return apiFetch<{ ok: boolean; image: ApiPuzzleImage }>(`/admin/images/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}
