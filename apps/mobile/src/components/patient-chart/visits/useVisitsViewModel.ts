// Docs: https://docs.firstline.care/clinicians/mobile-app/visits-and-vitals/
// apps/mobile/src/components/patient-chart/visits/useVisitsViewModel.ts
// State and actions for the chart's Visits block: visits with their vitals, labs and notes, the
// vitals sheet (add to the day's visit or a chosen one, edit one reading) and remove with
// confirmation. Every write is checked with the shared rules first, then written to the local
// PowerSync tables (works offline; the connector uploads it, Q80).
import { useCallback, useMemo, useRef, useState } from 'react';
import { shown, shownInSentence } from '../../../i18n/words';
import { clinicalDateOr, t } from '@firstline/shared/i18n';
import { Alert } from 'react-native';
import type { EncounterRow, ObservationRow, UnitSystem, VitalSignKey } from '@firstline/shared/visits';
import { RESTORE_WINDOW_MINUTES, VITAL_SIGNS } from '@firstline/shared/visits';
import {
  VISIT_NOUNS,
  buildVisits,
  draftBmi,
  draftFromVital,
  draftWarnings,
  emptyVitalsDraft,
  findDayVisit,
  planAddVitals,
  planEditVital,
  planRemoveVital,
  planRemoveVisit,
  summarizeVisits,
  type LocalStatement,
  type VitalsDraft,
} from './visitsLogic';
import { runVisitStatements, type RunVisitStatements } from './visitsStore';
import { readingUndoStore, visitUndoStore, type VisitUndoStore } from '../../../utils/visitUndo';

export interface VitalsForm {
  visible: boolean;
  mode: 'add' | 'edit';
  /** Add: the visit the clinician chose (null = the day's visit, else a new one). */
  targetEncounterId: string | null;
  /** Edit: the reading being changed and its vital. */
  observation: ObservationRow | null;
  editKey: VitalSignKey | null;
  draft: VitalsDraft;
  error: string | null;
  saving: boolean;
}

export interface VisitsDeps {
  run: RunVisitStatements;
  now: () => Date;
  confirm: (title: string, message: string, action: string) => Promise<boolean>;
  notify: (title: string, message: string) => void;
  /** Where a visit removed here waits for its undo (Q95). */
  undo: Pick<VisitUndoStore, 'removedLocally'>;
  /** Where a single reading removed here waits for its undo (Q108). */
  readingUndo: Pick<VisitUndoStore, 'removedLocally'>;
}

const defaultDeps: VisitsDeps = {
  run: runVisitStatements,
  now: () => new Date(),
  undo: visitUndoStore,
  readingUndo: readingUndoStore,
  confirm: (title, message, action) =>
    new Promise((resolve) => {
      Alert.alert(
        title,
        message,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: action, style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    }),
  notify: (title, message) => Alert.alert(title, message),
};

const closedForm: VitalsForm = {
  visible: false,
  mode: 'add',
  targetEncounterId: null,
  observation: null,
  editKey: null,
  draft: emptyVitalsDraft(),
  error: null,
  saving: false,
};

export interface VisitsInput {
  patientId: string;
  encounters: EncounterRow[];
  observations: ObservationRow[];
  noteIdsByEncounter: Record<string, string[]>;
  loading: boolean;
  error: string | null;
  refresh?: () => Promise<void>;
  /** The viewer's units (Q74): how readings show and what the form's fields start in. */
  unitSystem?: UnitSystem;
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return clinicalDateOr(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), d);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return clinicalDateOr(d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), d, 'time');
}

export function useVisitsViewModel(input: VisitsInput, overrides: Partial<VisitsDeps> = {}) {
  const { patientId, encounters, observations, noteIdsByEncounter, loading, error, refresh } = input;
  const unitSystem: UnitSystem = input.unitSystem ?? 'metric';
  const unitSystemRef = useRef(unitSystem);
  unitSystemRef.current = unitSystem;
  const depsRef = useRef<VisitsDeps>({ ...defaultDeps, ...overrides });
  depsRef.current = { ...defaultDeps, ...overrides };

  // Read through refs in callbacks so a sheet's late onClose never acts on old rows.
  const encountersRef = useRef(encounters);
  encountersRef.current = encounters;

  const [form, setForm] = useState<VitalsForm>(closedForm);
  const formRef = useRef(form);
  formRef.current = form;
  const [busyId, setBusyId] = useState<string | null>(null);

  const data = useMemo(
    () => buildVisits(encounters, observations, noteIdsByEncounter),
    [encounters, observations, noteIdsByEncounter],
  );
  const summary = useMemo(() => summarizeVisits(data, unitSystem), [data, unitSystem]);

  const run = useCallback(async (statements: LocalStatement[]): Promise<string | null> => {
    try {
      await depsRef.current.run(statements);
      return null;
    } catch (err) {
      return err instanceof Error && err.message
        ? t('Couldn\'t save on this phone: {message}', { message: err.message })
        : t('Couldn\'t save on this phone.');
    }
  }, []);

  const startAdd = useCallback((encounterId?: string | null) => {
    setForm({
      ...closedForm,
      visible: true,
      mode: 'add',
      targetEncounterId: encounterId ?? null,
      draft: emptyVitalsDraft(unitSystemRef.current),
    });
  }, []);

  const startEdit = useCallback((observation: ObservationRow) => {
    const filled = draftFromVital(observation);
    if (!filled) {
      depsRef.current.notify(t('Can\'t change this here'), t('Only vital signs can be changed on the phone.'));
      return;
    }
    setForm({
      ...closedForm,
      visible: true,
      mode: 'edit',
      observation,
      editKey: filled.key,
      draft: filled.draft,
    });
  }, []);

  const setDraft = useCallback((draft: VitalsDraft) => {
    setForm((f) => ({ ...f, draft, error: null }));
  }, []);

  const closeForm = useCallback(() => {
    // Always honoured: the sheet may already be gone (swiped away), and a local write is quick.
    setForm((f) => ({ ...f, visible: false, error: null }));
  }, []);

  const submitForm = useCallback(async () => {
    const f = formRef.current;
    if (!f.visible || f.saving) return;
    const now = depsRef.current.now();
    let statements: LocalStatement[] = [];
    if (f.mode === 'add') {
      const plan = planAddVitals(f.draft, {
        patientId,
        encounters: encountersRef.current,
        targetEncounterId: f.targetEncounterId,
        now,
      });
      if (!plan.ok) {
        setForm((cur) => ({ ...cur, error: plan.error }));
        return;
      }
      statements = plan.statements;
    } else {
      if (!f.observation) return;
      // Compared with the reading as it was when the sheet opened.
      const plan = planEditVital(f.observation, f.draft, now.toISOString());
      if (!plan.ok) {
        setForm((cur) => ({ ...cur, error: plan.error }));
        return;
      }
      if (!plan.statement) {
        setForm((cur) => ({ ...cur, visible: false }));
        return;
      }
      statements = [plan.statement];
    }
    setForm((cur) => ({ ...cur, saving: true, error: null }));
    const failure = await run(statements);
    setForm((cur) =>
      failure ? { ...cur, saving: false, error: failure } : { ...cur, saving: false, visible: false },
    );
  }, [patientId, run]);

  const askRemove = useCallback(
    async (observation: ObservationRow) => {
      const ok = await depsRef.current.confirm(
        t('Remove this {name} reading?', { name: shownInSentence(observation.text) }),
        t('It will be marked as entered in error and leave the chart. You can undo this for {minutes} minutes once the phone has sent it.', {
          minutes: RESTORE_WINDOW_MINUTES,
        }),
        'Remove',
      );
      if (!ok) return;
      const plan = planRemoveVital(observation, depsRef.current.now().toISOString());
      if (!plan.ok || !plan.statement) {
        if (!plan.ok) depsRef.current.notify(t('Couldn\'t remove the reading'), plan.error);
        return;
      }
      setBusyId(observation.id);
      const failure = await run([plan.statement]);
      setBusyId(null);
      if (failure) {
        depsRef.current.notify(t('Couldn\'t remove the reading'), failure);
        return;
      }
      if (formRef.current.visible && formRef.current.observation?.id === observation.id) {
        setForm((cur) => ({ ...cur, visible: false }));
      }
      depsRef.current.readingUndo.removedLocally(
        observation.id,
        observation.patientId || patientId,
        t('the {name} reading of {day}', { name: shownInSentence(observation.text), day: formatDay(observation.effectiveAt) }),
      );
    },
    [run, patientId],
  );

  /** Remove a whole visit (with its readings), after a confirmation; undo comes later (Q95). */
  const askRemoveVisit = useCallback(
    async (encounter: EncounterRow) => {
      const label = t('the visit of {day}', { day: formatDay(encounter.startAt) });
      const ok = await depsRef.current.confirm(
        t('Remove this visit?'),
        t('Its vitals and lab results are removed with it. You can undo this for {minutes} minutes once the phone has sent it.', {
          minutes: RESTORE_WINDOW_MINUTES,
        }),
        'Remove',
      );
      if (!ok) return;
      const plan = planRemoveVisit(encounter, depsRef.current.now().toISOString());
      if (!plan.ok || !plan.statement) return;
      setBusyId(encounter.id);
      const failure = await run([plan.statement]);
      setBusyId(null);
      if (failure) {
        depsRef.current.notify(t('Couldn\'t remove the visit'), failure);
        return;
      }
      depsRef.current.undo.removedLocally(encounter.id, encounter.patientId || patientId, label);
    },
    [run, patientId],
  );

  // Where added vitals go, in words (Q73), worked out when the sheet renders.
  const targetText = useMemo(() => {
    if (form.mode !== 'add') return null;
    if (form.targetEncounterId) {
      const e = encounters.find((x) => x.id === form.targetEncounterId);
      return e
        ? t('Adds to the {visit} of {day}.', { visit: shown(VISIT_NOUNS[e.class]), day: formatDay(e.startAt) })
        : t('That visit is no longer on this phone.');
    }
    const day = findDayVisit(encounters, depsRef.current.now());
    return day
      ? t("Goes into today's {visit} (started {time}).", { visit: shown(VISIT_NOUNS[day.class]), time: formatTime(day.startAt) })
      : t('Starts a new in-person visit for today.');
  }, [form.mode, form.targetEncounterId, form.visible, encounters]);

  const warnings = useMemo(() => draftWarnings(form.draft), [form.draft]);
  const bmiPreview = useMemo(() => draftBmi(form.draft), [form.draft]);
  const editTitle = form.editKey
    ? t('Edit {name}', { name: shownInSentence(VITAL_SIGNS[form.editKey].label) })
    : t('Edit vital');

  return {
    patientId,
    unitSystem,
    loading,
    error,
    refresh,
    visits: data.visits,
    unlinked: data.unlinked,
    summary,
    form,
    targetText,
    warnings,
    bmiPreview,
    editTitle,
    startAdd,
    startEdit,
    setDraft,
    closeForm,
    submitForm,
    askRemove,
    askRemoveVisit,
    busyId,
  };
}

export type VisitsViewModel = ReturnType<typeof useVisitsViewModel>;
export { formatDay, formatTime };
