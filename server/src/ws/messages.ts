/**
 * WS 메시지 핸들러.
 * 사용자 인증된 후 들어오는 클라이언트 메시지를 처리하고 적절한 broadcast.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import {
  abandonMatch,
  acceptInvite,
  createInvite,
  findMatch,
  inviteExpiresAt,
  MatchError,
  recordCompletion,
  rejectInvite,
  setStatus,
} from '../lib/match-service.js';
import { broadcastToUser, isOnline } from '../lib/presence.js';
import type { UserRow } from '../db/schema.js';
import type {
  ApiUser,
  PieceCountPreset,
  WsClientMessage,
  WsServerMessage,
} from '../../../shared/api-types.js';

const PIECE_COUNT_VALID = new Set<number>([12, 30, 60, 100]);

function send(ws: import('ws').WebSocket, msg: WsServerMessage): void {
  try {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  } catch {
    // ignore
  }
}

function sendError(ws: import('ws').WebSocket, code: string, message: string): void {
  send(ws, { type: 'error', code, message });
}

function toApiUser(row: UserRow): ApiUser {
  return {
    id: row.id,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    isAnonymous: row.isAnonymous,
    isAdmin: row.isAdmin,
  };
}

async function getUser(id: string): Promise<UserRow | null> {
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  return rows[0] ?? null;
}

async function imageUrlFor(imageId: string): Promise<string> {
  return `/api/v1/images/${imageId}/file`;
}

/**
 * 매치가 시작될 때 양쪽에게 match-start broadcast.
 */
async function broadcastMatchStart(matchId: string): Promise<void> {
  const m = await findMatch(matchId);
  if (!m) return;
  const [requester, opponent] = await Promise.all([
    getUser(m.requesterId),
    getUser(m.opponentId),
  ]);
  if (!requester || !opponent) return;
  const url = await imageUrlFor(m.imageId);
  const common = {
    matchId: m.id,
    imageId: m.imageId,
    imageUrl: url,
    pieceCount: m.pieceCount as PieceCountPreset,
    seed: m.seed,
  };
  broadcastToUser(m.requesterId, {
    type: 'match-start',
    ...common,
    opponent: toApiUser(opponent),
    isRequester: true,
  });
  broadcastToUser(m.opponentId, {
    type: 'match-start',
    ...common,
    opponent: toApiUser(requester),
    isRequester: false,
  });
}

async function broadcastMatchEnd(matchId: string, reason: 'completed' | 'abandoned' | 'expired'): Promise<void> {
  const m = await findMatch(matchId);
  if (!m) return;
  const reqMsg: WsServerMessage = {
    type: 'match-end',
    matchId: m.id,
    winnerUserId: m.winnerUserId,
    meElapsedMs: m.requesterElapsedMs,
    opponentElapsedMs: m.opponentElapsedMs,
    meScore: m.requesterScore,
    opponentScore: m.opponentScore,
    reason,
  };
  const oppMsg: WsServerMessage = {
    type: 'match-end',
    matchId: m.id,
    winnerUserId: m.winnerUserId,
    meElapsedMs: m.opponentElapsedMs,
    opponentElapsedMs: m.requesterElapsedMs,
    meScore: m.opponentScore,
    opponentScore: m.requesterScore,
    reason,
  };
  broadcastToUser(m.requesterId, reqMsg);
  broadcastToUser(m.opponentId, oppMsg);
}

export async function handleMessage(
  ws: import('ws').WebSocket,
  user: UserRow,
  raw: string,
): Promise<void> {
  let msg: WsClientMessage;
  try {
    msg = JSON.parse(raw) as WsClientMessage;
  } catch {
    sendError(ws, 'bad_json', 'invalid JSON');
    return;
  }
  if (!msg || typeof (msg as { type?: unknown }).type !== 'string') {
    sendError(ws, 'bad_message', 'missing type');
    return;
  }
  try {
    switch (msg.type) {
      case 'invite': {
        if (!PIECE_COUNT_VALID.has(msg.pieceCount)) {
          sendError(ws, 'bad_piece_count', 'invalid pieceCount');
          return;
        }
        const opponent = await getUser(msg.toUserId);
        if (!opponent) {
          sendError(ws, 'no_opponent', 'opponent not found');
          return;
        }
        if (!isOnline(opponent.id)) {
          send(ws, {
            type: 'invite-result',
            matchId: '00000000-0000-0000-0000-000000000000',
            accepted: false,
            reason: 'opponent_offline',
          });
          return;
        }
        const match = await createInvite({
          requesterId: user.id,
          opponentId: opponent.id,
          imageId: msg.imageId,
          pieceCount: msg.pieceCount,
        });
        const expiresAt = inviteExpiresAt(match.createdAt).toISOString();
        send(ws, { type: 'invite-sent', matchId: match.id, expiresAt });
        broadcastToUser(opponent.id, {
          type: 'invite-received',
          matchId: match.id,
          from: toApiUser(user),
          imageId: match.imageId,
          pieceCount: match.pieceCount as PieceCountPreset,
          expiresAt,
        });
        // 30초 후 자동 만료 처리
        setTimeout(async () => {
          try {
            const m = await findMatch(match.id);
            if (m && m.status === 'pending') {
              await setStatus(match.id, 'expired');
              broadcastToUser(m.requesterId, {
                type: 'invite-result',
                matchId: m.id,
                accepted: false,
                reason: 'expired',
              });
            }
          } catch {
            // ignore
          }
        }, 30_000);
        return;
      }
      case 'accept': {
        const m = await acceptInvite(msg.matchId, user.id);
        broadcastToUser(m.requesterId, {
          type: 'invite-result',
          matchId: m.id,
          accepted: true,
        });
        await broadcastMatchStart(m.id);
        return;
      }
      case 'reject': {
        const m = await rejectInvite(msg.matchId, user.id);
        broadcastToUser(m.requesterId, {
          type: 'invite-result',
          matchId: m.id,
          accepted: false,
          reason: 'rejected',
        });
        return;
      }
      case 'progress': {
        const m = await findMatch(msg.matchId);
        if (!m || m.status !== 'active') return;
        if (m.requesterId !== user.id && m.opponentId !== user.id) return;
        const opponentId = m.requesterId === user.id ? m.opponentId : m.requesterId;
        broadcastToUser(opponentId, {
          type: 'opponent-progress',
          matchId: m.id,
          lockedCount: msg.lockedCount,
          elapsedMs: msg.elapsedMs,
        });
        return;
      }
      case 'complete': {
        const { ended } = await recordCompletion({
          matchId: msg.matchId,
          userId: user.id,
          elapsedMs: msg.elapsedMs,
          penaltyMs: msg.penaltyMs,
        });
        if (ended) await broadcastMatchEnd(msg.matchId, 'completed');
        else {
          // 상대가 아직 안 끝남 — 진행률 100% broadcast로 알림
          const m = await findMatch(msg.matchId);
          if (m) {
            const opponentId = m.requesterId === user.id ? m.opponentId : m.requesterId;
            broadcastToUser(opponentId, {
              type: 'opponent-progress',
              matchId: m.id,
              lockedCount: m.pieceCount,
              elapsedMs: msg.elapsedMs + msg.penaltyMs,
            });
          }
        }
        return;
      }
      case 'abandon': {
        const m = await abandonMatch(msg.matchId, user.id);
        if (m.status === 'completed' || m.status === 'abandoned') {
          await broadcastMatchEnd(m.id, m.status === 'completed' ? 'completed' : 'abandoned');
        }
        return;
      }
      default: {
        const _exhaustive: never = msg;
        sendError(ws, 'unknown_type', `unknown message: ${JSON.stringify(_exhaustive)}`);
      }
    }
  } catch (err) {
    if (err instanceof MatchError) {
      sendError(ws, err.code, err.message);
    } else {
      console.error('WS handler error:', err);
      sendError(ws, 'server_error', err instanceof Error ? err.message : 'unknown');
    }
  }
}

export function handleHello(ws: import('ws').WebSocket, user: UserRow): void {
  send(ws, { type: 'hello', user: toApiUser(user) });
}

export async function handleDisconnect(userId: string): Promise<void> {
  // 활성 매치가 있고 상대가 완료 안 했으면 자동 abandon (30초 grace 적용)
  setTimeout(async () => {
    if (isOnline(userId)) return; // 재연결됨
    const active = await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.status, 'active'));
    for (const m of active) {
      if (m.requesterId === userId || m.opponentId === userId) {
        try {
          const updated = await abandonMatch(m.id, userId);
          if (updated.status === 'completed' || updated.status === 'abandoned') {
            await broadcastMatchEnd(m.id, updated.status === 'completed' ? 'completed' : 'abandoned');
          }
        } catch {
          // ignore
        }
      }
    }
  }, 30_000);
}
