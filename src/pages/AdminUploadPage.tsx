import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/common/Button';
import { fetchCategories, uploadImage } from '../api/images';
import type { ApiCategory, ApiPuzzleImage } from '../../shared/api-types';
import { validateAndPrepareImage } from '../utils/image';
import { GooglePhotosPicker } from '../components/library/GooglePhotosPicker';

interface QueueItem {
  id: string;
  file: File;
  thumbDataUrl: string;
  width: number;
  height: number;
  categoryId: string | null;
  hashtags: string;
  isOfficial: boolean;
  status: 'idle' | 'uploading' | 'done' | 'error';
  error?: string;
  result?: ApiPuzzleImage;
}

export function AdminUploadPage() {
  const navigate = useNavigate();
  const { user, status: authStatus } = useAuth();
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [showGooglePicker, setShowGooglePicker] = useState(false);
  const [recentImported, setRecentImported] = useState<ApiPuzzleImage[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (authStatus === 'ready' && (!user || !user.isAdmin)) {
      navigate('/', { replace: true });
    }
  }, [authStatus, user, navigate]);

  useEffect(() => {
    fetchCategories().then((r) => setCategories(r.categories)).catch(console.error);
  }, []);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    for (const f of arr) {
      const v = await validateAndPrepareImage(f);
      if (!v.ok || !v.dataUrl || !v.width || !v.height) {
        setQueue((q) => [
          ...q,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file: f,
            thumbDataUrl: '',
            width: 0,
            height: 0,
            categoryId: categories[0]?.id ?? null,
            hashtags: '',
            isOfficial: true,
            status: 'error',
            error: v.error,
          },
        ]);
        continue;
      }
      setQueue((q) => [
        ...q,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file: f,
          thumbDataUrl: v.dataUrl!,
          width: v.width!,
          height: v.height!,
          categoryId: categories[0]?.id ?? null,
          hashtags: '',
          isOfficial: true,
          status: 'idle',
        },
      ]);
    }
  }, [categories]);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }
  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(true);
  }
  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
  }

  function updateItem(id: string, patch: Partial<QueueItem>) {
    setQueue((q) => q.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
  function removeItem(id: string) {
    setQueue((q) => q.filter((item) => item.id !== id));
  }

  async function uploadAll() {
    for (const item of queue) {
      if (item.status !== 'idle') continue;
      updateItem(item.id, { status: 'uploading' });
      try {
        const blob = await (await fetch(item.thumbDataUrl)).blob();
        const file = new File([blob], item.file.name, { type: blob.type });
        const result = await uploadImage(file, {
          isOfficial: item.isOfficial,
          categoryId: item.categoryId ?? undefined,
          hashtags: item.hashtags,
        });
        updateItem(item.id, { status: 'done', result });
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          error: err instanceof Error ? err.message : '업로드 실패',
        });
      }
    }
  }

  function clearDone() {
    setQueue((q) => q.filter((item) => item.status !== 'done'));
  }

  if (!user?.isAdmin) return null;

  const pending = queue.filter((q) => q.status === 'idle').length;

  return (
    <div className="page admin-upload-page">
      <header className="admin-header">
        <Button variant="ghost" onClick={() => navigate('/admin')}>
          ← 어드민
        </Button>
        <h1>이미지 업로드</h1>
        <Button variant="outline" onClick={() => setShowGooglePicker(true)}>
          📷 Google 포토에서 가져오기
        </Button>
      </header>

      {recentImported.length > 0 && (
        <div className="recent-imported">
          <strong>✓ Google 포토에서 {recentImported.length}장 가져옴</strong>
          <button
            className="link-btn"
            onClick={() => navigate('/admin')}
            type="button"
          >
            어드민에서 보기 →
          </button>
        </div>
      )}

      <div
        className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="drop-icon">📤</div>
        <div className="drop-text">
          여기에 이미지를 드래그하거나 클릭하여 파일 선택
        </div>
        <div className="drop-sub">JPG / PNG / WebP · 최소 600×600 · 최대 10MB · 여러 개 가능</div>
      </div>

      {queue.length > 0 && (
        <div className="queue-actions">
          <Button variant="primary" onClick={uploadAll} disabled={pending === 0}>
            {pending > 0 ? `${pending}개 업로드` : '대기 없음'}
          </Button>
          <Button variant="outline" onClick={clearDone}>
            완료된 항목 제거
          </Button>
        </div>
      )}

      <div className="upload-queue">
        {queue.map((item) => (
          <div key={item.id} className={`queue-item status-${item.status}`}>
            <div className="queue-thumb">
              {item.thumbDataUrl ? <img src={item.thumbDataUrl} alt="" /> : <div className="queue-noimage" />}
            </div>
            <div className="queue-fields">
              <div className="queue-filename">{item.file.name}</div>
              <div className="queue-dims dim">{item.width}×{item.height}</div>
              <div className="field-row">
                <label>카테고리</label>
                <select
                  value={item.categoryId ?? ''}
                  onChange={(e) => updateItem(item.id, { categoryId: e.target.value || null })}
                  disabled={item.status !== 'idle'}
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
                  placeholder="콤마 구분 (예: 바다, 휴가, sunset)"
                  value={item.hashtags}
                  onChange={(e) => updateItem(item.id, { hashtags: e.target.value })}
                  disabled={item.status !== 'idle'}
                />
              </div>
              <div className="field-row">
                <label>
                  <input
                    type="checkbox"
                    checked={item.isOfficial}
                    onChange={(e) => updateItem(item.id, { isOfficial: e.target.checked })}
                    disabled={item.status !== 'idle'}
                  />
                  공식 이미지로 등록 (자동 공유)
                </label>
              </div>
              {item.status === 'uploading' && <div className="queue-status uploading">업로드 중…</div>}
              {item.status === 'done' && <div className="queue-status done">✓ 완료</div>}
              {item.status === 'error' && <div className="queue-status error">⚠ {item.error}</div>}
            </div>
            <button className="queue-remove" onClick={() => removeItem(item.id)} type="button" aria-label="제거">
              ✕
            </button>
          </div>
        ))}
      </div>

      <GooglePhotosPicker
        open={showGooglePicker}
        adminMode
        onClose={() => setShowGooglePicker(false)}
        onImported={(images) => {
          setShowGooglePicker(false);
          setRecentImported(images);
        }}
      />
    </div>
  );
}
