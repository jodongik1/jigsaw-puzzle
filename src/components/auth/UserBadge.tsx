import { useAuth } from '../../contexts/AuthContext';
import { googleLoginUrl } from '../../api/auth';

export function UserBadge() {
  const { user, status, logout } = useAuth();
  if (status === 'loading') {
    return <div className="user-badge user-badge-loading">…</div>;
  }
  if (!user) {
    return (
      <a href={googleLoginUrl()} className="btn btn-outline btn-google">
        Google로 로그인
      </a>
    );
  }
  return (
    <div className="user-badge">
      {user.avatarUrl ? (
        <img src={user.avatarUrl} alt="" className="user-avatar" />
      ) : (
        <div className="user-avatar-placeholder">{user.displayName.charAt(0)}</div>
      )}
      <span className="user-name">{user.displayName}</span>
      {user.isAnonymous ? (
        <a href={googleLoginUrl()} className="link-btn">
          Google로 연결
        </a>
      ) : (
        <button className="link-btn" onClick={logout} type="button">
          로그아웃
        </button>
      )}
    </div>
  );
}
