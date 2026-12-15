// apps/web/components/adminDashboard/sections/data-exchange/parts.tsx
// Small pieces the Data exchange panels share: status badge, panel frame, report table.
"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils/classNames";
import type { JobReport } from "@/lib/fhir/jobs/types";
import { notTakenRows, reportRows, type JobStatusView, type JobTone } from "./jobDisplay";

const TONE_CLASSES: Record<JobTone, string> = {
  working: "border-blue-500/40 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200",
  attention: "border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  good: "border-green-500/40 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200",
  bad: "border-destructive/50 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({ status, spinning }: { status: JobStatusView; spinning?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[status.tone],
      )}
    >
      {spinning && status.tone === "working" && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
      {status.label}
    </span>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold">{title}</h3>
          {description && <div className="text-sm text-muted-foreground">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A finish time after a start: the time alone on the same day, else the full date and time. */
export function formatFinish(startIso: string | null | undefined, finishIso: string | null | undefined): string {
  if (!finishIso) return "";
  const end = new Date(finishIso);
  if (Number.isNaN(end.getTime())) return "";
  const start = startIso ? new Date(startIso) : null;
  if (start && !Number.isNaN(start.getTime()) && start.toDateString() === end.toDateString()) {
    return end.toLocaleTimeString(undefined, { timeStyle: "short" });
  }
  return formatWhen(finishIso);
}

const numCell = "px-3 py-2 text-right tabular-nums";

/**
 * Per record type: what the import will do (preview) or did (result). Reasons for skipped and
 * failed rows follow the table, so the admin can act on them.
 */
export function ReportTable({ report, mode }: { report: JobReport | null; mode: "preview" | "result" }) {
  const rows = reportRows(report);
  const notTaken = notTakenRows(report);
  const reasons = rows.flatMap((r) => [
    ...r.skippedReasons.map((x) => ({ ...x, label: r.label, kind: "Skipped" as const })),
    ...r.failedReasons.map((x) => ({ ...x, label: r.label, kind: "Failed" as const })),
  ]);
  const notes = report?.notes ?? [];

  if (rows.length === 0 && notTaken.length === 0) {
    // A pull that found nothing new says so in its first note.
    return <p className="text-sm text-muted-foreground">{notes[0] ?? "The file had no records Firstline reads."}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Record type</th>
                <th className={cn(numCell, "font-medium")}>{mode === "preview" ? "New" : "Added"}</th>
                <th className={cn(numCell, "font-medium")}>Already here</th>
                <th className={cn(numCell, "font-medium")}>Possible duplicate</th>
                <th className={cn(numCell, "font-medium")}>Changed here, kept</th>
                <th className={cn(numCell, "font-medium")}>Skipped</th>
                <th className={cn(numCell, "font-medium")}>Failed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.resourceType} className="border-t border-border">
                  <td className="px-3 py-2">
                    <div className="flex flex-col">
                      <span className="font-medium">{r.label}</span>
                      {r.label !== r.resourceType && (
                        <span className="text-xs text-muted-foreground">{r.resourceType}</span>
                      )}
                    </div>
                  </td>
                  <td className={numCell}>{r.new}</td>
                  <td className={numCell}>{r.matched}</td>
                  <td className={cn(numCell, r.possibleDuplicate > 0 && "font-semibold text-amber-700 dark:text-amber-300")}>
                    {r.possibleDuplicate}
                  </td>
                  <td className={numCell}>{r.changedHereKept}</td>
                  <td className={numCell}>{r.skipped}</td>
                  <td className={cn(numCell, r.failed > 0 && "font-semibold text-destructive")}>{r.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reasons.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">Why some records were skipped or failed</h4>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {reasons.map((r, i) => (
              <li key={`${r.kind}-${r.label}-${r.code}-${i}`}>
                {`${r.kind} · ${r.label}: ${r.message} (${r.count})`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {notTaken.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">In the file but not taken</h4>
          <p className="text-sm text-muted-foreground">
            Firstline has no place for these yet. A later import can pick them up.
          </p>
          <p className="text-sm">{notTaken.map((n) => `${n.label} ${n.count}`).join(" · ")}</p>
        </div>
      )}

      {notes.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
