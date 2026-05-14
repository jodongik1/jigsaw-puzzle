import { useNavigate } from 'react-router-dom';
import { ImageUploader } from '../components/upload/ImageUploader';
import { RecordsList } from '../components/records/RecordsList';
import { useGameContext } from '../contexts/GameContext';
import { useRecords } from '../hooks/useRecords';

export function HomePage() {
  const { setImage, reset } = useGameContext();
  const { records, clear } = useRecords();
  const navigate = useNavigate();

  function handleUploaded(img: { dataUrl: string; width: number; height: number }) {
    reset();
    setImage(img);
    navigate('/config');
  }

  return (
    <div className="page home-page">
      <header className="home-header">
        <h1>🧩 직소 퍼즐</h1>
        <p className="lead">이미지를 올리고 피스를 맞춰보세요</p>
      </header>
      <section className="upload-section">
        <ImageUploader onUploaded={handleUploaded} />
      </section>
      <section className="records-section">
        <RecordsList records={records} onClear={clear} />
      </section>
      <footer className="home-footer">
        <p>
          기록은 브라우저(localStorage)에 저장됩니다. 다른 기기에서는 보이지 않습니다.
        </p>
      </footer>
    </div>
  );
}
