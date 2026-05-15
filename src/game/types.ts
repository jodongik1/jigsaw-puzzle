export type EdgeKind = 'flat' | 'tab' | 'slot';

export interface PieceEdges {
  top: EdgeKind;
  right: EdgeKind;
  bottom: EdgeKind;
  left: EdgeKind;
}

/** 0~360 사이 실수 (자유 각도). 시작 시엔 0/90/180/270 중 하나. */
export type Rotation = number;

export interface Piece {
  id: number;
  row: number;
  col: number;
  edges: PieceEdges;
  x: number;
  y: number;
  rotation: Rotation;
  isLocked: boolean;
  /** Union-Find: 같은 클러스터의 피스끼리 같은 id를 가짐. 초기값은 자기 id. */
  clusterId: number;
}

export interface Puzzle {
  id: string;
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
  rows: number;
  cols: number;
  pieceWidth: number;
  pieceHeight: number;
  boardOriginX: number;
  boardOriginY: number;
  stageWidth: number;
  stageHeight: number;
  pieces: Piece[];
  seed: number;
}

export type GamePhase = 'idle' | 'playing' | 'paused' | 'completed';

export interface GameState {
  phase: GamePhase;
  puzzle: Puzzle | null;
  startedAtMs: number | null;
  endedAtMs: number | null;
  pausedAtMs: number | null;
  totalPausedMs: number;
  lockedCount: number;
  /** 펜널티 누적 (잘못된 위치, 힌트 등) */
  penaltyMs: number;
  hintUsed: boolean;
}

export type GameAction =
  | { type: 'INIT'; puzzle: Puzzle }
  | {
      type: 'RESTORE';
      puzzle: Puzzle;
      startedAtMs: number;
      totalPausedMs: number;
      lockedCount: number;
      penaltyMs: number;
      hintUsed: boolean;
    }
  | { type: 'START'; nowMs: number }
  | { type: 'MOVE_PIECE'; id: number; x: number; y: number }
  | { type: 'ROTATE_PIECE'; id: number }
  | { type: 'SET_ROTATION'; id: number; rotation: number }
  | { type: 'LOCK_PIECE'; id: number }
  | { type: 'PENALTY_WRONG_DROP' }
  | { type: 'USE_HINT' }
  | { type: 'PAUSE'; nowMs: number }
  | { type: 'RESUME'; nowMs: number }
  | { type: 'COMPLETE'; nowMs: number }
  | { type: 'RESET' };

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface Result {
  pieceCount: number;
  startedAtMs: number;
  endedAtMs: number;
  /** 실제 흐른 시간 (펜널티 미반영) */
  elapsedMs: number;
  /** 펜널티 (잘못된 드롭 + 힌트) */
  penaltyMs: number;
  /** 펜널티 포함 — 점수 계산에 사용된 값 */
  scoredMs: number;
  stars: Stars;
  score: number;
  hintUsed: boolean;
}

export interface RecordEntry {
  id: string;
  dateIso: string;
  pieceCount: number;
  elapsedMs: number;
  stars: Stars;
  score: number;
}
