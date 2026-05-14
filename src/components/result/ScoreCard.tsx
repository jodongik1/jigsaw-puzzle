import type { Result } from '../../game/types';
import { formatElapsed, formatScore, formatTimestamp } from '../../utils/format';

interface Props {
  result: Result;
}

export function ScoreCard({ result }: Props) {
  return (
    <div className="score-card">
      <div className="score-big">{formatScore(result.score)}</div>
      <div className="score-meta">
        <div className="meta-row">
          <span>피스</span>
          <span>{result.pieceCount}</span>
        </div>
        <div className="meta-row">
          <span>시작</span>
          <span>{formatTimestamp(new Date(result.startedAtMs))}</span>
        </div>
        <div className="meta-row">
          <span>종료</span>
          <span>{formatTimestamp(new Date(result.endedAtMs))}</span>
        </div>
        <div className="meta-row total">
          <span>총 시간</span>
          <span>{formatElapsed(result.elapsedMs)}</span>
        </div>
      </div>
    </div>
  );
}
