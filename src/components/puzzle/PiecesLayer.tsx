import { Layer } from 'react-konva';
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
  // 잠긴 피스가 가장 아래, 떠있는 피스가 위로. 같은 그룹 내에선 id 순.
  const sorted: PieceModel[] = [...puzzle.pieces].sort((a, b) => {
    if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
    return a.id - b.id;
  });

  return (
    <Layer>
      {sorted.map((piece) => (
        <Piece
          key={piece.id}
          piece={piece}
          puzzle={puzzle}
          image={image}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onRotate={onRotate}
        />
      ))}
    </Layer>
  );
}
