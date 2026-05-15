import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Result } from '../game/types';

export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
}

interface GameContextValue {
  image: PreparedImage | null;
  setImage: (img: PreparedImage | null) => void;
  imageId: string | null;
  setImageId: (id: string | null) => void;
  pieceCount: number | null;
  setPieceCount: (n: number | null) => void;
  result: Result | null;
  setResult: (r: Result | null) => void;
  reset: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [imageId, setImageId] = useState<string | null>(null);
  const [pieceCount, setPieceCount] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const value = useMemo<GameContextValue>(
    () => ({
      image,
      setImage,
      imageId,
      setImageId,
      pieceCount,
      setPieceCount,
      result,
      setResult,
      reset() {
        setImage(null);
        setImageId(null);
        setPieceCount(null);
        setResult(null);
      },
    }),
    [image, imageId, pieceCount, result],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGameContext(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGameContext must be used within GameProvider');
  return ctx;
}
