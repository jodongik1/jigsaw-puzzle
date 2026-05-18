import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/common/Button';
import { fetchDiscover, updateLocation } from '../api/match';
import type { ApiDiscoveredUser, ApiPuzzleImage } from '../../shared/api-types';
import { useMatchSocket, useMatchSocketMessage } from '../contexts/MatchSocketContext';
import { useAuth } from '../contexts/AuthContext';
import { InviteModal } from '../components/match/InviteModal';

type Tab = 'ranking' | 'recent' | 'nearby';

export function MatchDiscoverPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { connected, send } = useMatchSocket();
  const [tab, setTab] = useState<Tab>('ranking');
  const [users, setUsers] = useState<ApiDiscoveredUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteTarget, setInviteTarget] = useState<ApiDiscoveredUser | null>(null);
  const [pendingMatchId, setPendingMatchId] = useState<string | null>(null);
  const [pendingExpiresAt, setPendingExpiresAt] = useState<string | null>(null);

  const load = useCallback(async (which: Tab) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchDiscover(which);
      setUsers(r.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : '불러오기 실패');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tab);
  }, [tab, load]);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError('이 브라우저는 위치 정보를 지원하지 않습니다.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await updateLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            visible: true,
          });
          load('nearby');
        } catch (err) {
          setError(err instanceof Error ? err.message : '위치 갱신 실패');
        }
      },
      (err) => {
        setError(`위치 권한 거절: ${err.message}`);
      },
      { timeout: 10_000 },
    );
  }, [load]);

  // 초대 송신 응답
  useMatchSocketMessage('invite-sent', (msg) => {
    setPendingMatchId(msg.matchId);
    setPendingExpiresAt(msg.expiresAt);
    setInviteTarget(null);
  });

  // 초대 결과
  useMatchSocketMessage('invite-result', (msg) => {
    setPendingMatchId(null);
    setPendingExpiresAt(null);
    if (!msg.accepted) {
      const reason =
        msg.reason === 'expired'
          ? '응답 시간 만료'
          : msg.reason === 'opponent_offline'
            ? '상대가 오프라인'
            : '상대가 거절했어요';
      setError(reason);
    }
    // accepted=true이면 match-start가 곧 옴 → MatchPlayRoute에서 처리
  });

  // 매치 시작
  useMatchSocketMessage('match-start', (msg) => {
    navigate(`/match/play/${msg.matchId}`);
  });

  function handleInviteClick(target: ApiDiscoveredUser) {
    if (!target.isOnline) {
      setError('상대가 오프라인입니다');
      return;
    }
    setError(null);
    setInviteTarget(target);
  }

  function handleSendInvite(opts: { image: ApiPuzzleImage; pieceCount: 12 | 30 | 60 | 100 }) {
    if (!inviteTarget) return;
    send({
      type: 'invite',
      toUserId: inviteTarget.id,
      imageId: opts.image.id,
      pieceCount: opts.pieceCount,
    });
  }

  return (
    <div className="page match-discover-page">
      <header className="match-header">
        <Button variant="ghost" onClick={() => navigate('/')}>
          ← 홈
        </Button>
        <h1>매치 상대 찾기</h1>
        <div className={`ws-status ${connected ? 'on' : 'off'}`}>
          {connected ? '🟢 연결됨' : '🔴 연결 끊김'}
        </div>
      </header>

      <div className="library-tabs">
        <button
          className={`tab ${tab === 'ranking' ? 'active' : ''}`}
          onClick={() => setTab('ranking')}
          type="button"
        >
          🏆 랭킹
        </button>
        <button
          className={`tab ${tab === 'recent' ? 'active' : ''}`}
          onClick={() => setTab('recent')}
          type="button"
        >
          ⏰ 최근 활동
        </button>
        <button
          className={`tab ${tab === 'nearby' ? 'active' : ''}`}
          onClick={() => setTab('nearby')}
          type="button"
        >
          📍 내 주변
        </button>
      </div>

      {tab === 'nearby' && (
        <div className="match-nearby-control">
          <Button variant="outline" onClick={requestLocation}>
            위치 권한 + 내 주변 보기
          </Button>
          <span className="hint">위치는 1km 단위로만 저장 + 옵트인. 옵션</span>
        </div>
      )}

      {pendingMatchId && pendingExpiresAt && (
        <div className="pending-invite">
          ⏳ 초대 전송됨 — 상대의 응답을 기다리는 중...
          <span className="dim">(30초 만료)</span>
        </div>
      )}

      {error && <p className="error-msg">{error}</p>}
      {loading && <p className="status-msg">불러오는 중…</p>}
      {!loading && users.length === 0 && (
        <p className="status-msg">
          {tab === 'nearby'
            ? '위치를 공유한 다른 사용자가 없어요.'
            : '아직 표시할 사용자가 없어요.'}
        </p>
      )}

      <ul className="discover-list">
        {users.map((u) => (
          <li key={u.id} className="discover-item">
            <div className="discover-avatar">
              {u.avatarUrl ? (
                <img src={u.avatarUrl} alt="" />
              ) : (
                <div className="user-avatar-placeholder">{u.displayName.charAt(0)}</div>
              )}
              <span className={`online-dot ${u.isOnline ? 'on' : 'off'}`} />
            </div>
            <div className="discover-info">
              <div className="discover-name">{u.displayName}</div>
              <div className="discover-meta">
                {tab === 'ranking' && u.topScoreToday != null && (
                  <span className="dim">오늘 최고 {u.topScoreToday.toLocaleString()}점</span>
                )}
                {tab === 'recent' && (
                  <span className="dim">
                    {new Date(u.lastSeenAt).toLocaleTimeString('ko-KR')} 활동
                  </span>
                )}
                {tab === 'nearby' && u.distanceKm != null && (
                  <span className="dim">{u.distanceKm.toFixed(1)} km</span>
                )}
              </div>
            </div>
            <Button
              variant={u.isOnline ? 'primary' : 'ghost'}
              onClick={() => handleInviteClick(u)}
              disabled={!u.isOnline || !!pendingMatchId || u.id === user?.id}
            >
              {!u.isOnline ? '오프라인' : '매치 신청'}
            </Button>
          </li>
        ))}
      </ul>

      <InviteModal
        target={inviteTarget}
        onClose={() => setInviteTarget(null)}
        onSubmit={handleSendInvite}
      />
    </div>
  );
}
