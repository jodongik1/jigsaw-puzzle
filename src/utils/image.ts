export interface ImagePrepareResult {
  ok: boolean;
  error?: string;
  dataUrl?: string;
  width?: number;
  height?: number;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MIN_SIDE = 600;
const MAX_LONG_SIDE = 2000;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export async function validateAndPrepareImage(file: File): Promise<ImagePrepareResult> {
  if (file.size > MAX_BYTES) {
    return { ok: false, error: '파일이 너무 큽니다 (최대 10MB).' };
  }
  // HEIC 안내
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    return {
      ok: false,
      error: 'HEIC/HEIF 형식은 지원하지 않습니다. JPG로 변환 후 다시 업로드해주세요.',
    };
  }
  if (!ALLOWED_MIME.includes(file.type)) {
    return { ok: false, error: 'JPG, PNG, WebP 형식만 지원합니다.' };
  }

  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl);
  if (img.naturalWidth < MIN_SIDE || img.naturalHeight < MIN_SIDE) {
    return {
      ok: false,
      error: `이미지가 너무 작습니다. 최소 ${MIN_SIDE}×${MIN_SIDE} 픽셀이 필요합니다.`,
    };
  }
  // 리사이즈가 필요한 경우
  const longSide = Math.max(img.naturalWidth, img.naturalHeight);
  if (longSide > MAX_LONG_SIDE) {
    const scale = MAX_LONG_SIDE / longSide;
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const resized = await resizeImage(img, w, h);
    return { ok: true, dataUrl: resized, width: w, height: h };
  }
  return { ok: true, dataUrl, width: img.naturalWidth, height: img.naturalHeight };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('파일 읽기 실패'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지 디코드 실패'));
    img.src = src;
  });
}

async function resizeImage(img: HTMLImageElement, w: number, h: number): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 컨텍스트 생성 실패');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.92);
}
