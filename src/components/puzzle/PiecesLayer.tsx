import { Layer } from 'react-konva';
import type Konva from 'konva';
import { useRef } from 'react';
import { Piece } from './Piece';
import type { Piece as PieceModel, Puzzle } from '../../game/types';

interface Props {
  puzzle: Puzzle;
  image: HTMLImageElement;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
}

export function PiecesLayer({ puzzle, image, onDragStart, onDragEnd, onRotate }: Props) {
  const layerRef = useRef<Konva.Layer>(null);

  // 잠긴 피스가 가장 아래, 떠있는 피스가 위로 가도록 정렬
  const sorted: PieceModel[] = [...puzzle.pieces].sort((a, b) => {
    if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
    return a.id - b.id;
  });

  return (
    <Layer ref={layerRef}>
      {sorted.map((piece) => (
        <Piece
          key={piece.id}
          piece={piece}
          puzzle={puzzle}
          image={image}
          onDragStart={(id) => {
            onDragStart(id);
            // 드래그 시작 시 해당 피스를 최상단으로
            const node = layerRef.current?.findOne(`#piece-${id}`);
            node?.moveToTop();
          }}
          onDragEnd={onDragEnd}
          onRotate={onRotate}
        />
      ))}
    </Layer>
  );
}
