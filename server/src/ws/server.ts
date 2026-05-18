/**
 * WebSocket 서버 셋업.
 * Node.js HTTP server의 'upgrade' 이벤트를 가로채서 /api/v1/ws 경로만 WS로 처리.
 * 다른 경로는 Hono HTTP가 처리.
 */
import type { IncomingMessage } from 'node:http';
import { WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { eq } from 'drizzle-orm';
import { verifySession } from '../lib/jwt.js';
import { env } from '../env.js';
import { addSocket, removeSocket, getUserIdForSocket } from '../lib/presence.js';
import { db, schema } from '../db/client.js';
import { handleDisconnect, handleHello, handleMessage } from './messages.js';
import type { UserRow } from '../db/schema.js';

const WS_PATH = '/api/v1/ws';

function parseCookies(header: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      map.set(k, v);
    }
  }
  return map;
}

async function authenticateRequest(req: IncomingMessage): Promise<UserRow | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.get(env.SESSION_COOKIE_NAME);
  if (!token) return null;
  const payload = await verifySession(token);
  if (!payload) return null;
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, payload.uid)).limit(1);
  return rows[0] ?? null;
}

export function attachWebSocketServer(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (url.pathname !== WS_PATH) {
      socket.destroy();
      return;
    }
    authenticateRequest(req)
      .then((user) => {
        if (!user) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          addSocket(user.id, ws);
          handleHello(ws, user);
          ws.on('message', (data) => {
            const raw = typeof data === 'string' ? data : data.toString('utf8');
            handleMessage(ws, user, raw).catch((err) => {
              console.error('WS handler error:', err);
            });
          });
          ws.on('close', () => {
            const userId = removeSocket(ws);
            if (userId) {
              handleDisconnect(userId).catch((err) => console.error('disconnect handler error:', err));
            }
          });
          ws.on('error', (err) => {
            console.error('WS socket error:', err);
          });
        });
      })
      .catch((err) => {
        console.error('WS upgrade auth error:', err);
        socket.destroy();
      });
  });

  // 미사용 import 회피
  void getUserIdForSocket;
}
