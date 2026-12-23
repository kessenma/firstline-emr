// Docs: https://docs.firstline.care/openemr/import/
// apps/web/components/adminDashboard/sections/data-exchange/DataExchangeViewModel.ts
// State for the Data exchange section: runs, missions, people from other systems, and the loop
// that keeps calling /step while this page is open (D7). Closing the page pauses a run; opening
// it again continues from the saved cursor.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/hooks/useToast";
import { dataExchangeApi, DataExchangeError, type JobView } from "./dataExchangeApi";
import type { AutoSendStatus } from "@/lib/fhir/autosend/api";
import { backgroundStartRun } from "./autoSendTiming";
import { describeJob, isSteppable, pickCurrentImport, type StepState } from "./jobDisplay";
import { AUTO_SEND_KEY } from "./useAutoSendViewModel";
import { usePageVisible } from "./usePageVisible";

const JOBS_KEY = ["admin", "data-exchange", "jobs"] as const;
const PEOPLE_KEY = ["admin", "data-exchange", "practitioners"] as const;
/** The OpenEMR connection (useConnectionViewModel); refreshed when a pull or send ends. */
export const CONNECTION_KEY = ["admin", "data-exchange", "connection"] as const;
const STEP_GAP_MS = 250;

export interface MissionOption {
  id: string;
  name: string;
  status?: string | null;
}

export type DuplicateDecision = "merge" | "new";

export function useDataExchangeViewModel() {
  const { data: session } = useSession();
  const token = session?.user?.token as string | undefined;
  const { setToast } = useToast();
  const queryClient = useQueryClient();
  const visible = usePageVisible();
  const [sessionExpired, setSessionExpired] = useState(false);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof DataExchangeError && err.status === 401) {
        setSessionExpired(true);
        return;
      }
      setToast({
        title: fallback,
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    },
    [setToast],
  );

  // ── Runs ──

  const jobsQuery = useQuery({
    queryKey: JOBS_KEY,
    queryFn: () => dataExchangeApi.listJobs(token),
    // Poll only while a run is moving and this page isn't the one moving it.
    refetchInterval: (query) => {
      const jobs = (query.state.data as JobView[] | undefined) ?? [];
      return jobs.some((j) => isSteppable(j) && !j.needsStep) ? 3000 : false;
    },
    retry: (count, err) => !(err instanceof DataExchangeError && err.status < 500) && count < 2,
  });
  const jobs = useMemo(() => jobsQuery.data ?? [], [jobsQuery.data]);

  useEffect(() => {
    if (jobsQuery.error instanceof DataExchangeError && jobsQuery.error.status === 401) {
      setSessionExpired(true);
    }
  }, [jobsQuery.error]);

  /** Put a fresh copy of a job into the list (new ones go first). */
  const putJob = useCallback(
    (job: JobView) => {
      queryClient.setQueryData<JobView[]>(JOBS_KEY, (old) => {
        const list = old ?? [];
        const i = list.findIndex((j) => j.id === job.id);
        if (i === -1) return [job, ...list];
        const next = list.slice();
        next[i] = job;
        return next;
      });
      const ended = job.status === "done" || job.status === "undone" || job.status === "failed";
      if ((job.kind === "import_file" || job.kind === "pull") && (job.status === "done" || job.status === "undone")) {
        void queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      }
      if ((job.kind === "pull" || job.kind === "send") && ended) {
        void queryClient.invalidateQueries({ queryKey: CONNECTION_KEY });
      }
    },
    [queryClient],
  );

  // ── Stepping loop ──

  const [stopped, setStopped] = useState<Record<string, string>>({});
  const [inFlight, setInFlight] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const nextToStep = visible ? jobs.find((j) => j.needsStep && isSteppable(j) && !stopped[j.id]) : undefined;

  useEffect(() => {
    if (!nextToStep || busyRef.current || sessionExpired) return;
    busyRef.current = true;
    const id = nextToStep.id;
    setInFlight(id);
    dataExchangeApi
      .step(id, token)
      .then((job) => {
        if (mountedRef.current) putJob(job);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        if (err instanceof DataExchangeError && err.status === 401) {
          setSessionExpired(true);
          return;
        }
        if (err instanceof DataExchangeError && (err.status === 404 || err.status === 409)) {
          // The run moved on (or is gone): reload the list instead of stepping blindly.
          void queryClient.invalidateQueries({ queryKey: JOBS_KEY });
          return;
        }
        setStopped((s) => ({ ...s, [id]: err instanceof Error ? err.message : "The last step failed." }));
      })
      .finally(() => {
        // A short breath between steps keeps a job that returns quickly from flooding the server.
        setTimeout(() => {
          busyRef.current = false;
          if (!mountedRef.current) return;
          setInFlight(null);
          setTick((t) => t + 1);
        }, STEP_GAP_MS);
      });
    // `tick` re-runs this after each step, even when the job object looks the same.
  }, [nextToStep, token, putJob, queryClient, sessionExpired, tick]);

  const resume = useCallback((id: string) => {
    setStopped((s) => {
      const next = { ...s };
      delete next[id];
      return next;
    });
  }, []);

  const stepStateFor = useCallback(
    (job: JobView): StepState => ({ live: visible && !sessionExpired, stoppedError: stopped[job.id] ?? null }),
    [visible, sessionExpired, stopped],
  );
  // The automatic sending card's status (it fetches and polls it; this only reads its copy): the
  // "send existing patients" run says it goes on in the background while the notifications
  // server runs (P6P-PANEL).
  const autoSend = useQuery<AutoSendStatus>({ queryKey: AUTO_SEND_KEY, queryFn: skipToken }).data ?? null;
  const statusFor = useCallback(
    (job: JobView) => describeJob(job, stepStateFor(job), backgroundStartRun(job, autoSend)),
    [stepStateFor, autoSend],
  );

  // ── Export all ──

  const latestExport = jobs.find((j) => j.kind === "export_all") ?? null;

  const startExport = useMutation({
    mutationFn: () => dataExchangeApi.startExportAll(token),
    onSuccess: (job) => putJob(job),
    onError: (err) => handleError(err, "Couldn't start the export"),
  });

  // ── Import ──

  const [openImportId, setOpenImportId] = useState<string | null>(null);
  const [showNewImport, setShowNewImport] = useState(false);
  // The send run the Send panel shows when picked from past runs.
  const [openSendId, setOpenSendId] = useState<string | null>(null);
  // The run the Import panel shows: the one picked from past runs (or started, confirmed or
  // cancelled here), else the newest import or pull that still needs something (unless the admin asked
  // for a new one).
  const currentImport = useMemo(
    () => pickCurrentImport(jobs, openImportId, showNewImport),
    [jobs, openImportId, showNewImport],
  );
  // Keep showing a run the panel picked by itself (e.g. after a reload during the preview), so
  // its report stays on screen once it finishes instead of falling back to the upload form.
  useEffect(() => {
    if (!openImportId && !showNewImport && currentImport) setOpenImportId(currentImport.id);
  }, [openImportId, showNewImport, currentImport]);

  const [missionId, setMissionId] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, DuplicateDecision>>({});

  const startImport = useMutation({
    mutationFn: (file: File) => dataExchangeApi.startImport(file, missionId, token),
    onSuccess: (job) => {
      putJob(job);
      setDecisions({});
      setShowNewImport(false);
      setOpenImportId(job.id);
    },
    onError: (err) => handleError(err, "Couldn't upload the file"),
  });

  /** Pin a run to the Import panel so its next state (report, cancelled, undone) stays shown. */
  const pinImport = useCallback((job: JobView) => {
    // A pull from OpenEMR goes through the same preview, confirm, report and undo as a file.
    if (job.kind !== "import_file" && job.kind !== "pull") return;
    setShowNewImport(false);
    setOpenImportId(job.id);
  }, []);

  const confirmImport = useMutation({
    mutationFn: (job: JobView) => {
      const list = job.report?.possibleDuplicates ?? [];
      return dataExchangeApi.confirm(
        job.id,
        {
          decisions: list.map((d) => ({
            incomingKey: d.incomingKey,
            decision: decisions[d.incomingKey] ?? "new",
          })),
        },
        token,
      );
    },
    onSuccess: (job) => {
      putJob(job);
      pinImport(job);
    },
    onError: (err) => handleError(err, "Couldn't start the import"),
  });

  const cancelJob = useMutation({
    mutationFn: (id: string) => dataExchangeApi.cancel(id, token),
    onSuccess: (job) => {
      putJob(job);
      pinImport(job);
    },
    onError: (err) => handleError(err, "Couldn't cancel"),
  });

  const undoImport = useMutation({
    mutationFn: (id: string) => dataExchangeApi.undo(id, token),
    onSuccess: (job) => {
      putJob(job);
      pinImport(job);
      setToast({ title: "Import undone", variant: "success" });
    },
    onError: (err) => handleError(err, "Couldn't undo the import"),
  });

  /** "Leave for another admin" (Kyle, 2026-12-15): one notice to the other admins; it keeps waiting. */
  const handOver = useMutation({
    mutationFn: (id: string) => dataExchangeApi.handOver(id, token),
    onSuccess: ({ job, notified }) => {
      putJob(job);
      pinImport(job);
      setToast({
        title: notified ? "Left for another admin" : "Already left for another admin",
        description: notified ? "The other admins got a notice. Any admin can still decide here." : undefined,
        variant: "success",
      });
    },
    onError: (err) => handleError(err, "Couldn't leave it for another admin"),
  });

  const openRun = useCallback(
    (job: JobView) => {
      if (job.kind === "send") setOpenSendId(job.id);
      else pinImport(job);
    },
    [pinImport],
  );

  const newImport = useCallback(() => {
    setOpenImportId(null);
    setShowNewImport(true);
    setDecisions({});
  }, []);

  // ── Missions (for where imported patients land) ──

  const missionsQuery = useQuery({
    queryKey: ["missions"],
    queryFn: async () => {
      const res = await fetch("/api/admin/GET/missions", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Failed to fetch missions");
      const body = await res.json();
      return (body.missions ?? []) as MissionOption[];
    },
  });

  // ── People from other systems ──

  const peopleQuery = useQuery({
    queryKey: PEOPLE_KEY,
    queryFn: () => dataExchangeApi.listPractitioners(token),
    retry: (count, err) => !(err instanceof DataExchangeError && err.status < 500) && count < 2,
  });

  return {
    // shared with the OpenEMR panels (useConnectionViewModel)
    token,
    putJob,
    handleError,
    openSendId,
    setOpenSendId,
    // runs
    jobs,
    jobsLoading: jobsQuery.isLoading,
    jobsError: jobsQuery.error as Error | null,
    reloadJobs: () => queryClient.invalidateQueries({ queryKey: JOBS_KEY }),
    statusFor,
    inFlight,
    resume,
    pageVisible: visible,
    // export
    latestExport,
    startExport,
    // import
    currentImport,
    openRun,
    newImport,
    missionId,
    setMissionId,
    missions: missionsQuery.data ?? [],
    missionsLoading: missionsQuery.isLoading,
    decisions,
    setDecision: (key: string, d: DuplicateDecision) => setDecisions((prev) => ({ ...prev, [key]: d })),
    startImport,
    confirmImport,
    cancelJob,
    undoImport,
    handOver,
    // people
    people: peopleQuery.data ?? [],
    peopleLoading: peopleQuery.isLoading,
    peopleError: peopleQuery.error as Error | null,
    // session
    sessionExpired,
    clearSessionExpired: () => setSessionExpired(false),
  };
}

export type DataExchangeViewModel = ReturnType<typeof useDataExchangeViewModel>;
