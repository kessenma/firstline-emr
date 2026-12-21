// apps/mobile/src/viewModels/admin/usePatientIntakeViewModel.ts
// Admin → Telegram Intake Messages. Loads and saves the patient bot's intake and
// confirmation texts through the web admin's routes (adminApi.getPatientIntake /
// updatePatientIntake). The section used to show bot settings from routes the server never
// had (edge audit API-7); the bot's token and other settings stay server-side.
import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../utils/admin/adminApi';
import {
  EMPTY_INTAKE_MESSAGES,
  intakeMessagesChanged,
  intakeMessagesProblem,
  latestIntakeMessages,
  type IntakeMessages,
  type IntakeMessagesState,
} from '../../utils/patientIntakeMessages';

export type SaveIntakeResult = { ok: true } | { ok: false; message: string };

export interface UsePatientIntakeViewModel {
  /** The texts being edited. */
  draft: IntakeMessages;
  /** What the server has. */
  saved: IntakeMessagesState;
  setIntakeMessage: (text: string) => void;
  setConfirmationMessage: (text: string) => void;
  hasUnsavedChanges: boolean;
  isLoading: boolean;
  isSaving: boolean;
  /** Set when loading failed; the form then stays hidden. */
  loadError: string | null;
  load: () => Promise<void>;
  save: () => Promise<SaveIntakeResult>;
  discardChanges: () => void;
}

const toDraft = (s: IntakeMessages): IntakeMessages => ({
  intakeMessage: s.intakeMessage,
  confirmationMessage: s.confirmationMessage,
});

export const usePatientIntakeViewModel = (): UsePatientIntakeViewModel => {
  const [saved, setSaved] = useState<IntakeMessagesState>(EMPTY_INTAKE_MESSAGES);
  const [draft, setDraft] = useState<IntakeMessages>(toDraft(EMPTY_INTAKE_MESSAGES));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await adminApi.getPatientIntake();
      const latest = latestIntakeMessages(response.patientIntakes);
      setSaved(latest);
      setDraft(toDraft(latest));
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
    const problem = intakeMessagesProblem(draft);
    if (problem) return { ok: false, message: problem };
    setIsSaving(true);
    try {
      const response = await adminApi.updatePatientIntake({
        intakeMessage: draft.intakeMessage.trim(),
        confirmationMessage: draft.confirmationMessage.trim(),
      });
      const latest = latestIntakeMessages([response.patientIntake]);
      setSaved(latest);
      setDraft(toDraft(latest));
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

  return {
    draft,
    saved,
    setIntakeMessage: text => setDraft(d => ({ ...d, intakeMessage: text })),
    setConfirmationMessage: text => setDraft(d => ({ ...d, confirmationMessage: text })),
    hasUnsavedChanges: intakeMessagesChanged(draft, saved),
    isLoading,
    isSaving,
    loadError,
    load,
    save,
    discardChanges: () => setDraft(toDraft(saved)),
  };
};
