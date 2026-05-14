// 프론트엔드 ↔ 백엔드 공유 API 타입.
// 이 파일은 어떤 런타임 의존성도 가지면 안 됩니다 (양쪽 모두 import 가능해야 함).

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface ApiUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  isAnonymous: boolean;
}

export interface ApiGame {
  id: string;
  pieceCount: number;
  elapsedMs: number;
  stars: Stars;
  score: number;
  rankingDate: string; // YYYY-MM-DD (KST)
  playedAt: string; // ISO timestamp
}

export interface ApiMeResponse {
  user: ApiUser;
}

export interface ApiAnonymousRequest {
  deviceId: string;
}

export interface ApiAnonymousResponse {
  user: ApiUser;
}

export interface ApiSubmitGameRequest {
  pieceCount: number;
  elapsedMs: number;
}

export interface ApiTodayRank {
  rank: number;
  total: number;
}

export interface ApiSubmitGameResponse {
  game: ApiGame;
  todayRank: ApiTodayRank;
}

export interface ApiRankingEntry {
  rank: number;
  userId: string;
  displayName: string;
  isMe: boolean;
  stars: Stars;
  score: number;
  elapsedMs: number;
}

export interface ApiDailyRankingResponse {
  date: string;
  pieceCount: number;
  total: number;
  entries: ApiRankingEntry[];
}

export interface ApiMyRankResponse {
  date: string;
  pieceCount: number;
  total: number;
  myBest: {
    rank: number;
    score: number;
    elapsedMs: number;
    stars: Stars;
  } | null;
}

export interface ApiError {
  error: string;
  details?: unknown;
}

export const PIECE_COUNT_PRESETS = [12, 30, 60, 100] as const;
export type PieceCountPreset = (typeof PIECE_COUNT_PRESETS)[number];
