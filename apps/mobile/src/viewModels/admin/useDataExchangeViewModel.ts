// apps/mobile/src/viewModels/admin/useDataExchangeViewModel.ts
//
// State for the phone's Data Exchange section (admin parity M6f), after the web's
// DataExchangeViewModel: the runs, the loop that keeps calling /step, export and its files,
// the import (choose, upload with progress, preview, decide possible duplicates, confirm,
// report, undo), the OpenEMR connection and its pull, and the people from other systems.
//
// A run moves only while something calls /step (D7). There is no runner on the server, so the
// phone moves it while this section is open and the app is in front (`live`), says so at the
// top, and leaves it Paused otherwise; opening the section again goes on from the saved place.
// A run held by another window (the web page) is only watched: the list is read every 3 s.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useInFront } from '../../hooks/useInFront';
import { DemoBlockedError, DEMO_BLOCKED_MESSAGE } from '../../utils/demoBlocked';
import {
  checkImportFile,
  describeJob,
  nextJobToStep,
  pickCurrentImport,
  shouldPoll,
  type ConnectionResponse,
  type JobStatusView,
  type JobView,
  type PractitionerView,
} from '../../utils/admin/dataExchange';
import * as api from '../../utils/admin/dataExchangeApi';
import type { MissionOption, PickedImportFile, UploadHandle } from '../../utils/admin/dataExchangeApi';
import { downloadExportFile } from '../../utils/admin/dataExchangeDownload';
import { pickImportFile } from '../../utils/admin/pickImportFile';

/** A short breath between steps, as on the web, so a run that answers quickly doesn't flood the server. */
export const STEP_GAP_MS = 250;
export const POLL_MS = 3000;

export type DuplicateDecision = 'merge' | 'new';

export interface UploadState {
  file: PickedImportFile;
  sent: number;
  total: number;
}

export function useDataExchangeViewModel({ demo = false }: { demo?: boolean } = {}) {
  const inFront = useInFront();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const fail = useCallback((title: string, message: string) => {
    if (mounted.current) Alert.alert(title, message);
  }, []);

  // ── Runs ──

  const [jobs, setJobs] = useState<JobView[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);

  const reloadJobs = useCallback(async () => {
    const result = await api.listJobs();
    if (!mounted.current) return;
    setJobsLoading(false);
    if (result.ok) {
      setJobs(result.data);
      setJobsError(null);
    } else {
      if (result.status === 401) setSessionEnded(true);
      setJobsError(result.message);
    }
  }, []);

  /** Put a fresh copy of a run into the list (new ones go first). */
  const putJob = useCallback((job: JobView) => {
    setJobs(prev => {
      const i = prev.findIndex(j => j.id === job.id);
      if (i === -1) return [job, ...prev];
      const next = prev.slice();
      next[i] = job;
      return next;
    });
  }, []);

  // ── Stepping loop ──

  const [stopped, setStopped] = useState<Record<string, string>>({});
  const [inFlight, setInFlight] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const busy = useRef(false);
  const live = inFront && !sessionEnded;
  const next = nextJobToStep(jobs, stopped, live);

  useEffect(() => {
    if (!next || busy.current) return;
    busy.current = true;
    const id = next.id;
    setInFlight(id);
    void api
      .stepJob(id)
      .then(result => {
        if (!mounted.current) return;
        if (result.ok) {
          putJob(result.data);
        } else if (result.status === 401) {
          setSessionEnded(true);
        } else if (result.status === 404 || result.status === 409) {
          // The run moved on (or is gone): read the list again instead of stepping blindly.
          void reloadJobs();
        } else {
          setStopped(s => ({ ...s, [id]: result.message }));
        }
      })
      .finally(() => {
        setTimeout(() => {
          busy.current = false;
          if (!mounted.current) return;
          setInFlight(null);
          setTick(t => t + 1);
        }, STEP_GAP_MS);
      });
    // `tick` runs this again after each step, even when the run looks the same.
  }, [next, putJob, reloadJobs, tick]);

  const resume = useCallback((id: string) => {
    setStopped(s => {
      const copy = { ...s };
      delete copy[id];
      return copy;
    });
  }, []);

  const statusFor = useCallback(
    (job: JobView): JobStatusView => describeJob(job, { live, stoppedError: stopped[job.id] ?? null }),
    [live, stopped],
  );

  /** True while this phone moves a run forward: the section says to keep it open. */
  const moving = jobs.some(j => j.needsStep && statusFor(j).tone === 'working');

  // Watch runs another window moves.
  const poll = live && shouldPoll(jobs);
  useEffect(() => {
    if (!poll) return;
    const timer = setInterval(() => void reloadJobs(), POLL_MS);
    return () => clearInterval(timer);
  }, [poll, reloadJobs]);

  // ── Export all ──

  const latestExport = jobs.find(j => j.kind === 'export_all') ?? null;
  const [exportStarting, setExportStarting] = useState(false);
  const startExport = useCallback(async () => {
    if (demo) return;
    setExportStarting(true);
    const result = await api.startExportAll();
    if (!mounted.current) return;
    setExportStarting(false);
    if (result.ok) putJob(result.data);
    else fail("Couldn't start the export", result.message);
  }, [demo, fail, putJob]);

  const [downloading, setDownloading] = useState<string | null>(null);
  const download = useCallback(
    async (jobId: string, resourceType: string) => {
      if (demo || downloading) return;
      setDownloading(resourceType);
      const outcome = await downloadExportFile(jobId, resourceType);
      if (!mounted.current) return;
      setDownloading(null);
      if (!outcome.ok) fail("Couldn't download the file", outcome.message);
      else if (outcome.how === 'downloads') Alert.alert('Downloaded', 'The file is in Downloads.');
    },
    [demo, downloading, fail],
  );

  // ── Import ──

  const [openImportId, setOpenImportId] = useState<string | null>(null);
  const [showNewImport, setShowNewImport] = useState(false);
  const currentImport = useMemo(
    () => pickCurrentImport(jobs, openImportId, showNewImport),
    [jobs, openImportId, showNewImport],
  );
  useEffect(() => {
    if (!openImportId && !showNewImport && currentImport) setOpenImportId(currentImport.id);
  }, [openImportId, showNewImport, currentImport]);

  const [picked, setPicked] = useState<PickedImportFile | null>(null);
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  const [missionId, setMissionId] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const uploadHandle = useRef<UploadHandle | null>(null);
  const [decisions, setDecisions] = useState<Record<string, DuplicateDecision>>({});
  const [acting, setActing] = useState<null | 'confirm' | 'cancel' | 'undo' | 'handOver' | 'pull'>(null);

  const chooseFile = useCallback(async () => {
    if (demo) {
      Alert.alert(DEMO_BLOCKED_MESSAGE);
      return;
    }
    try {
      const file = await pickImportFile();
      if (!mounted.current || !file) return;
      setPicked(file);
      setPickProblem(checkImportFile(file));
    } catch {
      fail("Couldn't open the file", 'Try again, or choose another file.');
    }
  }, [demo, fail]);

  const pinImport = useCallback((job: JobView) => {
    if (job.kind !== 'import_file' && job.kind !== 'pull') return;
    setShowNewImport(false);
    setOpenImportId(job.id);
  }, []);

  const startUpload = useCallback(async () => {
    if (!picked || pickProblem || upload || demo) return;
    let handle: UploadHandle;
    try {
      handle = api.uploadImportFile(picked, missionId, (sent, total) => {
        if (mounted.current) setUpload(u => (u ? { ...u, sent, total } : u));
      });
    } catch (err) {
      fail("Couldn't upload the file", err instanceof DemoBlockedError ? DEMO_BLOCKED_MESSAGE : 'Try again.');
      return;
    }
    uploadHandle.current = handle;
    setUpload({ file: picked, sent: 0, total: picked.size ?? 0 });
    const result = await handle.done;
    uploadHandle.current = null;
    if (!mounted.current) return;
    setUpload(null);
    if (result.ok) {
      putJob(result.data);
      setDecisions({});
      setPicked(null);
      pinImport(result.data);
    } else if (result.status !== -1) {
      fail("Couldn't upload the file", result.message);
    }
  }, [demo, fail, missionId, picked, pickProblem, pinImport, putJob, upload]);

  const cancelUpload = useCallback(() => uploadHandle.current?.cancel(), []);
  // Leaving the section stops an upload that is still going.
  useEffect(() => () => uploadHandle.current?.cancel(), []);

  const act = useCallback(
    async (
      kind: 'confirm' | 'cancel' | 'undo',
      run: () => Promise<{ ok: true; data: JobView } | { ok: false; status: number; message: string }>,
      failTitle: string,
    ) => {
      if (demo) return;
      setActing(kind);
      const result = await run();
      if (!mounted.current) return;
      setActing(null);
      if (result.ok) {
        putJob(result.data);
        pinImport(result.data);
        if (kind === 'undo') Alert.alert('Import undone');
      } else {
        fail(failTitle, result.message);
        if (result.status === 409) void reloadJobs();
      }
    },
    [demo, fail, pinImport, putJob, reloadJobs],
  );

  const confirm = useCallback(
    (job: JobView) =>
      act(
        'confirm',
        () =>
          api.confirmImport(
            job.id,
            (job.report?.possibleDuplicates ?? []).map(d => ({
              incomingKey: d.incomingKey,
              decision: decisions[d.incomingKey] ?? 'new',
            })),
          ),
        "Couldn't start the import",
      ),
    [act, decisions],
  );
  const cancel = useCallback((id: string) => act('cancel', () => api.cancelJob(id), "Couldn't cancel"), [act]);
  const undo = useCallback((id: string) => act('undo', () => api.undoImport(id), "Couldn't undo the import"), [act]);

  const handOver = useCallback(
    async (id: string) => {
      if (demo) return;
      setActing('handOver');
      const result = await api.handOver(id);
      if (!mounted.current) return;
      setActing(null);
      if (!result.ok) {
        fail("Couldn't leave it for another admin", result.message);
        return;
      }
      putJob(result.data.job);
      pinImport(result.data.job);
      Alert.alert(
        result.data.notified ? 'Left for another admin' : 'Already left for another admin',
        result.data.notified ? 'The other admins got a notice. Any admin can still decide here.' : undefined,
      );
    },
    [demo, fail, pinImport, putJob],
  );

  const newImport = useCallback(() => {
    setOpenImportId(null);
    setShowNewImport(true);
    setDecisions({});
  }, []);

  const [openSendId, setOpenSendId] = useState<string | null>(null);
  const openRun = useCallback(
    (job: JobView) => {
      if (job.kind === 'send') setOpenSendId(id => (id === job.id ? null : job.id));
      else pinImport(job);
    },
    [pinImport],
  );

  // ── Missions ──

  const [missions, setMissions] = useState<MissionOption[]>([]);
  const [missionsLoading, setMissionsLoading] = useState(true);

  // ── OpenEMR ──

  const [connection, setConnection] = useState<ConnectionResponse | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const reloadConnection = useCallback(async () => {
    const result = await api.getConnection();
    if (!mounted.current) return;
    if (result.ok) {
      setConnection(result.data);
      setConnectionError(null);
    } else {
      setConnectionError(result.message);
    }
  }, []);

  const startPull = useCallback(async () => {
    if (demo) return;
    setActing('pull');
    const result = await api.startPull(missionId);
    if (!mounted.current) return;
    setActing(null);
    if (result.ok) {
      putJob(result.data);
      setDecisions({});
      pinImport(result.data);
    } else {
      fail("Couldn't start the pull", result.message);
    }
  }, [demo, fail, missionId, pinImport, putJob]);

  // ── People ──

  const [people, setPeople] = useState<PractitionerView[]>([]);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const reloadPeople = useCallback(async () => {
    const result = await api.listPractitioners();
    if (!mounted.current) return;
    if (result.ok) {
      setPeople(result.data);
      setPeopleError(null);
    } else {
      setPeopleError(result.message);
    }
  }, []);

  // A finished import or pull changes who is named; a finished pull the connection's facts.
  const finishedKey = jobs
    .filter(j => (j.kind === 'import_file' || j.kind === 'pull') && (j.status === 'done' || j.status === 'undone'))
    .map(j => `${j.id}:${j.status}`)
    .join(',');
  const firstFinished = useRef(true);
  useEffect(() => {
    if (firstFinished.current) {
      firstFinished.current = false;
      return;
    }
    void reloadPeople();
  }, [finishedKey, reloadPeople]);

  // ── First read ──

  const reloadAll = useCallback(async () => {
    setSessionEnded(false);
    await Promise.all([
      reloadJobs(),
      reloadConnection(),
      reloadPeople(),
      api.listMissions().then(result => {
        if (!mounted.current) return;
        setMissionsLoading(false);
        if (result.ok) setMissions(result.data);
      }),
    ]);
  }, [reloadConnection, reloadJobs, reloadPeople]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  return {
    demo,
    live,
    moving,
    // runs
    jobs,
    jobsLoading,
    jobsError,
    reloadAll,
    statusFor,
    inFlight,
    resume,
    openRun,
    openSendId,
    // export
    latestExport,
    exportStarting,
    startExport,
    downloading,
    download,
    // import
    currentImport,
    newImport,
    picked,
    pickProblem,
    chooseFile,
    clearPicked: () => {
      setPicked(null);
      setPickProblem(null);
    },
    missionId,
    setMissionId,
    missions,
    missionsLoading,
    upload,
    startUpload,
    cancelUpload,
    decisions,
    setDecision: (key: string, d: DuplicateDecision) => setDecisions(prev => ({ ...prev, [key]: d })),
    acting,
    confirm,
    cancel,
    undo,
    handOver,
    // OpenEMR
    connection,
    connectionError,
    startPull,
    // people
    people,
    peopleError,
  };
}

export type DataExchangeViewModel = ReturnType<typeof useDataExchangeViewModel>;
