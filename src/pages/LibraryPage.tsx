import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiPuzzleImage } from '../../shared/api-types';
import { ImageCard } from '../components/library/ImageCard';
import { ImageUploader } from '../components/upload/ImageUploader';
import { ImagePreviewModal } from '../components/library/ImagePreviewModal';
import { GooglePhotosPicker } from '../components/library/GooglePhotosPicker';
import { Button } from '../components/common/Button';
import {
  deleteImage,
  fetchMyFavorites,
  fetchMyImages,
  fetchSharedImages,
  patchImageShared,
} from '../api/images';
import { useGameContext } from '../contexts/GameContext';
import { loadImage } from '../utils/image';

type Tab = 'mine' | 'favorites' | 'shared';

export function LibraryPage() {
  const navigate = useNavigate();
  const { setImage, setImageId, setResult } = useGameContext();
  const [tab, setTab] = useState<Tab>('mine');
  const [images, setImages] = useState<ApiPuzzleImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUploader, setShowUploader] = useState(false);
  const [showGooglePicker, setShowGooglePicker] = useState(false);
  const [previewImage, setPreviewImage] = useState<ApiPuzzleImage | null>(null);

  const load = useCallback(async (which: Tab) => {
    setLoading(true);
    setError(null);
    try {
      const r =
        which === 'mine'
          ? await fetchMyImages()
          : which === 'favorites'
            ? await fetchMyFavorites()
            : await fetchSharedImages();
      setImages(r.images);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : '불러오기 실패');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tab);
  }, [tab, load]);

  const handlePlay = useCallback(
    async (image: ApiPuzzleImage) => {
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
        console.error(err);
        setError('이미지를 불러올 수 없어요.');
      }
    },
    [navigate, setImage, setImageId, setResult],
  );

  const handleToggleShare = useCallback(
    async (image: ApiPuzzleImage) => {
      try {
        await patchImageShared(image.id, !image.isShared);
        await load(tab);
      } catch (err) {
        setError(err instanceof Error ? err.message : '변경 실패');
      }
    },
    [tab, load],
  );

  const handleDelete = useCallback(
    async (image: ApiPuzzleImage) => {
      if (!window.confirm('이 이미지를 삭제하시겠어요? (이미 한 게임 기록은 남아있습니다)')) return;
      try {
        await deleteImage(image.id);
        await load(tab);
      } catch (err) {
        setError(err instanceof Error ? err.message : '삭제 실패');
      }
    },
    [tab, load],
  );

  const handleUploaded = useCallback(() => {
    setShowUploader(false);
    load(tab);
  }, [tab, load]);

  return (
    <div className="page library-page">
      <header className="library-header">
        <Button variant="ghost" onClick={() => navigate('/')}>
          ← 홈
        </Button>
        <h1>이미지 라이브러리</h1>
        <Button variant="ghost" onClick={() => navigate('/search')}>
          전체 검색 →
        </Button>
      </header>
      <div className="library-tabs">
        <button
          className={`tab ${tab === 'mine' ? 'active' : ''}`}
          onClick={() => setTab('mine')}
          type="button"
        >
          내 이미지
        </button>
        <button
          className={`tab ${tab === 'favorites' ? 'active' : ''}`}
          onClick={() => setTab('favorites')}
          type="button"
        >
          ★ 즐겨찾기
        </button>
        <button
          className={`tab ${tab === 'shared' ? 'active' : ''}`}
          onClick={() => setTab('shared')}
          type="button"
        >
          공유 이미지
        </button>
      </div>

      {tab === 'mine' && (
        <section className="library-upload-section">
          {showUploader ? (
            <ImageUploader onUploaded={handleUploaded} />
          ) : (
            <div className="upload-buttons">
              <Button variant="primary" onClick={() => setShowUploader(true)}>
                + 새 이미지 업로드
              </Button>
              <Button variant="outline" onClick={() => setShowGooglePicker(true)}>
                📷 Google 포토에서 가져오기
              </Button>
            </div>
          )}
        </section>
      )}

      {loading && <p className="status-msg">불러오는 중…</p>}
      {error && <p className="error-msg">{error}</p>}
      {!loading && images.length === 0 && (
        <p className="status-msg">
          {tab === 'mine'
            ? '아직 등록한 이미지가 없어요. 위에서 첫 이미지를 올려보세요.'
            : tab === 'favorites'
              ? '아직 즐겨찾기한 이미지가 없어요. 검색에서 마음에 드는 이미지에 ★을 눌러보세요.'
              : '아직 공유된 이미지가 없어요.'}
        </p>
      )}
      <div className="image-grid">
        {images.map((img) => (
          <ImageCard
            key={img.id}
            image={img}
            onSelect={(i) => setPreviewImage(i)}
            onToggleShare={img.isMine ? handleToggleShare : undefined}
            onDelete={img.isMine ? handleDelete : undefined}
          />
        ))}
      </div>
      <ImagePreviewModal
        image={previewImage}
        onClose={() => setPreviewImage(null)}
        onPlay={handlePlay}
      />
      <GooglePhotosPicker
        open={showGooglePicker}
        onClose={() => setShowGooglePicker(false)}
        onImported={() => {
          setShowGooglePicker(false);
          load(tab);
        }}
      />
    </div>
  );
}
