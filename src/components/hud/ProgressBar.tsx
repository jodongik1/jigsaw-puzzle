interface Props {
  locked: number;
  total: number;
}

export function ProgressBar({ locked, total }: Props) {
  const pct = total > 0 ? (locked / total) * 100 : 0;
  return (
    <div className="progress">
      <div className="progress-bar" style={{ width: `${pct}%` }} />
      <div className="progress-label">
        {locked} / {total}
      </div>
    </div>
  );
}
