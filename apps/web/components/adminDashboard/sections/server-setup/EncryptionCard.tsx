"use client";
// apps/web/components/adminDashboard/sections/server-setup/EncryptionCard.tsx
// Server Setup: stored-file encryption. The key fingerprints (never a key), the background
// job that encrypts files stored before encryption and moves files to a new key after a
// rotation, its progress, and the files it had to leave as they are
// (lib/storage/encryption/status.ts).
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { CheckCircle2, ExternalLink, Loader2, Pause, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EncryptionStatus, PassSummary } from "@/lib/storage/encryption/status";

const DOCS = "https://docs.firstline.care";
const SHOWN_PROBLEMS = 10;

const BADGE: Record<EncryptionStatus["job"]["state"], { text: string; className: string }> = {
  done: { text: "Done", className: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300" },
  running: { text: "Running", className: "bg-muted text-foreground" },
  "not-started": { text: "Not started yet", className: "bg-muted text-muted-foreground" },
  waiting: { text: "Waiting", className: "bg-muted text-muted-foreground" },
  paused: { text: "Paused", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  interrupted: { text: "Stopped midway", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  attention: { text: "Needs a look", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
};

function size(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function when(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleString() : "";
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function useEncryptionStatus() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["storageEncryption"],
    queryFn: async () => (await axios.get<EncryptionStatus>("/api/admin/GET/storage-encryption", { headers })).data,
    enabled: !!token,
    refetchInterval: (q) => (q.state.data?.job.state === "running" ? 10_000 : false),
  });
  const act = async (action: "pause" | "resume" | "run") => {
    setBusy(true);
    setError(null);
    try {
      const res = await axios.post<EncryptionStatus>("/api/admin/POST/storage-encryption", { action }, { headers });
      queryClient.setQueryData(["storageEncryption"], res.data);
    } catch (e) {
      const message = axios.isAxiosError(e) ? (e.response?.data as { error?: string } | undefined)?.error : null;
      setError(message ?? "Could not save that.");
    } finally {
      setBusy(false);
    }
  };
  return { data: query.data, isLoading: query.isLoading, act, busy, error };
}

function Counts({ pass }: { pass: PassSummary }) {
  const c = pass.counts;
  const rows: [string, number][] = [
    ["Files checked", c.checked],
    ["Already encrypted with the current key", c.current],
    ["Encrypted now", c.encrypted],
    ["Moved from the previous key", c.rewrapped],
    ["Deleted or replaced while checked", c.skipped],
    ["Not moved this time (tried again later)", c.failed],
    ["Damaged", c.damaged],
    ["On a key this server doesn't have", c.unknownKey],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {rows
        .filter(([label, n]) => n > 0 || label === "Files checked")
        .map(([label, n]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono text-foreground">{n}</dd>
          </div>
        ))}
    </dl>
  );
}

function Problems({ pass }: { pass: PassSummary }) {
  if (pass.problems.length === 0) return null;
  const left = pass.counts.failed + pass.counts.damaged + pass.counts.unknownKey - Math.min(pass.problems.length, SHOWN_PROBLEMS);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-foreground">Files left as they are</p>
      <ul className="flex flex-col gap-1 text-xs">
        {pass.problems.slice(0, SHOWN_PROBLEMS).map((p) => (
          <li key={`${p.key}-${p.at}`} className="flex flex-col">
            <code className="break-all text-foreground">{p.key}</code>
            <span className="text-muted-foreground">{p.detail}</span>
          </li>
        ))}
      </ul>
      {left > 0 && <p className="text-xs text-muted-foreground">{`And ${left} more: the server log names each one ([storage-job]).`}</p>}
      <p className="text-xs text-muted-foreground">
        The job changes nothing in these files. Damaged files and files on another key can&apos;t be fixed by the job
        (restore them from a backup); the others are tried again within the hour.
      </p>
    </div>
  );
}

export default function EncryptionCard() {
  const vm = useEncryptionStatus();
  if (vm.isLoading || !vm.data) {
    return (
      <section className="flex items-center gap-2 rounded-lg border border-border p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking stored file encryption…
      </section>
    );
  }
  const { current, previous, job } = vm.data;
  const badge = BADGE[job.state];
  const pass = job.pass;
  const last = job.lastComplete;
  const progress = pass && pass.totals.files > 0 ? Math.min(100, Math.round((pass.counts.checked / pass.totals.files) * 100)) : null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4" aria-labelledby="encryption-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 id="encryption-title" className="font-semibold text-foreground">
            Stored file encryption
          </h3>
          <p className="text-sm text-muted-foreground">
            {current.state === "set"
              ? `Current key fingerprint ${current.fingerprint}${current.source === "file" ? " (from FIRSTLINE_STORAGE_KEY_FILE)" : ""}.`
              : "No usable storage key: see the File encryption key check above."}
          </p>
          {previous.state === "set" && (
            <p className="text-sm text-muted-foreground">
              {`Previous key fingerprint ${previous.fingerprint} (FIRSTLINE_STORAGE_KEY_PREVIOUS): files on it still open while the job moves them to the current key.`}
            </p>
          )}
        </div>
        <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs ${badge.className}`}>
          {job.state === "done" && <CheckCircle2 className="h-3.5 w-3.5" />}
          {badge.text}
        </span>
      </div>

      <p className="text-sm text-muted-foreground">
        A background job encrypts files stored before encryption arrived and, after a key rotation, moves every file to the
        new key. It works one file at a time and checks each copy before it replaces anything, so no file is lost if the
        server restarts midway; it carries on where it stopped.
      </p>

      {job.state === "waiting" && <p className="text-sm text-foreground">{`Not running: ${job.waiting}.`}</p>}
      {job.state === "not-started" && (
        <p className="text-sm text-foreground">It starts about a minute after the server starts, then checks every stored file once.</p>
      )}
      {job.state === "paused" && (
        <p className="text-sm text-foreground">Paused by an admin. Files not yet encrypted stay as they are and still open.</p>
      )}
      {job.state === "interrupted" && pass && (
        <p className="text-sm text-foreground">
          {`Stopped midway after ${plural(pass.counts.checked, "file")} (the server restarted or storage didn't answer). It carries on by itself within a few minutes.`}
        </p>
      )}
      {pass && (job.state === "running" || job.state === "paused" || job.state === "interrupted") && (
        <div className="flex flex-col gap-2">
          {progress !== null && (
            <div className="h-2 w-full overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-foreground/70" style={{ width: `${progress}%` }} />
            </div>
          )}
          <p className="text-sm text-foreground">
            {`${pass.kind === "recent" ? "Checking files stored since the last check" : pass.kind === "check" ? "Opening every stored file whole" : "Checking every stored file"}: ${pass.counts.checked} of ${plural(pass.totals.files, "file")} (${size(pass.totals.bytes)} in all), started ${when(pass.startedAt)}.`}
          </p>
          <Counts pass={pass} />
          <Problems pass={pass} />
        </div>
      )}

      {last && !pass && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            {job.state === "done"
              ? `Every stored file is encrypted with the current key. Last check finished ${when(last.finishedAt)} (${plural(last.counts.checked, "file")}).`
              : `Last check finished ${when(last.finishedAt)}: ${plural(last.counts.checked, "file")} checked, some left as they are (below).`}
          </p>
          {job.previousKeyCanGo && (
            <p className="text-sm text-foreground">
              No file is left on the previous key. You can remove FIRSTLINE_STORAGE_KEY_PREVIOUS and redeploy once the
              Telegram bots container has the new key too. Keep the old key&apos;s offline copy for as long as you keep copies of
              the storage made before the rotation.
            </p>
          )}
          <Counts pass={last} />
          <Problems pass={last} />
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {job.mbPerSecond > 0
          ? `Reads at most ${job.mbPerSecond} MB a second from storage (FIRSTLINE_STORAGE_JOB_MB_PER_SECOND), and checks new files every six hours.`
          : "Reads from storage without a limit (FIRSTLINE_STORAGE_JOB_MB_PER_SECOND is 0), and checks new files every six hours."}
        {" Check every file again opens every stored file whole, to find files damaged in storage."}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {job.paused ? (
          <Button type="button" intent="outline" size="sm" onClick={() => vm.act("resume")} disabled={vm.busy || current.state !== "set"}>
            <Play className="mr-1 h-3.5 w-3.5" /> Carry on
          </Button>
        ) : (
          <Button type="button" intent="outline" size="sm" onClick={() => vm.act("pause")} disabled={vm.busy || current.state !== "set"}>
            <Pause className="mr-1 h-3.5 w-3.5" /> Pause
          </Button>
        )}
        <Button type="button" intent="outline" size="sm" onClick={() => vm.act("run")} disabled={vm.busy || current.state !== "set"}>
          <RefreshCw className="mr-1 h-3.5 w-3.5" /> Check every file again
        </Button>
        <a
          href={`${DOCS}/self-hosting/running-your-server/#rotating-the-file-encryption-key`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          Rotating the key <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      {vm.error && <p className="text-sm text-red-700 dark:text-red-400">{vm.error}</p>}
    </section>
  );
}
