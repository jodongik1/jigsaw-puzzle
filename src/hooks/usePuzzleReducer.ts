import { useReducer } from 'react';
import type { GameAction, GameState, Piece, Puzzle, Rotation } from '../game/types';
import { pieceTargetPosition, shouldSnap } from '../game/snap';

const initialState: GameState = {
  phase: 'idle',
  puzzle: null,
  startedAtMs: null,
  endedAtMs: null,
  pausedAtMs: null,
  totalPausedMs: 0,
  lockedCount: 0,
};

function updatePiece(puzzle: Puzzle, id: number, mutate: (p: Piece) => Piece): Puzzle {
  return {
    ...puzzle,
    pieces: puzzle.pieces.map((p) => (p.id === id ? mutate(p) : p)),
  };
}

function reducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'INIT':
      return {
        ...initialState,
        puzzle: action.puzzle,
        phase: 'idle',
      };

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
      };

    case 'MOVE_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      return {
        ...state,
        puzzle: updatePiece(state.puzzle, action.id, (p) => ({
          ...p,
          x: action.x,
          y: action.y,
        })),
      };
    }

    case 'ROTATE_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      const nextRotation: Rotation = (((piece.rotation + 90) % 360) as Rotation);
      return {
        ...state,
        puzzle: updatePiece(state.puzzle, action.id, (p) => ({ ...p, rotation: nextRotation })),
      };
    }

    case 'LOCK_PIECE': {
      if (!state.puzzle || state.phase !== 'playing') return state;
      const piece = state.puzzle.pieces.find((p) => p.id === action.id);
      if (!piece || piece.isLocked) return state;
      if (!shouldSnap(piece, state.puzzle)) return state;
      const target = pieceTargetPosition(piece, state.puzzle);
      const updated = updatePiece(state.puzzle, action.id, (p) => ({
        ...p,
        x: target.x,
        y: target.y,
        rotation: 0,
        isLocked: true,
      }));
      const lockedCount = state.lockedCount + 1;
      const total = updated.rows * updated.cols;
      if (lockedCount === total) {
        return {
          ...state,
          puzzle: updated,
          lockedCount,
          phase: 'completed',
          endedAtMs: Date.now(),
        };
      }
      return { ...state, puzzle: updated, lockedCount };
    }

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
