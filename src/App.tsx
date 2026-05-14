import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';
import { ConfigPage } from './pages/ConfigPage';
import { PlayPage } from './pages/PlayPage';
import { ResultPage } from './pages/ResultPage';
import { RankingsPage } from './pages/RankingsPage';
import { ErrorBoundary } from './components/common/ErrorBoundary';

function MobileBlocker() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 900);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  if (!isMobile) return null;
  return (
    <div className="mobile-blocker">
      <div className="mobile-blocker-inner">
        <h2>🖥️ 데스크탑에서 이용해주세요</h2>
        <p>이 퍼즐은 현재 PC 환경에 최적화되어 있습니다. 가로 폭 900px 이상의 화면에서 접속해주세요.</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MobileBlocker />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/config" element={<ConfigPage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/result" element={<ResultPage />} />
        <Route path="/rankings" element={<RankingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  );
}
