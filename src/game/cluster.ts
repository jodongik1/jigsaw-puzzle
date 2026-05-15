import type { Piece, Puzzle } from './types';

/**
 * Union-Find로 피스 클러스터를 관리.
 * Piece.clusterId가 그룹 표지자(루트).
 */

export function findRoot(pieces: Piece[], id: number): number {
  let current = id;
  while (true) {
    const piece = pieces.find((p) => p.id === current);
    if (!piece) return current;
    if (piece.clusterId === current) return current;
    current = piece.clusterId;
  }
}

export function clusterMembers(pieces: Piece[], rootId: number): Piece[] {
  return pieces.filter((p) => findRoot(pieces, p.id) === rootId);
}

/**
 * 두 피스가 클러스터링 가능한가?
 * - 둘 다 잠금 안 됨
 * - 둘 다 rotation이 거의 0
 * - 정답상 인접 (격자 1칸 차이)
 * - 현재 상대 위치가 정답 상대 위치와 거의 같음 (±15px)
 */
const CLUSTER_TOLERANCE_PX = 18;
const ROTATION_TOLERANCE_DEG = 5;

export function canCluster(a: Piece, b: Piece, puzzle: Puzzle): boolean {
  if (a.isLocked || b.isLocked) return false;
  const ar = normalizeRotation(a.rotation);
  const br = normalizeRotation(b.rotation);
  if (Math.abs(ar) > ROTATION_TOLERANCE_DEG) return false;
  if (Math.abs(br) > ROTATION_TOLERANCE_DEG) return false;
  // 격자 인접?
  const dRow = b.row - a.row;
  const dCol = b.col - a.col;
  const adjacent = (Math.abs(dRow) === 1 && dCol === 0) || (Math.abs(dCol) === 1 && dRow === 0);
  if (!adjacent) return false;
  // 현재 상대 위치 = 정답 상대 위치 ± tolerance
  const expectedDx = dCol * puzzle.pieceWidth;
  const expectedDy = dRow * puzzle.pieceHeight;
  const actualDx = b.x - a.x;
  const actualDy = b.y - a.y;
  return (
    Math.abs(actualDx - expectedDx) <= CLUSTER_TOLERANCE_PX &&
    Math.abs(actualDy - expectedDy) <= CLUSTER_TOLERANCE_PX
  );
}

function normalizeRotation(r: number): number {
  let n = r % 360;
  if (n > 180) n -= 360;
  if (n < -180) n += 360;
  return n;
}

/** 한 클러스터를 (dx, dy)만큼 이동시킨 새 피스 배열 */
export function translateCluster(pieces: Piece[], rootId: number, dx: number, dy: number): Piece[] {
  return pieces.map((p) =>
    findRoot(pieces, p.id) === rootId ? { ...p, x: p.x + dx, y: p.y + dy } : p,
  );
}

/** 두 클러스터를 하나로 합침 — 작은 root에 큰 root를 흡수 */
export function mergeClusters(pieces: Piece[], a: number, b: number): Piece[] {
  const rootA = findRoot(pieces, a);
  const rootB = findRoot(pieces, b);
  if (rootA === rootB) return pieces;
  const newRoot = Math.min(rootA, rootB);
  const oldRoot = Math.max(rootA, rootB);
  return pieces.map((p) =>
    findRoot(pieces, p.id) === oldRoot || p.id === oldRoot ? { ...p, clusterId: newRoot } : p,
  );
}

/** 한 피스가 드롭됐을 때, 인접 피스 중 클러스터링 가능한 것이 있는지 찾아서 합침. 합쳤다면 새로운 pieces 반환, 아니면 null. */
export function tryAttachToNeighbor(pieces: Piece[], pieceId: number, puzzle: Puzzle): Piece[] | null {
  const piece = pieces.find((p) => p.id === pieceId);
  if (!piece) return null;
  // 4방향 이웃 후보
  const neighbors = pieces.filter((other) => {
    if (other.id === pieceId) return false;
    const dRow = Math.abs(other.row - piece.row);
    const dCol = Math.abs(other.col - piece.col);
    return (dRow === 1 && dCol === 0) || (dCol === 1 && dRow === 0);
  });
  for (const n of neighbors) {
    if (findRoot(pieces, n.id) === findRoot(pieces, piece.id)) continue; // 이미 같은 클러스터
    if (canCluster(piece, n, puzzle) || canCluster(n, piece, puzzle)) {
      // 드롭된 piece(+그 클러스터)를 n에 맞춰 정렬.
      // piece가 있어야 할 위치 = n.x + (piece.col - n.col) * pw
      const targetPieceX = n.x + (piece.col - n.col) * puzzle.pieceWidth;
      const targetPieceY = n.y + (piece.row - n.row) * puzzle.pieceHeight;
      const pieceRoot = findRoot(pieces, piece.id);
      const pDx = targetPieceX - piece.x;
      const pDy = targetPieceY - piece.y;
      const translated = translateCluster(pieces, pieceRoot, pDx, pDy);
      // 회전 0으로 정확히 정렬
      const snapped = translated.map((p) =>
        findRoot(translated, p.id) === pieceRoot ? { ...p, rotation: 0 } : p,
      );
      return mergeClusters(snapped, piece.id, n.id);
    }
  }
  return null;
}
