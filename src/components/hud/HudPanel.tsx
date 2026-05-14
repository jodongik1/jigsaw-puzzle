import { Timer } from './Timer';
import { ProgressBar } from './ProgressBar';
import { Button } from '../common/Button';

interface Props {
  elapsedMs: number;
  locked: number;
  total: number;
  paused: boolean;
  onPauseToggle: () => void;
  onExit: () => void;
}

export function HudPanel({ elapsedMs, locked, total, paused, onPauseToggle, onExit }: Props) {
  return (
    <div className="hud-panel">
      <div className="hud-left">
        <Timer elapsedMs={elapsedMs} />
        <span className="hud-divider">·</span>
        <span>{total}피스</span>
      </div>
      <div className="hud-center">
        <ProgressBar locked={locked} total={total} />
      </div>
      <div className="hud-right">
        <Button variant="outline" onClick={onPauseToggle}>
          {paused ? '계속' : '일시정지'}
        </Button>
        <Button variant="ghost" onClick={onExit}>
          나가기
        </Button>
      </div>
    </div>
  );
}
