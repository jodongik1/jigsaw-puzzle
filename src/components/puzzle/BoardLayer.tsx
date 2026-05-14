import { Layer, Rect, Line } from 'react-konva';
import type { Puzzle } from '../../game/types';

interface Props {
  puzzle: Puzzle;
}

export function BoardLayer({ puzzle }: Props) {
  const { boardOriginX: ox, boardOriginY: oy, pieceWidth: pw, pieceHeight: ph, rows, cols } = puzzle;
  const w = cols * pw;
  const h = rows * ph;

  const verticals = [];
  for (let c = 1; c < cols; c++) {
    verticals.push(
      <Line
        key={`v${c}`}
        points={[ox + c * pw, oy, ox + c * pw, oy + h]}
        stroke="rgba(255,255,255,0.05)"
        strokeWidth={1}
      />,
    );
  }
  const horizontals = [];
  for (let r = 1; r < rows; r++) {
    horizontals.push(
      <Line
        key={`h${r}`}
        points={[ox, oy + r * ph, ox + w, oy + r * ph]}
        stroke="rgba(255,255,255,0.05)"
        strokeWidth={1}
      />,
    );
  }

  return (
    <Layer listening={false}>
      <Rect
        x={ox}
        y={oy}
        width={w}
        height={h}
        fill="rgba(255,255,255,0.025)"
        stroke="rgba(107,140,255,0.35)"
        strokeWidth={2}
        dash={[6, 4]}
      />
      {verticals}
      {horizontals}
    </Layer>
  );
}
