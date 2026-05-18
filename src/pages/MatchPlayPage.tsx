import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PuzzleStage } from '../components/puzzle/PuzzleStage';
import { HudPanel } from '../components/hud/HudPanel';
import { PauseModal } from '../components/hud/PauseModal';
import { effectiveElapsedMs, usePuzzleReducer } from '../hooks/usePuzzleReducer';
import { useTick } from '../hooks/useTimer';
import { computeGrid } from '../game/grid';
import { initPuzzle } from '../game/puzzle';
import { isWrongDropNearTarget, shouldSnap } from '../game/snap';
import { loadImage } from '../utils/image';
import {
  useMatchSocket,
  useMatchSocketMessage,
} from '../contexts/MatchSocketContext';
import type { ApiUser, PieceCountPreset, WsServerMessage } from '../../shared/api-types';
import { Button } from '../components/common/Button';
import { formatElapsed, formatScore } from '../utils/format';

const STAGE_W = 1280;
const STAGE_H = 720;

interface ActiveMatch {
  matchId: string;
  imageUrl: string;
  pieceCount: PieceCountPreset;
  seed: number;
  opponent: ApiUser;
  isRequester: boolean;
}

interface OpponentState {
  lockedCount: number;
  elapsedMs: number;
}

interface MatchEndResult {
  winnerUserId: string | null;
  meElapsedMs: number | null;
  opponentElapsedMs: number | null;
  meScore: number | null;
  opponentScore: number | null;
  reason: 'completed' | 'abandoned' | 'expired';
}

export function MatchPlayPage() {
  const navigate = useNavigate();
  const { send } = useMatchSocket();
  const [match, setMatch] = useState<ActiveMatch | null>(null);
  const [state, dispatch] = usePuzzleReducer();
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [opponentState, setOpponentState] = useState<OpponentState>({ lockedCount: 0, elapsedMs: 0 });
  const [endResult, setEndResult] = useState<MatchEndResult | null>(null);
  const [wrongFlash, setWrongFlash] = useState(0);
  const initRef = useRef(false);

  // 첫 진입 시: 가장 최근에 받은 match-start 가 컨텍스트에 없을 수 있음 — 안전상 메시지 등록 후 페이지 진입 시도
  // 실제 흐름: MatchDiscoverPage 또는 IncomingInviteToast에서 navigate('/match/play/...')

  // match-start 수신 (재연결 등으로 다시 올 수 있음)
  useMatchSocketMessage('match-start', (msg) => {
    if (match && match.matchId === msg.matchId) return;
    setMatch({
      matchId: msg.matchId,
      imageUrl: msg.imageUrl,
      pieceCount: msg.pieceCount,
      seed: msg.seed,
      opponent: msg.opponent,
      isRequester: msg.isRequester,
    });
  });

  // 상대 진행률
  useMatchSocketMessage('opponent-progress', (msg) => {
    if (!match || msg.matchId !== match.matchId) return;
    setOpponentState({ lockedCount: msg.lockedCount, elapsedMs: msg.elapsedMs });
  });

  // 매치 종료
  useMatchSocketMessage('match-end', (msg: Extract<WsServerMessage, { type: 'match-end' }>) => {
    if (!match || msg.matchId !== match.matchId) return;
    setEndResult({
      winnerUserId: msg.winnerUserId,
      meElapsedMs: msg.meElapsedMs,
      opponentElapsedMs: msg.opponentElapsedMs,
      meScore: msg.meScore,
      opponentScore: msg.opponentScore,
      reason: msg.reason,
    });
  });

  // 초기화: image 로드 + puzzle init
  useEffect(() => {
    if (!match || initRef.current) return;
    initRef.current = true;
    loadImage(match.imageUrl)
      .then((img) => {
        // 격자는 표준 비율 — 실제 이미지 비율 사용
        const { rows, cols } = computeGrid(img.naturalWidth, img.naturalHeight, match.pieceCount);
        // imageDataUrl 대용으로 빈 string (PuzzleStage가 이 URL을 사용 안 함, image 객체만 사용)
        const puzzle = initPuzzle({
          imageDataUrl: match.imageUrl,
          imageWidth: img.naturalWidth,
          imageHeight: img.naturalHeight,
          rows,
          cols,
          stageWidth: STAGE_W,
          stageHeight: STAGE_H,
          seed: match.seed,
        });
        setLoadedImage(img);
        dispatch({ type: 'INIT', puzzle });
        dispatch({ type: 'START', nowMs: Date.now() });
      })
      .catch((err) => {
        console.error(err);
      });
  }, [match, dispatch]);

  // 진행률 업로드 — 잠금 카운트 변경 시
  const lastProgressSentRef = useRef(0);
  useEffect(() => {
    if (!match || state.phase !== 'playing') return;
    const now = Date.now();
    if (now - lastProgressSentRef.current < 1000) return; // 1초 throttle
    lastProgressSentRef.current = now;
    send({
      type: 'progress',
      matchId: match.matchId,
      lockedCount: state.lockedCount,
      elapsedMs: effectiveElapsedMs(state, now),
    });
  }, [match, state, send]);

  // 매치 완료 — phase=completed 시 백엔드에 알림
  const completedSentRef = useRef(false);
  useEffect(() => {
    if (state.phase !== 'completed' || !match || completedSentRef.current) return;
    completedSentRef.current = true;
    const endedAt = state.endedAtMs ?? Date.now();
    send({
      type: 'complete',
      matchId: match.matchId,
      elapsedMs: effectiveElapsedMs(state, endedAt),
      penaltyMs: state.penaltyMs,
      hintUsed: state.hintUsed,
    });
  }, [state, match, send]);

  const now = useTick(250, state.phase === 'playing');
  const elapsedMs = useMemo(() => effectiveElapsedMs(state, now), [state, now]);

  const handleDragStart = useCallback((_id: number) => {
    void _id;
  }, []);

  const handleDragEnd = useCallback(
    (id: number, newX: number, newY: number) => {
      if (!state.puzzle) return;
      const piece = state.puzzle.pieces.find((p) => p.id === id);
      if (!piece || piece.isLocked) return;
      dispatch({ type: 'MOVE_PIECE', id, x: newX, y: newY });
      dispatch({ type: 'LOCK_PIECE', id });
      const hyp = { ...piece, x: newX, y: newY };
      if (!shouldSnap(hyp, state.puzzle) && isWrongDropNearTarget(hyp, state.puzzle)) {
        dispatch({ type: 'PENALTY_WRONG_DROP' });
        setWrongFlash((n) => n + 1);
        window.setTimeout(() => setWrongFlash(0), 600);
      }
    },
    [state.puzzle, dispatch],
  );

  const handleRotate = useCallback(
    (id: number) => {
      dispatch({ type: 'ROTATE_PIECE', id });
    },
    [dispatch],
  );

  const handleFreeRotate = useCallback(
    (id: number, rotation: number) => {
      dispatch({ type: 'SET_ROTATION', id, rotation });
    },
    [dispatch],
  );

  const handlePauseToggle = useCallback(() => {
    if (state.phase === 'playing') dispatch({ type: 'PAUSE', nowMs: Date.now() });
    else if (state.phase === 'paused') dispatch({ type: 'RESUME', nowMs: Date.now() });
  }, [state.phase, dispatch]);

  const handleHint = useCallback(() => {
    if (!state.hintUsed) dispatch({ type: 'USE_HINT' });
  }, [state.hintUsed, dispatch]);

  const handleAbandon = useCallback(() => {
    if (!match) return navigate('/');
    if (window.confirm('매치를 포기하시겠어요? 상대방이 승자가 됩니다.')) {
      send({ type: 'abandon', matchId: match.matchId });
      navigate('/');
    }
  }, [match, send, navigate]);

  if (!match || !state.puzzle || !loadedImage) {
    return (
      <div className="page play-page-loading">
        <p>매치를 준비하고 있습니다…</p>
        <Button variant="ghost" onClick={() => navigate('/match')}>
          취소하고 매치 찾기로 돌아가기
        </Button>
      </div>
    );
  }

  const totalPieces = state.puzzle.rows * state.puzzle.cols;
  const meDone = state.phase === 'completed';

  return (
    <div className={`page match-play-page ${wrongFlash ? 'wrong-flash' : ''}`}>
      <div className="match-progress-bars">
        <ProgressBar
          label="나"
          locked={state.lockedCount}
          total={totalPieces}
          elapsedMs={elapsedMs + state.penaltyMs}
          highlight
        />
        <ProgressBar
          label={match.opponent.displayName}
          locked={opponentState.lockedCount}
          total={totalPieces}
          elapsedMs={opponentState.elapsedMs}
        />
      </div>

      <HudPanel
        elapsedMs={elapsedMs + state.penaltyMs}
        penaltyMs={state.penaltyMs}
        locked={state.lockedCount}
        total={totalPieces}
        paused={state.phase === 'paused'}
        hintUsed={state.hintUsed}
        onPauseToggle={handlePauseToggle}
        onHint={handleHint}
        onExit={handleAbandon}
      />

      <div className="stage-wrapper">
        <PuzzleStage
          puzzle={state.puzzle}
          image={loadedImage}
          hintEnabled={state.hintUsed}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onRotate={handleRotate}
          onFreeRotate={handleFreeRotate}
        />
        {state.phase === 'paused' && <div className="stage-veil" />}
        {meDone && !endResult && (
          <div className="stage-veil">
            <div className="match-waiting">
              <h2>완료!</h2>
              <p>상대 완료를 기다리는 중…</p>
            </div>
          </div>
        )}
      </div>

      <div className="hud-hint">더블클릭 = 90° 회전 · ESC = 일시정지 · 휠 = 줌</div>

      <PauseModal
        open={state.phase === 'paused'}
        onResume={handlePauseToggle}
        onExit={handleAbandon}
      />

      {endResult && (
        <MatchEndModal
          result={endResult}
          isRequester={match.isRequester}
          opponentName={match.opponent.displayName}
          onClose={() => navigate('/')}
        />
      )}
    </div>
  );
}

function ProgressBar({
  label,
  locked,
  total,
  elapsedMs,
  highlight,
}: {
  label: string;
  locked: number;
  total: number;
  elapsedMs: number;
  highlight?: boolean;
}) {
  const pct = total > 0 ? (locked / total) * 100 : 0;
  return (
    <div className={`match-progress ${highlight ? 'me' : ''}`}>
      <div className="match-progress-label">
        <span>{label}</span>
        <span className="dim">
          {locked}/{total} · {formatElapsed(elapsedMs)}
        </span>
      </div>
      <div className="progress">
        <div className="progress-bar" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function MatchEndModal({
  result,
  isRequester,
  opponentName,
  onClose,
}: {
  result: MatchEndResult;
  isRequester: boolean;
  opponentName: string;
  onClose: () => void;
}) {
  const won =
    result.winnerUserId != null &&
    ((isRequester && result.meScore != null) || result.meElapsedMs != null) &&
    result.meScore === result.opponentScore // 무승부 처리
      ? null
      : result.winnerUserId != null;
  // 단순화: 메 결과 elapsed가 짧으면 승
  const meWon =
    result.meElapsedMs != null &&
    (result.opponentElapsedMs == null || result.meElapsedMs < result.opponentElapsedMs);
  const draw =
    result.meElapsedMs != null &&
    result.opponentElapsedMs != null &&
    result.meElapsedMs === result.opponentElapsedMs;
  void won;

  const title = draw
    ? '🤝 무승부'
    : meWon
      ? '🎉 승리!'
      : result.reason === 'abandoned'
        ? '⚠ 상대 포기'
        : '😔 패배';

  return (
    <div className="modal-backdrop">
      <div className="modal match-end-modal">
        <h2>{title}</h2>
        <div className="match-end-grid">
          <div className="match-end-row">
            <span>나</span>
            <span>{result.meElapsedMs != null ? formatElapsed(result.meElapsedMs) : '미완료'}</span>
            <span className="dim">{result.meScore != null ? formatScore(result.meScore) : '-'}</span>
          </div>
          <div className="match-end-row">
            <span>{opponentName}</span>
            <span>
              {result.opponentElapsedMs != null ? formatElapsed(result.opponentElapsedMs) : '미완료'}
            </span>
            <span className="dim">
              {result.opponentScore != null ? formatScore(result.opponentScore) : '-'}
            </span>
          </div>
        </div>
        <div className="modal-actions">
          <Button variant="primary" onClick={onClose}>
            홈으로
          </Button>
        </div>
      </div>
    </div>
  );
}
