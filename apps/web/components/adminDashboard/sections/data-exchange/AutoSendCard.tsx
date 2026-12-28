// apps/web/components/adminDashboard/sections/data-exchange/AutoSendCard.tsx
// "Automatic sending" under the OpenEMR connection (Phase 6, phase file → Admin screen): who is
// sent (off, all patients, chosen missions) with a confirm step naming the server, one line of
// state with live timers (next send, next try, how long it has been stuck), progress bars for
// bounded work (patients due now, the "send existing patients" run), the quiet time, counts
// that open their lists, the background sender line, Pause/Resume, and the question about
// existing patients right after turning it on (Q112).
"use client";

import React from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress as UiProgress } from "@/components/ui/progress";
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
import { cn } from "@/utils/classNames";
import { canAdminResume } from "@/lib/fhir/autosend/rules";
import type { AutoSendMode } from "@/lib/fhir/autosend/types";
import { hostOf } from "./connectionDisplay";
import {
  COUNT_ITEMS,
  countFor,
  minutesText,
  PAUSE_HELP,
  scopeLabel,
  stateLine,
  tickerLine,
  timingLine,
  type CardTone,
} from "./autoSendDisplay";
import {
  catchUpProgress,
  elapsedText,
  msSince,
  nextSendText,
  progressText,
  sentLastHourText,
  startRunText,
  type Progress,
} from "./autoSendTiming";
import { AutoSendList } from "./AutoSendList";
import { AutoSendPrompt, AutoSendPromptDialog } from "./AutoSendPrompt";
import { formatWhen, Panel } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import type { ConnectionViewModel } from "./useConnectionViewModel";
import { useAutoSendViewModel, type AutoSendViewModel } from "./useAutoSendViewModel";

const TONE_DOT: Record<CardTone, string> = {
  good: "bg-green-600 dark:bg-green-400",
  working: "bg-blue-600 dark:bg-blue-400",
  attention: "bg-amber-500 dark:bg-amber-400",
  bad: "bg-destructive",
  muted: "bg-muted-foreground/50",
};

const MODE_LABELS: Record<AutoSendMode, string> = {
  off: "Off",
  all: "All patients",
  missions: "Chosen missions",
};

export function AutoSendCard({ vm, cvm }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel }) {
  const avm = useAutoSendViewModel(vm, cvm);
  if (!cvm.connection) return null;
  return <AutoSendCardView avm={avm} />;
}

export function AutoSendCardView({ avm }: { avm: AutoSendViewModel }) {
  const s = avm.status;
  return (
    <Panel
      title="Automatic sending"
      description={
        s?.serverName
          ? `Send changes to ${hostOf(s.serverName)} without starting a send each time. Changes made in OpenEMR are never overwritten.`
          : "Send changes to OpenEMR without starting a send each time."
      }
      actions={
        s && s.mode !== "off" ? (
          s.pausedReason ? (
            canAdminResume(s.pausedReason) ? (
              <Button intent="primary" type="button" size="sm" onClick={() => avm.resume.mutate()} disabled={avm.resume.isPending}>
                <Play className="mr-1 h-4 w-4" aria-hidden />
                Resume
              </Button>
            ) : null
          ) : (
            <Button type="button" size="sm" intent="outline" onClick={() => avm.pause.mutate()} disabled={avm.pause.isPending}>
              <Pause className="mr-1 h-4 w-4" aria-hidden />
              Pause
            </Button>
          )
        ) : null
      }
    >
      {avm.loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : avm.loadError || !s ? (
        <p className="text-sm text-destructive">{avm.loadError?.message ?? "Couldn't load automatic sending."}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <StateBlock avm={avm} />
          <CatchUpBlock avm={avm} />
          <StartRunBlock avm={avm} />
          {s.startPrompt && !avm.promptOpen && <AutoSendPrompt avm={avm} inline />}
          <ScopeBlock avm={avm} />
          {s.mode !== "off" || Object.values(s.counts).some((n) => n > 0) ? <Counts avm={avm} /> : null}
          {avm.openList && <AutoSendList avm={avm} />}
        </div>
      )}
      <ConfirmDialog avm={avm} />
      <AutoSendPromptDialog avm={avm} />
    </Panel>
  );
}

function StateBlock({ avm }: { avm: AutoSendViewModel }) {
  const s = avm.status!;
  const line = stateLine(s, avm.now);
  const ticker = tickerLine(s, avm.now);
  const pausedFor = msSince(s.pausedAt, avm.now);
  // While on: the next send's countdown (patients waiting) and what went in the last hour.
  const timer =
    s.state === "on"
      ? [s.counts.waiting > 0 ? nextSendText(s.nextDueAt, avm.now) : null, sentLastHourText(s.sentLastHour)]
          .filter(Boolean)
          .join(" · ")
      : "";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", TONE_DOT[line.tone])} aria-hidden />
        <span data-testid="auto-send-state" className="tabular-nums">
          {line.text}
        </span>
      </div>
      {timer && (
        <p className="text-sm tabular-nums text-muted-foreground" data-testid="auto-send-timer">
          {timer}
        </p>
      )}
      {s.state === "paused" && s.pausedReason && (
        <p className="text-sm text-muted-foreground">
          {PAUSE_HELP[s.pausedReason]}
          {s.pausedAt ? (
            <span className="tabular-nums">{` Since ${formatWhen(s.pausedAt)}${pausedFor !== null ? ` (${elapsedText(pausedFor)})` : ""}.`}</span>
          ) : null}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{timingLine(s)}</p>
      {ticker && (
        <p
          className={cn(
            "flex items-center gap-1.5 text-xs",
            ticker.warn ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground",
          )}
        >
          {avm.pageTicking && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
          {ticker.text}
        </p>
      )}
      {s.changedAt && (
        <p className="text-xs text-muted-foreground">
          {`Last changed ${formatWhen(s.changedAt)}${s.changedByName ? ` by ${s.changedByName}` : ""}`}
        </p>
      )}
    </div>
  );
}

/** A label, "12 of 40 · 30%" and the app's progress bar. */
function ProgressRow({
  label,
  progress,
  testId,
  children,
}: {
  label: string;
  progress: Progress;
  testId: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">{progressText(progress)}</span>
      </div>
      <UiProgress value={progress.percent} max={100} className="h-2" aria-label={`${label}: ${progress.percent}%`} />
      {children}
    </div>
  );
}

/** Bounded sending work: the patients whose wait is over (none while paused or for one patient). */
function CatchUpBlock({ avm }: { avm: AutoSendViewModel }) {
  const p = catchUpProgress(avm.status!);
  if (!p) return null;
  return (
    <ProgressRow label="Sending the patients due now" progress={p} testId="auto-send-catch-up">
      <p className="text-xs text-muted-foreground">Counts only the patients whose wait is over.</p>
    </ProgressRow>
  );
}

/** The "send existing patients" run (Q112): a bar while it runs, one line for a day after. */
function StartRunBlock({ avm }: { avm: AutoSendViewModel }) {
  const run = avm.startRun;
  if (!run) return null;
  const details = (
    <Button type="button" intent="link" size="sm" onClick={avm.openStartRun}>
      Details
    </Button>
  );
  if (!run.running) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums text-muted-foreground" data-testid="auto-send-start-run">
        <span>{`Existing patients: ${startRunText(run, avm.now)}`}</span>
        {run.status === "failed" && run.error && <span className="text-destructive">{run.error}</span>}
        {details}
      </p>
    );
  }
  // The background sender steps this run too (Q127): "Paused, open this page" is true only
  // without it; a stopped run always says why.
  const st = avm.startRunStatus;
  const stopped = !!st?.paused && (st.tone === "bad" || !!avm.status?.tickerSilent);
  const so = msSince(run.startedAt, avm.now);
  return (
    <ProgressRow label="Sending existing patients" progress={run.progress} testId="auto-send-start-run">
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs tabular-nums text-muted-foreground">
        {so !== null && <span>{`${elapsedText(so)} so far`}</span>}
        {stopped && st ? (
          <span className={st.tone === "bad" ? "text-destructive" : "text-amber-700 dark:text-amber-300"}>
            {st.detail ? `${st.label}. ${st.detail}` : st.label}
          </span>
        ) : run.error ? (
          <span className="text-amber-700 dark:text-amber-300">{run.error}</span>
        ) : null}
        {details}
      </p>
    </ProgressRow>
  );
}

function ScopeBlock({ avm }: { avm: AutoSendViewModel }) {
  const s = avm.status!;
  const draft = avm.shown;
  const blocked = !s.signedIn;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Who is sent</span>
        <RadioGroup
          value={draft.mode}
          onValueChange={(v) => avm.setMode(v as AutoSendMode)}
          className="flex flex-wrap gap-4"
          disabled={avm.saving}
        >
          {(["off", "all", "missions"] as const).map((m) => (
            <div key={m} className="flex items-center gap-2">
              <RadioGroupItem value={m} id={`dx-auto-${m}`} disabled={m !== "off" && blocked && s.mode === "off"} />
              <Label htmlFor={`dx-auto-${m}`} className="text-sm font-normal">
                {MODE_LABELS[m]}
              </Label>
            </div>
          ))}
        </RadioGroup>
        {blocked && s.mode === "off" && (
          <p className="text-xs text-muted-foreground">Sign in to OpenEMR first (step 3 above).</p>
        )}
      </div>

      {draft.mode === "missions" && (
        <div className="flex flex-col gap-1.5">
          {avm.missions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No missions yet.</p>
          ) : (
            <ul className="flex max-h-48 flex-col gap-1.5 overflow-auto rounded-md border border-border p-2 sm:max-w-md">
              {avm.missions.map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`dx-auto-m-${m.id}`}
                    checked={draft.missionIds.includes(m.id)}
                    onCheckedChange={(v) => avm.toggleMission(m.id, v === true)}
                    disabled={avm.saving}
                  />
                  <Label htmlFor={`dx-auto-m-${m.id}`} className="text-sm font-normal">
                    {m.name}
                  </Label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {avm.saveError && (
        <div className="flex flex-col gap-0.5 text-sm text-destructive">
          <p>{avm.saveError.message}</p>
          {avm.saveError.details.map((d) => (
            <p key={d} className="text-xs">
              {d}
            </p>
          ))}
        </div>
      )}

      {avm.dirty && (
        <div className="flex flex-wrap gap-2">
          <Button intent="primary" type="button" size="sm" onClick={avm.requestSave} disabled={avm.saving}>
            {avm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {draft.mode === "off" ? "Turn off" : s.mode === "off" ? "Turn on" : "Save"}
          </Button>
          <Button type="button" size="sm" intent="outline" onClick={avm.cancelDraft} disabled={avm.saving}>
            Cancel
          </Button>
        </div>
      )}
      {avm.dirty && draft.mode === "off" && (
        <p className="text-xs text-muted-foreground">Patients waiting now won't be sent. Turning it on later starts from then.</p>
      )}
    </div>
  );
}

function Counts({ avm }: { avm: AutoSendViewModel }) {
  const s = avm.status!;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {COUNT_ITEMS.map((c) => {
        const n = countFor(s, c.state);
        const open = avm.openList === c.state;
        return (
          <button
            key={c.state}
            type="button"
            onClick={() => avm.toggleList(c.state)}
            aria-pressed={open}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-left transition-colors hover:bg-accent",
              open ? "border-primary bg-accent" : "border-border",
            )}
          >
            <span
              className={cn(
                "text-lg font-semibold tabular-nums",
                n > 0 && c.state === "needs_attention" && "text-amber-700 dark:text-amber-300",
                n > 0 && c.state === "failed" && "text-destructive",
              )}
            >
              {n}
            </span>
            <span className="text-xs text-muted-foreground">{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ConfirmDialog({ avm }: { avm: AutoSendViewModel }) {
  const s = avm.status;
  if (!s) return null;
  const draft = avm.shown;
  const names = avm.missions.filter((m) => draft.missionIds.includes(m.id)).map((m) => m.name);
  const who = scopeLabel(draft.mode, names);
  const turningOn = s.mode === "off";
  return (
    <Dialog open={avm.confirmOpen} onOpenChange={avm.setConfirmOpen}>
      <DialogContent size="md">
        <DialogHeader className="flex flex-col gap-2">
          <DialogTitle>
            {turningOn ? `Send changes to ${hostOf(s.serverName)} automatically?` : `Also send ${who} automatically?`}
          </DialogTitle>
          <DialogDescription>
            {`Changes to ${who} go to ${s.serverName} by themselves, about ${minutesText(s.quietMinutes)} after the last change. Firstline never deletes anything there or overwrites changes made in OpenEMR.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => avm.setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button intent="primary" type="button" onClick={avm.confirmSave} disabled={avm.saving}>
            {avm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {turningOn ? "Turn on" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
