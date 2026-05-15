import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/common/Button';
import type { ApiMyRecordEntry, ApiPuzzleImage } from '../../shared/api-types';
import { fetchMyRecords } from '../api/records';
import { useGameContext } from '../contexts/GameContext';
import { loadImage } from '../utils/image';
import { formatDateShort, formatElapsed, formatScore } from '../utils/format';

export function MyRecordsPage() {
  const navigate = useNavigate();
  const { setImage, setImageId, setResult } = useGameContext();
  const [entries, setEntries] = useState<ApiMyRecordEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyRecords()
      .then((r) => {
        if (!cancelled) {
          setEntries(r.entries);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '불러오기 실패');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePlayAgain = useCallback(
    async (image: ApiPuzzleImage | null) => {
      if (!image) return;
      try {
        const img = await loadImage(image.url);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas 2d unavailable');
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        setImage({ dataUrl, width: img.naturalWidth, height: img.naturalHeight });
        setImageId(image.id);
        setResult(null);
        navigate('/config');
      } catch (err) {
        setError(err instanceof Error ? err.message : '이미지를 불러올 수 없어요');
      }
    },
    [navigate, setImage, setImageId, setResult],
  );

  return (
    <div className="page my-records-page">
      <header className="my-records-header">
        <Button variant="ghost" onClick={() => navigate('/')}>← 홈</Button>
        <h1>내 기록</h1>
        <div style={{ width: 64 }} />
      </header>
      <p className="lead">내가 풀어본 이미지/피스수 조합별 베스트 기록</p>
      {loading && <p className="status-msg">불러오는 중…</p>}
      {error && <p className="error-msg">{error}</p>}
      {!loading && entries.length === 0 && (
        <p className="status-msg">아직 기록이 없어요. 첫 퍼즐을 풀어보세요!</p>
      )}
      <div className="records-cards">
        {entries.map((e, i) => (
          <div className="record-card" key={`${e.image?.id ?? 'none'}-${e.pieceCount}-${i}`}>
            <div className="record-card-image">
              {e.image ? (
                <img src={e.image.url} alt="" loading="lazy" />
              ) : (
                <div className="record-card-noimage">이미지 없음</div>
              )}
            </div>
            <div className="record-card-body">
              <div className="record-card-row">
                <span className="record-card-pieces">{e.pieceCount}피스</span>
                <span className="record-card-stars">{'★'.repeat(e.bestStars)}{'☆'.repeat(5 - e.bestStars)}</span>
              </div>
              <div className="record-card-score">{formatScore(e.bestScore)}</div>
              <div className="record-card-meta">
                <span>{formatElapsed(e.bestElapsedMs)}</span>
                <span className="dim">· {e.totalPlays}회 플레이</span>
              </div>
              <div className="record-card-date">{formatDateShort(e.playedAt)}</div>
              {e.image && (
                <Button variant="outline" onClick={() => handlePlayAgain(e.image)}>
                  다시 플레이
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
