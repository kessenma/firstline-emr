// apps/web/components/adminDashboard/sections/data-exchange/SendPanel.tsx
// Send to OpenEMR: pick patients (search) or a mission → readiness list with reasons → confirm,
// naming the server → progress (stepped by the section's loop) → per-patient, per-item results.
"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/utils/classNames";
import type { JobView } from "@/lib/fhir/jobs/api";
import {
  groupItems,
  hostOf,
  outcomeLabel,
  outcomeTone,
  patientSummary,
  sendHeader,
  sendProgress,
  sendReport,
  sendRunSummary,
  type OutcomeTone,
} from "./connectionDisplay";
import { dataExchangeApi } from "./dataExchangeApi";
import { isSteppable } from "./jobDisplay";
import { formatWhen, Panel, StatusBadge } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import type { ConnectionViewModel } from "./useConnectionViewModel";

const TONE_TEXT: Record<OutcomeTone, string> = {
  good: "text-green-700 dark:text-green-300",
  muted: "text-muted-foreground",
  attention: "text-amber-700 dark:text-amber-300",
  bad: "text-destructive",
};

export function SendPanel({ vm, cvm }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel }) {
  const conn = cvm.connection;
  if (!conn) return null;
  const job = cvm.sendJob;
  return (
    <Panel
      title="Send to OpenEMR"
      description={`Patients go to ${hostOf(conn.baseUrl)} with their problems, allergies, medicines, medicine orders, surgeries, finished notes and a Firstline summary of the chief complaint and family and social history. Sending again updates what Firstline sent before.`}
      actions={
        job && !isSteppable(job) ? (
          <Button type="button" variant="outline" size="sm" onClick={cvm.newSend}>
            Send more patients
          </Button>
        ) : null
      }
    >
      {!conn.send.signedIn ? (
        <p className="text-sm text-muted-foreground">Sign in to OpenEMR first (step 3 above).</p>
      ) : job ? (
        <SendRun vm={vm} cvm={cvm} job={job} />
      ) : cvm.readiness ? (
        <Review cvm={cvm} />
      ) : (
        <Pick vm={vm} cvm={cvm} />
      )}
    </Panel>
  );
}

function Pick({ vm, cvm }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel }) {
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        value={cvm.mode}
        onValueChange={(v) => cvm.setMode(v as "patients" | "mission")}
        className="flex flex-wrap gap-4"
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="patients" id="dx-send-patients" />
          <Label htmlFor="dx-send-patients" className="text-sm font-normal">
            Pick patients
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="mission" id="dx-send-mission" />
          <Label htmlFor="dx-send-mission" className="text-sm font-normal">
            Everyone in a mission
          </Label>
        </div>
      </RadioGroup>

      {cvm.mode === "patients" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="dx-send-search">Find patients by name</Label>
          <div className="relative w-full sm:max-w-md">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <Input
              id="dx-send-search"
              value={cvm.search}
              onChange={(e) => cvm.setSearch(e.target.value)}
              placeholder="First or last name"
              className="pl-8"
              autoComplete="off"
            />
          </div>
          {cvm.searchTooShort && <p className="text-xs text-muted-foreground">Type at least two letters.</p>}
          {cvm.searching && <p className="text-xs text-muted-foreground">Searching…</p>}
          {cvm.searchResults.length > 0 && (
            <ul className="flex max-h-56 flex-col divide-y divide-border overflow-auto rounded-md border border-border sm:max-w-md">
              {cvm.searchResults.map((p) => {
                const added = cvm.picked.some((x) => x.id === p.id);
                return (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                    <span>{p.name}</span>
                    <Button type="button" variant="ghost" size="sm" disabled={added} onClick={() => cvm.addPatient(p)}>
                      {added ? "Added" : "Add"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {cvm.picked.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{`${cvm.picked.length} picked`}</span>
              <ul className="flex flex-wrap gap-2">
                {cvm.picked.map((p) => (
                  <li
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs"
                  >
                    {p.name}
                    <button
                      type="button"
                      className="rounded-full p-0.5 hover:bg-accent"
                      onClick={() => cvm.removePatient(p.id)}
                      aria-label={`Remove ${p.name}`}
                    >
                      <X className="h-3 w-3" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="dx-send-mission-pick">Mission</Label>
          <Select value={cvm.sendMissionId ?? ""} onValueChange={(v) => cvm.setSendMissionId(v || null)}>
            <SelectTrigger id="dx-send-mission-pick" className="w-full sm:w-[280px]">
              <SelectValue placeholder="Choose a mission" />
            </SelectTrigger>
            <SelectContent>
              {vm.missions.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div>
        <Button
          type="button"
          disabled={!cvm.selection || cvm.checkReadiness.isPending}
          onClick={() => cvm.selection && cvm.checkReadiness.mutate(cvm.selection)}
        >
          {cvm.checkReadiness.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          Check patients
        </Button>
      </div>
    </div>
  );
}

function Review({ cvm }: { cvm: ConnectionViewModel }) {
  const r = cvm.readiness!;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const ready = r.rows.filter((x) => x.ready);
  const notReady = r.rows.length - ready.length;
  const again = ready.filter((x) => x.alreadySent).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {`${ready.length} of ${r.rows.length} ${r.rows.length === 1 ? "patient is" : "patients are"} ready to send.`}
        {notReady ? ` ${notReady} will be skipped until the reasons below are fixed.` : ""}
      </p>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Patient</th>
              <th className="px-3 py-2 text-left font-medium">Record number</th>
              <th className="px-3 py-2 text-left font-medium">Ready?</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.patientId} className="border-t border-border align-top">
                <td className="px-3 py-2">{row.name || "Unnamed"}</td>
                <td className="px-3 py-2 tabular-nums">{row.recordNumber ?? "—"}</td>
                <td className="px-3 py-2">
                  {row.ready ? (
                    <span className="text-green-700 dark:text-green-300">
                      {row.alreadySent ? "Ready · already in OpenEMR, will update" : "Ready"}
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-300">{`Not ready: ${row.reasons.join("; ")}`}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {again > 0 && (
        <div className="flex items-start gap-2">
          <Checkbox id="dx-send-overwrite" checked={cvm.overwrite} onCheckedChange={(v) => cvm.setOverwrite(v === true)} />
          <Label htmlFor="dx-send-overwrite" className="text-sm font-normal">
            Also overwrite records someone changed in OpenEMR since Firstline sent them. Off: those are kept
            and listed.
          </Label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={ready.length === 0 || cvm.startSend.isPending} onClick={() => setConfirmOpen(true)}>
          <Send className="mr-2 h-4 w-4" aria-hidden />
          {`Send ${ready.length} ${ready.length === 1 ? "patient" : "patients"}`}
        </Button>
        <Button type="button" variant="outline" onClick={cvm.clearReadiness}>
          Back
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent size="md">
          <DialogHeader className="flex flex-col gap-2">
            <DialogTitle>{`Send ${ready.length} ${ready.length === 1 ? "patient" : "patients"} to ${hostOf(r.serverName)}?`}</DialogTitle>
            <DialogDescription>
              {`Their details, problems, allergies, medicines, medicine orders, surgeries, finished notes and a Firstline summary of the chief complaint and family and social history go to ${r.serverName}. Firstline never deletes anything there.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={cvm.startSend.isPending || !cvm.selection}
              onClick={() => {
                setConfirmOpen(false);
                if (cvm.selection) cvm.startSend.mutate(cvm.selection);
              }}
            >
              {cvm.startSend.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SendRun({ vm, cvm, job }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel; job: JobView }) {
  const status = vm.statusFor(job);
  const { done, total } = sendProgress(job);
  const header = sendHeader(job);
  const outcome = sendRunSummary(job);
  const patients = sendReport(job);
  const sessionNames = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of cvm.picked) m.set(p.id, p.name);
    for (const row of cvm.readiness?.rows ?? []) if (row.name) m.set(row.patientId, row.name);
    return m;
  }, [cvm.picked, cvm.readiness]);
  // A send reopened from Past runs has no pick list: look the names up (admin-only read, no log
  // row). Asked again only when the report gains patients this page can't name.
  const missing = patients.filter((p) => !sessionNames.has(p.patientId)).length;
  const looked = useQuery({
    queryKey: ["data-exchange", "send-names", job.id, patients.length],
    queryFn: () => dataExchangeApi.patientNames(job.id, vm.token),
    enabled: missing > 0,
    staleTime: Infinity,
    retry: false,
  });
  const names = useMemo(() => {
    const m = new Map<string, string>(Object.entries(looked.data ?? {}));
    for (const [id, name] of sessionNames) m.set(id, name);
    return m;
  }, [looked.data, sessionNames]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge status={status} spinning />
          <span className="font-medium">{header}</span>
          {patients.length > 0 && outcome && <span className="text-muted-foreground">{`· ${outcome}`}</span>}
        </div>
        <p className="text-xs text-muted-foreground">
          {`Started ${formatWhen(job.createdAt)}`}
          {job.createdByName ? ` by ${job.createdByName}` : ""}
          {job.finishedAt ? ` · finished ${formatWhen(job.finishedAt)}` : ""}
        </p>
        {status.detail && (
          <p className={status.tone === "bad" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{status.detail}</p>
        )}
        {status.paused && status.tone === "bad" && (
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => vm.resume(job.id)}>
              Try again
            </Button>
          </div>
        )}
        {isSteppable(job) && (
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => vm.cancelJob.mutate(job.id)} disabled={vm.cancelJob.isPending}>
              Stop
            </Button>
          </div>
        )}
      </div>
      {total > 0 && isSteppable(job) && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((done / total) * 100)}%` }} />
        </div>
      )}
      {patients.length > 0 && (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {patients.map((p, i) => {
            const summary = patientSummary(p);
            const groups = groupItems(p.items);
            return (
              <li key={p.patientId} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/patient/${encodeURIComponent(p.patientId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {names.get(p.patientId) ?? `Patient ${i + 1}`}
                  </a>
                  <span className={cn("text-xs", TONE_TEXT[summary.tone])}>{summary.label}</span>
                </div>
                {!p.ready && p.reasons.length > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{`Not ready: ${p.reasons.join("; ")}`}</p>
                )}
                {groups.length > 0 && (
                  <ul className="flex flex-col gap-0.5 text-xs">
                    {groups.map((g) => (
                      <li key={`${g.kind}-${g.outcome}`} className="flex flex-wrap gap-1">
                        <span>{`${g.label}${g.count > 1 ? ` × ${g.count}` : ""}:`}</span>
                        <span className={TONE_TEXT[outcomeTone(g.outcome)]}>{outcomeLabel(g.outcome)}</span>
                        {g.reasons.length > 0 && <span className="text-muted-foreground">{`— ${g.reasons.join("; ")}`}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
