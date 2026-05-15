import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImageUploader } from '../components/upload/ImageUploader';
import { RecordsList } from '../components/records/RecordsList';
import { UserBadge } from '../components/auth/UserBadge';
import { Button } from '../components/common/Button';
import { useGameContext } from '../contexts/GameContext';
import { useRecords } from '../hooks/useRecords';
import { useAuth } from '../contexts/AuthContext';
import { activeGameStore } from '../storage/activeGame';

export function HomePage() {
  const { setImage, setImageId, reset } = useGameContext();
  const { records, clear } = useRecords();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [hasActive, setHasActive] = useState(false);

  useEffect(() => {
    setHasActive(activeGameStore.exists());
  }, []);

  function handleUploaded(img: { dataUrl: string; width: number; height: number; imageId: string }) {
    reset();
    setImage({ dataUrl: img.dataUrl, width: img.width, height: img.height });
    setImageId(img.imageId);
    navigate('/config');
  }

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
          <button className="btn btn-ghost" onClick={() => navigate('/library')} type="button">
            라이브러리
          </button>
          <button className="btn btn-ghost" onClick={() => navigate('/rankings')} type="button">
            오늘의 랭킹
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
      <p className="lead">이미지를 올리거나 라이브러리에서 골라 퍼즐을 풀어보세요</p>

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

      <section className="upload-section">
        <ImageUploader onUploaded={handleUploaded} />
      </section>
      <section className="records-section">
        <RecordsList records={records} onClear={clear} />
      </section>
      <footer className="home-footer">
        <p>로컬 기록은 브라우저에 저장. 일일 랭킹/이미지/베스트는 서버에 계정별로 저장됩니다.</p>
      </footer>
    </div>
  );
}
