import type { ApiMyRecordsResponse } from '../../shared/api-types';
import { apiFetch } from './client';

export function fetchMyRecords(): Promise<ApiMyRecordsResponse> {
  return apiFetch<ApiMyRecordsResponse>('/me/games/best');
}
