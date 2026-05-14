import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameContext } from '../contexts/GameContext';
import { useRecords } from '../hooks/useRecords';
import { StarRating } from '../components/result/StarRating';
import { ScoreCard } from '../components/result/ScoreCard';
import { ActionButtons } from '../components/result/ActionButtons';

function makeRecordId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2);
}

export function ResultPage() {
  const navigate = useNavigate();
  const { result, setPieceCount, setResult, image } = useGameContext();
  const { addRecord } = useRecords();
  const savedRef = useRef(false);

  useEffect(() => {
    if (!result) {
      navigate('/', { replace: true });
      return;
    }
    if (!savedRef.current) {
      savedRef.current = true;
      addRecord({
        id: makeRecordId(),
        dateIso: new Date(result.endedAtMs).toISOString(),
        pieceCount: result.pieceCount,
        elapsedMs: result.elapsedMs,
        stars: result.stars,
        score: result.score,
      });
    }
  }, [result, addRecord, navigate]);

  if (!result) return null;

  function handleRetry() {
    // 같은 이미지/피스수로 새 게임 시작 — pieceCount 유지하고 result 비우면 PlayPage가 새로 init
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
      <ActionButtons onRetry={handleRetry} onNew={handleNew} />
    </div>
  );
}
