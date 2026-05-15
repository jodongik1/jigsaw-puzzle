import { useCallback, useEffect, useState } from 'react';
import { Button } from '../common/Button';
import {
  GooglePhotosClientError,
  listRecentPhotos,
  requestPhotosAccessToken,
  type GooglePhotoItem,
} from '../../lib/google-photos';
import { importGooglePhotos } from '../../api/google-photos';
import { fetchCategories } from '../../api/images';
import type { ApiCategory, ApiPuzzleImage } from '../../../shared/api-types';

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: (images: ApiPuzzleImage[]) => void;
  adminMode?: boolean; // true이면 isOfficial 토글 + 카테고리/태그 입력 노출
}

export function GooglePhotosPicker({ open, onClose, onImported, adminMode = false }: Props) {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [items, setItems] = useState<GooglePhotoItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string>('');
  const [hashtags, setHashtags] = useState<string>('');
  const [isOfficial, setIsOfficial] = useState<boolean>(adminMode);
  const [busy, setBusy] = useState(false);

  // 모달 열림 시 권한 요청 + 사진 로드
  useEffect(() => {
    if (!open) return;
    setAccessToken(null);
    setItems([]);
    setSelected(new Set());
    setError(null);
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const token = await requestPhotosAccessToken();
        if (cancelled) return;
        setAccessToken(token);
        const photos = await listRecentPhotos(token, 60);
        if (cancelled) return;
        setItems(photos);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof GooglePhotosClientError ? err.message : '권한 요청 실패';
        setError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // adminMode 일 때 카테고리 로드
  useEffect(() => {
    if (open && adminMode && categories.length === 0) {
      fetchCategories().then((r) => setCategories(r.categories)).catch(console.error);
    }
  }, [open, adminMode, categories.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleImport = useCallback(async () => {
    if (!accessToken || selected.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const itemsToImport = Array.from(selected).map((id) => ({
        mediaItemId: id,
        categoryId: categoryId || null,
        hashtags: hashtags || undefined,
        isOfficial: adminMode ? isOfficial : false,
      }));
      const r = await importGooglePhotos(accessToken, itemsToImport);
      if (r.failed.length > 0) {
        setError(
          `${r.imported.length}개 가져옴 / ${r.failed.length}개 실패. (${r.failed[0]!.error})`,
        );
      }
      onImported(r.imported);
      if (r.failed.length === 0) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '가져오기 실패');
    } finally {
      setBusy(false);
    }
  }, [accessToken, selected, categoryId, hashtags, isOfficial, adminMode, onImported, onClose]);

  if (!open) return null;

  return (
    <div className="preview-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="gp-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gp-modal-head">
          <h2>📷 Google 포토에서 가져오기</h2>
          <button className="preview-close" onClick={onClose} disabled={busy} type="button" aria-label="닫기">
            ✕
          </button>
        </div>

        {error && <p className="error-msg gp-error">{error}</p>}

        {loading && <p className="status-msg">Google 포토에 접속 중…</p>}

        {!loading && !accessToken && !error && (
          <p className="status-msg">권한 부여 팝업을 확인해주세요.</p>
        )}

        {!loading && accessToken && items.length === 0 && (
          <p className="status-msg">최근 사진을 찾을 수 없습니다.</p>
        )}

        {items.length > 0 && (
          <>
            <p className="gp-count">
              {selected.size}장 선택 · 최근 {items.length}장 중에서
            </p>
            <div className="gp-grid">
              {items.map((m) => {
                const isSel = selected.has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`gp-thumb ${isSel ? 'selected' : ''}`}
                    onClick={() => toggleSelect(m.id)}
                  >
                    <img src={`${m.baseUrl}=w200-h200-c`} alt={m.filename} loading="lazy" />
                    {isSel && <div className="gp-check">✓</div>}
                  </button>
                );
              })}
            </div>

            {adminMode && (
              <div className="gp-meta-fields">
                <div className="field-row">
                  <label>카테고리</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">(없음)</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-row">
                  <label>해쉬태그</label>
                  <input
                    type="text"
                    placeholder="콤마 구분 (예: 바다, 여행)"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                  />
                </div>
                <div className="field-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={isOfficial}
                      onChange={(e) => setIsOfficial(e.target.checked)}
                    />
                    공식 이미지로 등록 (자동 공유)
                  </label>
                </div>
              </div>
            )}

            <div className="gp-actions">
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                취소
              </Button>
              <Button
                variant="primary"
                onClick={handleImport}
                disabled={selected.size === 0 || busy}
              >
                {busy ? '가져오는 중...' : `${selected.size}장 가져오기`}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
