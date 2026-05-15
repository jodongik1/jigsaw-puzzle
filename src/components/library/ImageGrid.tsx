import { useEffect, useRef } from 'react';
import type { ApiPuzzleImage } from '../../../shared/api-types';
import { ImageThumb } from './ImageThumb';

interface Props {
  images: ApiPuzzleImage[];
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onSelect: (img: ApiPuzzleImage) => void;
  onPlay?: (img: ApiPuzzleImage) => void;
}

export function ImageGrid({ images, loading, hasMore, onLoadMore, onSelect, onPlay }: Props) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasMore || !onLoadMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, onLoadMore]);

  return (
    <div className="image-grid-wrap">
      <div className="image-grid-tight">
        {images.map((img) => (
          <ImageThumb key={img.id} image={img} onSelect={onSelect} onPlay={onPlay} />
        ))}
      </div>
      {hasMore && <div ref={sentinelRef} className="grid-sentinel" />}
      {loading && <p className="status-msg">불러오는 중…</p>}
      {!hasMore && images.length > 0 && <p className="status-msg dim">— 끝 —</p>}
    </div>
  );
}
