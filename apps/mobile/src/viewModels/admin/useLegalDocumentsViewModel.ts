// apps/mobile/src/viewModels/admin/useLegalDocumentsViewModel.ts
//
// The phone's Legal Documents admin section (admin parity M6d), as the web's view model
// (sections/organization/LegalDocumentsViewModel.ts): the list of documents and languages, and
// one document's editor: the draft text and checkboxes, a preview made by the shared
// renderLegalDraft() (the server's own code), save with the "someone else saved first" check,
// start from the boilerplate, mark a translation as checked, publish, and read old versions.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  renderLegalDraft,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
  type PlaceholderValues,
  type RenderResult,
} from '@firstline/shared/org';
import type { LegalDocumentDetail, LegalDocumentSummary, PublishChoice } from '../../utils/admin/legalDocuments';
import {
  conflictOf,
  loadLegalDocument,
  loadLegalDocuments,
  loadLegalVersion,
  problemsOf,
  publishDocument,
  saveDraft,
  setTranslationChecked as setCheckedCall,
  startFromBoilerplate,
  type DraftConflict,
  type LegalVersionText,
} from '../../utils/admin/legalDocumentsApi';

export interface LegalDocumentsListViewModel {
  loading: boolean;
  error: string | null;
  documents: LegalDocumentSummary[];
  reload: () => Promise<void>;
}

export function useLegalDocumentsViewModel(): LegalDocumentsListViewModel {
  const [documents, setDocuments] = useState<LegalDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await loadLegalDocuments();
    if (result.ok) {
      setDocuments(result.data);
      setError(null);
    } else {
      setError(result.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { loading, error, documents, reload };
}

export type EditorNotice = { kind: 'saved' | 'error'; text: string };

export interface LegalDocumentEditorViewModel {
  loading: boolean;
  error: string | null;
  detail: LegalDocumentDetail | null;
  markdown: string;
  setMarkdown: (v: string) => void;
  checkboxes: ConsentCheckbox[];
  setCheckboxes: (v: ConsentCheckbox[]) => void;
  dirty: boolean;
  preview: RenderResult;
  problems: string[];
  conflict: DraftConflict | null;
  dismissConflict: () => void;
  notice: EditorNotice | null;
  save: (force?: boolean) => Promise<void>;
  saving: boolean;
  startFromBoilerplate: () => Promise<void>;
  loadingBoilerplate: boolean;
  setTranslationChecked: (checked: boolean) => Promise<void>;
  checking: boolean;
  /** Publishes; answers true when the server published it. */
  publish: (choice: PublishChoice) => Promise<boolean>;
  publishing: boolean;
  viewVersion: (id: string) => Promise<LegalVersionText | null>;
  reload: () => Promise<void>;
}

/**
 * One document's editor. `onChanged` runs after anything that changes the list's states (a
 * save, the boilerplate, a translation check, a publish), so the list behind it stays true.
 */
export function useLegalDocumentEditorViewModel(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  onChanged?: () => void,
): LegalDocumentEditorViewModel {
  const [detail, setDetail] = useState<LegalDocumentDetail | null>(null);
  const [values, setValues] = useState<PlaceholderValues>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markdown, setMarkdownState] = useState('');
  const [checkboxes, setCheckboxesState] = useState<ConsentCheckbox[]>([]);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState<DraftConflict | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState<EditorNotice | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingBoilerplate, setLoadingBoilerplate] = useState(false);
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  /** Loads the document; `keepDraft` keeps unsaved typing (after a translation check). */
  const fetchDocument = useCallback(
    async (keepDraft: boolean) => {
      const result = await loadLegalDocument(kind, language);
      if (result.ok) {
        setError(null);
        setDetail(result.data.document);
        setValues(result.data.values);
        setLoadedAt(result.data.document.updatedAt);
        if (!keepDraft) {
          setMarkdownState(result.data.document.draftMarkdown);
          setCheckboxesState(result.data.document.draftCheckboxes ?? []);
          setDirty(false);
        }
      } else if (!keepDraft) {
        setError(result.message);
      }
      setLoading(false);
    },
    [kind, language],
  );

  const reload = useCallback(() => fetchDocument(false), [fetchDocument]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const preview = useMemo(
    () =>
      renderLegalDraft({
        kind,
        language,
        markdown,
        checkboxes,
        values,
        effectiveAt: new Date(),
        mode: 'preview',
      }),
    [kind, language, markdown, checkboxes, values],
  );

  /** Saves the draft; false when someone else saved first (the conflict dialog shows). */
  const saveNow = useCallback(
    async (force: boolean): Promise<{ ok: boolean; message?: string }> => {
      const result = await saveDraft(kind, language, { markdown, checkboxes, expectedUpdatedAt: loadedAt, force });
      if (result.ok) {
        setConflict(null);
        setDirty(false);
        return { ok: true };
      }
      const c = conflictOf(result);
      if (c) {
        setConflict(c);
        return { ok: false };
      }
      setProblems(problemsOf(result));
      return { ok: false, message: result.message };
    },
    [kind, language, markdown, checkboxes, loadedAt],
  );

  const save = useCallback(
    async (force = false) => {
      setSaving(true);
      setNotice(null);
      const done = await saveNow(force);
      setSaving(false);
      if (done.ok) {
        setProblems([]);
        setNotice({ kind: 'saved', text: 'Draft saved. Nobody sees a draft until you publish it.' });
        await fetchDocument(false);
        changed.current?.();
      } else if (done.message) {
        setNotice({ kind: 'error', text: `Not done: ${done.message}` });
      }
    },
    [saveNow, fetchDocument],
  );

  const boilerplate = useCallback(async () => {
    setLoadingBoilerplate(true);
    setNotice(null);
    const result = await startFromBoilerplate(kind, language);
    setLoadingBoilerplate(false);
    if (result.ok) {
      setProblems([]);
      await fetchDocument(false);
      changed.current?.();
    } else {
      setNotice({ kind: 'error', text: `Not done: ${result.message}` });
    }
  }, [kind, language, fetchDocument]);

  const setTranslationChecked = useCallback(
    async (checked: boolean) => {
      setChecking(true);
      setNotice(null);
      const result = await setCheckedCall(kind, language, checked);
      setChecking(false);
      if (result.ok) {
        await fetchDocument(true);
        changed.current?.();
      } else {
        setNotice({ kind: 'error', text: `Not done: ${result.message}` });
      }
    },
    [kind, language, fetchDocument],
  );

  const publish = useCallback(
    async (choice: PublishChoice): Promise<boolean> => {
      setPublishing(true);
      setNotice(null);
      try {
        if (dirty) {
          const saved = await saveNow(false);
          if (!saved.ok) {
            setNotice({
              kind: 'error',
              text: saved.message
                ? `Not published: ${saved.message}`
                : 'Not published: someone else changed this draft. Save or reload first.',
            });
            return false;
          }
        }
        const result = await publishDocument(kind, language, choice);
        if (!result.ok) {
          setProblems(problemsOf(result));
          setNotice({ kind: 'error', text: `Not published: ${result.message}` });
          return false;
        }
        setProblems([]);
        const v = result.data.version;
        setNotice({
          kind: 'saved',
          text: typeof v === 'number' ? `Published. Version ${v} is now in use.` : 'Published. The new version is now in use.',
        });
        await fetchDocument(false);
        changed.current?.();
        return true;
      } finally {
        setPublishing(false);
      }
    },
    [dirty, saveNow, kind, language, fetchDocument],
  );

  const viewVersion = useCallback(async (id: string) => {
    const result = await loadLegalVersion(id);
    if (result.ok) return result.data;
    setNotice({ kind: 'error', text: result.message });
    return null;
  }, []);

  return {
    loading,
    error,
    detail,
    markdown,
    setMarkdown: (v: string) => {
      setMarkdownState(v);
      setDirty(true);
    },
    checkboxes,
    setCheckboxes: (v: ConsentCheckbox[]) => {
      setCheckboxesState(v);
      setDirty(true);
    },
    dirty,
    preview,
    problems,
    conflict,
    dismissConflict: () => setConflict(null),
    notice,
    save,
    saving,
    startFromBoilerplate: boilerplate,
    loadingBoilerplate,
    setTranslationChecked,
    checking,
    publish,
    publishing,
    viewVersion,
    reload,
  };
}
