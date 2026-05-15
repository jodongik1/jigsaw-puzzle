import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PuzzleStage } from '../components/puzzle/PuzzleStage';
import { HudPanel } from '../components/hud/HudPanel';
import { PauseModal } from '../components/hud/PauseModal';
import { useGameContext } from '../contexts/GameContext';
import { usePuzzleReducer, effectiveElapsedMs, scoredElapsedMs } from '../hooks/usePuzzleReducer';
import { useTick } from '../hooks/useTimer';
import { computeGrid } from '../game/grid';
import { initPuzzle } from '../game/puzzle';
import { computeScore, computeStars } from '../game/score';
import { isWrongDropNearTarget, shouldSnap } from '../game/snap';
import { randomSeed } from '../utils/random';
import { loadImage } from '../utils/image';
import { activeGameStore } from '../storage/activeGame';
import type { Result } from '../game/types';

const STAGE_W = 1280;
const STAGE_H = 720;
const AUTOSAVE_INTERVAL_MS = 5000;

export function PlayPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { image, pieceCount, setResult } = useGameContext();
  const [state, dispatch] = usePuzzleReducer();
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [wrongFlash, setWrongFlash] = useState(0);
  const initRef = useRef(false);
  const isResume = searchParams.get('resume') === '1';

  // 초기화 — 신규 또는 복구
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    if (isResume) {
      const restored = activeGameStore.load();
      if (!restored) {
        navigate('/', { replace: true });
        return;
      }
      loadImage(restored.puzzle.imageDataUrl)
        .then((img) => {
          setLoadedImage(img);
          dispatch({
            type: 'RESTORE',
            puzzle: restored.puzzle,
            startedAtMs: restored.startedAtMs,
            totalPausedMs: restored.totalPausedMs,
            lockedCount: restored.lockedCount,
            penaltyMs: restored.penaltyMs,
            hintUsed: restored.hintUsed,
          });
        })
        .catch(() => navigate('/', { replace: true }));
      return;
    }

    if (!image || !pieceCount) {
      navigate('/', { replace: true });
      return;
    }
    const { rows, cols } = computeGrid(image.width, image.height, pieceCount);
    const seed = randomSeed();
    const puzzle = initPuzzle({
      imageDataUrl: image.dataUrl,
      imageWidth: image.width,
      imageHeight: image.height,
      rows,
      cols,
      stageWidth: STAGE_W,
      stageHeight: STAGE_H,
      seed,
    });
    loadImage(image.dataUrl)
      .then((img) => {
        setLoadedImage(img);
        dispatch({ type: 'INIT', puzzle });
        dispatch({ type: 'START', nowMs: Date.now() });
      })
      .catch((err) => {
        console.error(err);
        navigate('/', { replace: true });
      });
  }, [image, pieceCount, dispatch, navigate, isResume]);

  // 자동 저장 — 5초마다
  useEffect(() => {
    if (state.phase !== 'playing' || !state.puzzle || state.startedAtMs == null) return;
    const id = window.setInterval(() => {
      if (!state.puzzle || state.startedAtMs == null) return;
      activeGameStore.save({
        puzzle: state.puzzle,
        startedAtMs: state.startedAtMs,
        totalPausedMs: state.totalPausedMs,
        lockedCount: state.lockedCount,
        penaltyMs: state.penaltyMs,
        hintUsed: state.hintUsed,
      });
    }, AUTOSAVE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [state.phase, state.puzzle, state.startedAtMs, state.totalPausedMs, state.lockedCount, state.penaltyMs, state.hintUsed]);

  // 자동 저장 — 잠긴 피스 수 변할 때마다
  useEffect(() => {
    if (state.phase !== 'playing' || !state.puzzle || state.startedAtMs == null) return;
    activeGameStore.save({
      puzzle: state.puzzle,
      startedAtMs: state.startedAtMs,
      totalPausedMs: state.totalPausedMs,
      lockedCount: state.lockedCount,
      penaltyMs: state.penaltyMs,
      hintUsed: state.hintUsed,
    });
  }, [state.lockedCount, state.phase, state.puzzle, state.startedAtMs, state.totalPausedMs, state.penaltyMs, state.hintUsed]);

  // 타이머
  const now = useTick(250, state.phase === 'playing');
  const elapsedMs = useMemo(() => effectiveElapsedMs(state, now), [state, now]);

  // 완료 처리
  useEffect(() => {
    if (state.phase === 'completed' && state.puzzle && state.startedAtMs && state.endedAtMs) {
      const pieceCountTotal = state.puzzle.rows * state.puzzle.cols;
      const elapsed = effectiveElapsedMs(state, state.endedAtMs);
      const scored = scoredElapsedMs(state, state.endedAtMs);
      const stars = computeStars(scored, pieceCountTotal);
      const score = computeScore(stars, pieceCountTotal);
      const result: Result = {
        pieceCount: pieceCountTotal,
        startedAtMs: state.startedAtMs,
        endedAtMs: state.endedAtMs,
        elapsedMs: elapsed,
        penaltyMs: state.penaltyMs,
        scoredMs: scored,
        stars,
        score,
        hintUsed: state.hintUsed,
      };
      setResult(result);
      activeGameStore.clear();
      const t = window.setTimeout(() => navigate('/result'), 800);
      return () => window.clearTimeout(t);
    }
    return;
  }, [state, setResult, navigate]);

  const handleDragStart = useCallback((_id: number) => {
    // reserved for future visual feedback
  }, []);

  const handleDragEnd = useCallback(
    (id: number, newX: number, newY: number) => {
      if (!state.puzzle) return;
      const piece = state.puzzle.pieces.find((p) => p.id === id);
      if (!piece || piece.isLocked) return;
      dispatch({ type: 'MOVE_PIECE', id, x: newX, y: newY });
      dispatch({ type: 'LOCK_PIECE', id });
      // 펜널티 검사 — 흡착 안 됐는데 정답 근처였으면
      const hypothetical = { ...piece, x: newX, y: newY };
      if (!shouldSnap(hypothetical, state.puzzle) && isWrongDropNearTarget(hypothetical, state.puzzle)) {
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

  const handleExit = useCallback(() => {
    if (window.confirm('진행 중인 게임을 그만두시겠어요? 저장된 진행은 삭제됩니다.')) {
      activeGameStore.clear();
      navigate('/');
    }
  }, [navigate]);

  // beforeunload
  useEffect(() => {
    if (state.phase !== 'playing' && state.phase !== 'paused') return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [state.phase]);

  // ESC = 일시정지 토글
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handlePauseToggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handlePauseToggle]);

  if (!state.puzzle || !loadedImage) {
    return (
      <div className="page play-page-loading">
        <p>퍼즐을 준비하고 있습니다…</p>
      </div>
    );
  }

  return (
    <div className={`page play-page ${wrongFlash ? 'wrong-flash' : ''}`}>
      <HudPanel
        elapsedMs={elapsedMs + state.penaltyMs}
        penaltyMs={state.penaltyMs}
        locked={state.lockedCount}
        total={state.puzzle.rows * state.puzzle.cols}
        paused={state.phase === 'paused'}
        hintUsed={state.hintUsed}
        onPauseToggle={handlePauseToggle}
        onHint={handleHint}
        onExit={handleExit}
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
      </div>
      <div className="hud-hint">
        더블클릭 = 90° 회전 · Shift+드래그 = 자유 회전 · ESC = 일시정지 · 휠 = 줌
      </div>
      <PauseModal
        open={state.phase === 'paused'}
        onResume={handlePauseToggle}
        onExit={handleExit}
      />
    </div>
  );
}
