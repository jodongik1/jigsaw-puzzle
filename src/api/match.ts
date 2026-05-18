import type {
  ApiDiscoverResponse,
  ApiMyMatchesResponse,
  ApiLocationRequest,
} from '../../shared/api-types';
import { apiFetch } from './client';

export function fetchDiscover(
  tab: 'ranking' | 'recent' | 'nearby',
  limit = 50,
): Promise<ApiDiscoverResponse> {
  return apiFetch<ApiDiscoverResponse>(`/users/discover?tab=${tab}&limit=${limit}`);
}

export function fetchMyMatches(cursor?: string): Promise<ApiMyMatchesResponse> {
  const qs = new URLSearchParams();
  if (cursor) qs.set('cursor', cursor);
  const tail = qs.toString();
  return apiFetch<ApiMyMatchesResponse>(`/me/matches${tail ? `?${tail}` : ''}`);
}

export function updateLocation(req: ApiLocationRequest): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/me/location`, {
    method: 'PATCH',
    body: JSON.stringify(req),
  });
}
