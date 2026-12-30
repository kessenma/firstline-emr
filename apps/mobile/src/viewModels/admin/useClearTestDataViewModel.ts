// apps/mobile/src/viewModels/admin/useClearTestDataViewModel.ts
//
// Clear Test Data (admin parity M6e): the web section's view model on the phone. The Recent
// tab loads the ten newest patients when it is shown; the other tabs search on Search. Delete
// always asks first (D10): `askDelete` opens the confirmation, `confirmDelete` sends it, and
// `cancelDelete` closes it with nothing sent. A deleted patient leaves both lists at once.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EMPTY_SEARCH_INPUTS,
  deleteTestPatient,
  deletedMessage,
  foundMessage,
  searchEndpoint,
  searchTestPatients,
  withoutPatient,
  type PatientSearchInputs,
  type PatientSearchType,
  type TestPatient,
} from '../../utils/admin/clearTestData';

export interface ClearTestDataNotice {
  ok: boolean;
  text: string;
}

export interface ClearTestDataViewModel {
  searchType: PatientSearchType;
  setSearchType: (type: PatientSearchType) => void;
  inputs: PatientSearchInputs;
  setInput: (field: keyof PatientSearchInputs, value: string) => void;
  recentPatients: TestPatient[];
  searchResults: TestPatient[];
  /** True once a search of the open tab has answered (so "no results" can be said). */
  searched: boolean;
  loading: boolean;
  /** Why the recent list or the search failed. */
  loadError: string | null;
  /** The last search's or delete's sentence. */
  notice: ClearTestDataNotice | null;
  loadRecent: () => Promise<void>;
  search: () => Promise<void>;
  /** The patient whose delete waits for an answer in the confirmation. */
  pendingDelete: TestPatient | null;
  deletingId: string | null;
  askDelete: (patient: TestPatient) => void;
  cancelDelete: () => void;
  confirmDelete: () => Promise<void>;
}

export function useClearTestDataViewModel(): ClearTestDataViewModel {
  const [searchType, setType] = useState<PatientSearchType>('recent');
  const [inputs, setInputs] = useState<PatientSearchInputs>(EMPTY_SEARCH_INPUTS);
  const [recentPatients, setRecent] = useState<TestPatient[]>([]);
  const [searchResults, setResults] = useState<TestPatient[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ClearTestDataNotice | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TestPatient | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const loadRecent = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const result = await searchTestPatients('/admin/patients/search?type=recent', true);
    if (!mounted.current) return;
    setLoading(false);
    if (result.ok) setRecent(result.data);
    else setLoadError(result.message);
  }, []);

  // The Recent tab loads when it is shown, as on the web (not before the section opens).
  useEffect(() => {
    if (searchType === 'recent') void loadRecent();
  }, [searchType, loadRecent]);

  const setSearchType = useCallback((type: PatientSearchType) => {
    // Changing tabs clears the fields and the last results, as the web does.
    setType(type);
    setInputs(EMPTY_SEARCH_INPUTS);
    setResults([]);
    setSearched(false);
    setLoadError(null);
    setNotice(null);
  }, []);

  const setInput = useCallback((field: keyof PatientSearchInputs, value: string) => {
    setInputs(prev => ({ ...prev, [field]: value }));
  }, []);

  const search = useCallback(async () => {
    if (searchType === 'recent') return loadRecent();
    const target = searchEndpoint(searchType, inputs);
    if ('problem' in target) {
      setNotice({ ok: false, text: target.problem });
      return;
    }
    setLoading(true);
    setLoadError(null);
    setNotice(null);
    setResults([]);
    const result = await searchTestPatients(target.endpoint, false);
    if (!mounted.current) return;
    setLoading(false);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    setResults(result.data);
    setSearched(true);
    setNotice({ ok: result.data.length > 0, text: foundMessage(result.data.length) });
  }, [searchType, inputs, loadRecent]);

  const askDelete = useCallback((patient: TestPatient) => {
    setNotice(null);
    setPendingDelete(patient);
  }, []);

  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  const confirmDelete = useCallback(async () => {
    const patient = pendingDelete;
    if (!patient || deletingId) return;
    setDeletingId(patient.id);
    const result = await deleteTestPatient(patient.id);
    if (!mounted.current) return;
    setDeletingId(null);
    setPendingDelete(null);
    if (!result.ok) {
      setNotice({ ok: false, text: result.message });
      return;
    }
    setRecent(list => withoutPatient(list, patient.id));
    setResults(list => withoutPatient(list, patient.id));
    setInputs(EMPTY_SEARCH_INPUTS);
    setNotice({ ok: true, text: deletedMessage(patient, result.data.deletedMediaCount) });
  }, [pendingDelete, deletingId]);

  return {
    searchType,
    setSearchType,
    inputs,
    setInput,
    recentPatients,
    searchResults,
    searched,
    loading,
    loadError,
    notice,
    loadRecent,
    search,
    pendingDelete,
    deletingId,
    askDelete,
    cancelDelete,
    confirmDelete,
  };
}
