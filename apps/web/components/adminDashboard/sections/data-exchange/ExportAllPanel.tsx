// Docs: https://docs.firstline.care/openemr/export/
// apps/web/components/adminDashboard/sections/data-exchange/ExportAllPanel.tsx
"use client";

import React from "react";
import { Download, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/utils/classNames";
import { UPLOAD_RETENTION_DAYS } from "@/lib/fhir/jobs/api";
import { exportFileHref } from "./dataExchangeApi";
import { compareTypes, countsLine, isSteppable, typeLabel } from "./jobDisplay";
import { formatWhen, Panel, StatusBadge } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";

export function ExportAllPanel({ vm }: { vm: DataExchangeViewModel }) {
  const job = vm.latestExport;
  const running = !!job && isSteppable(job);
  const status = job ? vm.statusFor(job) : null;
  const files = [...(job?.report?.files ?? [])].sort((a, b) => compareTypes(a.resourceType, b.resourceType));
  const progress = job ? countsLine(job.counts) : "";
  const notes = job?.report?.notes ?? [];

  return (
    <Panel
      title="Export all charts"
      description={
        <>
          Every chart as FHIR files, one file per record type (NDJSON). The files hold patient data:
          keep them as safe as paper charts, and delete them when you are done.
        </>
      }
      actions={
        !running && (
          <Button
            type="button"
            onClick={() => vm.startExport.mutate()}
            disabled={vm.startExport.isPending}
          >
            {vm.startExport.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {job ? "Export again" : "Export all"}
          </Button>
        )
      }
    >
      {!job && <p className="text-sm text-muted-foreground">No export yet.</p>}

      {job && status && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge status={status} spinning={vm.inFlight === job.id || running} />
            <span className="text-muted-foreground">
              {job.finishedAt ? `Finished ${formatWhen(job.finishedAt)}` : `Started ${formatWhen(job.createdAt)}`}
              {job.createdByName ? ` by ${job.createdByName}` : ""}
            </span>
          </div>

          {status.detail && <p className="text-sm text-muted-foreground">{status.detail}</p>}
          {status.paused && status.tone === "bad" && (
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => vm.resume(job.id)}>
                Try again
              </Button>
            </div>
          )}

          {running && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">{progress ? `Written so far: ${progress}` : "Nothing written yet."}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => vm.cancelJob.mutate(job.id)}
                disabled={vm.cancelJob.isPending}
              >
                Cancel
              </Button>
            </div>
          )}

          {job.status === "done" && files.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {notes.length > 0 ? notes.join(" ") : "The export finished with no records."}
            </p>
          )}

          {job.status === "done" && files.length > 0 && (
            <div className="flex flex-col gap-2">
              <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                {files.map((f) => (
                  <li key={f.resourceType} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{typeLabel(f.resourceType)}</span>
                      <span className="text-xs text-muted-foreground">
                        {`${f.resourceType}.ndjson · ${f.lines.toLocaleString()} ${f.lines === 1 ? "record" : "records"}`}
                      </span>
                    </div>
                    <a
                      href={exportFileHref(job.id, f.resourceType)}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "text-xs")}
                    >
                      <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
                      Download
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {`Each click makes a fresh download link that works for one hour. The files are deleted after ${UPLOAD_RETENTION_DAYS} days.`}
              </p>
              {notes.map((n, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  {n}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
