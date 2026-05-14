import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PuzzleStage } from '../components/puzzle/PuzzleStage';
import { HudPanel } from '../components/hud/HudPanel';
import { PauseModal } from '../components/hud/PauseModal';
import { useGameContext } from '../contexts/GameContext';
import { usePuzzleReducer, effectiveElapsedMs } from '../hooks/usePuzzleReducer';
import { useTick } from '../hooks/useTimer';
import { computeGrid } from '../game/grid';
import { initPuzzle } from '../game/puzzle';
import { computeScore, computeStars } from '../game/score';
import { randomSeed } from '../utils/random';
import { loadImage } from '../utils/image';
import type { Result } from '../game/types';

const STAGE_W = 1280;
const STAGE_H = 720;

export function PlayPage() {
  const navigate = useNavigate();
  const { image, pieceCount, setResult } = useGameContext();
  const [state, dispatch] = usePuzzleReducer();
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const initRef = useRef(false);

  // 이미지/피스 수 없으면 홈으로
  useEffect(() => {
    if (!image || !pieceCount) {
      navigate('/', { replace: true });
    }
  }, [image, pieceCount, navigate]);

  // 퍼즐 초기화 + 이미지 로드
  useEffect(() => {
    if (!image || !pieceCount || initRef.current) return;
    initRef.current = true;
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
  }, [image, pieceCount, dispatch, navigate]);

  // 타이머 리렌더
  const now = useTick(250, state.phase === 'playing');
  const elapsedMs = useMemo(() => effectiveElapsedMs(state, now), [state, now]);

  // 완료 처리
  useEffect(() => {
    if (state.phase === 'completed' && state.puzzle && state.startedAtMs && state.endedAtMs) {
      const pieceCountTotal = state.puzzle.rows * state.puzzle.cols;
      const elapsed = effectiveElapsedMs(state, state.endedAtMs);
      const stars = computeStars(elapsed, pieceCountTotal);
      const score = computeScore(stars, pieceCountTotal);
      const result: Result = {
        pieceCount: pieceCountTotal,
        startedAtMs: state.startedAtMs,
        endedAtMs: state.endedAtMs,
        elapsedMs: elapsed,
        stars,
        score,
      };
      setResult(result);
      // 결과 페이지로 약간의 딜레이 후 이동 (시각적 마무리)
      const t = window.setTimeout(() => navigate('/result'), 800);
      return () => window.clearTimeout(t);
    }
    return;
  }, [state, setResult, navigate]);

  const handleDragStart = useCallback((_id: number) => {
    // 향후 효과 추가용 자리
  }, []);

  const handleDragEnd = useCallback(
    (id: number, x: number, y: number) => {
      dispatch({ type: 'MOVE_PIECE', id, x, y });
      dispatch({ type: 'LOCK_PIECE', id });
    },
    [dispatch],
  );

  const handleRotate = useCallback(
    (id: number) => {
      dispatch({ type: 'ROTATE_PIECE', id });
    },
    [dispatch],
  );

  const handlePauseToggle = useCallback(() => {
    if (state.phase === 'playing') dispatch({ type: 'PAUSE', nowMs: Date.now() });
    else if (state.phase === 'paused') dispatch({ type: 'RESUME', nowMs: Date.now() });
  }, [state.phase, dispatch]);

  const handleExit = useCallback(() => {
    if (window.confirm('진행 중인 게임을 그만두시겠어요? 기록이 저장되지 않습니다.')) {
      navigate('/');
    }
  }, [navigate]);

  // 새로고침/이탈 가드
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
    <div className="page play-page">
      <HudPanel
        elapsedMs={elapsedMs}
        locked={state.lockedCount}
        total={state.puzzle.rows * state.puzzle.cols}
        paused={state.phase === 'paused'}
        onPauseToggle={handlePauseToggle}
        onExit={handleExit}
      />
      <div className="stage-wrapper">
        <PuzzleStage
          puzzle={state.puzzle}
          image={loadedImage}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onRotate={handleRotate}
        />
        {state.phase === 'paused' && <div className="stage-veil" />}
      </div>
      <div className="hud-hint">더블클릭 = 90° 회전 · ESC = 일시정지</div>
      <PauseModal
        open={state.phase === 'paused'}
        onResume={handlePauseToggle}
        onExit={handleExit}
      />
    </div>
  );
}
