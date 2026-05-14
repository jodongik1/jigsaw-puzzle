import type {
  ApiDailyRankingResponse,
  ApiMyRankResponse,
  ApiSubmitGameRequest,
  ApiSubmitGameResponse,
} from '../../shared/api-types';
import { apiFetch, apiPostJson } from './client';

export function submitGame(req: ApiSubmitGameRequest): Promise<ApiSubmitGameResponse> {
  return apiPostJson<ApiSubmitGameResponse>('/games', req);
}

export function fetchDailyRanking(pieceCount: number, limit = 50): Promise<ApiDailyRankingResponse> {
  return apiFetch<ApiDailyRankingResponse>(`/rankings/daily?pieceCount=${pieceCount}&limit=${limit}`);
}

export function fetchMyRank(pieceCount: number): Promise<ApiMyRankResponse> {
  return apiFetch<ApiMyRankResponse>(`/rankings/me?pieceCount=${pieceCount}`);
}
