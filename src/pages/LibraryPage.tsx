import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiPuzzleImage } from '../../shared/api-types';
import { ImageCard } from '../components/library/ImageCard';
import { Button } from '../components/common/Button';
import { deleteImage, fetchMyImages, fetchSharedImages, patchImageShared } from '../api/images';
import { useGameContext } from '../contexts/GameContext';
import { loadImage } from '../utils/image';

type Tab = 'mine' | 'shared';

export function LibraryPage() {
  const navigate = useNavigate();
  const { setImage, setImageId, setResult } = useGameContext();
  const [tab, setTab] = useState<Tab>('mine');
  const [images, setImages] = useState<ApiPuzzleImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'likes'>('recent');

  const load = useCallback(async (which: Tab, sortBy: 'recent' | 'likes') => {
    setLoading(true);
    setError(null);
    try {
      const r = which === 'mine' ? await fetchMyImages() : await fetchSharedImages(sortBy);
      setImages(r.images);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : '불러오기 실패');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tab, sort);
  }, [tab, sort, load]);

  const handleSelect = useCallback(
    async (image: ApiPuzzleImage) => {
      // 이미지 url에서 dataURL 생성 (Konva는 HTMLImageElement를 받으므로 URL 자체로 충분하지만,
      // 자동저장이 dataURL을 기대하므로 변환)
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
        await load(tab, sort);
      } catch (err) {
        setError(err instanceof Error ? err.message : '변경 실패');
      }
    },
    [tab, sort, load],
  );

  const handleDelete = useCallback(
    async (image: ApiPuzzleImage) => {
      if (!window.confirm('이 이미지를 삭제하시겠어요? (이미 한 게임 기록은 남아있습니다)')) return;
      try {
        await deleteImage(image.id);
        await load(tab, sort);
      } catch (err) {
        setError(err instanceof Error ? err.message : '삭제 실패');
      }
    },
    [tab, sort, load],
  );

  return (
    <div className="page library-page">
      <header className="library-header">
        <Button variant="ghost" onClick={() => navigate('/')}>
          ← 홈
        </Button>
        <h1>이미지 라이브러리</h1>
        <div style={{ width: 64 }} />
      </header>
      <div className="library-tabs">
        <button className={`tab ${tab === 'mine' ? 'active' : ''}`} onClick={() => setTab('mine')} type="button">
          내 이미지
        </button>
        <button
          className={`tab ${tab === 'shared' ? 'active' : ''}`}
          onClick={() => setTab('shared')}
          type="button"
        >
          공유 이미지
        </button>
      </div>
      {tab === 'shared' && (
        <div className="library-sort">
          <button
            className={`chip ${sort === 'recent' ? 'active' : ''}`}
            onClick={() => setSort('recent')}
            type="button"
          >
            최신순
          </button>
          <button
            className={`chip ${sort === 'likes' ? 'active' : ''}`}
            onClick={() => setSort('likes')}
            type="button"
          >
            좋아요순
          </button>
        </div>
      )}
      {loading && <p className="status-msg">불러오는 중…</p>}
      {error && <p className="error-msg">{error}</p>}
      {!loading && images.length === 0 && (
        <p className="status-msg">
          {tab === 'mine'
            ? '아직 등록한 이미지가 없어요. 홈에서 첫 이미지를 올려보세요.'
            : '아직 공유된 이미지가 없어요.'}
        </p>
      )}
      <div className="image-grid">
        {images.map((img) => (
          <ImageCard
            key={img.id}
            image={img}
            onSelect={handleSelect}
            onToggleShare={img.isMine ? handleToggleShare : undefined}
            onDelete={img.isMine ? handleDelete : undefined}
          />
        ))}
      </div>
    </div>
  );
}
