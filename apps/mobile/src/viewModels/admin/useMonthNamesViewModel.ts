// apps/mobile/src/viewModels/admin/useMonthNamesViewModel.ts
//
// Organization Profile → "Month names in date fields" on the phone (admin parity M6c), as the
// web's MonthNamesViewModel.ts: load every form's setting, save one choice as soon as it is
// picked, and show the value being saved while it goes. A refusal keeps the stored value and
// says why in one line.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_MONTH_NAME_SETTINGS,
  mergeMonthNames,
  type MonthNameSettings,
  type MonthNamesPatch,
} from '@firstline/shared/patient-utils';
import { loadMonthNames, saveMonthNames } from '../../utils/admin/orgProfileAdminApi';
import { SAVED_NOTES } from '../../utils/admin/orgProfileAdmin';

export interface MonthNamesViewModel {
  loading: boolean;
  loadError: string | null;
  settings: MonthNameSettings;
  saving: boolean;
  notice: { kind: 'saved' | 'error'; text: string } | null;
  reload: () => Promise<void>;
  save: (patch: MonthNamesPatch) => Promise<void>;
}

export function useMonthNamesViewModel(): MonthNamesViewModel {
  const [stored, setStored] = useState<MonthNameSettings>(DEFAULT_MONTH_NAME_SETTINGS);
  const [pending, setPending] = useState<MonthNamesPatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<MonthNamesViewModel['notice']>(null);
  const saving = useRef(false);

  const reload = useCallback(async () => {
    setLoadError(null);
    const result = await loadMonthNames();
    if (result.ok) setStored(result.data);
    else setLoadError(result.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(async (patch: MonthNamesPatch) => {
    if (saving.current) return;
    saving.current = true;
    setPending(patch);
    setNotice(null);
    const result = await saveMonthNames(patch);
    if (result.ok) {
      setStored(result.data);
      setNotice({ kind: 'saved', text: SAVED_NOTES.monthNames });
    } else {
      setNotice({ kind: 'error', text: `Not changed: ${result.message}` });
    }
    setPending(null);
    saving.current = false;
  }, []);

  return {
    loading,
    loadError,
    settings: pending ? mergeMonthNames(stored, pending) : stored,
    saving: pending !== null,
    notice,
    reload,
    save,
  };
}
