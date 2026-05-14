import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/common/Button';
import { useGameContext } from '../contexts/GameContext';
import { computeGrid } from '../game/grid';

const PRESETS = [12, 30, 60, 100] as const;

export function ConfigPage() {
  const { image, setPieceCount } = useGameContext();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<number>(30);

  useEffect(() => {
    if (!image) navigate('/', { replace: true });
  }, [image, navigate]);

  const gridByPreset = useMemo(() => {
    if (!image) return null;
    const map = new Map<number, { rows: number; cols: number }>();
    for (const n of PRESETS) {
      map.set(n, computeGrid(image.width, image.height, n));
    }
    return map;
  }, [image]);

  if (!image || !gridByPreset) return null;

  function handleStart() {
    setPieceCount(selected);
    navigate('/play');
  }

  return (
    <div className="page config-page">
      <header>
        <h1>이미지 + 피스 선택</h1>
      </header>
      <section className="preview-section">
        <div className="preview-wrap">
          <img src={image.dataUrl} alt="업로드한 이미지" className="preview-img" />
          {(() => {
            const g = gridByPreset.get(selected)!;
            return (
              <div className="preview-overlay">
                <span>{g.cols} × {g.rows}</span>
              </div>
            );
          })()}
        </div>
        <div className="image-meta">
          {image.width} × {image.height}
        </div>
      </section>
      <section className="preset-section">
        <h2 className="section-title">피스 수</h2>
        <div className="preset-grid">
          {PRESETS.map((n) => {
            const g = gridByPreset.get(n)!;
            const total = g.rows * g.cols;
            return (
              <button
                key={n}
                className={`preset-btn ${selected === n ? 'active' : ''}`}
                onClick={() => setSelected(n)}
                type="button"
              >
                <div className="preset-num">{total}피스</div>
                <div className="preset-sub">{g.cols} × {g.rows}</div>
              </button>
            );
          })}
        </div>
      </section>
      <section className="actions">
        <Button variant="outline" onClick={() => navigate('/')}>← 다른 이미지</Button>
        <Button variant="primary" onClick={handleStart}>시작 ▶</Button>
      </section>
    </div>
  );
}
