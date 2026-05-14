/**
 * 이미지 비율과 총 피스 수로 격자(rows, cols)를 결정.
 * cols * rows 가 totalPieces 와 가장 가깝도록.
 */
export function computeGrid(
  imageWidth: number,
  imageHeight: number,
  totalPieces: number,
): { rows: number; cols: number } {
  if (imageWidth <= 0 || imageHeight <= 0) {
    throw new Error('Image dimensions must be positive');
  }
  if (totalPieces < 4) throw new Error('totalPieces must be >= 4');

  const aspect = imageWidth / imageHeight;
  // cols ≈ sqrt(totalPieces * aspect)
  const colsApprox = Math.sqrt(totalPieces * aspect);
  const candidates: Array<{ rows: number; cols: number; score: number }> = [];

  for (let dc = -2; dc <= 2; dc++) {
    const cols = Math.max(2, Math.round(colsApprox) + dc);
    const rows = Math.max(2, Math.round(totalPieces / cols));
    const product = rows * cols;
    const aspectActual = cols / rows;
    // 점수: 총 피스 수 차이 + 비율 차이
    const score = Math.abs(product - totalPieces) + Math.abs(aspectActual - aspect) * totalPieces * 0.5;
    candidates.push({ rows, cols, score });
  }

  candidates.sort((a, b) => a.score - b.score);
  return { rows: candidates[0]!.rows, cols: candidates[0]!.cols };
}
