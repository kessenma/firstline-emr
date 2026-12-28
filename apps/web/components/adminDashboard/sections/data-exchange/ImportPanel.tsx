// Docs: https://docs.firstline.care/openemr/import/
// apps/web/components/adminDashboard/sections/data-exchange/ImportPanel.tsx
// Choose a file → preview → decide possible duplicates → confirm → progress → report → undo.
"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IMPORT_LIMITS } from "@/lib/fhir/jobs/api";
import type { PossibleDuplicate } from "@/lib/fhir/jobs/types";
import {
  checkImportFile,
  countsLine,
  formatBytes,
  importOutcome,
  isSteppable,
  largeImportWarning,
  mergedKeptNote,
  mergedSummary,
  missionLine,
  reportRows,
  reportTotals,
  undoSummary,
  importAddedNothing,
} from "./jobDisplay";
import { MissionSelect } from "./MissionSelect";
import { formatWhen, Panel, ReportTable, StatusBadge } from "./parts";
import type { DataExchangeViewModel, DuplicateDecision } from "./DataExchangeViewModel";
import type { JobView } from "./dataExchangeApi";

export function ImportPanel({ vm }: { vm: DataExchangeViewModel }) {
  const job = vm.currentImport;
  const pulling = job?.kind === "pull";
  return (
    <Panel
      title={pulling ? "Pull from OpenEMR" : "Import a file"}
      description={
        pulling ? (
          <>Records from the connected OpenEMR. You see what will happen before anything is saved.</>
        ) : (
          <>
            A FHIR file from OpenEMR or another system: a Bundle (.json), NDJSON (.ndjson or
            .ndjson.gz), or a zip of NDJSON files. You see what will happen before anything is saved.
          </>
        )
      }
      actions={
        job && !isSteppable(job) && job.status !== "awaiting_confirmation" ? (
          <Button type="button" intent="outline" size="sm" onClick={vm.newImport}>
            {job.kind === "pull" ? "Import a file" : "Import another file"}
          </Button>
        ) : null
      }
    >
      {job ? <ImportRun vm={vm} job={job} /> : <ChooseFile vm={vm} />}
    </Panel>
  );
}

function ChooseFile({ vm }: { vm: DataExchangeViewModel }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const onPick = (f: File | null) => {
    setFile(f);
    setProblem(f ? checkImportFile(f) : null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="dx-import-file">File</Label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="dx-import-file"
            ref={inputRef}
            type="file"
            accept=".json,.ndjson,.gz,.zip,application/json,application/gzip,application/zip"
            className="block max-w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm file:text-foreground hover:file:bg-accent"
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {`Up to ${formatBytes(IMPORT_LIMITS.maxFileBytes)}. The uploaded file is deleted when the run ends, or after a week.`}
        </p>
        {file && !problem && (
          <p className="text-sm">{`${file.name} · ${formatBytes(file.size)}`}</p>
        )}
        {problem && <p className="text-sm text-destructive">{problem}</p>}
      </div>

      <MissionSelect
        id="dx-import-mission"
        label="Mission for imported patients (optional)"
        value={vm.missionId}
        onChange={vm.setMissionId}
        missions={vm.missions}
      />

      <div>
        <Button intent="primary"
          type="button"
          disabled={!file || !!problem || vm.startImport.isPending}
          onClick={() => file && vm.startImport.mutate(file)}
        >
          {vm.startImport.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Upload className="mr-2 h-4 w-4" aria-hidden />
          )}
          Upload and preview
        </Button>
      </div>
    </div>
  );
}

function RunHeader({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const status = vm.statusFor(job);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusBadge status={status} spinning />
        <span className="font-medium">{job.fileName ?? (job.kind === "pull" ? "Pull from OpenEMR" : "Uploaded file")}</span>
        {job.fileSize != null && <span className="text-muted-foreground">{formatBytes(job.fileSize)}</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        {`Started ${formatWhen(job.createdAt)}`}
        {job.createdByName ? ` by ${job.createdByName}` : ""}
        {job.finishedAt ? ` · finished ${formatWhen(job.finishedAt)}` : ""}
      </p>
      {status.detail && (
        <p className={status.tone === "bad" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {status.detail}
        </p>
      )}
      {status.paused && status.tone === "bad" && (
        <div>
          <Button type="button" intent="outline" size="sm" onClick={() => vm.resume(job.id)}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}

function ImportRun({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const [undoOpen, setUndoOpen] = useState(false);
  const steppable = isSteppable(job);

  if (steppable) {
    const progress = countsLine(job.counts);
    return (
      <div className="flex flex-col gap-3">
        <RunHeader vm={vm} job={job} />
        <p className="text-sm">
          {job.status === "applying"
            ? progress
              ? `Saved so far: ${progress}`
              : "Saving…"
            : job.kind === "pull"
              ? "Fetching records from OpenEMR and comparing them with the charts here. Nothing is saved yet."
              : "Reading the file and comparing it with the charts here. Nothing is saved yet."}
        </p>
        {job.status !== "applying" && (
          <div>
            <Button
              type="button"
              intent="outline"
              size="sm"
              onClick={() => vm.cancelJob.mutate(job.id)}
              disabled={vm.cancelJob.isPending}
            >
              Cancel
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (job.status === "awaiting_confirmation") {
    return <Preview vm={vm} job={job} />;
  }

  if (job.status === "done") {
    const merged = mergedSummary(job.report);
    return (
      <div className="flex flex-col gap-3">
        <RunHeader vm={vm} job={job} />
        <h4 className="text-sm font-medium">What the import did</h4>
        <p className="text-sm">{`${importOutcome(job.report)}.`}</p>
        {merged && <p className="text-sm">{`${merged}.`}</p>}
        <ReportTable report={job.report} mode="result" />
        {!importAddedNothing(job.report) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" intent="outline" onClick={() => setUndoOpen(true)} disabled={vm.undoImport.isPending}>
              {vm.undoImport.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Undo this import
            </Button>
          </div>
        )}
        <Dialog open={undoOpen} onOpenChange={setUndoOpen}>
          <DialogContent size="md">
            <DialogHeader className="flex flex-col gap-2">
              <DialogTitle>Undo this import?</DialogTitle>
              <DialogDescription>
                Patients and records this import added are removed. Anything someone has edited
                since is kept, and the report says what was kept.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button type="button" intent="outline" onClick={() => setUndoOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                intent="destructive"
                onClick={() => {
                  setUndoOpen(false);
                  vm.undoImport.mutate(job.id);
                }}
              >
                Undo import
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (job.status === "undone") {
    const undo = undoSummary(job.report);
    const removed = undo ? countsLine(undo.removed) : "";
    const keptChart = mergedKeptNote(job.report);
    return (
      <div className="flex flex-col gap-3">
        <RunHeader vm={vm} job={job} />
        <p className="text-sm">{removed ? `Removed: ${removed}` : "Nothing was left to remove."}</p>
        {keptChart && <p className="text-sm">{keptChart}</p>}
        {undo && undo.kept.length > 0 && (
          <div className="flex flex-col gap-1">
            <h4 className="text-sm font-medium">Kept</h4>
            <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
              {undo.kept.map((k, i) => (
                <li key={`${k.code}-${i}`}>{`${k.message} (${k.count})`}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (job.status === "cancelled") {
    return (
      <div className="flex flex-col gap-3">
        <RunHeader vm={vm} job={job} />
        <p className="text-sm">Cancelled before importing. Nothing was saved.</p>
      </div>
    );
  }

  // failed
  return (
    <div className="flex flex-col gap-3">
      <RunHeader vm={vm} job={job} />
      {job.report && <ReportTable report={job.report} mode="result" />}
    </div>
  );
}

function Preview({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const totals = reportTotals(job.report);
  const rows = reportRows(job.report);
  const newPatients = rows.find((r) => r.resourceType === "Patient")?.new ?? 0;
  const duplicates = job.report?.possibleDuplicates ?? [];
  const nothingToDo = rows.length > 0 && totals.new === 0 && duplicates.length === 0;
  const warning = largeImportWarning(newPatients);

  return (
    <div className="flex flex-col gap-4">
      <RunHeader vm={vm} job={job} />
      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-medium">What will happen</h4>
        {rows.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {nothingToDo
              ? "Everything in this file is already here. Importing adds nothing."
              : `${totals.new.toLocaleString()} new, ${totals.matched.toLocaleString()} already here. Nothing is saved until you press Import.`}
          </p>
        )}
        {!vm.missionsLoading && (
          <p className="text-sm text-muted-foreground">{missionLine(job.missionId, vm.missions, job.kind)}</p>
        )}
      </div>
      <ReportTable report={job.report} mode="preview" />

      {warning && (
        <div
          role={warning.strongLine ? "alert" : undefined}
          className={`flex items-start gap-2 rounded-md border bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200 ${
            warning.strongLine ? "border-amber-600 dark:border-amber-500" : "border-amber-500/50"
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="flex flex-col gap-1">
            {warning.strongLine && <strong className="font-semibold">{warning.strongLine}</strong>}
            <span>{warning.line}</span>
          </div>
        </div>
      )}

      {duplicates.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium">Possible duplicates</h4>
          <p className="text-sm text-muted-foreground">
            These patients have the same name and date of birth as a chart already here. Nothing
            merges unless you choose it.
          </p>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {duplicates.map((d, i) => (
              <DuplicateRow
                key={d.incomingKey}
                index={i}
                dup={d}
                value={vm.decisions[d.incomingKey] ?? "new"}
                onChange={(v) => vm.setDecision(d.incomingKey, v)}
              />
            ))}
          </ul>
        </div>
      )}

      {job.handedOver && (
        <p className="text-sm text-muted-foreground" data-testid="import-handed-over">
          Left for another admin: the other admins got a notice. Any admin can still decide here.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button intent="primary"
          type="button"
          onClick={() => vm.confirmImport.mutate(job)}
          disabled={vm.confirmImport.isPending}
        >
          {vm.confirmImport.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          Import
        </Button>
        <Button
          type="button"
          intent="outline"
          onClick={() => vm.cancelJob.mutate(job.id)}
          disabled={vm.cancelJob.isPending}
        >
          Cancel
        </Button>
        {!job.handedOver && (
          <Button
            type="button"
            intent="ghost"
            onClick={() => vm.handOver.mutate(job.id)}
            disabled={vm.handOver.isPending}
            title="Keeps this run waiting and sends the other admins a notice to decide it"
          >
            {vm.handOver.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Leave for another admin
          </Button>
        )}
      </div>
    </div>
  );
}

function DuplicateRow({
  index,
  dup,
  value,
  onChange,
}: {
  index: number;
  dup: PossibleDuplicate;
  value: DuplicateDecision;
  onChange: (v: DuplicateDecision) => void;
}) {
  const idBase = `dx-dup-${index}`;
  return (
    <li className="flex flex-col gap-2 px-3 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{dup.incomingLabel ?? `Patient ${index + 1} in the file`}</span>
        <span className="text-muted-foreground">matches</span>
        <a
          href={`/patient/${encodeURIComponent(dup.existingPatientId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
        >
          {dup.existingLabel ?? "the existing chart"}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
      <RadioGroup
        value={value}
        onValueChange={(v) => onChange(v as DuplicateDecision)}
        className="gap-2"
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="new" id={`${idBase}-new`} />
          <Label htmlFor={`${idBase}-new`} className="text-sm font-normal">
            Different person: make a new chart
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="merge" id={`${idBase}-merge`} />
          <Label htmlFor={`${idBase}-merge`} className="text-sm font-normal">
            Same person: add to the existing chart
          </Label>
        </div>
      </RadioGroup>
    </li>
  );
}
