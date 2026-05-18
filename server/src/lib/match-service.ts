/**
 * 매치 라이프사이클 (DB I/O).
 */
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { computeMatchOutcome } from './match-logic.js';
import { kstDate } from './kst.js';
import { isPlausibleGame } from './score.js';
import type { MatchRow } from '../db/schema.js';
import type { MatchStatus } from '../../../shared/api-types.js';

export class MatchError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const INVITE_TIMEOUT_MS = 30_000;

export function inviteExpiresAt(createdAt: Date = new Date()): Date {
  return new Date(createdAt.getTime() + INVITE_TIMEOUT_MS);
}

export function isInviteExpired(row: MatchRow, now: Date = new Date()): boolean {
  if (row.status !== 'pending') return false;
  return inviteExpiresAt(row.createdAt).getTime() < now.getTime();
}

export async function createInvite(args: {
  requesterId: string;
  opponentId: string;
  imageId: string;
  pieceCount: number;
}): Promise<MatchRow> {
  if (args.requesterId === args.opponentId) {
    throw new MatchError('self_match', '자기 자신과 매치할 수 없습니다');
  }
  // 이미지 유효성: 공유된 것이거나 본인의 것이어야 함
  const img = await db
    .select()
    .from(schema.puzzleImages)
    .where(eq(schema.puzzleImages.id, args.imageId))
    .limit(1);
  if (!img[0] || img[0].isDeleted) {
    throw new MatchError('image_not_found', '이미지를 찾을 수 없습니다');
  }
  if (!img[0].isShared && img[0].uploaderId !== args.requesterId) {
    throw new MatchError('image_forbidden', '이 이미지로는 매치할 수 없습니다');
  }
  // 본인이 발송 대기 중인 매치가 있으면 거절
  const pending = await db
    .select()
    .from(schema.matches)
    .where(
      and(eq(schema.matches.requesterId, args.requesterId), eq(schema.matches.status, 'pending')),
    )
    .limit(1);
  if (pending[0] && !isInviteExpired(pending[0])) {
    throw new MatchError('already_pending', '이미 대기 중인 초대가 있습니다');
  }
  const seed = Math.floor(Math.random() * 2_147_483_647);
  const inserted = await db
    .insert(schema.matches)
    .values({
      requesterId: args.requesterId,
      opponentId: args.opponentId,
      imageId: args.imageId,
      pieceCount: args.pieceCount,
      seed,
      status: 'pending',
    })
    .returning();
  return inserted[0]!;
}

export async function findMatch(id: string): Promise<MatchRow | null> {
  const rows = await db.select().from(schema.matches).where(eq(schema.matches.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function setStatus(id: string, status: MatchStatus, extras: Partial<MatchRow> = {}): Promise<MatchRow | null> {
  const updated = await db
    .update(schema.matches)
    .set({ status, ...extras })
    .where(eq(schema.matches.id, id))
    .returning();
  return updated[0] ?? null;
}

export async function acceptInvite(matchId: string, opponentId: string): Promise<MatchRow> {
  const m = await findMatch(matchId);
  if (!m) throw new MatchError('not_found', '매치를 찾을 수 없습니다');
  if (m.opponentId !== opponentId) throw new MatchError('forbidden', '권한 없음');
  if (m.status !== 'pending') throw new MatchError('not_pending', '이미 처리된 초대입니다');
  if (isInviteExpired(m)) {
    await setStatus(matchId, 'expired');
    throw new MatchError('expired', '만료된 초대입니다');
  }
  const updated = await setStatus(matchId, 'active', { startedAt: new Date() });
  return updated!;
}

export async function rejectInvite(matchId: string, opponentId: string): Promise<MatchRow> {
  const m = await findMatch(matchId);
  if (!m) throw new MatchError('not_found', '매치를 찾을 수 없습니다');
  if (m.opponentId !== opponentId) throw new MatchError('forbidden', '권한 없음');
  if (m.status !== 'pending') throw new MatchError('not_pending', '이미 처리된 초대입니다');
  const updated = await setStatus(matchId, 'rejected');
  return updated!;
}

export interface PartialCompleteArgs {
  matchId: string;
  userId: string;
  elapsedMs: number;
  penaltyMs: number;
}

/**
 * 한 쪽이 완료 처리. 양쪽 다 끝났거나 한 쪽 완료 + 상대 abandon이면 status='completed'.
 * 반환: 갱신된 row + 매치가 종료됐는지 여부.
 */
export async function recordCompletion(
  args: PartialCompleteArgs,
): Promise<{ row: MatchRow; ended: boolean }> {
  const m = await findMatch(args.matchId);
  if (!m) throw new MatchError('not_found', '매치를 찾을 수 없습니다');
  if (m.status !== 'active') throw new MatchError('not_active', '진행 중인 매치가 아닙니다');
  if (m.requesterId !== args.userId && m.opponentId !== args.userId) {
    throw new MatchError('forbidden', '매치 참가자가 아닙니다');
  }
  const isRequester = m.requesterId === args.userId;
  // 부정행위 차단: 너무 빠른 완료는 거부
  const totalMs = args.elapsedMs + args.penaltyMs;
  if (!isPlausibleGame(totalMs, m.pieceCount)) {
    throw new MatchError('implausible', '비정상적으로 빠른 완료');
  }
  const patch: Partial<MatchRow> = {};
  if (isRequester) {
    if (m.requesterElapsedMs != null) throw new MatchError('already_done', '이미 완료된 매치');
    patch.requesterElapsedMs = totalMs;
  } else {
    if (m.opponentElapsedMs != null) throw new MatchError('already_done', '이미 완료된 매치');
    patch.opponentElapsedMs = totalMs;
  }
  // 양쪽 다 끝났는지 판정
  const updated = await db
    .update(schema.matches)
    .set(patch)
    .where(eq(schema.matches.id, args.matchId))
    .returning();
  const updatedRow = updated[0]!;
  const bothDone =
    updatedRow.requesterElapsedMs != null && updatedRow.opponentElapsedMs != null;
  if (bothDone) {
    return await finalizeMatch(updatedRow.id);
  }
  return { row: updatedRow, ended: false };
}

/**
 * 매치 종료 처리: outcome 계산 + status='completed' + DB 저장 + games 테이블에도 INSERT.
 */
export async function finalizeMatch(matchId: string): Promise<{ row: MatchRow; ended: true }> {
  const m = await findMatch(matchId);
  if (!m) throw new MatchError('not_found', '매치를 찾을 수 없습니다');
  if (m.status === 'completed') return { row: m, ended: true };
  const outcome = computeMatchOutcome({
    requesterId: m.requesterId,
    opponentId: m.opponentId,
    pieceCount: m.pieceCount,
    requesterElapsedMs: m.requesterElapsedMs,
    opponentElapsedMs: m.opponentElapsedMs,
  });
  const now = new Date();
  const updated = await db
    .update(schema.matches)
    .set({
      status: 'completed',
      endedAt: now,
      winnerUserId: outcome.winnerUserId,
      requesterScore: outcome.requesterScore,
      opponentScore: outcome.opponentScore,
    })
    .where(eq(schema.matches.id, matchId))
    .returning();
  // 일일 랭킹용 games 테이블에도 기록 (완료한 사람만)
  const rankingDate = kstDate();
  if (m.requesterElapsedMs != null) {
    const stars = scoreToStars(outcome.requesterScore, m.pieceCount);
    await db.insert(schema.games).values({
      userId: m.requesterId,
      imageId: m.imageId,
      pieceCount: m.pieceCount,
      elapsedMs: m.requesterElapsedMs,
      stars,
      score: outcome.requesterScore,
      rankingDate,
      playedAt: now,
    });
  }
  if (m.opponentElapsedMs != null) {
    const stars = scoreToStars(outcome.opponentScore, m.pieceCount);
    await db.insert(schema.games).values({
      userId: m.opponentId,
      imageId: m.imageId,
      pieceCount: m.pieceCount,
      elapsedMs: m.opponentElapsedMs,
      stars,
      score: outcome.opponentScore,
      rankingDate,
      playedAt: now,
    });
  }
  return { row: updated[0]!, ended: true };
}

function scoreToStars(score: number, pieceCount: number): number {
  if (pieceCount <= 0) return 1;
  return Math.max(1, Math.min(5, Math.round(score / (1000 * pieceCount))));
}

/**
 * 한 쪽이 포기. 상대가 완료 안 했으면 상대가 자동 승.
 */
export async function abandonMatch(matchId: string, userId: string): Promise<MatchRow> {
  const m = await findMatch(matchId);
  if (!m) throw new MatchError('not_found', '매치를 찾을 수 없습니다');
  if (m.status !== 'active') return m;
  if (m.requesterId !== userId && m.opponentId !== userId) {
    throw new MatchError('forbidden', '매치 참가자가 아닙니다');
  }
  // abandon한 쪽 elapsedMs를 null로 두고 상대가 완료했으면 상대 승, 아니면 winner null
  const otherCompleted =
    m.requesterId === userId ? m.opponentElapsedMs != null : m.requesterElapsedMs != null;
  if (otherCompleted) {
    return (await finalizeMatch(matchId)).row;
  }
  const updated = await setStatus(matchId, 'abandoned', { endedAt: new Date() });
  return updated!;
}
