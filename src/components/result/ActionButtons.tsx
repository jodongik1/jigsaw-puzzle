import { Button } from '../common/Button';

interface Props {
  onRetry: () => void;
  onNew: () => void;
}

export function ActionButtons({ onRetry, onNew }: Props) {
  return (
    <div className="result-actions">
      <Button variant="primary" onClick={onRetry}>
        다시 도전
      </Button>
      <Button variant="outline" onClick={onNew}>
        새 퍼즐
      </Button>
    </div>
  );
}
