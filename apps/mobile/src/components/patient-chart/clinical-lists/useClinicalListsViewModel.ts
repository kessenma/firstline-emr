// Docs: https://docs.firstline.care/clinicians/mobile-app/lists-and-adding-patients/
// apps/mobile/src/components/patient-chart/clinical-lists/useClinicalListsViewModel.ts
// State and actions for the chart's "History, Allergies & Medicines" block: the five lists,
// the add/edit sheet, mark inactive / active, remove and "no known allergies". Every write is
// checked with the shared rules first, then written to the local PowerSync table.
import { useCallback, useMemo, useRef, useState } from 'react';
import { removeItemQuestion } from './listWords';
import { CHART_LIST, shown } from '../../../i18n/words';
import { t } from '@firstline/shared/i18n';
import { Alert } from 'react-native';
import {
  CHART_LIST_KINDS,
  KIND_COPY,
  allergyState,
  draftFromItem,
  emptyDraft,
  groupForKind,
  todayISO,
  type AllergyState,
  type ListItemDraft,
  type ListItemKind,
  type ListItemRow,
} from '@firstline/shared/clinical';
import {
  planCreate,
  planEdit,
  planNoKnownAllergies,
  planRemove,
  planToggleActive,
  type WritePlan,
} from './clinicalListsLogic';
import { runLocalStatement, type RunLocalStatement } from './clinicalListsStore';

export interface ListItemForm {
  visible: boolean;
  kind: ListItemKind;
  mode: 'add' | 'edit';
  /** The item being edited (edit mode). */
  item: ListItemRow | null;
  draft: ListItemDraft;
  error: string | null;
  saving: boolean;
}

export interface ClinicalListsDeps {
  run: RunLocalStatement;
  now: () => Date;
  /** Ask before removing; resolves true to go ahead. */
  confirm: (title: string, message: string, action: string) => Promise<boolean>;
  notify: (title: string, message: string) => void;
}

const defaultDeps: ClinicalListsDeps = {
  run: runLocalStatement,
  now: () => new Date(),
  confirm: (title, message, action) =>
    new Promise((resolve) => {
      Alert.alert(title, message, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: action, style: 'destructive', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    }),
  notify: (title, message) => Alert.alert(title, message),
};

const closedForm: ListItemForm = {
  visible: false,
  kind: 'problem',
  mode: 'add',
  item: null,
  draft: emptyDraft(),
  error: null,
  saving: false,
};

export interface ClinicalListsInput {
  patientId: string;
  items: ListItemRow[];
  loading: boolean;
  error: string | null;
  refresh?: () => Promise<void>;
}

export function useClinicalListsViewModel(
  { patientId, items, loading, error, refresh }: ClinicalListsInput,
  overrides: Partial<ClinicalListsDeps> = {},
) {
  const depsRef = useRef<ClinicalListsDeps>({ ...defaultDeps, ...overrides });
  depsRef.current = { ...defaultDeps, ...overrides };

  // Read through a ref in callbacks so a sheet's late onClose never acts on old rows.
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const [form, setForm] = useState<ListItemForm>(closedForm);
  const formRef = useRef(form);
  formRef.current = form;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingNka, setSavingNka] = useState(false);

  const sections = useMemo(
    () =>
      CHART_LIST_KINDS.map((kind) => ({
        kind,
        copy: KIND_COPY[kind],
        ...groupForKind(items, kind),
      })),
    [items],
  );
  const allergies: AllergyState = useMemo(() => allergyState(items), [items]);

  const nowIso = () => depsRef.current.now().toISOString();
  const today = () => todayISO(depsRef.current.now());

  /** Runs a plan; returns an error message or null. */
  const apply = useCallback(async (plan: WritePlan): Promise<string | null> => {
    if (!plan.ok) return plan.error;
    if (!plan.statement) return null;
    try {
      await depsRef.current.run(plan.statement);
      return null;
    } catch (err) {
      return err instanceof Error && err.message
        ? t('Couldn\'t save on this phone: {message}', { message: err.message })
        : t('Couldn\'t save on this phone.');
    }
  }, []);

  const startAdd = useCallback((kind: ListItemKind) => {
    setForm({ ...closedForm, visible: true, kind, mode: 'add', draft: emptyDraft() });
  }, []);

  const startEdit = useCallback((item: ListItemRow) => {
    setForm({
      ...closedForm,
      visible: true,
      kind: item.kind,
      mode: 'edit',
      item,
      draft: draftFromItem(item),
    });
  }, []);

  const setDraft = useCallback((draft: ListItemDraft) => {
    setForm((f) => ({ ...f, draft, error: null }));
  }, []);

  const closeForm = useCallback(() => {
    // Always honoured: the sheet may already be gone (swiped away), and a local write is quick.
    setForm((f) => ({ ...f, visible: false, error: null }));
  }, []);

  const submitForm = useCallback(async () => {
    const f = formRef.current;
    if (!f.visible || f.saving) return;
    const plan =
      f.mode === 'add'
        ? planCreate(f.kind, f.draft, itemsRef.current, patientId, nowIso())
        : f.item
          ? // Compared with the row as it was when the sheet opened, so a field changed on the
            // web meanwhile isn't written back with its old value.
            planEdit(f.item, f.draft, nowIso())
          : ({ ok: false, error: t('Nothing to save.') } as WritePlan);
    if (!plan.ok) {
      setForm((cur) => ({ ...cur, error: plan.error }));
      return;
    }
    setForm((cur) => ({ ...cur, saving: true, error: null }));
    const failure = await apply(plan);
    setForm((cur) =>
      failure ? { ...cur, saving: false, error: failure } : { ...cur, saving: false, visible: false },
    );
  }, [apply, patientId]);

  const toggleActive = useCallback(
    async (item: ListItemRow) => {
      setBusyId(item.id);
      const failure = await apply(planToggleActive(item, itemsRef.current, today(), nowIso()));
      setBusyId(null);
      if (failure) depsRef.current.notify(t('Couldn\'t change the status'), failure);
    },
    [apply],
  );

  const askRemove = useCallback(
    async (item: ListItemRow) => {
      const copy = KIND_COPY[item.kind];
      const ok = await depsRef.current.confirm(
        removeItemQuestion(item.kind),
        t('"{text}" will be marked as entered in error and leave the chart. Use this for mistakes; use "{markInactive}" when it is no longer current.', {
          text: item.text,
          markInactive: shown(copy.markInactive, CHART_LIST),
        }),
        'Remove',
      );
      if (!ok) return;
      setBusyId(item.id);
      const failure = await apply(planRemove(item, nowIso()));
      setBusyId(null);
      if (failure) {
        depsRef.current.notify(t('Couldn\'t remove the entry'), failure);
        return;
      }
      if (formRef.current.visible && formRef.current.item?.id === item.id) {
        setForm((f) => ({ ...f, visible: false }));
      }
    },
    [apply],
  );

  const recordNoKnownAllergies = useCallback(async () => {
    setSavingNka(true);
    const failure = await apply(planNoKnownAllergies(itemsRef.current, patientId, nowIso()));
    setSavingNka(false);
    if (failure) depsRef.current.notify(t('Couldn\'t record "No known allergies"'), failure);
  }, [apply, patientId]);

  return {
    patientId,
    items,
    loading,
    error,
    refresh,
    sections,
    allergies,
    form,
    startAdd,
    startEdit,
    setDraft,
    closeForm,
    submitForm,
    toggleActive,
    askRemove,
    recordNoKnownAllergies,
    busyId,
    savingNka,
  };
}

export type ClinicalListsViewModel = ReturnType<typeof useClinicalListsViewModel>;
