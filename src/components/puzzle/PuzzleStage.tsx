import { useCallback, useRef, useState } from 'react';
import { Stage } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Puzzle } from '../../game/types';
import { BoardLayer } from './BoardLayer';
import { PiecesLayer } from './PiecesLayer';

interface Props {
  puzzle: Puzzle;
  image: HTMLImageElement;
  hintEnabled: boolean;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
  onFreeRotate: (id: number, rotation: number) => void;
}

const MIN_SCALE = 0.4;
const MAX_SCALE = 2.5;

export function PuzzleStage({
  puzzle,
  image,
  hintEnabled,
  onDragStart,
  onDragEnd,
  onRotate,
  onFreeRotate,
}: Props) {
  const stageRef = useRef<Konva.Stage>(null);
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  const handleWheel = useCallback((e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const factor = 1 + direction * 0.1;
    const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, oldScale * factor));
    const newPos = {
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    };
    setScale(newScale);
    setPos(newPos);
  }, []);

  const handleStageDblClick = useCallback((e: KonvaEventObject<MouseEvent>) => {
    // Stage 자체(빈 영역)을 더블클릭하면 줌/팬 리셋
    if (e.target === stageRef.current) {
      setScale(1);
      setPos({ x: 0, y: 0 });
    }
  }, []);

  return (
    <Stage
      ref={stageRef}
      width={puzzle.stageWidth}
      height={puzzle.stageHeight}
      scaleX={scale}
      scaleY={scale}
      x={pos.x}
      y={pos.y}
      draggable
      onDragEnd={(e: KonvaEventObject<DragEvent>) => {
        if (e.target === stageRef.current) {
          setPos({ x: e.target.x(), y: e.target.y() });
        }
      }}
      onWheel={handleWheel}
      onDblClick={handleStageDblClick}
      onDblTap={handleStageDblClick}
      className="puzzle-stage"
    >
      <BoardLayer puzzle={puzzle} />
      <PiecesLayer
        puzzle={puzzle}
        image={image}
        hintEnabled={hintEnabled}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onRotate={onRotate}
        onFreeRotate={onFreeRotate}
      />
    </Stage>
  );
}
