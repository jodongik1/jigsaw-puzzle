import { useState } from 'react';
import type { ApiPuzzleImage } from '../../../shared/api-types';
import { Button } from '../common/Button';
import { toggleImageLike } from '../../api/images';

interface Props {
  image: ApiPuzzleImage;
  onSelect: (image: ApiPuzzleImage) => void;
  onToggleShare?: (image: ApiPuzzleImage) => void;
  onDelete?: (image: ApiPuzzleImage) => void;
}

export function ImageCard({ image, onSelect, onToggleShare, onDelete }: Props) {
  const [likeCount, setLikeCount] = useState(image.likeCount);
  const [liked, setLiked] = useState(image.isLikedByMe);
  const [busy, setBusy] = useState(false);

  async function handleLike() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await toggleImageLike(image.id);
      setLiked(r.liked);
      setLikeCount(r.likeCount);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="image-card">
      <div className="image-card-thumb">
        <img src={image.url} alt="" loading="lazy" />
        {image.isMine && (
          <span className={`badge ${image.isShared ? 'badge-shared' : 'badge-private'}`}>
            {image.isShared ? '공유 중' : '비공개'}
          </span>
        )}
      </div>
      <div className="image-card-body">
        <div className="image-card-meta">
          <span className="uploader">{image.uploaderName}</span>
          <span className="image-card-dims">
            {image.width}×{image.height}
          </span>
        </div>
        <div className="image-card-actions">
          <Button variant="primary" onClick={() => onSelect(image)}>
            플레이
          </Button>
          {!image.isMine && (
            <button
              className={`like-btn ${liked ? 'liked' : ''}`}
              onClick={handleLike}
              type="button"
              disabled={busy}
              aria-pressed={liked}
            >
              ♥ {likeCount}
            </button>
          )}
          {image.isMine && onToggleShare && (
            <button
              className="link-btn"
              onClick={() => onToggleShare(image)}
              type="button"
            >
              {image.isShared ? '비공개로' : '공유'}
            </button>
          )}
          {image.isMine && onDelete && (
            <button className="link-btn link-danger" onClick={() => onDelete(image)} type="button">
              삭제
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
