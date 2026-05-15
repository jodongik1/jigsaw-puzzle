import { Layer } from 'react-konva';
import { Piece } from './Piece';
import type { Piece as PieceModel, Puzzle } from '../../game/types';

interface Props {
  puzzle: Puzzle;
  image: HTMLImageElement;
  hintEnabled: boolean;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
  onFreeRotate: (id: number, rotation: number) => void;
}

function isEdgePiece(p: PieceModel): boolean {
  return p.edges.top === 'flat' || p.edges.right === 'flat' || p.edges.bottom === 'flat' || p.edges.left === 'flat';
}

export function PiecesLayer({
  puzzle,
  image,
  hintEnabled,
  onDragStart,
  onDragEnd,
  onRotate,
  onFreeRotate,
}: Props) {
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
          highlightEdge={hintEnabled && !piece.isLocked && isEdgePiece(piece)}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onRotate={onRotate}
          onFreeRotate={onFreeRotate}
        />
      ))}
    </Layer>
  );
}
