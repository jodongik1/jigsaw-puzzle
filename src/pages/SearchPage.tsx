import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ApiCategory, ApiPuzzleImage } from '../../shared/api-types';
import { Button } from '../components/common/Button';
import { ImageGrid } from '../components/library/ImageGrid';
import { ImagePreviewModal } from '../components/library/ImagePreviewModal';
import { fetchCategories, searchImages } from '../api/images';
import { useGameContext } from '../contexts/GameContext';
import { loadImage } from '../utils/image';

type Sort = 'recent' | 'likes' | 'popular';

export function SearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { setImage, setImageId, setResult } = useGameContext();

  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [items, setItems] = useState<ApiPuzzleImage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewImage, setPreviewImage] = useState<ApiPuzzleImage | null>(null);

  const q = searchParams.get('q') ?? '';
  const tag = searchParams.get('tag') ?? '';
  const categoryId = searchParams.get('categoryId') ?? '';
  const sort = (searchParams.get('sort') as Sort) ?? 'recent';

  useEffect(() => {
    fetchCategories().then((r) => setCategories(r.categories)).catch(console.error);
  }, []);

  const load = useCallback(
    async (reset: boolean) => {
      setLoading(true);
      try {
        const r = await searchImages({
          q: q || undefined,
          tag: tag || undefined,
          categoryId: categoryId || undefined,
          sort,
          cursor: reset ? undefined : cursor ?? undefined,
          limit: 20,
        });
        setItems((prev) => (reset ? r.items : [...prev, ...r.items]));
        setCursor(r.nextCursor);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [q, tag, categoryId, sort, cursor],
  );

  useEffect(() => {
    setItems([]);
    setCursor(null);
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, tag, categoryId, sort]);

  function patchParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  }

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
      }
    },
    [navigate, setImage, setImageId, setResult],
  );

  return (
    <div className="page search-page">
      <header className="search-header">
        <Button variant="ghost" onClick={() => navigate('/')}>
          ← 홈
        </Button>
        <h1>이미지 검색</h1>
        <div style={{ width: 64 }} />
      </header>

      <div className="search-bar">
        <input
          type="search"
          placeholder="이미지 이름이나 태그로 검색"
          value={q}
          onChange={(e) => patchParams({ q: e.target.value })}
        />
        <div className="sort-toggle">
          {(['recent', 'likes', 'popular'] as Sort[]).map((s) => (
            <button
              key={s}
              className={`chip ${sort === s ? 'active' : ''}`}
              onClick={() => patchParams({ sort: s })}
              type="button"
            >
              {s === 'recent' ? '최신순' : s === 'likes' ? '좋아요순' : '인기순'}
            </button>
          ))}
        </div>
      </div>

      <div className="search-categories">
        <button
          className={`chip ${!categoryId ? 'active' : ''}`}
          onClick={() => patchParams({ categoryId: null })}
          type="button"
        >
          전체
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            className={`chip ${categoryId === c.id ? 'active' : ''}`}
            onClick={() => patchParams({ categoryId: c.id })}
            type="button"
          >
            {c.name}
          </button>
        ))}
      </div>

      {tag && (
        <div className="active-tag">
          태그: <strong>#{tag}</strong>
          <button className="link-btn" onClick={() => patchParams({ tag: null })} type="button">
            ✕
          </button>
        </div>
      )}

      <ImageGrid
        images={items}
        loading={loading}
        hasMore={!!cursor}
        onLoadMore={() => load(false)}
        onSelect={(img) => setPreviewImage(img)}
        onPlay={handlePlay}
      />

      <ImagePreviewModal
        image={previewImage}
        onClose={() => setPreviewImage(null)}
        onPlay={handlePlay}
        onTagClick={(t) => {
          setPreviewImage(null);
          patchParams({ tag: t });
        }}
      />
    </div>
  );
}
