import { memo } from 'react';
import { Group, Shape } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Piece as PieceModel, Puzzle } from '../../game/types';
import { drawPiecePath } from '../../game/geometry';

interface Props {
  piece: PieceModel;
  puzzle: Puzzle;
  image: HTMLImageElement;
  onDragStart: (id: number) => void;
  onDragEnd: (id: number, x: number, y: number) => void;
  onRotate: (id: number) => void;
}

function PieceImpl({ piece, puzzle, image, onDragStart, onDragEnd, onRotate }: Props) {
  const pw = puzzle.pieceWidth;
  const ph = puzzle.pieceHeight;
  const offsetX = pw / 2;
  const offsetY = ph / 2;
  const sourcePieceW = puzzle.imageWidth / puzzle.cols;
  const sourcePieceH = puzzle.imageHeight / puzzle.rows;
  const scaleX = pw / sourcePieceW;
  const scaleY = ph / sourcePieceH;

  return (
    <Group
      x={piece.x + offsetX}
      y={piece.y + offsetY}
      offsetX={offsetX}
      offsetY={offsetY}
      rotation={piece.rotation}
      draggable={!piece.isLocked}
      listening={!piece.isLocked}
      onDragStart={() => onDragStart(piece.id)}
      onDragEnd={(e: KonvaEventObject<DragEvent>) => {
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
          // 1) clip path 정의
          drawPiecePath(rawCtx, piece.edges, pw, ph);
          rawCtx.save();
          rawCtx.clip();
          // 2) 이미지 그리기 — 피스 좌표 (0,0)~(pw,ph)이 이미지의 (col*sw, row*sh)~((col+1)*sw, (row+1)*sh) 영역과 일치
          rawCtx.scale(scaleX, scaleY);
          rawCtx.drawImage(image, -piece.col * sourcePieceW, -piece.row * sourcePieceH);
          rawCtx.restore();
          // 3) 외곽선
          drawPiecePath(rawCtx, piece.edges, pw, ph);
          ctx.strokeShape(shape);
        }}
        hitFunc={(ctx: Konva.Context, shape: Konva.Shape) => {
          // 정확한 피스 경로 영역을 hit 영역으로 — fill로 채워서 hit 색이 칠해짐
          drawPiecePath(ctx as unknown as CanvasRenderingContext2D, piece.edges, pw, ph);
          ctx.fillShape(shape);
        }}
        fill="#000"
        stroke={piece.isLocked ? 'rgba(74, 222, 128, 0.9)' : 'rgba(0, 0, 0, 0.55)'}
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
