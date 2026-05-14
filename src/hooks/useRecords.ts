import { useCallback, useEffect, useState } from 'react';
import type { RecordEntry } from '../game/types';
import { recordsStore } from '../storage/records';

export function useRecords() {
  const [records, setRecords] = useState<RecordEntry[]>([]);

  useEffect(() => {
    setRecords(recordsStore.load());
  }, []);

  const addRecord = useCallback((entry: RecordEntry) => {
    const next = recordsStore.save(entry);
    setRecords(next);
  }, []);

  const clear = useCallback(() => {
    recordsStore.clear();
    setRecords([]);
  }, []);

  return { records, addRecord, clear };
}
