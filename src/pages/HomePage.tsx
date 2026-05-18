import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiPuzzleImage } from '../../shared/api-types';
import { RecordsList } from '../components/records/RecordsList';
import { UserBadge } from '../components/auth/UserBadge';
import { ImageThumb } from '../components/library/ImageThumb';
import { ImagePreviewModal } from '../components/library/ImagePreviewModal';
import { OnboardingOverlay, useOnboarding } from '../components/onboarding/OnboardingOverlay';
import { Button } from '../components/common/Button';
import { useGameContext } from '../contexts/GameContext';
import { useRecords } from '../hooks/useRecords';
import { useAuth } from '../contexts/AuthContext';
import { activeGameStore } from '../storage/activeGame';
import { searchImages } from '../api/images';
import { loadImage } from '../utils/image';

export function HomePage() {
  const { setImage, setImageId, reset } = useGameContext();
  const { records, clear } = useRecords();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [hasActive, setHasActive] = useState(false);
  const [curated, setCurated] = useState<ApiPuzzleImage[]>([]);
  const [previewImage, setPreviewImage] = useState<ApiPuzzleImage | null>(null);
  const onboarding = useOnboarding();

  useEffect(() => {
    setHasActive(activeGameStore.exists());
  }, []);

  useEffect(() => {
    searchImages({ official: 'true', sort: 'popular', limit: 12 })
      .then((r) => setCurated(r.items))
      .catch(console.error);
  }, []);

  const handlePlay = useCallback(
    async (image: ApiPuzzleImage) => {
      try {
        reset();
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
        navigate('/config');
      } catch (err) {
        console.error(err);
      }
    },
    [navigate, reset, setImage, setImageId],
  );

  function handleResume() {
    navigate('/play?resume=1');
  }

  function handleDiscard() {
    activeGameStore.clear();
    setHasActive(false);
  }

  return (
    <div className="page home-page">
      <header className="top-bar">
        <h1 className="brand">🧩 직소 퍼즐</h1>
        <div className="top-bar-actions">
          <button className="btn btn-ghost" onClick={() => navigate('/search')} type="button">
            검색
          </button>
          <button className="btn btn-ghost" onClick={() => navigate('/library')} type="button">
            라이브러리
          </button>
          <button className="btn btn-ghost" onClick={() => navigate('/rankings')} type="button">
            오늘의 랭킹
          </button>
          <button className="btn btn-ghost" onClick={() => navigate('/match')} type="button">
            ⚔️ 매치
          </button>
          <button className="btn btn-ghost" onClick={() => navigate('/me/records')} type="button">
            내 기록
          </button>
          {user?.isAdmin && (
            <button className="btn btn-outline" onClick={() => navigate('/admin')} type="button">
              어드민
            </button>
          )}
          <UserBadge />
        </div>
      </header>
      <p className="lead">큐레이션된 사진을 클릭해 바로 시작하거나, 라이브러리에서 본인 사진을 추가해보세요</p>

      {hasActive && (
        <section className="resume-section">
          <div className="resume-icon">⏸</div>
          <div className="resume-body">
            <h3>진행 중인 게임이 있어요</h3>
            <p>이어서 풀까요?</p>
          </div>
          <div className="resume-actions">
            <Button variant="primary" onClick={handleResume}>
              이어서 풀기
            </Button>
            <Button variant="ghost" onClick={handleDiscard}>
              포기
            </Button>
          </div>
        </section>
      )}

      <section className="curated-section">
        <div className="section-head">
          <h2 className="section-title">추천 이미지</h2>
          <Button variant="ghost" onClick={() => navigate('/search')}>
            모두 보기 →
          </Button>
        </div>
        {curated.length === 0 ? (
          <p className="status-msg dim">
            아직 큐레이션된 이미지가 없어요.{' '}
            {user?.isAdmin && (
              <button className="link-btn" onClick={() => navigate('/admin/upload')} type="button">
                지금 업로드하기 →
              </button>
            )}
          </p>
        ) : (
          <div className="curated-grid">
            {curated.map((img) => (
              <ImageThumb
                key={img.id}
                image={img}
                onSelect={(i) => setPreviewImage(i)}
                onPlay={handlePlay}
              />
            ))}
          </div>
        )}
      </section>

      <section className="records-section">
        <RecordsList records={records} onClear={clear} />
      </section>
      <footer className="home-footer">
        <p>로컬 기록은 브라우저에 저장. 일일 랭킹/이미지/베스트는 서버에 계정별로 저장됩니다.</p>
      </footer>

      <ImagePreviewModal
        image={previewImage}
        onClose={() => setPreviewImage(null)}
        onPlay={handlePlay}
        onTagClick={(t) => {
          setPreviewImage(null);
          navigate(`/search?tag=${encodeURIComponent(t)}`);
        }}
      />

      {onboarding.shouldShow && <OnboardingOverlay onClose={onboarding.markSeen} />}
    </div>
  );
}
