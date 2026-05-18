import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  WsClientMessage,
  WsServerMessage,
} from '../../shared/api-types';
import { useAuth } from './AuthContext';

const WS_PATH = '/api/v1/ws';

type Listener = (msg: WsServerMessage) => void;

interface MatchSocketContextValue {
  connected: boolean;
  send: (msg: WsClientMessage) => boolean;
  subscribe: (listener: Listener) => () => void;
}

const Ctx = createContext<MatchSocketContextValue | null>(null);

function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}${WS_PATH}`;
}

export function MatchSocketProvider({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<Listener>>(new Set());
  const reconnectTimeoutRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const closedDeliberatelyRef = useRef(false);

  const dispatch = useCallback((msg: WsServerMessage) => {
    for (const l of listenersRef.current) {
      try {
        l(msg);
      } catch (err) {
        console.error('WS listener error:', err);
      }
    }
  }, []);

  const connect = useCallback(() => {
    if (closedDeliberatelyRef.current) return;
    if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl());
    } catch (err) {
      console.error('WS connect failed:', err);
      scheduleReconnect();
      return;
    }
    wsRef.current = ws;
    ws.addEventListener('open', () => {
      reconnectAttemptRef.current = 0;
      setConnected(true);
    });
    ws.addEventListener('message', (e) => {
      try {
        const parsed = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data)) as WsServerMessage;
        dispatch(parsed);
      } catch (err) {
        console.error('WS message parse error:', err);
      }
    });
    ws.addEventListener('close', () => {
      setConnected(false);
      wsRef.current = null;
      if (!closedDeliberatelyRef.current) scheduleReconnect();
    });
    ws.addEventListener('error', (e) => {
      console.warn('WS error:', e);
    });
  }, [dispatch]);

  const scheduleReconnect = useCallback(() => {
    if (closedDeliberatelyRef.current) return;
    reconnectAttemptRef.current += 1;
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(5, reconnectAttemptRef.current));
    if (reconnectTimeoutRef.current) window.clearTimeout(reconnectTimeoutRef.current);
    reconnectTimeoutRef.current = window.setTimeout(connect, delay);
  }, [connect]);

  useEffect(() => {
    if (status !== 'ready' || !user) return;
    closedDeliberatelyRef.current = false;
    connect();
    return () => {
      closedDeliberatelyRef.current = true;
      if (reconnectTimeoutRef.current) window.clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [status, user, connect]);

  const send = useCallback((msg: WsClientMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const value = useMemo<MatchSocketContextValue>(
    () => ({ connected, send, subscribe }),
    [connected, send, subscribe],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMatchSocket(): MatchSocketContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMatchSocket must be inside MatchSocketProvider');
  return ctx;
}

/** 메시지 종류별 콜백 등록 헬퍼 */
export function useMatchSocketMessage<T extends WsServerMessage['type']>(
  type: T,
  handler: (msg: Extract<WsServerMessage, { type: T }>) => void,
): void {
  const { subscribe } = useMatchSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    return subscribe((msg) => {
      if (msg.type === type) {
        handlerRef.current(msg as Extract<WsServerMessage, { type: T }>);
      }
    });
  }, [subscribe, type]);
}
