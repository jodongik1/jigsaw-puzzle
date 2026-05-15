import { useEffect, useState } from 'react';
import type { ApiPuzzleImage } from '../../../shared/api-types';
import { Button } from '../common/Button';
import { toggleImageFavorite, toggleImageLike } from '../../api/images';
import { formatScore } from '../../utils/format';

interface Props {
  image: ApiPuzzleImage | null;
  onClose: () => void;
  onPlay?: (image: ApiPuzzleImage) => void;
  onTagClick?: (tag: string) => void;
}

export function ImagePreviewModal({ image, onClose, onPlay, onTagClick }: Props) {
  const [likeCount, setLikeCount] = useState(image?.likeCount ?? 0);
  const [liked, setLiked] = useState(image?.isLikedByMe ?? false);
  const [favorited, setFavorited] = useState(image?.isFavoritedByMe ?? false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (image) {
      setLikeCount(image.likeCount);
      setLiked(image.isLikedByMe);
      setFavorited(image.isFavoritedByMe);
    }
  }, [image]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  async function handleLike() {
    if (busy || !image) return;
    setBusy(true);
    try {
      const r = await toggleImageLike(image.id);
      setLiked(r.liked);
      setLikeCount(r.likeCount);
    } finally {
      setBusy(false);
    }
  }
  async function handleFav() {
    if (busy || !image) return;
    setBusy(true);
    try {
      const r = await toggleImageFavorite(image.id);
      setFavorited(r.favorited);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="preview-backdrop" onClick={onClose}>
      <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
        <button className="preview-close" onClick={onClose} type="button" aria-label="닫기">
          ✕
        </button>
        <div className="preview-image-wrap">
          <img src={image.url} alt={image.originalName ?? ''} />
        </div>
        <div className="preview-body">
          <div className="preview-meta">
            <div className="preview-title">
              {image.originalName ?? '제목 없음'}
              {image.isOfficial && <span className="badge badge-official">공식</span>}
            </div>
            <div className="preview-sub">
              <span>{image.uploaderName}</span>
              <span className="dim">· {image.width}×{image.height}</span>
              {image.category && <span className="dim">· {image.category.name}</span>}
              <span className="dim">· ▶ {formatScore(image.playCount)} 플레이</span>
            </div>
            {image.hashtags.length > 0 && (
              <div className="preview-tags">
                {image.hashtags.map((t) => (
                  <button key={t} className="hashtag-chip" onClick={() => onTagClick?.(t)} type="button">
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="preview-actions">
            {onPlay && (
              <Button variant="primary" onClick={() => onPlay(image)}>
                ▶ 플레이
              </Button>
            )}
            <button
              className={`like-btn ${liked ? 'liked' : ''}`}
              onClick={handleLike}
              disabled={busy}
              type="button"
            >
              ♥ {likeCount}
            </button>
            <button
              className={`fav-btn ${favorited ? 'favorited' : ''}`}
              onClick={handleFav}
              disabled={busy}
              type="button"
              aria-label="즐겨찾기"
            >
              ★ {favorited ? '즐겨찾음' : '즐겨찾기'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
