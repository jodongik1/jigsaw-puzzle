import type { ApiPuzzleImage } from '../../shared/api-types';
import { apiFetch } from './client';

export interface ImportItem {
  mediaItemId: string;
  categoryId?: string | null;
  hashtags?: string;
  isOfficial?: boolean;
}

export interface ImportResponse {
  imported: ApiPuzzleImage[];
  failed: Array<{ mediaItemId: string; error: string }>;
}

export function importGooglePhotos(
  accessToken: string,
  items: ImportItem[],
): Promise<ImportResponse> {
  return apiFetch<ImportResponse>('/images/import-google-photos', {
    method: 'POST',
    body: JSON.stringify({ accessToken, items }),
  });
}
