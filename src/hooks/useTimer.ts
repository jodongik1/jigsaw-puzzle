import { useEffect, useState } from 'react';

/**
 * 매 `intervalMs`마다 리렌더를 일으키는 단순한 틱 훅.
 * 화면에 타이머 표시할 때 사용.
 */
export function useTick(intervalMs: number = 250, enabled: boolean = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}
