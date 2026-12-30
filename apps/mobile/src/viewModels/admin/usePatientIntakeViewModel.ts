// apps/mobile/src/viewModels/admin/usePatientIntakeViewModel.ts
// Admin → Telegram Intake Messages. Loads and saves the patient bot's intake and
// confirmation texts through the web admin's routes (adminApi.getPatientIntake /
// updatePatientIntake), with the web's choices: "use the default message" with a language,
// "send a custom confirmation message", a preview and the previous settings. The rules are in
// utils/patientIntakeMessages.ts. The bot's token and other settings stay server-side.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupportedLanguage } from '@firstline/shared/constants';
import { adminApi } from '../../utils/admin/adminApi';
import { TokenStorage } from '../../services/TokenStorage';
import {
  EMPTY_INTAKE_SAVED,
  intakeDraftChanged,
  intakeDraftFromStored,
  intakeDraftProblem,
  intakeHistoryRows,
  intakePreview,
  intakeSaveBody,
  latestIntakeSaved,
  withConfirmationMessage,
  withCustomConfirmation,
  withDefaultMessage,
  withIntakeMessage,
  withLanguage,
  type IntakeDraft,
  type IntakeHistoryRow,
  type IntakePreview,
  type IntakeSaved,
} from '../../utils/patientIntakeMessages';

export type SaveIntakeResult = { ok: true } | { ok: false; message: string };

export interface UsePatientIntakeViewModel {
  /** What is being edited. */
  draft: IntakeDraft;
  /** What the server has. */
  saved: IntakeSaved;
  /** Every stored row, newest first ("Previous settings"). */
  history: IntakeHistoryRow[];
  preview: IntakePreview;
  setDefaultMessage: (on: boolean) => void;
  setLanguage: (language: SupportedLanguage) => void;
  setIntakeMessage: (text: string) => void;
  setConfirmationMessage: (text: string) => void;
  setCustomConfirmation: (on: boolean) => void;
  hasUnsavedChanges: boolean;
  isLoading: boolean;
  isSaving: boolean;
  /** Set when loading failed; the form then stays hidden. */
  loadError: string | null;
  load: () => Promise<void>;
  save: () => Promise<SaveIntakeResult>;
  discardChanges: () => void;
}

/** The signed-in admin's name for "last saved by", or null. */
function signedInName(): string | null {
  const user = TokenStorage.getUser();
  if (!user) return null;
  return [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email || null;
}

function isoOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const usePatientIntakeViewModel = (): UsePatientIntakeViewModel => {
  const [saved, setSaved] = useState<IntakeSaved>(EMPTY_INTAKE_SAVED);
  const [draft, setDraft] = useState<IntakeDraft>(EMPTY_INTAKE_SAVED.draft);
  const [history, setHistory] = useState<IntakeHistoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await adminApi.getPatientIntake();
      const latest = latestIntakeSaved(response.patientIntakes);
      setSaved(latest);
      setDraft(latest.draft);
      setHistory(intakeHistoryRows(response.patientIntakes));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load the intake messages');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async (): Promise<SaveIntakeResult> => {
    const problem = intakeDraftProblem(draft);
    if (problem) return { ok: false, message: problem };
    setIsSaving(true);
    try {
      const response = await adminApi.updatePatientIntake(intakeSaveBody(draft));
      const row = response.patientIntake;
      // The POST answers the stored row, whose updatedBy is an id, not the person: whoever
      // just saved is the signed-in admin.
      const next: IntakeSaved = {
        draft: intakeDraftFromStored(row),
        updatedBy: signedInName(),
        updatedAt: isoOrNull(row?.updatedAt ?? row?.createdAt),
      };
      setSaved(next);
      setDraft(next.draft);
      // The list of previous settings, with names, as the web reloads it after a save.
      adminApi
        .getPatientIntake()
        .then(r => setHistory(intakeHistoryRows(r.patientIntakes)))
        .catch(() => {});
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to save the intake messages',
      };
    } finally {
      setIsSaving(false);
    }
  }, [draft]);

  const preview = useMemo(() => intakePreview(draft), [draft]);

  return {
    draft,
    saved,
    history,
    preview,
    setDefaultMessage: on => setDraft(d => withDefaultMessage(d, on)),
    setLanguage: language => setDraft(d => withLanguage(d, language)),
    setIntakeMessage: text => setDraft(d => withIntakeMessage(d, text)),
    setConfirmationMessage: text => setDraft(d => withConfirmationMessage(d, text)),
    setCustomConfirmation: on => setDraft(d => withCustomConfirmation(d, on)),
    hasUnsavedChanges: intakeDraftChanged(draft, saved.draft),
    isLoading,
    isSaving,
    loadError,
    load,
    save,
    discardChanges: () => setDraft(saved.draft),
  };
};
