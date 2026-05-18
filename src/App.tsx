import { Routes, Route, Navigate } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { ConfigPage } from './pages/ConfigPage';
import { PlayPage } from './pages/PlayPage';
import { ResultPage } from './pages/ResultPage';
import { RankingsPage } from './pages/RankingsPage';
import { LibraryPage } from './pages/LibraryPage';
import { AdminPage } from './pages/AdminPage';
import { AdminUploadPage } from './pages/AdminUploadPage';
import { SearchPage } from './pages/SearchPage';
import { MyRecordsPage } from './pages/MyRecordsPage';
import { MatchDiscoverPage } from './pages/MatchDiscoverPage';
import { MatchPlayPage } from './pages/MatchPlayPage';
import { IncomingInviteToast } from './components/match/IncomingInviteToast';
import { ErrorBoundary } from './components/common/ErrorBoundary';

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/config" element={<ConfigPage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/result" element={<ResultPage />} />
        <Route path="/rankings" element={<RankingsPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/upload" element={<AdminUploadPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/me/records" element={<MyRecordsPage />} />
        <Route path="/match" element={<MatchDiscoverPage />} />
        <Route path="/match/play/:matchId" element={<MatchPlayPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <IncomingInviteToast />
    </ErrorBoundary>
  );
}
