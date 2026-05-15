import type { Puzzle } from '../game/types';

const STATE_KEY = 'puzzle.activeGame.v1';
const IMAGE_KEY = 'puzzle.activeImage.v1';

interface ActiveGameSnapshot {
  version: 1;
  puzzle: Omit<Puzzle, 'imageDataUrl'>;
  startedAtMs: number;
  totalPausedMs: number;
  lockedCount: number;
  penaltyMs: number;
  hintUsed: boolean;
  savedAt: number;
}

interface ActiveImage {
  version: 1;
  dataUrl: string;
  width: number;
  height: number;
  puzzleId: string;
}

export interface RestoredActiveGame {
  puzzle: Puzzle;
  startedAtMs: number;
  totalPausedMs: number;
  lockedCount: number;
  penaltyMs: number;
  hintUsed: boolean;
  savedAt: number;
}

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, data: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const activeGameStore = {
  save(args: {
    puzzle: Puzzle;
    startedAtMs: number;
    totalPausedMs: number;
    lockedCount: number;
    penaltyMs: number;
    hintUsed: boolean;
  }): void {
    const { puzzle, ...rest } = args;
    const { imageDataUrl, ...puzzleWithoutImage } = puzzle;
    const snapshot: ActiveGameSnapshot = {
      version: 1,
      puzzle: puzzleWithoutImage,
      ...rest,
      savedAt: Date.now(),
    };
    const image: ActiveImage = {
      version: 1,
      dataUrl: imageDataUrl,
      width: puzzle.imageWidth,
      height: puzzle.imageHeight,
      puzzleId: puzzle.id,
    };
    // 이미지를 먼저 저장 (실패 가능성 높음). 실패하면 둘 다 안 저장.
    if (!safeWriteJson(IMAGE_KEY, image)) {
      activeGameStore.clear();
      return;
    }
    if (!safeWriteJson(STATE_KEY, snapshot)) {
      activeGameStore.clear();
    }
  },

  load(): RestoredActiveGame | null {
    const state = safeReadJson<ActiveGameSnapshot>(STATE_KEY);
    if (!state || state.version !== 1) return null;
    const image = safeReadJson<ActiveImage>(IMAGE_KEY);
    if (!image || image.version !== 1 || image.puzzleId !== state.puzzle.id) {
      // 짝이 맞지 않음 → 청소
      activeGameStore.clear();
      return null;
    }
    const puzzle: Puzzle = {
      ...state.puzzle,
      imageDataUrl: image.dataUrl,
    };
    return {
      puzzle,
      startedAtMs: state.startedAtMs,
      totalPausedMs: state.totalPausedMs,
      lockedCount: state.lockedCount,
      penaltyMs: state.penaltyMs,
      hintUsed: state.hintUsed,
      savedAt: state.savedAt,
    };
  },

  clear(): void {
    try {
      localStorage.removeItem(STATE_KEY);
      localStorage.removeItem(IMAGE_KEY);
    } catch {
      // ignore
    }
  },

  /** 상태만 확인 (이미지 로드 안 함, 가벼움) */
  exists(): boolean {
    return !!safeReadJson<ActiveGameSnapshot>(STATE_KEY);
  },
};
