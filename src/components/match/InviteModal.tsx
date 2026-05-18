import { useEffect, useState } from 'react';
import { Button } from '../common/Button';
import { fetchMyImages, fetchSharedImages } from '../../api/images';
import type { ApiDiscoveredUser, ApiPuzzleImage } from '../../../shared/api-types';

const PRESETS = [12, 30, 60, 100] as const;
type Preset = (typeof PRESETS)[number];

interface Props {
  target: ApiDiscoveredUser | null;
  onClose: () => void;
  onSubmit: (opts: { image: ApiPuzzleImage; pieceCount: Preset }) => void;
}

export function InviteModal({ target, onClose, onSubmit }: Props) {
  const [pieceCount, setPieceCount] = useState<Preset>(30);
  const [tab, setTab] = useState<'mine' | 'shared'>('shared');
  const [images, setImages] = useState<ApiPuzzleImage[]>([]);
  const [selectedImage, setSelectedImage] = useState<ApiPuzzleImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setLoading(true);
    setError(null);
    const fetcher = tab === 'mine' ? fetchMyImages : fetchSharedImages;
    fetcher()
      .then((r) => {
        // 비공개 이미지는 매치에 사용 불가하므로 'mine'에서도 isShared만 노출
        const usable = r.images.filter((i) => i.isShared || tab === 'mine');
        setImages(usable);
      })
      .catch((err) => setError(err instanceof Error ? err.message : '불러오기 실패'))
      .finally(() => setLoading(false));
  }, [target, tab]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  function handleSubmit() {
    if (!selectedImage) {
      setError('이미지를 선택하세요');
      return;
    }
    if (!selectedImage.isShared) {
      setError('매치용 이미지는 공유 상태여야 합니다 (라이브러리에서 공유로 변경)');
      return;
    }
    onSubmit({ image: selectedImage, pieceCount });
  }

  function handleRandom() {
    if (images.length === 0) {
      setError('선택 가능한 이미지가 없어요');
      return;
    }
    const shared = images.filter((i) => i.isShared);
    if (shared.length === 0) {
      setError('공유된 이미지가 없어요');
      return;
    }
    const random = shared[Math.floor(Math.random() * shared.length)]!;
    setSelectedImage(random);
  }

  return (
    <div className="preview-backdrop" onClick={onClose}>
      <div className="invite-modal" onClick={(e) => e.stopPropagation()}>
        <div className="gp-modal-head">
          <h2>{target.displayName}에게 매치 신청</h2>
          <button className="preview-close" onClick={onClose} type="button" aria-label="닫기">
            ✕
          </button>
        </div>

        <section>
          <h3 className="section-title">피스 수</h3>
          <div className="preset-grid">
            {PRESETS.map((n) => (
              <button
                key={n}
                className={`preset-btn ${pieceCount === n ? 'active' : ''}`}
                onClick={() => setPieceCount(n)}
                type="button"
              >
                <div className="preset-num">{n}피스</div>
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="invite-image-head">
            <h3 className="section-title">이미지</h3>
            <Button variant="ghost" onClick={handleRandom}>
              🎲 랜덤
            </Button>
          </div>
          <div className="library-tabs">
            <button
              className={`tab ${tab === 'shared' ? 'active' : ''}`}
              onClick={() => setTab('shared')}
              type="button"
            >
              공유
            </button>
            <button
              className={`tab ${tab === 'mine' ? 'active' : ''}`}
              onClick={() => setTab('mine')}
              type="button"
            >
              내 이미지
            </button>
          </div>

          {loading && <p className="status-msg">불러오는 중…</p>}
          {!loading && images.length === 0 && (
            <p className="status-msg dim">
              사용 가능한 이미지가 없어요. 라이브러리에서 이미지를 공유로 등록해주세요.
            </p>
          )}

          <div className="invite-image-grid">
            {images.map((img) => (
              <button
                key={img.id}
                className={`invite-thumb ${selectedImage?.id === img.id ? 'selected' : ''}`}
                onClick={() => setSelectedImage(img)}
                type="button"
              >
                <img src={img.url} alt="" loading="lazy" />
                {selectedImage?.id === img.id && <div className="gp-check">✓</div>}
                {!img.isShared && <div className="invite-thumb-warn">비공개</div>}
              </button>
            ))}
          </div>
        </section>

        {error && <p className="error-msg">{error}</p>}

        <div className="gp-actions">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={!selectedImage}>
            📨 매치 신청
          </Button>
        </div>
      </div>
    </div>
  );
}
