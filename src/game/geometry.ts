import type { EdgeKind, PieceEdges } from './types';
import { createRng } from '../utils/random';

/**
 * 각 피스의 4변 모양을 시드 PRNG로 결정.
 * 외곽 변은 'flat', 내부 변은 'tab' 또는 'slot'으로 결정 (이웃끼리 반대).
 */
export function generatePieceEdges(
  rows: number,
  cols: number,
  seed: number,
): PieceEdges[][] {
  const rng = createRng(seed);
  // 가로 내부 변: 행 사이 (rows-1) × cols 개
  // 세로 내부 변: 열 사이 rows × (cols-1) 개
  // 각 변에 대해 '윗피스/왼쪽피스 기준으로 tab(=돌출) 또는 slot(=움푹)'을 결정
  // tab이면 위/왼쪽 피스가 돌출, slot이면 위/왼쪽 피스가 움푹
  const horizontalEdges: ('tab' | 'slot')[][] = []; // [r][c]: piece (r, c)의 bottom edge
  for (let r = 0; r < rows - 1; r++) {
    const row: ('tab' | 'slot')[] = [];
    for (let c = 0; c < cols; c++) {
      row.push(rng() < 0.5 ? 'tab' : 'slot');
    }
    horizontalEdges.push(row);
  }
  const verticalEdges: ('tab' | 'slot')[][] = []; // [r][c]: piece (r, c)의 right edge
  for (let r = 0; r < rows; r++) {
    const row: ('tab' | 'slot')[] = [];
    for (let c = 0; c < cols - 1; c++) {
      row.push(rng() < 0.5 ? 'tab' : 'slot');
    }
    verticalEdges.push(row);
  }

  const flipped = (e: 'tab' | 'slot'): EdgeKind => (e === 'tab' ? 'slot' : 'tab');

  const result: PieceEdges[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowResult: PieceEdges[] = [];
    for (let c = 0; c < cols; c++) {
      const top: EdgeKind = r === 0 ? 'flat' : flipped(horizontalEdges[r - 1]![c]!);
      const bottom: EdgeKind = r === rows - 1 ? 'flat' : horizontalEdges[r]![c]!;
      const left: EdgeKind = c === 0 ? 'flat' : flipped(verticalEdges[r]![c - 1]!);
      const right: EdgeKind = c === cols - 1 ? 'flat' : verticalEdges[r]![c]!;
      rowResult.push({ top, right, bottom, left });
    }
    result.push(rowResult);
  }
  return result;
}

/**
 * 피스 1개의 SVG 경로 문자열을 생성.
 * (0, 0)에서 시작해서 피스의 외곽선을 따라 한 바퀴 돈다.
 * knob(탭/슬롯)은 피스 경계 바깥/안쪽으로 약 25%만큼 돌출.
 *
 * @param edges 4변 모양
 * @param w 피스 가로 (knob 제외 격자 셀 크기)
 * @param h 피스 세로
 */
export function buildPiecePath(edges: PieceEdges, w: number, h: number): string {
  const knobW = w * 0.25; // 탭 가로 너비
  const knobH = h * 0.25; // 탭 세로 깊이
  const cx = w / 2;
  const cy = h / 2;

  const cmds: string[] = [];
  cmds.push(`M 0 0`);

  // top edge: from (0,0) to (w,0)
  if (edges.top === 'flat') {
    cmds.push(`L ${w} 0`);
  } else {
    const dir = edges.top === 'tab' ? -1 : 1; // tab: 위로 돌출 (-y)
    const k = knobH * dir;
    cmds.push(`L ${cx - knobW / 2} 0`);
    cmds.push(
      `C ${cx - knobW / 2} ${k * 0.5}, ${cx - knobW * 0.6} ${k}, ${cx} ${k}`,
    );
    cmds.push(
      `C ${cx + knobW * 0.6} ${k}, ${cx + knobW / 2} ${k * 0.5}, ${cx + knobW / 2} 0`,
    );
    cmds.push(`L ${w} 0`);
  }

  // right edge: from (w,0) to (w,h)
  if (edges.right === 'flat') {
    cmds.push(`L ${w} ${h}`);
  } else {
    const dir = edges.right === 'tab' ? 1 : -1; // tab: 오른쪽으로 돌출 (+x)
    const k = knobW * dir;
    cmds.push(`L ${w} ${cy - knobH / 2}`);
    cmds.push(
      `C ${w + k * 0.5} ${cy - knobH / 2}, ${w + k} ${cy - knobH * 0.6}, ${w + k} ${cy}`,
    );
    cmds.push(
      `C ${w + k} ${cy + knobH * 0.6}, ${w + k * 0.5} ${cy + knobH / 2}, ${w} ${cy + knobH / 2}`,
    );
    cmds.push(`L ${w} ${h}`);
  }

  // bottom edge: from (w,h) to (0,h)
  if (edges.bottom === 'flat') {
    cmds.push(`L 0 ${h}`);
  } else {
    const dir = edges.bottom === 'tab' ? 1 : -1; // tab: 아래로 돌출 (+y)
    const k = knobH * dir;
    cmds.push(`L ${cx + knobW / 2} ${h}`);
    cmds.push(
      `C ${cx + knobW / 2} ${h + k * 0.5}, ${cx + knobW * 0.6} ${h + k}, ${cx} ${h + k}`,
    );
    cmds.push(
      `C ${cx - knobW * 0.6} ${h + k}, ${cx - knobW / 2} ${h + k * 0.5}, ${cx - knobW / 2} ${h}`,
    );
    cmds.push(`L 0 ${h}`);
  }

  // left edge: from (0,h) to (0,0)
  if (edges.left === 'flat') {
    cmds.push(`L 0 0`);
  } else {
    const dir = edges.left === 'tab' ? -1 : 1; // tab: 왼쪽으로 돌출 (-x)
    const k = knobW * dir;
    cmds.push(`L 0 ${cy + knobH / 2}`);
    cmds.push(
      `C ${k * 0.5} ${cy + knobH / 2}, ${k} ${cy + knobH * 0.6}, ${k} ${cy}`,
    );
    cmds.push(
      `C ${k} ${cy - knobH * 0.6}, ${k * 0.5} ${cy - knobH / 2}, 0 ${cy - knobH / 2}`,
    );
    cmds.push(`L 0 0`);
  }

  cmds.push('Z');
  return cmds.join(' ');
}

/**
 * Canvas 2D 컨텍스트에 피스 경로를 그린다 (clip/stroke 용).
 * 원점 (0,0) ~ (w, h)을 기본 영역으로, knob은 그 바깥까지 확장.
 */
export function drawPiecePath(
  ctx: CanvasRenderingContext2D,
  edges: PieceEdges,
  w: number,
  h: number,
): void {
  const knobW = w * 0.25;
  const knobH = h * 0.25;
  const cx = w / 2;
  const cy = h / 2;

  ctx.beginPath();
  ctx.moveTo(0, 0);

  // top edge
  if (edges.top === 'flat') {
    ctx.lineTo(w, 0);
  } else {
    const dir = edges.top === 'tab' ? -1 : 1;
    const k = knobH * dir;
    ctx.lineTo(cx - knobW / 2, 0);
    ctx.bezierCurveTo(cx - knobW / 2, k * 0.5, cx - knobW * 0.6, k, cx, k);
    ctx.bezierCurveTo(cx + knobW * 0.6, k, cx + knobW / 2, k * 0.5, cx + knobW / 2, 0);
    ctx.lineTo(w, 0);
  }

  // right edge
  if (edges.right === 'flat') {
    ctx.lineTo(w, h);
  } else {
    const dir = edges.right === 'tab' ? 1 : -1;
    const k = knobW * dir;
    ctx.lineTo(w, cy - knobH / 2);
    ctx.bezierCurveTo(w + k * 0.5, cy - knobH / 2, w + k, cy - knobH * 0.6, w + k, cy);
    ctx.bezierCurveTo(w + k, cy + knobH * 0.6, w + k * 0.5, cy + knobH / 2, w, cy + knobH / 2);
    ctx.lineTo(w, h);
  }

  // bottom edge
  if (edges.bottom === 'flat') {
    ctx.lineTo(0, h);
  } else {
    const dir = edges.bottom === 'tab' ? 1 : -1;
    const k = knobH * dir;
    ctx.lineTo(cx + knobW / 2, h);
    ctx.bezierCurveTo(cx + knobW / 2, h + k * 0.5, cx + knobW * 0.6, h + k, cx, h + k);
    ctx.bezierCurveTo(cx - knobW * 0.6, h + k, cx - knobW / 2, h + k * 0.5, cx - knobW / 2, h);
    ctx.lineTo(0, h);
  }

  // left edge
  if (edges.left === 'flat') {
    ctx.lineTo(0, 0);
  } else {
    const dir = edges.left === 'tab' ? -1 : 1;
    const k = knobW * dir;
    ctx.lineTo(0, cy + knobH / 2);
    ctx.bezierCurveTo(k * 0.5, cy + knobH / 2, k, cy + knobH * 0.6, k, cy);
    ctx.bezierCurveTo(k, cy - knobH * 0.6, k * 0.5, cy - knobH / 2, 0, cy - knobH / 2);
    ctx.lineTo(0, 0);
  }

  ctx.closePath();
}

/**
 * 피스의 path 영역이 갖는 바운딩 박스 (knob 포함).
 * 회전 0도 기준.
 */
export function piecePathBounds(
  edges: PieceEdges,
  w: number,
  h: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const knobW = w * 0.25;
  const knobH = h * 0.25;
  return {
    minX: edges.left === 'tab' ? -knobW : 0,
    minY: edges.top === 'tab' ? -knobH : 0,
    maxX: edges.right === 'tab' ? w + knobW : w,
    maxY: edges.bottom === 'tab' ? h + knobH : h,
  };
}
