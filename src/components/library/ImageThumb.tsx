import type { ApiPuzzleImage } from '../../../shared/api-types';

interface Props {
  image: ApiPuzzleImage;
  onSelect: (img: ApiPuzzleImage) => void;
  onPlay?: (img: ApiPuzzleImage) => void;
}

export function ImageThumb({ image, onSelect, onPlay }: Props) {
  return (
    <div className="image-thumb" onClick={() => onSelect(image)} role="button" tabIndex={0}>
      <div className="image-thumb-img">
        <img src={image.url} alt={image.originalName ?? ''} loading="lazy" />
        {image.isOfficial && <span className="badge badge-official">공식</span>}
      </div>
      <div className="image-thumb-overlay">
        <div className="image-thumb-meta">
          <span className="thumb-likes">♥ {image.likeCount}</span>
          <span className="thumb-plays">▶ {image.playCount}</span>
        </div>
        {onPlay && (
          <button
            className="thumb-play"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(image);
            }}
            type="button"
          >
            ▶
          </button>
        )}
      </div>
    </div>
  );
}
