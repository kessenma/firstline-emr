// apps/web/components/patient-chart/clinical-lists/ClinicalListsContext.tsx
"use client";
// The patient's clinical list rows (problems, surgeries, family history, allergies, medicines),
// loaded once per chart and shared by the list sections, the notes' "add to problem list"
// action and the PDF export. Writes go through /api/patient/{id}/list-items.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  ListItemInput,
  ListItemRow,
  UpdateListItemRequest,
} from "@firstline/shared/clinical";
import {
  createListItems,
  fetchAllListItems,
  removeListItem,
  updateListItem,
} from "./listItemsApi";
import { mergeRows } from "./clinicalListsHelpers";
import { ChartChangesProvider, useOptionalChartChanges } from "../ChartHistory";

interface ClinicalListsValue {
  patientId: string;
  /** Visible rows (active and inactive); entered_in_error rows are dropped. */
  items: ListItemRow[];
  loading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
  create: (inputs: ListItemInput[]) => Promise<ListItemRow[]>;
  update: (itemId: string, patch: UpdateListItemRequest) => Promise<ListItemRow>;
  /** Marks the row entered_in_error and drops it from the list. */
  remove: (itemId: string) => Promise<ListItemRow>;
}

const ClinicalListsContext = createContext<ClinicalListsValue | null>(null);

const visible = (rows: ListItemRow[]) => rows.filter((r) => r.status !== "entered_in_error");

export function ClinicalListsProvider({
  patientId,
  children,
}: {
  patientId: string;
  children: ReactNode;
}) {
  // The chart change record's "From patient" marks (ChartHistory.tsx) cover the whole chart:
  // the list sections and the details block.
  return (
    <ChartChangesProvider patientId={patientId}>
      <ClinicalListsState patientId={patientId}>{children}</ClinicalListsState>
    </ChartChangesProvider>
  );
}

function ClinicalListsState({
  patientId,
  children,
}: {
  patientId: string;
  children: ReactNode;
}) {
  const [items, setItems] = useState<ListItemRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // A write changes who made an item's newest change: reload the marks after each one.
  const chartChanges = useOptionalChartChanges();
  const refreshMarks = useCallback(() => {
    void chartChanges?.refresh();
  }, [chartChanges]);

  const refresh = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setLoadError(null);
    try {
      setItems(visible(await fetchAllListItems(patientId)));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load the patient's lists");
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(
    async (inputs: ListItemInput[]) => {
      const rows = await createListItems(patientId, inputs);
      setItems((prev) => visible(mergeRows(prev, rows)));
      refreshMarks();
      return rows;
    },
    [patientId, refreshMarks],
  );

  const update = useCallback(
    async (itemId: string, patch: UpdateListItemRequest) => {
      const row = await updateListItem(patientId, itemId, patch);
      setItems((prev) => visible(mergeRows(prev, [row])));
      refreshMarks();
      return row;
    },
    [patientId, refreshMarks],
  );

  const remove = useCallback(
    async (itemId: string) => {
      const row = await removeListItem(patientId, itemId);
      setItems((prev) => prev.filter((r) => r.id !== itemId));
      refreshMarks();
      return row;
    },
    [patientId, refreshMarks],
  );

  const value = useMemo(
    () => ({ patientId, items, loading, loadError, refresh, create, update, remove }),
    [patientId, items, loading, loadError, refresh, create, update, remove],
  );

  return <ClinicalListsContext.Provider value={value}>{children}</ClinicalListsContext.Provider>;
}

export function useClinicalLists(): ClinicalListsValue {
  const ctx = useContext(ClinicalListsContext);
  if (!ctx) throw new Error("useClinicalLists must be used within ClinicalListsProvider");
  return ctx;
}

/** For components that also render outside a chart (e.g. note forms in a preview). */
export function useOptionalClinicalLists(): ClinicalListsValue | null {
  return useContext(ClinicalListsContext);
}
