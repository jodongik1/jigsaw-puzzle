import type { RecordEntry } from '../game/types';

const STORAGE_KEY = 'puzzle.records.v1';
const MAX_RECORDS = 50;

interface StorageDocV1 {
  version: 1;
  records: RecordEntry[];
}

function readDoc(): StorageDocV1 {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { version: 1, records: [] };
    const parsed = JSON.parse(raw) as unknown;
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as StorageDocV1).version === 1 &&
      Array.isArray((parsed as StorageDocV1).records)
    ) {
      return parsed as StorageDocV1;
    }
    return { version: 1, records: [] };
  } catch {
    return { version: 1, records: [] };
  }
}

function writeDoc(doc: StorageDocV1) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      // 가장 오래된 절반을 잘라내고 재시도
      doc.records = doc.records.slice(0, Math.floor(doc.records.length / 2));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
      } catch {
        // 그래도 안 되면 포기
      }
    }
  }
}

export const recordsStore = {
  load(): RecordEntry[] {
    return readDoc().records;
  },

  save(entry: RecordEntry): RecordEntry[] {
    const doc = readDoc();
    doc.records.unshift(entry);
    if (doc.records.length > MAX_RECORDS) {
      doc.records.length = MAX_RECORDS;
    }
    writeDoc(doc);
    return doc.records;
  },

  clear(): void {
    writeDoc({ version: 1, records: [] });
  },
};
