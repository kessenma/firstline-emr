// apps/mobile/src/hooks/useStaffDocuments.ts
//
// The staff terms and privacy policy of the server the app points at, with the
// bundled text as the fallback. Null while loading.

import { useEffect, useState } from 'react';
import { loadStaffDocuments } from '../services/OrgLegalService';
import type { ShownStaffDocument } from '../utils/staffAgreements';

export function useStaffDocuments(enabled = true): ShownStaffDocument[] | null {
  const [documents, setDocuments] = useState<ShownStaffDocument[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadStaffDocuments().then((docs) => {
      if (!cancelled) setDocuments(docs);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return documents;
}
