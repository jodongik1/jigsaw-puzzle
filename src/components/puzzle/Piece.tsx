import { memo, useRef } from 'react';
import { Group, Shape } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Piece as PieceModel, Puzzle } from '../../game/types';
import { drawPiecePath } from '../../game/geometry';

interface Props {
  piece: PieceModel;
  puzzle: Puzzle;
  image: HTMLImageElement;
  highlightEdge: boolean;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
  onFreeRotate: (id: number, rotation: number) => void;
}

function PieceImpl({
  piece,
  puzzle,
  image,
  highlightEdge,
  onDragStart,
  onDragEnd,
  onRotate,
  onFreeRotate,
}: Props) {
  const pw = puzzle.pieceWidth;
  const ph = puzzle.pieceHeight;
  const offsetX = pw / 2;
  const offsetY = ph / 2;
  const sourcePieceW = puzzle.imageWidth / puzzle.cols;
  const sourcePieceH = puzzle.imageHeight / puzzle.rows;
  const scaleX = pw / sourcePieceW;
  const scaleY = ph / sourcePieceH;

  const groupRef = useRef<Konva.Group>(null);
  const rotatingRef = useRef(false);

  function stageCenter(): { x: number; y: number } | null {
    const group = groupRef.current;
    if (!group) return null;
    const stage = group.getStage();
    if (!stage) return null;
    return stage.container().getBoundingClientRect()
      ? {
          x: group.x() * stage.scaleX() + stage.x(),
          y: group.y() * stage.scaleY() + stage.y(),
        }
      : null;
  }

  function startFreeRotation(initialClientX: number, initialClientY: number, container: HTMLDivElement) {
    const stage = groupRef.current?.getStage();
    if (!stage) return;
    const rect = container.getBoundingClientRect();
    const center = stageCenter();
    if (!center) return;
    const toStage = (clientX: number, clientY: number) => ({
      x: clientX - rect.left,
      y: clientY - rect.top,
    });
    const initial = toStage(initialClientX, initialClientY);
    const startAngle = Math.atan2(initial.y - center.y, initial.x - center.x) * (180 / Math.PI);
    const startRotation = piece.rotation;

    rotatingRef.current = true;

    const onMove = (ev: MouseEvent) => {
      const p = toStage(ev.clientX, ev.clientY);
      const currentAngle = Math.atan2(p.y - center.y, p.x - center.x) * (180 / Math.PI);
      const delta = currentAngle - startAngle;
      onFreeRotate(piece.id, startRotation + delta);
    };
    const onUp = () => {
      rotatingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  return (
    <Group
      ref={groupRef}
      x={piece.x + offsetX}
      y={piece.y + offsetY}
      offsetX={offsetX}
      offsetY={offsetY}
      rotation={piece.rotation}
      draggable={!piece.isLocked}
      listening={!piece.isLocked}
      onMouseDown={(e: KonvaEventObject<MouseEvent>) => {
        if (piece.isLocked) return;
        if (e.evt.shiftKey) {
          e.cancelBubble = true;
          e.evt.preventDefault();
          // 드래그 시작을 막기 위해 즉시 stopDrag
          (e.target as Konva.Node).stopDrag();
          const container = groupRef.current?.getStage()?.container();
          if (container) startFreeRotation(e.evt.clientX, e.evt.clientY, container);
        }
      }}
      onDragStart={(e: KonvaEventObject<DragEvent>) => {
        if (rotatingRef.current || (e.evt as DragEvent & { shiftKey?: boolean }).shiftKey) {
          (e.target as Konva.Node).stopDrag();
          return;
        }
        onDragStart(piece.id);
      }}
      onDragEnd={(e: KonvaEventObject<DragEvent>) => {
        if (rotatingRef.current) return;
        const newX = e.target.x() - offsetX;
        const newY = e.target.y() - offsetY;
        onDragEnd(piece.id, newX, newY);
      }}
      onDblClick={() => {
        if (!piece.isLocked) onRotate(piece.id);
      }}
      onDblTap={() => {
        if (!piece.isLocked) onRotate(piece.id);
      }}
    >
      <Shape
        sceneFunc={(ctx: Konva.Context, shape: Konva.Shape) => {
          const rawCtx = ctx as unknown as CanvasRenderingContext2D;
          drawPiecePath(rawCtx, piece.edges, pw, ph);
          rawCtx.save();
          rawCtx.clip();
          rawCtx.scale(scaleX, scaleY);
          rawCtx.drawImage(image, -piece.col * sourcePieceW, -piece.row * sourcePieceH);
          rawCtx.restore();
          drawPiecePath(rawCtx, piece.edges, pw, ph);
          ctx.strokeShape(shape);
        }}
        hitFunc={(ctx: Konva.Context, shape: Konva.Shape) => {
          drawPiecePath(ctx as unknown as CanvasRenderingContext2D, piece.edges, pw, ph);
          ctx.fillShape(shape);
        }}
        fill="#000"
        stroke={
          piece.isLocked
            ? 'rgba(74, 222, 128, 0.9)'
            : highlightEdge
              ? 'rgba(251, 191, 36, 0.95)'
              : 'rgba(0, 0, 0, 0.55)'
        }
        strokeWidth={piece.isLocked ? 1.5 : highlightEdge ? 2.5 : 1}
        shadowEnabled={!piece.isLocked}
        shadowColor={highlightEdge ? '#fbbf24' : 'black'}
        shadowBlur={highlightEdge ? 12 : 6}
        shadowOpacity={highlightEdge ? 0.55 : 0.35}
        shadowOffsetX={2}
        shadowOffsetY={3}
      />
    </Group>
  );
}

export const Piece = memo(PieceImpl, (prev, next) => {
  return (
    prev.piece.x === next.piece.x &&
    prev.piece.y === next.piece.y &&
    prev.piece.rotation === next.piece.rotation &&
    prev.piece.isLocked === next.piece.isLocked &&
    prev.highlightEdge === next.highlightEdge &&
    prev.image === next.image &&
    prev.puzzle.pieceWidth === next.puzzle.pieceWidth &&
    prev.puzzle.pieceHeight === next.puzzle.pieceHeight
  );
});
