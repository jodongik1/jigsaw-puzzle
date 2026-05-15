import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, stat, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../env.js';

// 절대 경로로 변환된 업로드 디렉토리.
const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = resolve(__dirname, '..', '..');
export const UPLOAD_ROOT = resolve(SERVER_ROOT, env.UPLOAD_DIR);

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const MAGIC_BYTES: Array<{ mime: string; sig: number[] }> = [
  { mime: 'image/jpeg', sig: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', sig: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/webp', sig: [0x52, 0x49, 0x46, 0x46] }, // 'RIFF' (WEBP은 RIFF...WEBP)
];

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export interface StoredImage {
  sha256: string;
  storagePath: string; // relative to UPLOAD_ROOT
  contentType: string;
  byteSize: number;
  absolutePath: string;
}

function detectMime(buf: Buffer): string | null {
  for (const { mime, sig } of MAGIC_BYTES) {
    if (sig.every((b, i) => buf[i] === b)) {
      if (mime === 'image/webp') {
        // 'WEBP' 시그니처 확인 — 바이트 8-11
        if (
          buf[8] === 0x57 &&
          buf[9] === 0x45 &&
          buf[10] === 0x42 &&
          buf[11] === 0x50
        ) {
          return 'image/webp';
        }
      } else {
        return mime;
      }
    }
  }
  return null;
}

function extFor(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'bin';
}

export async function storeImage(buf: Buffer, claimedContentType: string): Promise<StoredImage> {
  if (buf.byteLength === 0) {
    throw new StorageValidationError('빈 파일입니다.');
  }
  if (buf.byteLength > env.MAX_UPLOAD_BYTES) {
    throw new StorageValidationError(`파일이 너무 큽니다 (최대 ${env.MAX_UPLOAD_BYTES} 바이트).`);
  }
  if (!ALLOWED_MIMES.has(claimedContentType)) {
    throw new StorageValidationError('지원하지 않는 이미지 포맷입니다 (JPG/PNG/WebP만 가능).');
  }
  const detected = detectMime(buf);
  if (!detected || detected !== claimedContentType) {
    throw new StorageValidationError('파일 시그니처가 헤더와 일치하지 않습니다.');
  }
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const ext = extFor(detected);
  const fanout = sha256.slice(0, 2);
  const relativePath = join('uploads', fanout, `${sha256}.${ext}`);
  const absolutePath = resolve(UPLOAD_ROOT, fanout, `${sha256}.${ext}`);
  if (!existsSync(absolutePath)) {
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, buf);
  }
  return {
    sha256,
    storagePath: relativePath,
    contentType: detected,
    byteSize: buf.byteLength,
    absolutePath,
  };
}

export async function readStoredImage(storagePath: string): Promise<{ buf: Buffer; size: number }> {
  const absolutePath = resolveStoragePath(storagePath);
  const buf = await readFile(absolutePath);
  const s = await stat(absolutePath);
  return { buf, size: s.size };
}

export function resolveStoragePath(storagePath: string): string {
  // 정규화 + UPLOAD_ROOT 밖으로 빠져나가는 것 차단
  const abs = resolve(UPLOAD_ROOT, storagePath.replace(/^uploads\//, ''));
  if (!abs.startsWith(UPLOAD_ROOT + '/') && abs !== UPLOAD_ROOT) {
    throw new Error('Invalid storage path');
  }
  return abs;
}

export async function deleteStoredImageFile(storagePath: string): Promise<void> {
  try {
    const abs = resolveStoragePath(storagePath);
    await unlink(abs);
  } catch {
    // 파일이 없거나 권한 문제 — 무시 (DB만 삭제하면 충분)
  }
}

export function imageDimensionsFromBytes(buf: Buffer): { width: number; height: number } | null {
  // PNG: bytes 16-23이 width(BE 32bit), height(BE 32bit)
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    if (buf.length < 24) return null;
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    return { width: w, height: h };
  }
  // JPEG: SOF 마커 검색
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      if (marker === undefined) return null;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const h = buf.readUInt16BE(i + 5);
        const w = buf.readUInt16BE(i + 7);
        return { width: w, height: h };
      }
      const segLen = buf.readUInt16BE(i + 2);
      i += 2 + segLen;
    }
    return null;
  }
  // WEBP (VP8L 또는 VP8): 단순화 — VP8 (lossy), VP8L (lossless), VP8X (extended)
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    // 12-15: 'VP8 ', 'VP8L', 'VP8X'
    const tag = buf.toString('ascii', 12, 16);
    if (tag === 'VP8 ') {
      // bitstream 시작은 20
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return { width: w, height: h };
    }
    if (tag === 'VP8L') {
      // VP8L signature at 20 = 0x2f, dims encoded next
      const b1 = buf[21]!;
      const b2 = buf[22]!;
      const b3 = buf[23]!;
      const b4 = buf[24]!;
      const w = 1 + ((b2 & 0x3f) << 8 | b1);
      const h = 1 + ((b4 & 0x0f) << 10 | b3 << 2 | (b2 & 0xc0) >> 6);
      return { width: w, height: h };
    }
    if (tag === 'VP8X') {
      // 24-26: width-1 (24bit LE), 27-29: height-1
      const w = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
      const h = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
      return { width: w, height: h };
    }
  }
  return null;
}
