import { useRef, useState } from 'react';
import { validateAndPrepareImage } from '../../utils/image';
import { Button } from '../common/Button';

interface Props {
  onUploaded: (img: { dataUrl: string; width: number; height: number }) => void;
}

export function ImageUploader({ onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const result = await validateAndPrepareImage(file);
      if (!result.ok || !result.dataUrl || !result.width || !result.height) {
        setError(result.error ?? '이미지를 처리할 수 없습니다.');
        return;
      }
      onUploaded({ dataUrl: result.dataUrl, width: result.width, height: result.height });
    } catch (err) {
      setError(err instanceof Error ? err.message : '알 수 없는 오류');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="image-uploader">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      <Button variant="primary" onClick={() => inputRef.current?.click()} disabled={busy}>
        {busy ? '처리 중...' : '+ 이미지 업로드'}
      </Button>
      {error && <p className="error-msg">{error}</p>}
      <p className="hint">JPG, PNG, WebP / 최소 600×600 / 최대 10MB</p>
    </div>
  );
}
