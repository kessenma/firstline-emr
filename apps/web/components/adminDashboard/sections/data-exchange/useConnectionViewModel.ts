// Docs: https://docs.firstline.care/openemr/connect/
// apps/web/components/adminDashboard/sections/data-exchange/useConnectionViewModel.ts
// State for the OpenEMR panels: the connection and its setup steps, the tests, the sign-in
// (a pop-up that comes back to /admin), the document category, pull, send and disconnect. Pull
// and send jobs are stepped by the section's own loop (DataExchangeViewModel), like Phase 2 runs.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/hooks/useToast";
import type { CertificateCheckRequest, CertificateCheckResponse, ReadinessResponse, SendSelection, TestResponse } from "@/lib/fhir/remote/api";
import { CONNECTION_KEY, type DataExchangeViewModel } from "./DataExchangeViewModel";
import { connectionApi, ConnectionError, SIGN_IN_PATH, type ConnectionResult } from "./connectionApi";
import { readSignInResult, signInErrorMessage } from "./connectionDisplay";

export interface PatientOption {
  id: string;
  name: string;
}

export type SendMode = "patients" | "mission";

const SEARCH_MIN = 2;

/** Removes ?signedIn / ?signInError / ?section from the address bar without reloading. */
function cleanAddressBar() {
  const url = new URL(window.location.href);
  for (const k of ["signedIn", "signInError", "section"]) url.searchParams.delete(k);
  window.history.replaceState(window.history.state, "", url.toString());
}

export function useConnectionViewModel(vm: DataExchangeViewModel) {
  const { token, putJob, handleError } = vm;
  const queryClient = useQueryClient();
  const { setToast } = useToast();

  // ── Connection ──

  const connectionQuery = useQuery({
    queryKey: CONNECTION_KEY,
    queryFn: () => connectionApi.get(token),
    retry: (count, err) => !(err instanceof ConnectionError && err.status < 500) && count < 2,
  });
  const result: ConnectionResult | undefined = connectionQuery.data;
  const connection = result?.connection ?? null;
  const configured = result ? result.configured : true;
  const [notes, setNotes] = useState<string[] | null>(null);
  const shownNotes = notes ?? result?.notes ?? [];

  const setResult = useCallback(
    (r: ConnectionResult) => {
      queryClient.setQueryData(CONNECTION_KEY, r);
      setNotes(r.notes ?? []);
    },
    [queryClient],
  );
  const reload = useCallback(() => queryClient.invalidateQueries({ queryKey: CONNECTION_KEY }), [queryClient]);

  // ── Step 1 ──

  const [connectError, setConnectError] = useState<{ message: string; details: string[] } | null>(null);
  const connect = useMutation({
    mutationFn: (body: {
      baseUrl: string;
      privateNetwork: boolean;
      caCertificate: string | null;
      pinnedCertificate: { fingerprint256: string } | null;
    }) => connectionApi.connect(body, token),
    onMutate: () => setConnectError(null),
    onSuccess: (r) => {
      setResult(r);
      setTests({});
      setCertFacts(null);
    },
    onError: (err) => {
      if (err instanceof ConnectionError && err.status === 401) return handleError(err, "");
      if (err instanceof ConnectionError && err.status === 409) void reload();
      setConnectError({
        message: err instanceof Error ? err.message : "Couldn't connect.",
        details: err instanceof ConnectionError ? err.details : [],
      });
    },
  });

  // ── Tests (steps 2 and 3) ──

  const [tests, setTestsState] = useState<{ pull?: TestResponse; send?: TestResponse }>({});
  // Test results are kept in this browser per connection, so the steps still show "Done" after
  // the admin comes back from OpenEMR's sign-in.
  const testsKey = connection ? `fl-openemr-tests:${connection.createdAt}` : null;
  useEffect(() => {
    if (!testsKey) return;
    try {
      const saved = window.localStorage.getItem(testsKey);
      setTestsState(saved ? (JSON.parse(saved) as typeof tests) : {});
    } catch {
      setTestsState({});
    }
  }, [testsKey]);
  const setTests = useCallback(
    (next: typeof tests | ((t: typeof tests) => typeof tests)) => {
      setTestsState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        try {
          if (testsKey) window.localStorage.setItem(testsKey, JSON.stringify(value));
        } catch {
          // storage full or blocked: keep it in memory only
        }
        return value;
      });
    },
    [testsKey],
  );
  const test = useMutation({
    mutationFn: (what: "pull" | "send") => connectionApi.test(what, token).then((r) => ({ what, r })),
    onSuccess: ({ what, r }) => {
      setTests((t) => ({ ...t, [what]: r }));
      if (what === "send") setSignInNote(null);
      void reload();
    },
    onError: (err) => handleError(err, "Couldn't run the test"),
  });

  // ── Sign in (step 3) ──

  const [signInNote, setSignInNote] = useState<{ ok: boolean; message: string } | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clientsPath = connection?.pull.setupPath ?? "OpenEMR's API Clients list";

  const onSignInResult = useCallback(
    (r: { ok: true } | { ok: false; code: string }) => {
      if (r.ok) {
        setSignInNote({ ok: true, message: "Signed in to OpenEMR. Now test sending." });
        setTests((t) => ({ ...t, send: undefined }));
      } else {
        setSignInNote({ ok: false, message: signInErrorMessage(r.code, clientsPath) });
      }
      void reload();
    },
    [clientsPath, reload],
  );

  // Coming back from a same-tab sign-in (pop-up blocked): /admin?signedIn=1 or ?signInError=…
  useEffect(() => {
    if (typeof window === "undefined" || window.opener) return;
    const r = readSignInResult(window.location.search);
    if (!r) return;
    onSignInResult(r);
    cleanAddressBar();
    // Only once, on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const signIn = useCallback(() => {
    setSignInNote(null);
    const popup = window.open(SIGN_IN_PATH, "openemr-sign-in", "width=560,height=760");
    if (!popup) {
      // Pop-ups blocked: sign in in this tab; the callback brings the admin back.
      window.location.assign(SIGN_IN_PATH);
      return;
    }
    setSigningIn(true);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      if (popup.closed) {
        if (pollRef.current) clearInterval(pollRef.current);
        setSigningIn(false);
        void reload();
        return;
      }
      let search = "";
      try {
        // Readable only once the pop-up is back on this server (OpenEMR's pages throw).
        if (popup.location.origin !== window.location.origin) return;
        search = popup.location.search;
      } catch {
        return;
      }
      const r = readSignInResult(search);
      if (!r) return;
      if (pollRef.current) clearInterval(pollRef.current);
      popup.close();
      setSigningIn(false);
      onSignInResult(r);
    }, 400);
  }, [onSignInResult, reload]);

  // ── Document category ──

  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryNote, setCategoryNote] = useState<string | null>(null);
  const saveCategory = useMutation({
    mutationFn: (documentCategory: string) => connectionApi.update({ documentCategory }, token),
    onMutate: () => {
      setCategoryError(null);
      setCategoryNote(null);
    },
    onSuccess: (r) => {
      queryClient.setQueryData(CONNECTION_KEY, r);
      const extra = (r.notes ?? []).filter((n) => !(result?.notes ?? []).includes(n));
      setCategoryNote(extra[extra.length - 1] ?? null);
    },
    onError: (err) => {
      if (err instanceof ConnectionError && err.status === 400) setCategoryError(err.message);
      else handleError(err, "Couldn't save the category");
    },
  });

  // ── Our own certificate authority (Q54) ──

  const [caError, setCaError] = useState<string | null>(null);
  const [caNote, setCaNote] = useState<string | null>(null);
  const saveCa = useMutation({
    mutationFn: (caCertificate: string | null) => connectionApi.update({ caCertificate }, token),
    onMutate: () => {
      setCaError(null);
      setCaNote(null);
    },
    onSuccess: (r) => {
      queryClient.setQueryData(CONNECTION_KEY, r);
      const extra = (r.notes ?? []).filter((n) => !(result?.notes ?? []).includes(n));
      setCaNote(extra[extra.length - 1] ?? null);
    },
    onError: (err) => {
      if (err instanceof ConnectionError && err.status === 400) setCaError(err.message);
      else handleError(err, "Couldn't save the certificate authority");
    },
  });
  const saveCaCertificate = useCallback(
    (pem: string | null) =>
      saveCa
        .mutateAsync(pem)
        .then(() => true)
        .catch(() => false),
    [saveCa],
  );

  // ── Trust this server's certificate (Q35) ──

  const [certFacts, setCertFacts] = useState<CertificateCheckResponse | null>(null);
  const [certError, setCertError] = useState<{ message: string; details: string[] } | null>(null);
  const checkCertificate = useMutation({
    mutationFn: (body: CertificateCheckRequest) => connectionApi.checkCertificate(body, token),
    onMutate: () => {
      setCertFacts(null);
      setCertError(null);
    },
    onSuccess: (facts) => setCertFacts(facts),
    onError: (err) => {
      if (err instanceof ConnectionError && err.status === 401) return handleError(err, "");
      setCertError({
        message: err instanceof Error ? err.message : "Couldn't check the certificate.",
        details: err instanceof ConnectionError ? err.details : [],
      });
    },
  });
  const clearCertificateCheck = useCallback(() => {
    setCertFacts(null);
    setCertError(null);
  }, []);

  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNote, setPinNote] = useState<string | null>(null);
  const savePin = useMutation({
    mutationFn: (fingerprint256: string | null) =>
      connectionApi.update({ pinnedCertificate: fingerprint256 ? { fingerprint256 } : null }, token),
    onMutate: () => {
      setPinError(null);
      setPinNote(null);
    },
    onSuccess: (r) => {
      queryClient.setQueryData(CONNECTION_KEY, r);
      const extra = (r.notes ?? []).filter((n) => !(result?.notes ?? []).includes(n));
      setPinNote(extra[extra.length - 1] ?? null);
      clearCertificateCheck();
    },
    onError: (err) => {
      if (err instanceof ConnectionError && (err.status === 400 || err.status === 409)) setPinError(err.message);
      else handleError(err, "Couldn't save the certificate");
    },
  });
  const savePinnedCertificate = useCallback(
    (fingerprint256: string | null) =>
      savePin
        .mutateAsync(fingerprint256)
        .then(() => true)
        .catch(() => false),
    [savePin],
  );

  // ── Disconnect ──

  const disconnect = useMutation({
    mutationFn: () => connectionApi.disconnect(token),
    onSuccess: () => {
      queryClient.setQueryData<ConnectionResult>(CONNECTION_KEY, { connection: null, configured: true, notes: [] });
      setNotes([]);
      setTests({});
      setSignInNote(null);
      setToast({ title: "Disconnected from OpenEMR", variant: "success" });
    },
    onError: (err) => handleError(err, "Couldn't disconnect"),
  });

  // ── Pull ──

  // Where the patients a pull creates land: the same choice and rule as a file import (Q55).
  const [pullMissionId, setPullMissionId] = useState<string | null>(null);
  const startPull = useMutation({
    mutationFn: () => connectionApi.pull(pullMissionId, token),
    onSuccess: (job) => {
      putJob(job);
      vm.openRun(job);
      setTimeout(() => document.getElementById("dx-import")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    },
    onError: (err) => handleError(err, "Couldn't start the pull"),
  });

  // ── Send ──

  const [mode, setMode] = useState<SendMode>("patients");
  const [picked, setPicked] = useState<PatientOption[]>([]);
  const [sendMissionId, setSendMissionId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [overwrite, setOverwrite] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const searchQuery = useQuery({
    queryKey: ["admin", "data-exchange", "send-search", debounced],
    enabled: debounced.length >= SEARCH_MIN,
    queryFn: async (): Promise<PatientOption[]> => {
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const one = async (field: "firstName" | "lastName") => {
        const res = await fetch(`/api/admin/patients/search?type=name&${field}=${encodeURIComponent(debounced)}`, { headers });
        if (!res.ok) throw new Error("Search failed");
        const body = (await res.json()) as { patients?: Array<{ id: string; firstName?: string | null; lastName?: string | null }> };
        return body.patients ?? [];
      };
      const [a, b] = await Promise.all([one("lastName"), one("firstName")]);
      const seen = new Map<string, PatientOption>();
      for (const p of [...a, ...b]) {
        if (!seen.has(p.id)) seen.set(p.id, { id: p.id, name: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || "Unnamed" });
      }
      return [...seen.values()].slice(0, 20);
    },
  });

  const selection: SendSelection | null = useMemo(() => {
    if (mode === "mission") return sendMissionId ? { missionId: sendMissionId } : null;
    return picked.length ? { patientIds: picked.map((p) => p.id) } : null;
  }, [mode, picked, sendMissionId]);

  const checkReadiness = useMutation({
    mutationFn: (s: SendSelection) => connectionApi.readiness(s, token),
    onSuccess: (r) => setReadiness(r),
    onError: (err) => handleError(err, "Couldn't check the patients"),
  });

  const startSend = useMutation({
    mutationFn: (s: SendSelection) => connectionApi.send({ selection: s, overwrite }, token),
    onSuccess: (job) => {
      putJob(job);
      vm.setOpenSendId(job.id);
    },
    onError: (err) => handleError(err, "Couldn't start sending"),
  });

  const sendJob = vm.openSendId ? (vm.jobs.find((j) => j.id === vm.openSendId) ?? null) : null;

  const newSend = useCallback(() => {
    vm.setOpenSendId(null);
    setReadiness(null);
    setOverwrite(false);
  }, [vm]);

  return {
    loading: connectionQuery.isLoading,
    loadError: connectionQuery.error as Error | null,
    configured,
    connection,
    callbackUrl: result?.callbackUrl ?? null,
    notes: shownNotes,
    reload,
    // step 1
    connect,
    connectError,
    // steps 2–3
    tests,
    test,
    signIn,
    signingIn,
    signInNote,
    // setting
    saveCategory,
    categoryError,
    categoryNote,
    saveCaCertificate,
    savingCa: saveCa.isPending,
    caError,
    caNote,
    checkCertificate,
    certFacts,
    certError,
    clearCertificateCheck,
    savePinnedCertificate,
    savingPin: savePin.isPending,
    pinError,
    pinNote,
    // actions
    disconnect,
    startPull,
    pullMissionId,
    setPullMissionId,
    // send
    mode,
    setMode: (m: SendMode) => {
      setMode(m);
      setReadiness(null);
    },
    picked,
    addPatient: (p: PatientOption) => {
      setPicked((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
      setReadiness(null);
    },
    removePatient: (id: string) => {
      setPicked((list) => list.filter((x) => x.id !== id));
      setReadiness(null);
    },
    sendMissionId,
    setSendMissionId: (id: string | null) => {
      setSendMissionId(id);
      setReadiness(null);
    },
    search,
    setSearch,
    searchResults: debounced.length >= SEARCH_MIN ? (searchQuery.data ?? []) : [],
    searching: searchQuery.isFetching,
    searchTooShort: search.trim().length > 0 && search.trim().length < SEARCH_MIN,
    selection,
    readiness,
    clearReadiness: () => setReadiness(null),
    checkReadiness,
    overwrite,
    setOverwrite,
    startSend,
    sendJob,
    newSend,
  };
}

export type ConnectionViewModel = ReturnType<typeof useConnectionViewModel>;
