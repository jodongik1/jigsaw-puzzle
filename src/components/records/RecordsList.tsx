import type { RecordEntry } from '../../game/types';
import { formatDateShort, formatElapsed, formatScore } from '../../utils/format';

interface Props {
  records: RecordEntry[];
  onClear?: () => void;
}

export function RecordsList({ records, onClear }: Props) {
  if (records.length === 0) {
    return (
      <div className="records-empty">
        <p>아직 기록이 없습니다. 첫 퍼즐을 시작해보세요!</p>
      </div>
    );
  }
  return (
    <div className="records-list">
      <div className="records-header">
        <h3>최근 기록</h3>
        {onClear && (
          <button className="link-btn" onClick={onClear} type="button">
            전체 삭제
          </button>
        )}
      </div>
      <ul>
        {records.slice(0, 20).map((r) => (
          <li key={r.id} className="record-item">
            <span className="record-stars">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span>
            <span className="record-piece">{r.pieceCount}p</span>
            <span className="record-time">{formatElapsed(r.elapsedMs)}</span>
            <span className="record-score">{formatScore(r.score)}</span>
            <span className="record-date">{formatDateShort(r.dateIso)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
