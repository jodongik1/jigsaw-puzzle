import type { Piece, Puzzle, Rotation } from './types';
import { generatePieceEdges } from './geometry';
import { createRng } from '../utils/random';

interface InitPuzzleArgs {
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
  rows: number;
  cols: number;
  stageWidth: number;
  stageHeight: number;
  seed: number;
}

const ROTATIONS: Rotation[] = [0, 90, 180, 270];

/**
 * 보드 영역을 스테이지 가운데에 배치 + 피스들을 작업대(보드 외곽) 4영역에 분배.
 */
export function initPuzzle(args: InitPuzzleArgs): Puzzle {
  const { rows, cols, stageWidth, stageHeight, seed, imageDataUrl, imageWidth, imageHeight } = args;

  // 보드 크기는 스테이지의 약 60% (가운데 비움), 좌우 위아래에 작업대 영역 확보
  const margin = 40;
  const availW = stageWidth - margin * 2;
  const availH = stageHeight - margin * 2;
  // 보드는 이미지 비율 유지, 스테이지의 약 60% 영역 안에 맞춤
  const targetBoardW = availW * 0.55;
  const targetBoardH = availH * 0.7;
  const imageAspect = imageWidth / imageHeight;
  let boardW: number;
  let boardH: number;
  if (targetBoardW / targetBoardH > imageAspect) {
    boardH = targetBoardH;
    boardW = boardH * imageAspect;
  } else {
    boardW = targetBoardW;
    boardH = boardW / imageAspect;
  }
  const pieceWidth = boardW / cols;
  const pieceHeight = boardH / rows;
  const boardOriginX = (stageWidth - boardW) / 2;
  const boardOriginY = (stageHeight - boardH) / 2;

  const edgesGrid = generatePieceEdges(rows, cols, seed);
  const rng = createRng(seed ^ 0xabcdef);

  // 4영역(좌, 우, 상, 하)에 피스를 균등 분배
  // 좌영역: x in [margin, boardOriginX - pieceWidth - margin]
  // 우영역: x in [boardOriginX + boardW + margin, stageWidth - pieceWidth - margin]
  // 상영역: y in [margin, boardOriginY - pieceHeight - margin] (단, 좌우 외)
  // 하영역: y in [boardOriginY + boardH + margin, stageHeight - pieceHeight - margin]
  type Region = { x0: number; y0: number; x1: number; y1: number };
  const knobMargin = Math.max(pieceWidth, pieceHeight) * 0.3;
  const regions: Region[] = [
    {
      x0: knobMargin,
      y0: knobMargin,
      x1: Math.max(knobMargin + pieceWidth, boardOriginX - pieceWidth - knobMargin),
      y1: stageHeight - pieceHeight - knobMargin,
    }, // left
    {
      x0: boardOriginX + boardW + knobMargin,
      y0: knobMargin,
      x1: stageWidth - pieceWidth - knobMargin,
      y1: stageHeight - pieceHeight - knobMargin,
    }, // right
    {
      x0: boardOriginX,
      y0: knobMargin,
      x1: boardOriginX + boardW - pieceWidth,
      y1: Math.max(knobMargin + pieceHeight, boardOriginY - pieceHeight - knobMargin),
    }, // top
    {
      x0: boardOriginX,
      y0: boardOriginY + boardH + knobMargin,
      x1: boardOriginX + boardW - pieceWidth,
      y1: stageHeight - pieceHeight - knobMargin,
    }, // bottom
  ];

  const pieces: Piece[] = [];
  let id = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const region = regions[id % regions.length]!;
      const x0 = Math.min(region.x0, region.x1);
      const x1 = Math.max(region.x0, region.x1);
      const y0 = Math.min(region.y0, region.y1);
      const y1 = Math.max(region.y0, region.y1);
      const x = x0 + rng() * Math.max(0, x1 - x0);
      const y = y0 + rng() * Math.max(0, y1 - y0);
      const rotation = ROTATIONS[Math.floor(rng() * 4)]!;
      pieces.push({
        id,
        row: r,
        col: c,
        edges: edgesGrid[r]![c]!,
        x,
        y,
        rotation,
        isLocked: false,
        clusterId: id,
      });
      id++;
    }
  }

  return {
    id: cryptoRandomId(),
    imageDataUrl,
    imageWidth,
    imageHeight,
    rows,
    cols,
    pieceWidth,
    pieceHeight,
    boardOriginX,
    boardOriginY,
    stageWidth,
    stageHeight,
    pieces,
    seed,
  };
}

function cryptoRandomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}
