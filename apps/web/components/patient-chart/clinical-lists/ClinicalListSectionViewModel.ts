// apps/web/components/patient-chart/clinical-lists/ClinicalListSectionViewModel.ts
"use client";
// State and actions for one list section (add, edit, mark inactive/active, remove).
import { useCallback, useMemo, useState } from "react";
import type { ListItemKind, ListItemRow } from "@firstline/shared/clinical";
import { useToast } from "@/components/hooks/useToast";
import { shownKindCopy } from "@/lib/i18n/labels";
import { useClinicalLists } from "./ClinicalListsContext";
import {
  allergyState,
  buildCreateInput,
  buildUpdate,
  draftFromItem,
  emptyDraft,
  groupForKind,
  noKnownAllergiesInput,
  statusChange,
  todayISO,
  type ListItemDraft,
} from "./clinicalListsHelpers";

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;

export function useClinicalListSection(kind: ListItemKind) {
  const { items, loading, loadError, refresh, create, update, remove } = useClinicalLists();
  const { setToast } = useToast();
  const copy = shownKindCopy(kind);

  const { active, inactive } = useMemo(() => groupForKind(items, kind), [items, kind]);
  const allergies = useMemo(() => (kind === "allergy" ? allergyState(items) : null), [items, kind]);

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ListItemDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ListItemDraft>(emptyDraft);
  const [pendingRemove, setPendingRemove] = useState<ListItemRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fail = useCallback(
    (title: string, err: unknown) => {
      setToast({
        title,
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    },
    [setToast],
  );

  const startAdd = useCallback(() => {
    setEditingId(null);
    setDraft(emptyDraft());
    setFormError(null);
    setAdding(true);
  }, []);

  const cancelAdd = useCallback(() => {
    setAdding(false);
    setFormError(null);
  }, []);

  const submitAdd = useCallback(async () => {
    const built = buildCreateInput(kind, draft, newId());
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await create([built.value]);
      setDraft(emptyDraft());
      setAdding(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Couldn't save the entry");
    } finally {
      setSaving(false);
    }
  }, [create, draft, kind]);

  const startEdit = useCallback((item: ListItemRow) => {
    setAdding(false);
    setFormError(null);
    setEditDraft(draftFromItem(item));
    setEditingId(item.id);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setFormError(null);
  }, []);

  const submitEdit = useCallback(async () => {
    const item = items.find((i) => i.id === editingId);
    if (!item) return;
    const built = buildUpdate(item, editDraft);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    if (!built.value) {
      setEditingId(null);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await update(item.id, built.value);
      setEditingId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Couldn't update the entry");
    } finally {
      setSaving(false);
    }
  }, [editDraft, editingId, items, update]);

  const toggleActive = useCallback(
    async (item: ListItemRow) => {
      setBusyId(item.id);
      try {
        await update(item.id, statusChange(item, todayISO()));
      } catch (err) {
        fail("Couldn't change the status", err);
      } finally {
        setBusyId(null);
      }
    },
    [fail, update],
  );

  const askRemove = useCallback((item: ListItemRow) => setPendingRemove(item), []);
  const cancelRemove = useCallback(() => setPendingRemove(null), []);

  const confirmRemove = useCallback(async () => {
    const item = pendingRemove;
    if (!item) return;
    setBusyId(item.id);
    try {
      await remove(item.id);
      if (editingId === item.id) setEditingId(null);
      setPendingRemove(null);
    } catch (err) {
      fail("Couldn't remove the entry", err);
    } finally {
      setBusyId(null);
    }
  }, [editingId, fail, pendingRemove, remove]);

  const recordNoKnownAllergies = useCallback(async () => {
    setSaving(true);
    try {
      await create([noKnownAllergiesInput(newId())]);
    } catch (err) {
      fail("Couldn't record \"No known allergies\"", err);
    } finally {
      setSaving(false);
    }
  }, [create, fail]);

  return {
    kind,
    copy,
    active,
    inactive,
    allergies,
    loading,
    loadError,
    refresh,
    adding,
    draft,
    setDraft,
    startAdd,
    cancelAdd,
    submitAdd,
    editingId,
    editDraft,
    setEditDraft,
    startEdit,
    cancelEdit,
    submitEdit,
    toggleActive,
    pendingRemove,
    askRemove,
    cancelRemove,
    confirmRemove,
    recordNoKnownAllergies,
    busyId,
    saving,
    formError,
  };
}

export type ClinicalListSectionModel = ReturnType<typeof useClinicalListSection>;
