/**
 * 매치 결과 판정 — 순수 함수 (DB 의존 X).
 */
import { computeScore, computeStars } from './score.js';

export interface MatchOutcome {
  winnerUserId: string | null;
  requesterScore: number;
  opponentScore: number;
}

interface MatchParticipants {
  requesterId: string;
  opponentId: string;
  pieceCount: number;
  requesterElapsedMs: number | null;
  opponentElapsedMs: number | null;
}

/**
 * 매치 결과 계산.
 * - 둘 다 완료: elapsedMs 짧은 쪽 승 (펜널티 이미 합산됐다고 가정)
 * - 한 쪽만 완료: 완료한 쪽 승
 * - 둘 다 미완료: winner null (abandoned/expired)
 */
export function computeMatchOutcome(p: MatchParticipants): MatchOutcome {
  const reqDone = p.requesterElapsedMs != null;
  const oppDone = p.opponentElapsedMs != null;
  const reqScore = reqDone
    ? computeScore(computeStars(p.requesterElapsedMs!, p.pieceCount), p.pieceCount)
    : 0;
  const oppScore = oppDone
    ? computeScore(computeStars(p.opponentElapsedMs!, p.pieceCount), p.pieceCount)
    : 0;
  let winnerUserId: string | null = null;
  if (reqDone && oppDone) {
    if (p.requesterElapsedMs! < p.opponentElapsedMs!) winnerUserId = p.requesterId;
    else if (p.opponentElapsedMs! < p.requesterElapsedMs!) winnerUserId = p.opponentId;
    // 같으면 무승부 (null)
  } else if (reqDone) winnerUserId = p.requesterId;
  else if (oppDone) winnerUserId = p.opponentId;
  return { winnerUserId, requesterScore: reqScore, opponentScore: oppScore };
}

/** 위/경도 두 점 간의 거리(km). Haversine. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}
