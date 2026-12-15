// apps/web/components/adminDashboard/sections/data-exchange/PastRunsPanel.tsx
"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { apiExportTitle, commandLineLabel, kindLabel, runSummary } from "./jobDisplay";
import { formatFinish, formatWhen, Panel, StatusBadge } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";

export function PastRunsPanel({ vm }: { vm: DataExchangeViewModel }) {
  return (
    <Panel
      title="Past runs"
      description="Exports, imports, pulls and sends on this server, and other systems' exports over the FHIR API, newest first."
      actions={
        <Button type="button" variant="ghost" size="sm" onClick={() => void vm.reloadJobs()}>
          Refresh
        </Button>
      }
    >
      {vm.jobsLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {vm.jobsError && !vm.jobsLoading && (
        <p className="text-sm text-destructive">{vm.jobsError.message}</p>
      )}
      {!vm.jobsLoading && !vm.jobsError && vm.jobs.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      )}
      {vm.jobs.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">What</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2 text-left font-medium">Who</th>
                <th className="px-3 py-2 text-left font-medium">When</th>
                <th className="px-3 py-2 text-left font-medium">Result</th>
                <th className="px-3 py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {vm.jobs.map((job) => {
                const status = vm.statusFor(job);
                const open = job.kind === "import_file" || job.kind === "pull" || job.kind === "send";
                const isOpen = vm.currentImport?.id === job.id || vm.openSendId === job.id;
                // An API client's export: its files belong to that system, so no Open or download.
                const api = job.kind === "api_export" ? apiExportTitle(job) : null;
                return (
                  <tr key={job.id} className="border-t border-border align-top" data-kind={job.kind}>
                    <td className="px-3 py-2">
                      <div className="flex flex-col">
                        <span className="font-medium">{api ? api.title : kindLabel(job.kind)}</span>
                        {api && (
                          <span className="text-xs text-muted-foreground">
                            {job.finishedAt ? `${api.level} · finished ${formatFinish(job.createdAt, job.finishedAt)}` : api.level}
                          </span>
                        )}
                        {job.fileName && (
                          <span className="max-w-[16rem] truncate text-xs text-muted-foreground" title={job.fileName}>
                            {job.fileName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={status} />
                        {status.paused && status.detail && (
                          <span className="text-xs text-muted-foreground">{status.detail}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col">
                        <span>{job.createdByName ?? "—"}</span>
                        {commandLineLabel(job) && (
                          <span className="text-xs text-muted-foreground" data-testid="run-command-line">
                            {commandLineLabel(job)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatWhen(job.createdAt)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{runSummary(job) || "—"}</td>
                    <td className="px-3 py-2 text-right">
                      {open && !isOpen && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => vm.openRun(job)}>
                          Open
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
