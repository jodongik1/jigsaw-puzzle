import { formatElapsed } from '../../utils/format';

interface Props {
  elapsedMs: number;
}

export function Timer({ elapsedMs }: Props) {
  return <span className="timer">⏱ {formatElapsed(elapsedMs)}</span>;
}
