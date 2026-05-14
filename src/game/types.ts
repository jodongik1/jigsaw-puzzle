export type EdgeKind = 'flat' | 'tab' | 'slot';

export interface PieceEdges {
  top: EdgeKind;
  right: EdgeKind;
  bottom: EdgeKind;
  left: EdgeKind;
}

export type Rotation = 0 | 90 | 180 | 270;

export interface Piece {
  id: number;
  row: number;
  col: number;
  edges: PieceEdges;
  x: number;
  y: number;
  rotation: Rotation;
  isLocked: boolean;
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
}

export type GameAction =
  | { type: 'INIT'; puzzle: Puzzle }
  | { type: 'START'; nowMs: number }
  | { type: 'MOVE_PIECE'; id: number; x: number; y: number }
  | { type: 'ROTATE_PIECE'; id: number }
  | { type: 'LOCK_PIECE'; id: number }
  | { type: 'PAUSE'; nowMs: number }
  | { type: 'RESUME'; nowMs: number }
  | { type: 'COMPLETE'; nowMs: number }
  | { type: 'RESET' };

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface Result {
  pieceCount: number;
  startedAtMs: number;
  endedAtMs: number;
  elapsedMs: number;
  stars: Stars;
  score: number;
}

export interface RecordEntry {
  id: string;
  dateIso: string;
  pieceCount: number;
  elapsedMs: number;
  stars: Stars;
  score: number;
}
