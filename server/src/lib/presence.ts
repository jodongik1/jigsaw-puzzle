/**
 * 인-메모리 사용자 presence 레지스트리.
 * 서버 재시작 시 소실 — WS 재연결로 자연 복구.
 */
import type { WebSocket } from 'ws';

interface PresenceEntry {
  userId: string;
  sockets: Set<WebSocket>;
  connectedAt: Date;
  lastSeenAt: Date;
}

const byUserId = new Map<string, PresenceEntry>();
const userIdBySocket = new WeakMap<WebSocket, string>();

export function addSocket(userId: string, ws: WebSocket): void {
  let entry = byUserId.get(userId);
  if (!entry) {
    entry = {
      userId,
      sockets: new Set(),
      connectedAt: new Date(),
      lastSeenAt: new Date(),
    };
    byUserId.set(userId, entry);
  }
  entry.sockets.add(ws);
  entry.lastSeenAt = new Date();
  userIdBySocket.set(ws, userId);
}

export function removeSocket(ws: WebSocket): string | null {
  const userId = userIdBySocket.get(ws);
  if (!userId) return null;
  const entry = byUserId.get(userId);
  if (entry) {
    entry.sockets.delete(ws);
    entry.lastSeenAt = new Date();
    if (entry.sockets.size === 0) {
      byUserId.delete(userId);
    }
  }
  return userId;
}

export function isOnline(userId: string): boolean {
  const entry = byUserId.get(userId);
  return !!entry && entry.sockets.size > 0;
}

export function onlineUserIds(): Set<string> {
  return new Set(byUserId.keys());
}

export function getSockets(userId: string): WebSocket[] {
  const entry = byUserId.get(userId);
  if (!entry) return [];
  return Array.from(entry.sockets);
}

export function getUserIdForSocket(ws: WebSocket): string | null {
  return userIdBySocket.get(ws) ?? null;
}

export function broadcastToUser(userId: string, message: object): number {
  const sockets = getSockets(userId);
  const payload = JSON.stringify(message);
  let sent = 0;
  for (const ws of sockets) {
    try {
      if (ws.readyState === ws.OPEN) {
        ws.send(payload);
        sent += 1;
      }
    } catch {
      // ignore broken socket
    }
  }
  return sent;
}

/** 테스트용 — 전체 초기화 */
export function _resetPresence(): void {
  byUserId.clear();
}
