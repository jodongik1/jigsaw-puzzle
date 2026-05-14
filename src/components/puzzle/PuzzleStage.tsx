import { Stage } from 'react-konva';
import type { Puzzle } from '../../game/types';
import { BoardLayer } from './BoardLayer';
import { PiecesLayer } from './PiecesLayer';

interface Props {
  puzzle: Puzzle;
  image: HTMLImageElement;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
}

export function PuzzleStage({ puzzle, image, onDragStart, onDragEnd, onRotate }: Props) {
  return (
    <Stage width={puzzle.stageWidth} height={puzzle.stageHeight} className="puzzle-stage">
      <BoardLayer puzzle={puzzle} />
      <PiecesLayer
        puzzle={puzzle}
        image={image}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onRotate={onRotate}
      />
    </Stage>
  );
}
