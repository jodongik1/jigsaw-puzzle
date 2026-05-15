import { useRef, useState } from 'react';
import { validateAndPrepareImage } from '../../utils/image';
import { uploadImage as uploadToServer } from '../../api/images';
import { Button } from '../common/Button';

interface Props {
  onUploaded: (img: {
    dataUrl: string;
    width: number;
    height: number;
    imageId: string;
  }) => void;
}

export function ImageUploader({ onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string>('');

  async function handleFile(file: File) {
    setError(null);
    setBusy(true);
    setStep('검증 중...');
    try {
      const result = await validateAndPrepareImage(file);
      if (!result.ok || !result.dataUrl || !result.width || !result.height) {
        setError(result.error ?? '이미지를 처리할 수 없습니다.');
        return;
      }
      // dataURL을 File 객체로 변환해서 서버 업로드
      setStep('서버에 저장 중...');
      const blob = await (await fetch(result.dataUrl)).blob();
      const uploadFile = new File([blob], file.name, { type: blob.type });
      const serverImage = await uploadToServer(uploadFile);
      onUploaded({
        dataUrl: result.dataUrl,
        width: result.width,
        height: result.height,
        imageId: serverImage.id,
      });
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : '알 수 없는 오류';
      setError(`업로드 실패: ${msg}`);
    } finally {
      setBusy(false);
      setStep('');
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
        {busy ? step || '처리 중...' : '+ 이미지 업로드'}
      </Button>
      {error && <p className="error-msg">{error}</p>}
      <p className="hint">JPG, PNG, WebP / 최소 600×600 / 최대 10MB. 업로드한 이미지는 라이브러리에 저장됩니다.</p>
    </div>
  );
}
