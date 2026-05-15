import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameContext } from '../contexts/GameContext';
import { useRecords } from '../hooks/useRecords';
import { StarRating } from '../components/result/StarRating';
import { ScoreCard } from '../components/result/ScoreCard';
import { ActionButtons } from '../components/result/ActionButtons';
import { submitGame } from '../api/games';
import type { ApiTodayRank } from '../../shared/api-types';

function makeRecordId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2);
}

export function ResultPage() {
  const navigate = useNavigate();
  const { result, setPieceCount, setResult, image, imageId } = useGameContext();
  const { addRecord } = useRecords();
  const savedRef = useRef(false);
  const [serverRank, setServerRank] = useState<ApiTodayRank | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!result) {
      navigate('/', { replace: true });
      return;
    }
    if (!savedRef.current) {
      savedRef.current = true;
      // 1) localStorage 저장 (오프라인 친화)
      addRecord({
        id: makeRecordId(),
        dateIso: new Date(result.endedAtMs).toISOString(),
        pieceCount: result.pieceCount,
        elapsedMs: result.elapsedMs,
        stars: result.stars,
        score: result.score,
      });
      // 2) 서버 제출 (best-effort)
      submitGame({ pieceCount: result.pieceCount, elapsedMs: result.scoredMs, imageId: imageId ?? null })
        .then((resp) => setServerRank(resp.todayRank))
        .catch((err) => {
          console.warn('서버 제출 실패:', err);
          setServerError('서버에 결과를 보내지 못했어요 (네트워크 또는 서버 문제).');
        });
    }
  }, [result, addRecord, navigate]);

  if (!result) return null;

  function handleRetry() {
    setResult(null);
    if (image) navigate('/play');
    else navigate('/');
  }
  function handleNew() {
    setPieceCount(null);
    setResult(null);
    navigate('/');
  }

  return (
    <div className="page result-page">
      <h1 className="result-title">완료!</h1>
      <StarRating stars={result.stars} size={56} />
      <ScoreCard result={result} />
      {serverRank && (
        <div className="server-rank">
          <span className="server-rank-label">오늘 {result.pieceCount}피스 랭킹</span>
          <span className="server-rank-value">
            <strong>{serverRank.rank}</strong>위 / {serverRank.total}명
          </span>
          <button className="link-btn" onClick={() => navigate(`/rankings?pieceCount=${result.pieceCount}`)} type="button">
            전체 랭킹 보기 →
          </button>
        </div>
      )}
      {serverError && <p className="error-msg">{serverError}</p>}
      <ActionButtons onRetry={handleRetry} onNew={handleNew} />
    </div>
  );
}
