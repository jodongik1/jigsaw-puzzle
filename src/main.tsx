import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { GameProvider } from './contexts/GameContext';
import { AuthProvider } from './contexts/AuthContext';
import { MatchSocketProvider } from './contexts/MatchSocketContext';
import './styles/global.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element not found');

createRoot(rootEl).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <MatchSocketProvider>
          <GameProvider>
            <App />
          </GameProvider>
        </MatchSocketProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
