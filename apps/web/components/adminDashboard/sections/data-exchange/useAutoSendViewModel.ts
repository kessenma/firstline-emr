// Docs: https://docs.firstline.care/openemr/send/
// apps/web/components/adminDashboard/sections/data-exchange/useAutoSendViewModel.ts
// State for the automatic sending card (Phase 6, P6-C): status (polled while the page is in
// front), the scope with its confirm step, the Q112 question and its run's progress,
// pause/resume, the lists with Retry and Send by hand, the clock the card's timers tick on
// (each second, only while the page is in front), and the page fallback: while the
// telegram-bots container is silent and sending is on, this page ticks the server itself (AD3)
// until the server is seen again.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/hooks/useToast";
import type { AutoSendStatus, QueueRow } from "@/lib/fhir/autosend/api";
import { clampNextInMs } from "@/lib/fhir/autosend/rules";
import type { AutoSendMode, OutboxState, StartChoice } from "@/lib/fhir/autosend/types";
import { clockOffsetMs, startRunView } from "./autoSendTiming";
import { autoSendApi, ConnectionError } from "./connectionApi";
import { sendProgress } from "./connectionDisplay";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import type { ConnectionViewModel } from "./useConnectionViewModel";
import { usePageVisible } from "./usePageVisible";

export const AUTO_SEND_KEY = ["admin", "data-exchange", "auto-send"] as const;
const LIST_KEY = ["admin", "data-exchange", "auto-send", "list"] as const;
/** Status refresh while on and in front; slower while off. */
const POLL_ON_MS = 15_000;
const POLL_OFF_MS = 60_000;
/** The card's timers tick each second. */
const TICK_MS = 1_000;
/** After a countdown runs out, look again this much later (the ticker sends meanwhile). */
const EDGE_SETTLE_MS = 5_000;

export interface ScopeDraft {
  mode: AutoSendMode;
  missionIds: string[];
}

function sameDraft(a: ScopeDraft, b: ScopeDraft): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode !== "missions") return true;
  return a.missionIds.length === b.missionIds.length && a.missionIds.every((m) => b.missionIds.includes(m));
}

/** Does the draft take in patients the saved scope doesn't (then the confirm step shows)? */
export function draftWidens(saved: ScopeDraft, next: ScopeDraft): boolean {
  if (next.mode === "off") return false;
  if (saved.mode === "off") return true;
  if (next.mode === "all") return saved.mode !== "all";
  if (saved.mode === "all") return false;
  return next.missionIds.some((m) => !saved.missionIds.includes(m));
}

export function useAutoSendViewModel(vm: DataExchangeViewModel, cvm: ConnectionViewModel) {
  const { token, handleError } = vm;
  const queryClient = useQueryClient();
  const { setToast } = useToast();
  const visible = usePageVisible();

  // ── Status ──

  const statusQuery = useQuery({
    queryKey: AUTO_SEND_KEY,
    queryFn: () => autoSendApi.status(token),
    enabled: !!cvm.connection,
    refetchInterval: (q) => {
      if (!visible) return false;
      const s = q.state.data as AutoSendStatus | undefined;
      return s && s.mode !== "off" ? POLL_ON_MS : POLL_OFF_MS;
    },
    retry: (count, err) => !(err instanceof ConnectionError && err.status < 500) && count < 2,
  });
  const status = statusQuery.data ?? null;

  // ── Clock ──
  // Timers count from the server's times: `serverTime` gives the browser clock's offset. `now`
  // ticks each second while sending is on (or the Q112 run shows) and the page is in front, and
  // stops while it is hidden; otherwise each 15 s so "last seen" stays true between polls.
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (status?.serverTime) setOffset(clockOffsetMs(status.serverTime, statusQuery.dataUpdatedAt || Date.now()));
  }, [status, statusQuery.dataUpdatedAt]);
  const ticking = !!status && (status.mode !== "off" || !!status.startRun);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const read = () => setNow(new Date(Date.now() + offset));
    read();
    if (!visible) return;
    const t = setInterval(read, ticking ? TICK_MS : POLL_ON_MS);
    return () => clearInterval(t);
  }, [visible, ticking, offset, status]);

  useEffect(() => {
    if (statusQuery.error instanceof ConnectionError && statusQuery.error.status === 401) handleError(statusQuery.error, "");
  }, [statusQuery.error, handleError]);

  const putStatus = useCallback(
    (s: AutoSendStatus) => {
      queryClient.setQueryData(AUTO_SEND_KEY, s);
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
    [queryClient],
  );
  const reload = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: AUTO_SEND_KEY });
  }, [queryClient]);

  // When a countdown runs out (the next send, the next try), look again a few seconds later
  // instead of waiting for the next poll.
  const edge = status?.state === "backing_off" ? status.retryAt : status?.state === "on" ? status.nextDueAt : null;
  useEffect(() => {
    if (!visible || !edge) return;
    const wait = Date.parse(edge) - (Date.now() + offset) + EDGE_SETTLE_MS;
    if (Number.isNaN(wait) || wait < EDGE_SETTLE_MS || wait > POLL_ON_MS) return;
    const t = setTimeout(reload, wait);
    return () => clearTimeout(t);
  }, [edge, visible, offset, reload]);

  // When a send ends (manual or the Q112 run) the counts may change.
  const sendJobsKey = vm.jobs
    .filter((j) => j.kind === "send")
    .map((j) => `${j.id}:${j.status}`)
    .join(",");
  useEffect(() => {
    if (sendJobsKey) reload();
  }, [sendJobsKey, reload]);

  // ── Scope draft and confirm ──

  const saved: ScopeDraft = useMemo(
    () => ({ mode: status?.mode ?? "off", missionIds: status?.missionIds ?? [] }),
    [status?.mode, status?.missionIds],
  );
  const [draft, setDraftState] = useState<ScopeDraft | null>(null);
  const shown = draft ?? saved;
  const dirty = !!draft && !sameDraft(draft, saved);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; details: string[] } | null>(null);

  const setMode = (mode: AutoSendMode) => {
    setSaveError(null);
    setDraftState({ mode, missionIds: mode === "missions" ? shown.missionIds : [] });
  };
  const toggleMission = (id: string, on: boolean) => {
    setSaveError(null);
    const list = shown.missionIds.filter((m) => m !== id);
    setDraftState({ mode: "missions", missionIds: on ? [...list, id] : list });
  };
  const cancelDraft = () => {
    setDraftState(null);
    setSaveError(null);
  };

  const [promptOpen, setPromptOpen] = useState(false);

  const save = useMutation({
    mutationFn: (body: { draft: ScopeDraft; confirmServer?: string }) =>
      autoSendApi.update({ ...body.draft, confirmServer: body.confirmServer }, token),
    onMutate: () => setSaveError(null),
    onSuccess: (s, body) => {
      putStatus(s);
      setDraftState(null);
      setConfirmOpen(false);
      if (s.startPrompt) setPromptOpen(true);
      setToast({
        title: body.draft.mode === "off" ? "Automatic sending is off" : s.mode !== "off" && saved.mode === "off" ? "Automatic sending is on" : "Saved",
        variant: "success",
      });
    },
    onError: (err) => {
      setConfirmOpen(false);
      if (err instanceof ConnectionError && err.status === 401) return handleError(err, "");
      setSaveError({
        message: err instanceof Error ? err.message : "Couldn't save.",
        details: err instanceof ConnectionError ? err.details : [],
      });
      reload();
    },
  });

  /** Save the draft: through the confirm step when it turns on or takes in more patients. */
  const requestSave = () => {
    if (!draft || !dirty) return;
    if (draft.mode === "missions" && draft.missionIds.length === 0) {
      setSaveError({ message: "Choose at least one mission.", details: [] });
      return;
    }
    if (draftWidens(saved, draft)) setConfirmOpen(true);
    else save.mutate({ draft });
  };
  const confirmSave = () => {
    if (draft && status?.serverName) save.mutate({ draft, confirmServer: status.serverName });
  };

  // ── Q112 ──

  const choose = useMutation({
    mutationFn: (choice: StartChoice) => autoSendApi.start(choice, token),
    onSuccess: (r) => {
      putStatus(r.status);
      setPromptOpen(false);
      if (r.jobId) {
        void vm.reloadJobs();
        vm.setOpenSendId(r.jobId);
        setToast({ title: "Sending the existing patients", description: "Follow it under Send to OpenEMR.", variant: "success" });
        setTimeout(() => document.getElementById("dx-send")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
      }
    },
    onError: (err) => {
      handleError(err, "Couldn't save the answer");
      reload();
    },
  });

  // ── Pause, resume, retry ──

  const pause = useMutation({
    mutationFn: () => autoSendApi.pause(token),
    onSuccess: putStatus,
    onError: (err) => handleError(err, "Couldn't pause"),
  });
  const resume = useMutation({
    mutationFn: () => autoSendApi.resume(token),
    onSuccess: (s) => {
      putStatus(s);
      if (s.startPrompt) setPromptOpen(true);
    },
    onError: (err) => handleError(err, "Couldn't resume"),
  });
  const retry = useMutation({
    mutationFn: (patientId: string | null) => autoSendApi.retry(patientId, token),
    onSuccess: (s) => {
      putStatus(s);
      setToast({ title: "Queued again", description: "Sent on the next round.", variant: "success" });
    },
    onError: (err) => handleError(err, "Couldn't retry"),
  });

  // ── Lists ──

  const [openList, setOpenList] = useState<OutboxState | null>(null);
  const listQuery = useInfiniteQuery({
    queryKey: [...LIST_KEY, openList],
    enabled: !!openList,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => autoSendApi.list(openList!, pageParam, token),
    getNextPageParam: (last) => last.nextCursor,
  });
  const listRows: QueueRow[] = useMemo(() => (listQuery.data?.pages ?? []).flatMap((p) => p.rows), [listQuery.data]);
  const toggleList = (state: OutboxState) => setOpenList((cur) => (cur === state ? null : state));
  // An open list follows the status poll (a new change restarts a patient's quiet time).
  const listOpenRef = useRef(false);
  listOpenRef.current = !!openList;
  useEffect(() => {
    if (listOpenRef.current && statusQuery.dataUpdatedAt) void queryClient.invalidateQueries({ queryKey: LIST_KEY });
  }, [statusQuery.dataUpdatedAt, queryClient]);
  // Show Needs attention by itself the first time there is something in it.
  const shownAttention = useRef(false);
  useEffect(() => {
    if (!shownAttention.current && status && status.counts.needs_attention > 0 && openList === null) {
      shownAttention.current = true;
      setOpenList("needs_attention");
    }
  }, [status, openList]);

  /** Open the usual send for one patient, where overwrite can be chosen (Q114). */
  const sendByHand = (row: QueueRow) => {
    cvm.newSend();
    cvm.setMode("patients");
    for (const p of cvm.picked) if (p.id !== row.patientId) cvm.removePatient(p.id);
    cvm.addPatient({ id: row.patientId, name: row.name });
    cvm.checkReadiness.mutate({ patientIds: [row.patientId] });
    setTimeout(() => document.getElementById("dx-send")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // ── The Q112 run ──
  // The page steps the run and holds a fresher copy of its job than the status poll: use it.
  const startJobId = status?.startRun?.jobId ?? null;
  const liveStartJob = startJobId ? (vm.jobs.find((j) => j.id === startJobId) ?? null) : null;
  const liveStart = useMemo(() => {
    if (!liveStartJob) return null;
    const p = sendProgress(liveStartJob);
    return {
      id: liveStartJob.id,
      status: liveStartJob.status,
      done: p.done,
      total: p.total,
      finishedAt: liveStartJob.finishedAt,
      error: liveStartJob.error,
    };
  }, [liveStartJob]);
  const startRun = startRunView(status?.startRun, liveStart, now);
  const startRunStatus = liveStartJob ? vm.statusFor(liveStartJob) : null;
  const openStartRun = () => {
    if (!startJobId) return;
    vm.setOpenSendId(startJobId);
    setTimeout(() => document.getElementById("dx-send")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // ── Page fallback (AD3, Q115) ──

  const fallbackActive = !!status && visible && !vm.sessionExpired && status.mode !== "off" && status.tickerSilent;
  const [pageTicking, setPageTicking] = useState(false);
  useEffect(() => {
    if (!fallbackActive) {
      setPageTicking(false);
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = async () => {
      if (stopped) return;
      setPageTicking(true);
      let wait = clampNextInMs(null);
      try {
        const answer = await autoSendApi.tick(token);
        wait = clampNextInMs(answer.nextInMs);
        if (answer.sentThisTick > 0) void queryClient.invalidateQueries({ queryKey: LIST_KEY });
      } catch (err) {
        if (err instanceof ConnectionError && err.status === 401) {
          handleError(err, "");
          return;
        }
        // Try again on the usual beat.
      }
      // The status tells whether the telegram-bots container is back (then this effect stops).
      reload();
      if (!stopped) timer = setTimeout(run, wait);
    };
    void run();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [fallbackActive, token, handleError, reload, queryClient]);

  return {
    loading: statusQuery.isLoading,
    loadError: statusQuery.error as Error | null,
    status,
    now,
    visible,
    missions: vm.missions,
    // progress
    startRun,
    startRunStatus,
    openStartRun,
    // scope
    shown,
    dirty,
    setMode,
    toggleMission,
    cancelDraft,
    requestSave,
    confirmOpen,
    setConfirmOpen,
    confirmSave,
    saving: save.isPending,
    saveError,
    // Q112
    promptOpen,
    setPromptOpen,
    choose,
    // actions
    pause,
    resume,
    retry,
    // lists
    openList,
    toggleList,
    listRows,
    listLoading: listQuery.isLoading,
    listError: listQuery.error as Error | null,
    hasMore: !!listQuery.hasNextPage,
    loadMore: () => void listQuery.fetchNextPage(),
    loadingMore: listQuery.isFetchingNextPage,
    sendByHand,
    // fallback
    pageTicking,
  };
}

export type AutoSendViewModel = ReturnType<typeof useAutoSendViewModel>;
