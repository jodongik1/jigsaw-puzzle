import { Timer } from './Timer';
import { ProgressBar } from './ProgressBar';
import { Button } from '../common/Button';
import { formatElapsed } from '../../utils/format';

interface Props {
  elapsedMs: number;
  penaltyMs: number;
  locked: number;
  total: number;
  paused: boolean;
  hintUsed: boolean;
  onPauseToggle: () => void;
  onHint: () => void;
  onExit: () => void;
}

export function HudPanel({
  elapsedMs,
  penaltyMs,
  locked,
  total,
  paused,
  hintUsed,
  onPauseToggle,
  onHint,
  onExit,
}: Props) {
  return (
    <div className="hud-panel">
      <div className="hud-left">
        <Timer elapsedMs={elapsedMs} />
        {penaltyMs > 0 && <span className="penalty-pill">+{formatElapsed(penaltyMs)} 펜널티</span>}
        <span className="hud-divider">·</span>
        <span>{total}피스</span>
      </div>
      <div className="hud-center">
        <ProgressBar locked={locked} total={total} />
      </div>
      <div className="hud-right">
        <Button
          variant={hintUsed ? 'ghost' : 'outline'}
          onClick={onHint}
          disabled={hintUsed}
          title={hintUsed ? '힌트는 한 게임에 한 번' : '+30초 펜널티 발생'}
        >
          💡 힌트{hintUsed ? ' 사용됨' : ''}
        </Button>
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
