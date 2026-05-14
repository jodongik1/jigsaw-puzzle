import { memo, useRef, useEffect } from 'react';
import { Group, Shape } from 'react-konva';
import type Konva from 'konva';
import type { Piece as PieceModel, Puzzle } from '../../game/types';
import { drawPiecePath, piecePathBounds } from '../../game/geometry';

interface Props {
  piece: PieceModel;
  puzzle: Puzzle;
  image: HTMLImageElement;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
}

function PieceImpl({ piece, puzzle, image, onDragStart, onDragEnd, onRotate }: Props) {
  const groupRef = useRef<Konva.Group>(null);
  const shapeRef = useRef<Konva.Shape>(null);
  const pw = puzzle.pieceWidth;
  const ph = puzzle.pieceHeight;
  const offsetX = pw / 2;
  const offsetY = ph / 2;
  const bounds = piecePathBounds(piece.edges, pw, ph);

  useEffect(() => {
    // 캐시: 피스 모양을 비트맵으로 캐싱해서 드래그 성능 확보
    if (shapeRef.current) {
      shapeRef.current.cache({
        x: bounds.minX - 2,
        y: bounds.minY - 2,
        width: bounds.maxX - bounds.minX + 4,
        height: bounds.maxY - bounds.minY + 4,
      });
      shapeRef.current.getLayer()?.batchDraw();
    }
  }, [piece.edges, pw, ph, image, bounds.minX, bounds.minY, bounds.maxX, bounds.maxY]);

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
      onDragStart={() => onDragStart(piece.id)}
      onDragEnd={(e) => {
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
        ref={shapeRef}
        sceneFunc={(ctx, shape) => {
          drawPiecePath(ctx as unknown as CanvasRenderingContext2D, piece.edges, pw, ph);
          const rawCtx = ctx as unknown as CanvasRenderingContext2D;
          rawCtx.save();
          rawCtx.clip();
          const sourcePieceW = puzzle.imageWidth / puzzle.cols;
          const sourcePieceH = puzzle.imageHeight / puzzle.rows;
          const scaleX = pw / sourcePieceW;
          const scaleY = ph / sourcePieceH;
          rawCtx.scale(scaleX, scaleY);
          rawCtx.drawImage(image, -piece.col * sourcePieceW, -piece.row * sourcePieceH);
          rawCtx.restore();
          ctx.strokeShape(shape);
        }}
        stroke={piece.isLocked ? 'rgba(74, 222, 128, 0.85)' : 'rgba(0, 0, 0, 0.55)'}
        strokeWidth={piece.isLocked ? 1.5 : 1}
        shadowEnabled={!piece.isLocked}
        shadowColor="black"
        shadowBlur={6}
        shadowOpacity={0.35}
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
    prev.image === next.image &&
    prev.puzzle.pieceWidth === next.puzzle.pieceWidth &&
    prev.puzzle.pieceHeight === next.puzzle.pieceHeight
  );
});
