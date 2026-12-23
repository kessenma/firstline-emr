// Docs: https://docs.firstline.care/admin/data-exchange/ https://docs.firstline.care/command-line/keys/
// apps/web/components/adminDashboard/sections/data-exchange/useCliKeysViewModel.ts
// State for the Command-line keys panel (Phase 8, P8-A): the list (every admin's keys; loading it
// also sends any expiry notice that is due on the server), the new-key form, the one-time code
// (kept in memory only, gone on Done or a reload), and revoke with its confirm.
"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CliKeyView, CliScope, CreateCliKeyResponse } from "@firstline/shared/cli";
import { useToast } from "@/components/hooks/useToast";
import { cliKeysApi } from "./cliKeysApi";
import { DataExchangeError } from "./dataExchangeApi";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import { draftToCreateRequest, emptyCliKeyDraft, sortKeys, type CliKeyDraft } from "./cliKeysDisplay";

export const CLI_KEYS_KEY = ["admin", "data-exchange", "cli-keys"] as const;
const POLL_MS = 60_000;
/** While a fresh code is on screen, look for the pairing more often. */
const PAIRING_POLL_MS = 5_000;

export function useCliKeysViewModel(vm: DataExchangeViewModel) {
  const { token, handleError } = vm;
  const queryClient = useQueryClient();
  const { setToast } = useToast();
  const [created, setCreated] = useState<CreateCliKeyResponse | null>(null);

  const listQuery = useQuery({
    queryKey: CLI_KEYS_KEY,
    queryFn: () => cliKeysApi.list(token),
    refetchInterval: created ? PAIRING_POLL_MS : POLL_MS,
    retry: (count, err) => !(err instanceof DataExchangeError && err.status < 500) && count < 2,
  });
  const keys = sortKeys(listQuery.data ?? []);
  useEffect(() => {
    if (listQuery.error instanceof DataExchangeError && listQuery.error.status === 401) handleError(listQuery.error, "");
  }, [listQuery.error, handleError]);

  const putKey = (v: CliKeyView) =>
    queryClient.setQueryData<CliKeyView[]>(CLI_KEYS_KEY, (old) => {
      const list = old ?? [];
      const i = list.findIndex((k) => k.id === v.id);
      if (i === -1) return [v, ...list];
      const next = list.slice();
      next[i] = v;
      return next;
    });

  // ── New key ──
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<CliKeyDraft>(emptyCliKeyDraft);
  const [formError, setFormError] = useState<string | null>(null);

  const openForm = () => {
    setDraft(emptyCliKeyDraft());
    setFormError(null);
    setCreated(null);
    setFormOpen(true);
  };
  const closeForm = () => {
    setFormOpen(false);
    setFormError(null);
  };
  const update = (patch: Partial<CliKeyDraft>) => {
    setFormError(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const toggleScope = (s: CliScope, on: boolean) =>
    update({ scopes: on ? [...draft.scopes.filter((x) => x !== s), s] : draft.scopes.filter((x) => x !== s) });

  const create = useMutation({
    mutationFn: (body: Parameters<typeof cliKeysApi.create>[0]) => cliKeysApi.create(body, token),
    onSuccess: (res) => {
      putKey(res.key);
      setCreated(res);
      setFormOpen(false);
    },
    onError: (err) => {
      if (err instanceof DataExchangeError && err.status === 401) return handleError(err, "");
      setFormError(err instanceof Error ? err.message : "Couldn't make the key.");
    },
  });
  const submit = () => {
    if (create.isPending) return;
    const check = draftToCreateRequest(draft);
    if (!check.ok) return setFormError(check.message);
    create.mutate(check.body);
  };
  /** The created key as the list shows it now (it turns active once the machine pairs). */
  const createdKey = created ? (keys.find((k) => k.id === created.key.id) ?? created.key) : null;

  // ── Revoke ──
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const revokeTarget = revokeId ? (keys.find((k) => k.id === revokeId) ?? null) : null;
  const revoke = useMutation({
    mutationFn: (id: string) => cliKeysApi.revoke(id, token),
    onSuccess: (v) => {
      putKey(v);
      setRevokeId(null);
      if (created?.key.id === v.id) setCreated(null);
      setToast({ title: `${v.name} revoked`, description: "Commands using it stop at once.", variant: "success" });
    },
    onError: (err) => {
      setRevokeId(null);
      handleError(err, "Couldn't revoke");
      void queryClient.invalidateQueries({ queryKey: CLI_KEYS_KEY });
    },
  });

  return {
    loading: listQuery.isLoading,
    loadError: listQuery.error as Error | null,
    keys,
    // form
    formOpen,
    draft,
    update,
    toggleScope,
    openForm,
    closeForm,
    submit,
    saving: create.isPending,
    formError,
    // the one-time code
    created,
    createdKey,
    dismissCreated: () => setCreated(null),
    // revoke
    revokeTarget,
    askRevoke: (id: string) => setRevokeId(id),
    cancelRevoke: () => setRevokeId(null),
    confirmRevoke: () => revokeId && revoke.mutate(revokeId),
    revoking: revoke.isPending,
  };
}

export type CliKeysViewModel = ReturnType<typeof useCliKeysViewModel>;
