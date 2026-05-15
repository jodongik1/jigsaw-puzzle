// 프론트엔드 ↔ 백엔드 공유 API 타입.
// 이 파일은 어떤 런타임 의존성도 가지면 안 됩니다 (양쪽 모두 import 가능해야 함).

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface ApiUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  isAnonymous: boolean;
  isAdmin: boolean;
}

export interface ApiGame {
  id: string;
  pieceCount: number;
  elapsedMs: number;
  stars: Stars;
  score: number;
  rankingDate: string; // YYYY-MM-DD (KST)
  playedAt: string; // ISO timestamp
  imageId: string | null;
}

export interface ApiCategory {
  id: string;
  slug: string;
  name: string;
  displayOrder: number;
}

export interface ApiPuzzleImage {
  id: string;
  uploaderId: string;
  uploaderName: string;
  originalName: string | null;
  contentType: string;
  width: number;
  height: number;
  byteSize: number;
  isShared: boolean;
  isMine: boolean;
  likeCount: number;
  isLikedByMe: boolean;
  isFavoritedByMe: boolean;
  category: ApiCategory | null;
  hashtags: string[];
  isOfficial: boolean;
  playCount: number;
  createdAt: string;
  /** 이미지 바이트 URL — 같은 origin 가정, 인증 쿠키 포함 시 동작 */
  url: string;
}

export interface ApiImageSearchResponse {
  items: ApiPuzzleImage[];
  nextCursor: string | null;
}

export interface ApiImageFavoriteResponse {
  favorited: boolean;
}

export interface ApiCategoriesResponse {
  categories: ApiCategory[];
}

export interface ApiImageListResponse {
  total: number;
  images: ApiPuzzleImage[];
  nextCursor?: string | null;
}

export interface ApiImageLikeResponse {
  liked: boolean;
  likeCount: number;
}

export interface ApiMyRecordEntry {
  image: ApiPuzzleImage | null;
  pieceCount: number;
  bestScore: number;
  bestElapsedMs: number;
  bestStars: Stars;
  playedAt: string;
  totalPlays: number;
}

export interface ApiMyRecordsResponse {
  entries: ApiMyRecordEntry[];
}

export interface ApiAdminUserRow {
  id: string;
  displayName: string;
  email: string | null;
  isAnonymous: boolean;
  isAdmin: boolean;
  gameCount: number;
  imageCount: number;
  createdAt: string;
  lastSeenAt: string;
}

export interface ApiAdminUsersResponse {
  total: number;
  users: ApiAdminUserRow[];
}

export interface ApiAdminStats {
  totalUsers: number;
  anonymousUsers: number;
  registeredUsers: number;
  totalGames: number;
  totalImages: number;
  totalSharedImages: number;
  activeUsersToday: number;
  gamesToday: number;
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
  imageId?: string | null;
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
