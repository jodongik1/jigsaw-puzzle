import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchDailyRanking, fetchMyRank } from '../api/games';
import type {
  ApiDailyRankingResponse,
  ApiMyRankResponse,
  PieceCountPreset,
} from '../../shared/api-types';
import { PIECE_COUNT_PRESETS } from '../../shared/api-types';
import { formatElapsed, formatScore } from '../utils/format';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/common/Button';

export function RankingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPieces = (() => {
    const v = Number(searchParams.get('pieceCount'));
    return (PIECE_COUNT_PRESETS as readonly number[]).includes(v) ? (v as PieceCountPreset) : 60;
  })();
  const [pieceCount, setPieceCount] = useState<PieceCountPreset>(initialPieces);
  const [data, setData] = useState<ApiDailyRankingResponse | null>(null);
  const [myRank, setMyRank] = useState<ApiMyRankResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();

  const load = useCallback(async (pc: PieceCountPreset) => {
    setLoading(true);
    setError(null);
    try {
      const [d, m] = await Promise.all([
        fetchDailyRanking(pc, 100),
        fetchMyRank(pc).catch(() => null),
      ]);
      setData(d);
      setMyRank(m);
    } catch (err) {
      console.error(err);
      setError('랭킹을 불러오지 못했습니다. 서버 연결을 확인하세요.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(pieceCount);
    setSearchParams({ pieceCount: String(pieceCount) }, { replace: true });
  }, [pieceCount, load, setSearchParams]);

  return (
    <div className="page rankings-page">
      <header className="rankings-header">
        <Button variant="ghost" onClick={() => navigate('/')}>← 홈</Button>
        <h1>오늘의 랭킹</h1>
        <div style={{ width: 80 }} />
      </header>
      <div className="rankings-tabs">
        {PIECE_COUNT_PRESETS.map((n) => (
          <button
            key={n}
            className={`tab ${pieceCount === n ? 'active' : ''}`}
            onClick={() => setPieceCount(n)}
            type="button"
          >
            {n}피스
          </button>
        ))}
      </div>

      {myRank?.myBest && (
        <section className="my-rank-card">
          <div className="my-rank-label">내 오늘 베스트</div>
          <div className="my-rank-body">
            <span className="my-rank-rank"><strong>{myRank.myBest.rank}</strong>위</span>
            <span className="my-rank-sep">/</span>
            <span className="my-rank-total">{myRank.total}명</span>
            <span className="my-rank-divider">·</span>
            <span>{'★'.repeat(myRank.myBest.stars)}{'☆'.repeat(5 - myRank.myBest.stars)}</span>
            <span className="my-rank-score">{formatScore(myRank.myBest.score)}</span>
            <span className="my-rank-time">{formatElapsed(myRank.myBest.elapsedMs)}</span>
          </div>
        </section>
      )}
      {myRank && !myRank.myBest && (
        <section className="my-rank-card my-rank-empty">
          오늘 {pieceCount}피스를 아직 안 풀었어요. 한 판 해볼까요?
        </section>
      )}

      {loading && <p className="status-msg">로딩 중…</p>}
      {error && <p className="error-msg">{error}</p>}

      {data && (
        <section className="rankings-list">
          <div className="rankings-meta">
            {data.date} · {data.total}명 참가
          </div>
          {data.entries.length === 0 ? (
            <p className="status-msg">아직 오늘 기록이 없어요. 첫 번째가 되어보세요!</p>
          ) : (
            <ul>
              {data.entries.map((e) => (
                <li
                  key={e.userId}
                  className={`rank-row ${e.isMe ? 'is-me' : ''} ${e.rank <= 3 ? `rank-top-${e.rank}` : ''}`}
                >
                  <span className="rank-num">#{e.rank}</span>
                  <span className="rank-name">
                    {e.displayName}
                    {e.isMe && <span className="rank-me-tag">나</span>}
                  </span>
                  <span className="rank-stars">{'★'.repeat(e.stars)}</span>
                  <span className="rank-score">{formatScore(e.score)}</span>
                  <span className="rank-time">{formatElapsed(e.elapsedMs)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!user && (
        <p className="hint" style={{ marginTop: 24, textAlign: 'center' }}>
          로그인하지 않아도 랭킹에 참여할 수 있어요. (익명 닉네임으로 표시됩니다)
        </p>
      )}
    </div>
  );
}
