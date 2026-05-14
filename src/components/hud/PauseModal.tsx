import { Button } from '../common/Button';

interface Props {
  open: boolean;
  onResume: () => void;
  onExit: () => void;
}

export function PauseModal({ open, onResume, onExit }: Props) {
  if (!open) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>일시정지</h2>
        <p>준비되면 계속 진행하세요. 나가면 진행이 사라집니다.</p>
        <div className="modal-actions">
          <Button variant="primary" onClick={onResume}>
            계속하기
          </Button>
          <Button variant="outline" onClick={onExit}>
            홈으로 (진행 포기)
          </Button>
        </div>
      </div>
    </div>
  );
}
