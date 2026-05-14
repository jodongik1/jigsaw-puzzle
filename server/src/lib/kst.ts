/**
 * KST (Asia/Seoul) 기준 날짜 처리.
 * 일일 랭킹은 KST 자정 기준으로 분할.
 */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 주어진 시각의 KST 기준 "오늘 날짜" (YYYY-MM-DD).
 * @param date 기준 UTC 시각 (기본: 현재)
 */
export function kstDate(date: Date = new Date()): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
