import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../common/Button';
import {
  createPickerSession,
  deletePickerSession,
  GooglePhotosClientError,
  listPickedMediaItems,
  openPickerPopup,
  pollPickerSession,
  requestPickerAccessToken,
  type PickedMediaItem,
} from '../../lib/google-photos';
import { importGooglePhotos } from '../../api/google-photos';
import { fetchCategories } from '../../api/images';
import type { ApiCategory, ApiPuzzleImage } from '../../../shared/api-types';

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: (images: ApiPuzzleImage[]) => void;
  adminMode?: boolean;
}

type Stage =
  | 'idle' // 초기
  | 'requesting-token' // 권한 요청 중
  | 'creating-session' // 세션 생성 중
  | 'waiting-selection' // 팝업 열림, 사용자 선택 대기
  | 'loading-items' // 선택 완료, 항목 조회 중
  | 'ready' // 항목 표시됨, 가져오기 대기
  | 'importing' // 백엔드 import 중
  | 'error';

export function GooglePhotosPicker({ open, onClose, onImported, adminMode = false }: Props) {
  const [stage, setStage] = useState<Stage>('idle');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pickedItems, setPickedItems] = useState<PickedMediaItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string>('');
  const [hashtags, setHashtags] = useState<string>('');
  const [isOfficial, setIsOfficial] = useState<boolean>(adminMode);
  const popupRef = useRef<Window | null>(null);
  const cancelledRef = useRef(false);

  const cleanup = useCallback(async () => {
    if (popupRef.current && !popupRef.current.closed) {
      try {
        popupRef.current.close();
      } catch {
        // ignore
      }
    }
    popupRef.current = null;
    if (accessToken && sessionId) {
      // best-effort 세션 정리
      deletePickerSession(accessToken, sessionId).catch(() => undefined);
    }
  }, [accessToken, sessionId]);

  const startFlow = useCallback(async () => {
    cancelledRef.current = false;
    setError(null);
    setPickedItems([]);
    setSessionId(null);
    setAccessToken(null);

    try {
      setStage('requesting-token');
      const token = await requestPickerAccessToken();
      if (cancelledRef.current) return;
      setAccessToken(token);

      setStage('creating-session');
      const session = await createPickerSession(token);
      if (cancelledRef.current) return;
      setSessionId(session.id);

      // 팝업 열기
      popupRef.current = openPickerPopup(session.pickerUri);
      if (!popupRef.current) {
        setError(
          '팝업이 차단됐어요. 브라우저 설정에서 localhost 팝업을 허용하고 다시 시도해주세요.',
        );
        setStage('error');
        // 차단되면 백업: 새 탭으로 열어주기
        try {
          window.open(session.pickerUri, '_blank', 'noopener');
        } catch {
          // ignore
        }
        return;
      }

      setStage('waiting-selection');
      // 폴링 — 사용자가 선택 완료 또는 팝업 닫을 때까지
      const finalSession = await pollPickerSession(token, session.id, {
        onTick: () => !cancelledRef.current,
      });
      if (cancelledRef.current) return;

      // 팝업 닫기 시도 (사용자가 안 닫았으면)
      if (popupRef.current && !popupRef.current.closed) {
        try {
          popupRef.current.close();
        } catch {
          // ignore (cross-origin은 close 불가)
        }
      }

      if (!finalSession.mediaItemsSet) {
        setError('아직 선택을 완료하지 않으셨어요.');
        setStage('error');
        return;
      }

      setStage('loading-items');
      const items = await listPickedMediaItems(token, session.id);
      if (cancelledRef.current) return;
      if (items.length === 0) {
        setError('선택된 사진이 없어요.');
        setStage('error');
        return;
      }
      setPickedItems(items);
      setStage('ready');
    } catch (err) {
      if (cancelledRef.current) return;
      const msg = err instanceof GooglePhotosClientError ? err.message : String(err);
      setError(msg);
      setStage('error');
    }
  }, []);

  // 모달 열림/닫힘 처리
  useEffect(() => {
    if (open) {
      startFlow();
    } else {
      cancelledRef.current = true;
      cleanup();
      setStage('idle');
    }
    return () => {
      cancelledRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      if (e.key === 'Escape' && stage !== 'importing') {
        cancelledRef.current = true;
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stage, onClose]);

  const handleImport = useCallback(async () => {
    if (!accessToken || pickedItems.length === 0) return;
    setStage('importing');
    setError(null);
    try {
      const items = pickedItems.map((p) => ({
        baseUrl: p.mediaFile.baseUrl,
        mimeType: p.mediaFile.mimeType,
        filename: p.mediaFile.filename,
        width: p.mediaFile.mediaFileMetadata?.width
          ? parseInt(p.mediaFile.mediaFileMetadata.width, 10)
          : undefined,
        height: p.mediaFile.mediaFileMetadata?.height
          ? parseInt(p.mediaFile.mediaFileMetadata.height, 10)
          : undefined,
        categoryId: categoryId || null,
        hashtags: hashtags || undefined,
        isOfficial: adminMode ? isOfficial : false,
      }));
      const r = await importGooglePhotos(accessToken, items);
      if (r.failed.length > 0) {
        setError(
          `${r.imported.length}개 가져옴 / ${r.failed.length}개 실패. (${r.failed[0]!.error})`,
        );
        setStage('error');
      }
      onImported(r.imported);
      if (r.failed.length === 0) {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '가져오기 실패');
      setStage('error');
    }
  }, [accessToken, pickedItems, categoryId, hashtags, isOfficial, adminMode, onImported, onClose]);

  const handleClose = useCallback(() => {
    cancelledRef.current = true;
    onClose();
  }, [onClose]);

  const handleRetry = useCallback(() => {
    startFlow();
  }, [startFlow]);

  if (!open) return null;

  const isBusy =
    stage === 'requesting-token' ||
    stage === 'creating-session' ||
    stage === 'waiting-selection' ||
    stage === 'loading-items' ||
    stage === 'importing';

  return (
    <div className="preview-backdrop" onClick={isBusy ? undefined : handleClose}>
      <div className="gp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="gp-modal-head">
          <h2>📷 Google 포토에서 가져오기</h2>
          <button
            className="preview-close"
            onClick={handleClose}
            disabled={stage === 'importing'}
            type="button"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {error && (
          <p className="error-msg gp-error">
            {error}
            <button className="link-btn" onClick={handleRetry} type="button" style={{ marginLeft: 8 }}>
              다시 시도
            </button>
          </p>
        )}

        {stage === 'requesting-token' && <p className="status-msg">Google 권한 요청 중…</p>}
        {stage === 'creating-session' && <p className="status-msg">Picker 세션 생성 중…</p>}
        {stage === 'waiting-selection' && (
          <div className="gp-waiting">
            <p className="status-msg">
              팝업 창에서 Google 포토 사진을 선택해주세요.
              <br />
              선택을 완료하면 자동으로 진행됩니다.
            </p>
            <p className="dim" style={{ fontSize: 12, marginTop: 8, textAlign: 'center' }}>
              팝업이 안 보이면 브라우저 팝업 차단 설정을 확인하세요.
            </p>
          </div>
        )}
        {stage === 'loading-items' && <p className="status-msg">선택된 사진을 불러오는 중…</p>}
        {stage === 'importing' && <p className="status-msg">서버에 저장 중…</p>}

        {(stage === 'ready' || (stage === 'error' && pickedItems.length > 0)) && (
          <>
            <p className="gp-count">{pickedItems.length}장 선택됨</p>
            <div className="gp-grid">
              {pickedItems.map((m) => (
                <div key={m.id} className="gp-thumb selected">
                  <img
                    src={`${m.mediaFile.baseUrl}=w200-h200-c`}
                    alt={m.mediaFile.filename ?? ''}
                    loading="lazy"
                  />
                  <div className="gp-check">✓</div>
                </div>
              ))}
            </div>

            {adminMode && (
              <div className="gp-meta-fields">
                <div className="field-row">
                  <label>카테고리</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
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
              <Button variant="ghost" onClick={handleClose}>
                취소
              </Button>
              <Button variant="primary" onClick={handleImport}>
                {pickedItems.length}장 가져오기
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
