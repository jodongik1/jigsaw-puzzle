import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/common/Button';
import {
  adminPatchImage,
  fetchAdminImages,
  fetchAdminStats,
  fetchAdminUsers,
} from '../api/admin';
import type {
  ApiAdminStats,
  ApiAdminUserRow,
  ApiPuzzleImage,
} from '../../shared/api-types';
import { formatDateShort, formatScore } from '../utils/format';
import { ImagePreviewModal } from '../components/library/ImagePreviewModal';

type Tab = 'stats' | 'users' | 'images';
type ImagesStatus = 'all' | 'shared' | 'private' | 'deleted';

export function AdminPage() {
  const navigate = useNavigate();
  const { user, status } = useAuth();
  const [tab, setTab] = useState<Tab>('stats');
  const [stats, setStats] = useState<ApiAdminStats | null>(null);
  const [users, setUsers] = useState<ApiAdminUserRow[]>([]);
  const [images, setImages] = useState<ApiPuzzleImage[]>([]);
  const [imagesStatus, setImagesStatus] = useState<ImagesStatus>('all');
  const [imagesCursor, setImagesCursor] = useState<string | null>(null);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<ApiPuzzleImage | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === 'ready' && (!user || !user.isAdmin)) {
      navigate('/', { replace: true });
    }
  }, [user, status, navigate]);

  const loadStats = useCallback(async () => {
    try {
      setError(null);
      setStats(await fetchAdminStats());
    } catch (err) {
      setError(err instanceof Error ? err.message : '불러오기 실패');
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      setError(null);
      const r = await fetchAdminUsers(userQuery);
      setUsers(r.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : '불러오기 실패');
    }
  }, [userQuery]);

  const loadImages = useCallback(
    async (reset: boolean) => {
      setImagesLoading(true);
      try {
        setError(null);
        const r = await fetchAdminImages({
          status: imagesStatus,
          cursor: reset ? undefined : imagesCursor ?? undefined,
          limit: 30,
        });
        setImages((prev) => (reset ? r.images : [...prev, ...r.images]));
        setImagesCursor(r.nextCursor ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : '불러오기 실패');
      } finally {
        setImagesLoading(false);
      }
    },
    [imagesStatus, imagesCursor],
  );

  useEffect(() => {
    if (!user?.isAdmin) return;
    if (tab === 'stats') loadStats();
    else if (tab === 'users') loadUsers();
    else if (tab === 'images') {
      setImages([]);
      setImagesCursor(null);
      loadImages(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user, imagesStatus]);

  useEffect(() => {
    if (tab !== 'images' || !imagesCursor) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !imagesLoading) {
          loadImages(false);
        }
      },
      { rootMargin: '300px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [tab, imagesCursor, imagesLoading, loadImages]);

  async function toggleShare(image: ApiPuzzleImage) {
    await adminPatchImage(image.id, { isShared: !image.isShared });
    setImages((prev) =>
      prev.map((i) => (i.id === image.id ? { ...i, isShared: !image.isShared } : i)),
    );
  }
  async function forceDelete(image: ApiPuzzleImage) {
    if (!window.confirm(`정말로 [${image.uploaderName}]의 이미지를 강제 삭제하시겠어요?`)) return;
    await adminPatchImage(image.id, { isDeleted: true });
    setImages((prev) => prev.filter((i) => i.id !== image.id));
  }

  if (!user?.isAdmin) return null;

  return (
    <div className="page admin-page">
      <header className="admin-header">
        <Button variant="ghost" onClick={() => navigate('/')}>
          ← 홈
        </Button>
        <h1>어드민</h1>
        <Button variant="primary" onClick={() => navigate('/admin/upload')}>
          + 이미지 업로드
        </Button>
      </header>
      <div className="admin-tabs">
        <button
          className={`tab ${tab === 'stats' ? 'active' : ''}`}
          onClick={() => setTab('stats')}
          type="button"
        >
          대시보드
        </button>
        <button
          className={`tab ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
          type="button"
        >
          회원
        </button>
        <button
          className={`tab ${tab === 'images' ? 'active' : ''}`}
          onClick={() => setTab('images')}
          type="button"
        >
          이미지
        </button>
      </div>
      {error && <p className="error-msg">{error}</p>}

      {tab === 'stats' && stats && (
        <div className="admin-stats-grid">
          <StatCard
            label="총 회원"
            value={stats.totalUsers}
            sub={`회원 ${stats.registeredUsers} / 익명 ${stats.anonymousUsers}`}
          />
          <StatCard label="총 게임" value={stats.totalGames} sub={`오늘 ${stats.gamesToday}`} />
          <StatCard label="오늘 활동" value={stats.activeUsersToday} sub="명" />
          <StatCard
            label="총 이미지"
            value={stats.totalImages}
            sub={`공유 ${stats.totalSharedImages}`}
          />
        </div>
      )}

      {tab === 'users' && (
        <>
          <div className="admin-search">
            <input
              type="text"
              placeholder="이름/이메일 검색"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadUsers();
              }}
            />
            <Button variant="outline" onClick={loadUsers}>
              검색
            </Button>
          </div>
          <table className="admin-table">
            <thead>
              <tr>
                <th>닉네임</th>
                <th>이메일</th>
                <th>유형</th>
                <th>게임</th>
                <th>이미지</th>
                <th>최근 접속</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.displayName}
                    {u.isAdmin && <span className="admin-tag">관리자</span>}
                  </td>
                  <td className="dim">{u.email ?? '-'}</td>
                  <td>{u.isAnonymous ? '익명' : '회원'}</td>
                  <td>{u.gameCount}</td>
                  <td>{u.imageCount}</td>
                  <td className="dim">{formatDateShort(u.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'images' && (
        <>
          <div className="admin-filter">
            {(['all', 'shared', 'private', 'deleted'] as const).map((s) => (
              <button
                key={s}
                className={`chip ${imagesStatus === s ? 'active' : ''}`}
                onClick={() => setImagesStatus(s)}
                type="button"
              >
                {s === 'all'
                  ? '전체'
                  : s === 'shared'
                  ? '공유'
                  : s === 'private'
                  ? '비공개'
                  : '삭제됨'}
              </button>
            ))}
          </div>
          <table className="admin-table">
            <thead>
              <tr>
                <th>썸네일</th>
                <th>업로더</th>
                <th>카테고리</th>
                <th>크기</th>
                <th>좋아요 / 플레이</th>
                <th>상태</th>
                <th>작업</th>
              </tr>
            </thead>
            <tbody>
              {images.map((img) => (
                <tr key={img.id}>
                  <td>
                    <img
                      src={img.url}
                      alt=""
                      className="admin-thumb"
                      onClick={() => setPreviewImage(img)}
                      style={{ cursor: 'pointer' }}
                    />
                  </td>
                  <td>{img.uploaderName}</td>
                  <td className="dim">{img.category?.name ?? '-'}</td>
                  <td className="dim">
                    {img.width}×{img.height} · {formatScore(img.byteSize)}B
                  </td>
                  <td className="dim">
                    ♥ {img.likeCount} / ▶ {img.playCount}
                  </td>
                  <td>{img.isOfficial ? '공식' : img.isShared ? '공유' : '비공개'}</td>
                  <td>
                    <button className="link-btn" onClick={() => toggleShare(img)} type="button">
                      {img.isShared ? '비공개로' : '공유로'}
                    </button>
                    <button
                      className="link-btn link-danger"
                      onClick={() => forceDelete(img)}
                      type="button"
                    >
                      강제 삭제
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {imagesCursor && <div ref={sentinelRef} className="grid-sentinel" />}
          {imagesLoading && <p className="status-msg">불러오는 중…</p>}
          {!imagesCursor && images.length > 0 && <p className="status-msg dim">— 끝 —</p>}
        </>
      )}
      <ImagePreviewModal image={previewImage} onClose={() => setPreviewImage(null)} />
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value.toLocaleString()}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
