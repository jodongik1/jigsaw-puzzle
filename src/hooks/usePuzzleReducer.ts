import { useReducer } from 'react';
import type { GameAction, GameState, Piece, Puzzle, Rotation } from '../game/types';
import { isRotationNearZero, pieceTargetPosition, shouldSnap } from '../game/snap';
import { findRoot, tryAttachToNeighbor } from '../game/cluster';

const HINT_PENALTY_MS = 30_000;
const WRONG_DROP_PENALTY_MS = 10_000;

const initialState: GameState = {
  phase: 'idle',
  puzzle: null,
  startedAtMs: null,
  endedAtMs: null,
  pausedAtMs: null,
  totalPausedMs: 0,
  lockedCount: 0,
  penaltyMs: 0,
  hintUsed: false,
};

function updatePuzzlePieces(puzzle: Puzzle, pieces: Piece[]): Puzzle {
  return { ...puzzle, pieces };
}

function updatePiece(pieces: Piece[], id: number, mutate: (p: Piece) => Piece): Piece[] {
  return pieces.map((p) => (p.id === id ? mutate(p) : p));
}

function translateClusterPieces(pieces: Piece[], rootId: number, dx: number, dy: number): Piece[] {
  return pieces.map((p) =>
    findRoot(pieces, p.id) === rootId ? { ...p, x: p.x + dx, y: p.y + dy } : p,
  );
}

function reducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'INIT':
      return {
        ...initialState,
        puzzle: action.puzzle,
        phase: 'idle',
      };

    case 'RESTORE': {
      const totalPieces = action.puzzle.rows * action.puzzle.cols;
      return {
        phase: action.lockedCount >= totalPieces ? 'completed' : 'playing',
        puzzle: action.puzzle,
        startedAtMs: action.startedAtMs,
        endedAtMs: null,
        pausedAtMs: null,
        totalPausedMs: action.totalPausedMs,
        lockedCount: action.lockedCount,
        penaltyMs: action.penaltyMs,
        hintUsed: action.hintUsed,
      };
    }

    case 'START':
      if (!state.puzzle || state.phase !== 'idle') return state;
      return {
        ...state,
        phase: 'playing',
        startedAtMs: action.nowMs,
        endedAtMs: null,
        pausedAtMs: null,
        totalPausedMs: 0,
        lockedCount: 0,
        penaltyMs: 0,
        hintUsed: false,
      };

    case 'MOVE_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      // 클러스터 이동: 같은 클러스터의 모든 unlocked 피스가 같이 움직임
      const root = findRoot(state.puzzle.pieces, piece.id);
      const dx = action.x - piece.x;
      const dy = action.y - piece.y;
      const newPieces = translateClusterPieces(state.puzzle.pieces, root, dx, dy);
      return {
        ...state,
        puzzle: updatePuzzlePieces(state.puzzle, newPieces),
      };
    }

    case 'ROTATE_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      // 클러스터에 속해있으면 클러스터 회전이라 단순하지 않음 → 일단 단일 피스 회전만 허용
      const root = findRoot(state.puzzle.pieces, piece.id);
      const members = state.puzzle.pieces.filter((p) => findRoot(state.puzzle!.pieces, p.id) === root);
      if (members.length > 1) {
        // 클러스터 회전은 미지원 — 무시
        return state;
      }
      const nextRotation: Rotation = (piece.rotation + 90) % 360;
      return {
        ...state,
        puzzle: updatePuzzlePieces(
          state.puzzle,
          updatePiece(state.puzzle.pieces, action.id, (p) => ({ ...p, rotation: nextRotation })),
        ),
      };
    }

    case 'SET_ROTATION': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      const root = findRoot(state.puzzle.pieces, piece.id);
      const members = state.puzzle.pieces.filter((p) => findRoot(state.puzzle!.pieces, p.id) === root);
      if (members.length > 1) return state;
      return {
        ...state,
        puzzle: updatePuzzlePieces(
          state.puzzle,
          updatePiece(state.puzzle.pieces, action.id, (p) => ({ ...p, rotation: action.rotation })),
        ),
      };
    }

    case 'LOCK_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      // 1) 자유 회전이 0에 가까우면 정확한 0으로 정렬
      let pieces = state.puzzle.pieces;
      if (isRotationNearZero(piece.rotation) && piece.rotation !== 0) {
        pieces = updatePiece(pieces, action.id, (p) => ({ ...p, rotation: 0 }));
      }
      // 2) 클러스터링 시도 (보드 흡착보다 먼저)
      const clustered = tryAttachToNeighbor(pieces, action.id, state.puzzle);
      if (clustered) {
        pieces = clustered;
      }
      // 3) 보드 흡착 시도 — 같은 클러스터 전체가 정답 위치에 가까운가?
      const refreshedPiece = pieces.find((p) => p.id === action.id);
      if (!refreshedPiece) return state;
      if (!shouldSnap(refreshedPiece, state.puzzle)) {
        // 흡착 안 됨 → 클러스터링만 한 채로 반환
        return { ...state, puzzle: updatePuzzlePieces(state.puzzle, pieces) };
      }
      // 4) 보드 흡착 — 같은 클러스터의 모든 피스를 정답 위치로 정렬 + 잠금
      const root = findRoot(pieces, action.id);
      const members = pieces.filter((p) => findRoot(pieces, p.id) === root);
      pieces = pieces.map((p) => {
        if (findRoot(pieces, p.id) !== root) return p;
        const target = pieceTargetPosition(p, state.puzzle!);
        return { ...p, x: target.x, y: target.y, rotation: 0, isLocked: true };
      });
      const newLockedCount = state.lockedCount + members.filter((m) => !m.isLocked).length;
      const total = state.puzzle.rows * state.puzzle.cols;
      const updated = updatePuzzlePieces(state.puzzle, pieces);
      if (newLockedCount === total) {
        return {
          ...state,
          puzzle: updated,
          lockedCount: newLockedCount,
          phase: 'completed',
          endedAtMs: Date.now(),
        };
      }
      return { ...state, puzzle: updated, lockedCount: newLockedCount };
    }

    case 'PENALTY_WRONG_DROP':
      if (state.phase !== 'playing') return state;
      return { ...state, penaltyMs: state.penaltyMs + WRONG_DROP_PENALTY_MS };

    case 'USE_HINT':
      if (state.phase !== 'playing' || state.hintUsed) return state;
      return { ...state, hintUsed: true, penaltyMs: state.penaltyMs + HINT_PENALTY_MS };

    case 'PAUSE':
      if (state.phase !== 'playing') return state;
      return { ...state, phase: 'paused', pausedAtMs: action.nowMs };

    case 'RESUME': {
      if (state.phase !== 'paused' || state.pausedAtMs == null) return state;
      const addedPause = action.nowMs - state.pausedAtMs;
      return {
        ...state,
        phase: 'playing',
        pausedAtMs: null,
        totalPausedMs: state.totalPausedMs + addedPause,
      };
    }

    case 'COMPLETE':
      if (state.phase === 'completed') return state;
      return { ...state, phase: 'completed', endedAtMs: action.nowMs };

    case 'RESET':
      return initialState;

    default:
      return state;
  }
}

export function usePuzzleReducer() {
  return useReducer(reducer, initialState);
}

export function effectiveElapsedMs(state: GameState, nowMs: number): number {
  if (state.startedAtMs == null) return 0;
  const end = state.endedAtMs ?? (state.phase === 'paused' ? state.pausedAtMs! : nowMs);
  const pauseExtra =
    state.phase === 'paused' && state.pausedAtMs != null && state.endedAtMs == null
      ? 0
      : state.totalPausedMs;
  return Math.max(0, end - state.startedAtMs - pauseExtra);
}

/** 펜널티 포함한 점수용 시간 */
export function scoredElapsedMs(state: GameState, nowMs: number): number {
  return effectiveElapsedMs(state, nowMs) + state.penaltyMs;
}
