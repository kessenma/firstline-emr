// Docs: https://docs.firstline.care/admin/data-exchange/
// apps/web/components/adminDashboard/sections/data-exchange/useApiClientsViewModel.ts
// State for the API clients panel (Phase 7, P7-D): the list, the register / edit form with the
// All-patients confirm (Q131), the details to give the other system after saving, and revoke
// with its confirm. Reads write no log rows; each save or revoke writes one on the server.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/hooks/useToast";
import type { ApiClientRequest, ApiClientView } from "@/lib/fhir/api/api";
import type { ApiResourceType, PatientScope } from "@/lib/fhir/api/types";
import { apiClientsApi } from "./apiClientsApi";
import { DataExchangeError } from "./dataExchangeApi";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import {
  draftFrom,
  draftToRequest,
  emptyDraft,
  needsAllPatientsConfirm,
  type ApiClientDraft,
} from "./apiClientsDisplay";

export const API_CLIENTS_KEY = ["admin", "data-exchange", "api-clients"] as const;
/** Usage counts move while a client reads; refresh now and then while the page is open. */
const POLL_MS = 60_000;
/** API exports shown at first, and added by each "Show more". */
const API_EXPORTS_PAGE = 20;

export type FormMode = { kind: "closed" } | { kind: "register" } | { kind: "edit"; id: string };

export function useApiClientsViewModel(vm: DataExchangeViewModel) {
  const { token, handleError } = vm;
  const queryClient = useQueryClient();
  const { setToast } = useToast();

  const listQuery = useQuery({
    queryKey: API_CLIENTS_KEY,
    queryFn: () => apiClientsApi.list(token),
    refetchInterval: POLL_MS,
    retry: (count, err) => !(err instanceof DataExchangeError && err.status < 500) && count < 2,
  });
  // Active first, newest first within each (as the server lists them), also right after a revoke.
  const clients = useMemo(
    () =>
      [...(listQuery.data ?? [])].sort(
        (a, b) => Number(a.state === "revoked") - Number(b.state === "revoked") || b.createdAt.localeCompare(a.createdAt),
      ),
    [listQuery.data],
  );
  useEffect(() => {
    if (listQuery.error instanceof DataExchangeError && listQuery.error.status === 401) handleError(listQuery.error, "");
  }, [listQuery.error, handleError]);

  const missionNames = useMemo(() => new Map(vm.missions.map((m) => [m.id, m.name])), [vm.missions]);

  // ── Their bulk exports (own list, newest first; Kyle, 2026-12-15) ──

  const [exportsLimit, setExportsLimit] = useState(API_EXPORTS_PAGE);
  const exportsQuery = useQuery({
    queryKey: [...API_CLIENTS_KEY, "exports", exportsLimit],
    queryFn: () => apiClientsApi.exports(exportsLimit, token),
    refetchInterval: POLL_MS,
    // "Show more" keeps the rows on screen while the longer list loads.
    placeholderData: (previous) => previous,
    retry: (count, err) => !(err instanceof DataExchangeError && err.status < 500) && count < 2,
  });

  const putClient = useCallback(
    (v: ApiClientView) => {
      queryClient.setQueryData<ApiClientView[]>(API_CLIENTS_KEY, (old) => {
        const list = old ?? [];
        const i = list.findIndex((c) => c.id === v.id);
        if (i === -1) return [v, ...list];
        const next = list.slice();
        next[i] = v;
        return next;
      });
    },
    [queryClient],
  );

  // ── Form ──

  const [form, setForm] = useState<FormMode>({ kind: "closed" });
  const [draft, setDraft] = useState<ApiClientDraft>(emptyDraft);
  const [formError, setFormError] = useState<{ message: string; details: string[] } | null>(null);
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);
  const editing = form.kind === "edit" ? (clients.find((c) => c.id === form.id) ?? null) : null;
  /** The client whose connection details are open (after saving, or from its row). */
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [justSavedId, setJustSavedId] = useState<string | null>(null);

  const openRegister = () => {
    setDraft(emptyDraft());
    setFormError(null);
    setForm({ kind: "register" });
    setJustSavedId(null);
  };
  const openEdit = (v: ApiClientView) => {
    setDraft(draftFrom(v));
    setFormError(null);
    setForm({ kind: "edit", id: v.id });
    setJustSavedId(null);
  };
  const closeForm = () => {
    setForm({ kind: "closed" });
    setFormError(null);
    setConfirmAllOpen(false);
  };
  const update = (patch: Partial<ApiClientDraft>) => {
    setFormError(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const toggleType = (t: ApiResourceType, on: boolean) =>
    update({ resourceTypes: on ? [...draft.resourceTypes.filter((x) => x !== t), t] : draft.resourceTypes.filter((x) => x !== t) });
  const toggleMission = (id: string, on: boolean) =>
    update({ missionIds: on ? [...draft.missionIds.filter((m) => m !== id), id] : draft.missionIds.filter((m) => m !== id) });
  const setScope = (s: PatientScope) => update({ patientScope: s });

  const save = useMutation({
    mutationFn: (body: ApiClientRequest) =>
      form.kind === "edit" ? apiClientsApi.update(form.id, body, token) : apiClientsApi.create(body, token),
    onMutate: () => setFormError(null),
    onSuccess: (v) => {
      const registered = form.kind === "register";
      putClient(v);
      setConfirmAllOpen(false);
      setForm({ kind: "closed" });
      if (registered) {
        setJustSavedId(v.id);
        setDetailsId(v.id);
      }
      setToast({ title: registered ? "Client registered" : "Saved", variant: "success" });
    },
    onError: (err) => {
      setConfirmAllOpen(false);
      if (err instanceof DataExchangeError && err.status === 401) return handleError(err, "");
      setFormError({
        message: err instanceof Error ? err.message : "Couldn't save.",
        details: err instanceof DataExchangeError ? err.details.filter((d) => d !== err.message) : [],
      });
      if (err instanceof DataExchangeError && (err.status === 404 || err.status === 409)) {
        void queryClient.invalidateQueries({ queryKey: API_CLIENTS_KEY });
      }
    },
  });

  /** Save: through the All-patients confirm when it turns All on (Q131). */
  const requestSave = () => {
    if (save.isPending) return;
    if (needsAllPatientsConfirm(draft, editing)) {
      const check = draftToRequest(draft, { editing, confirmAllPatients: true });
      if (!check.ok) return setFormError({ message: check.message, details: [] });
      setConfirmAllOpen(true);
      return;
    }
    const check = draftToRequest(draft, { editing, confirmAllPatients: draft.patientScope === "all" });
    if (!check.ok) return setFormError({ message: check.message, details: [] });
    save.mutate(check.body);
  };
  const confirmAll = () => {
    const check = draftToRequest(draft, { editing, confirmAllPatients: true });
    if (check.ok) save.mutate(check.body);
  };

  // ── Revoke ──

  const [revokeId, setRevokeId] = useState<string | null>(null);
  const revokeTarget = revokeId ? (clients.find((c) => c.id === revokeId) ?? null) : null;
  const revoke = useMutation({
    mutationFn: (id: string) => apiClientsApi.revoke(id, token),
    onSuccess: (v) => {
      putClient(v);
      setRevokeId(null);
      if (form.kind === "edit" && form.id === v.id) closeForm();
      if (detailsId === v.id) setDetailsId(null);
      setToast({ title: `${v.name} revoked`, description: "It can't read anything from now on.", variant: "success" });
    },
    onError: (err) => {
      setRevokeId(null);
      handleError(err, "Couldn't revoke");
      void queryClient.invalidateQueries({ queryKey: API_CLIENTS_KEY });
    },
  });

  return {
    loading: listQuery.isLoading,
    loadError: listQuery.error as Error | null,
    clients,
    missions: vm.missions,
    missionNames,
    // form
    form,
    editing,
    draft,
    update,
    toggleType,
    toggleMission,
    setScope,
    openRegister,
    openEdit,
    closeForm,
    requestSave,
    saving: save.isPending,
    formError,
    confirmAllOpen,
    setConfirmAllOpen,
    confirmAll,
    // details
    detailsId,
    toggleDetails: (id: string) => setDetailsId((cur) => (cur === id ? null : id)),
    justSavedId,
    // revoke
    revokeTarget,
    askRevoke: (id: string) => setRevokeId(id),
    cancelRevoke: () => setRevokeId(null),
    confirmRevoke: () => revokeId && revoke.mutate(revokeId),
    revoking: revoke.isPending,
    // exports
    apiExports: exportsQuery.data?.exports ?? [],
    apiExportsMore: exportsQuery.data?.more ?? false,
    apiExportsLoading: exportsQuery.isLoading,
    apiExportsError: exportsQuery.error as Error | null,
    apiExportsFetching: exportsQuery.isFetching,
    showMoreExports: () => setExportsLimit((n) => n + API_EXPORTS_PAGE),
  };
}

export type ApiClientsViewModel = ReturnType<typeof useApiClientsViewModel>;
