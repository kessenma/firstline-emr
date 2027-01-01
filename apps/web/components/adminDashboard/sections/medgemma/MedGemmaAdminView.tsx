"use client";
// apps/web/components/adminDashboard/sections/medgemma/MedGemmaAdminView.tsx
// Admin dashboard → System Tools → MedGemma (docs/features/medgemma/README.md, Admin): status,
// where the model runs, the schedule, the switches, a test prompt, the environment as hints,
// and the record of suggestions. The address, key and model name are set in the web app's
// environment only. Neutral greys: nothing here is a warning unless something is wrong.
import { Clinical } from "@firstline/shared/i18n/react";
import { useState } from "react";
import { CheckCircle2, Loader2, MinusCircle, PauseCircle, XCircle } from "lucide-react";
import {
  LOOK_FIRST_ADMIN_EXPLANATION,
  LOOK_FIRST_WORDS,
  MEDGEMMA_FREE_MEMORY_NEEDED_GB,
  MEDGEMMA_SCHEDULE_HOURS,
  MEDGEMMA_TEST_PROMPT_MAX,
  medgemmaDocsUrl,
  medgemmaPauseLine,
  type MedGemmaAdminOverview,
  type MedGemmaRecordRow,
  type MedGemmaRunsOn,
  type MedGemmaScheduleHours,
} from "@firstline/shared/medgemma";
import { MedGemmaBetaBadge } from "@/components/medgemma/MedGemmaBetaBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMedGemmaAdmin } from "./MedGemmaAdminViewModel";
import { MedGemmaRunNow } from "./MedGemmaRunNow";

const RUNS_ON_TEXT: Record<MedGemmaRunsOn, { label: string; help: string }> = {
  own_machine: {
    label: "Our own machine",
    help: "A computer or VM your organization runs (recommended). 4 cores and 8 GB are enough for batches; 8 cores and 16 GB for Suggest now.",
  },
  this_server: {
    label: "This server only",
    help: `Beside Firstline, capped at 4 GB. Before each batch Firstline checks that ${MEDGEMMA_FREE_MEMORY_NEEDED_GB} GB are free, and before each patient that memory is not running low; if not, the batch waits and admins are told once a day.`,
  },
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");
const seconds = (ms: number | null) => (ms === null ? "—" : ms < 1000 ? `${ms} ms` : `${Math.round(ms / 100) / 10} s`);

function StatusLine({ state, children, testId }: { state: "ok" | "no" | "none" | "paused"; children: React.ReactNode; testId?: string }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "no" ? XCircle : state === "paused" ? PauseCircle : MinusCircle;
  return (
    <li className="flex items-start gap-2" data-testid={testId}>
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function SwitchRow(props: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label htmlFor={props.id}>{props.label}</Label>
        <p className="text-sm text-muted-foreground">{props.help}</p>
      </div>
      <Switch id={props.id} checked={props.checked} disabled={props.disabled} onCheckedChange={props.onChange} />
    </div>
  );
}

const OUTCOME_TEXT: Record<NonNullable<MedGemmaRecordRow["outcome"]>, string> = {
  taken: "Taken",
  changed: "Changed",
  ignored: "Ignored",
};

function rowResult(r: MedGemmaRecordRow): string {
  if (r.state === "needs_person") return r.why === "too_thin" ? "Needs a person (form too thin)" : "Needs a person (not sure)";
  if (r.state === "no_answer") return `No answer${r.why ? ` (${r.why})` : ""}`;
  return `${r.suggestions.join(" · ")}${r.unsure ? " (unsure)" : ""}`;
}

function RecordTable({ o }: { o: MedGemmaAdminOverview }) {
  const c = o.record.counts;
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" data-testid="medgemma-record">
      <h3 className="font-semibold">Record of suggestions</h3>
      <p className="text-sm text-muted-foreground">
        {`Waiting ${c.waiting} · taken ${c.taken} · changed ${c.changed} · ignored ${c.ignored} · needs a person ${c.needsPerson} · no answer ${c.noAnswer}. `}
        Kept without the text sent: the patient, the answer and what triage did with it.
      </p>
      {o.record.recent.length === 0 ? (
        <p className="text-sm text-muted-foreground">No suggestions yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Made</th>
                <th className="py-1 pr-3 font-medium">Record no.</th>
                <th className="py-1 pr-3 font-medium">Suggestion</th>
                <th className="py-1 pr-3 font-medium">How</th>
                <th className="py-1 pr-3 font-medium">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {o.record.recent.map((r) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="py-1 pr-3 whitespace-nowrap">{when(r.madeAt)}</td>
                  <td className="py-1 pr-3">{r.mrn ? <Clinical>{r.mrn}</Clinical> : "—"}</td>
                  <td className="py-1 pr-3">{rowResult(r)}</td>
                  <td className="py-1 pr-3">{r.source === "batch" ? "Batch" : "Suggest now"}</td>
                  <td className="py-1 pr-3">
                    {r.outcome
                      ? `${OUTCOME_TEXT[r.outcome]}${r.outcomeSpecialty && r.outcome !== "ignored" ? `: ${r.outcomeSpecialty}` : ""}${r.outcomeByName ? `, ${r.outcomeByName}` : ""}`
                      : r.state === "suggested"
                        ? "Waiting"
                        : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function MedGemmaAdminView() {
  const vm = useMedGemmaAdmin();
  const o = vm.overview;
  const [prompt, setPrompt] = useState("");

  if (vm.isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (!o) return <p className="p-6 text-muted-foreground">{vm.loadError ?? "Couldn't load."}</p>;

  const s = o.settings;
  const off = !o.connected;
  const b = o.batch;

  return (
    <div className="space-y-6" data-medgemma-admin={off ? "off" : "on"}>
      <p className="text-sm text-muted-foreground">
        MedGemma is an optional model your organization runs. It suggests; a person always decides,
        and nothing in Firstline needs it.{" "}
        <a href={medgemmaDocsUrl()} target="_blank" rel="noreferrer" className="text-sm text-foreground underline">
          What it does and what computer it needs
        </a>
      </p>

      {vm.notice && (
        <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
          <span>{vm.notice}</span>
          <Button type="button" intent="ghost" size="sm" onClick={vm.clearNotice}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Status */}
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-semibold">Status</h3>
        {off ? (
          <div className="space-y-2 text-sm">
            <p>Not connected. Every MedGemma button shows greyed with a link to the docs.</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Run the model on your own machine (llama.cpp server or Ollama; the docs have a tested recipe).</li>
              <li>
                Put its address in the web app&apos;s environment as <code>MEDGEMMA_URL</code>, with{" "}
                <code>MEDGEMMA_API_KEY</code> and <code>MEDGEMMA_MODEL</code> if your model server needs them.
              </li>
              <li>Restart the web app. This page then shows the model.</li>
            </ol>
          </div>
        ) : (
          <ul className="space-y-1.5 text-sm">
            <StatusLine state={o.health?.reached ? "ok" : o.health?.waking ? "none" : "no"}>
              {o.health?.reached
                ? `Address reached in ${seconds(o.health.ms)}: ${o.env.url}`
                : o.health?.waking
                  ? `Waking up: no answer yet. A model that sleeps when idle takes about 30 s to wake (${o.env.url})`
                  : `Not reached: ${o.health?.problem ?? "no answer"} (${o.env.url})`}
            </StatusLine>
            {o.health?.reached && (
              <StatusLine state={o.health.models.length ? "ok" : "none"}>
                {o.health.models.length ? `Model: ${o.health.models.join(", ")}` : "The model server lists no model name"}
              </StatusLine>
            )}
            <StatusLine state="none">{`Where it runs: ${RUNS_ON_TEXT[s.runsOn].label}`}</StatusLine>
            <StatusLine state={b.lastRunAt ? "ok" : "none"}>
              {b.running
                ? `A batch is running (started ${when(b.lastRunAt)})`
                : b.lastRunAt
                  ? `Last batch: ${when(b.lastRunAt)}, ${b.lastRunCount ?? 0} patient(s), ${seconds(b.lastRunMs)}`
                  : "No batch has run yet"}
            </StatusLine>
            <StatusLine state="none">
              {s.triageSpecialtyOn || s.lookFirstOn ? `Next batch: ${when(b.nextRunAt)}` : "No batches: every request is switched off"}
              {b.waitingPatients !== null ? ` · ${b.waitingPatients} patient(s) waiting for a suggestion` : ""}
            </StatusLine>
            {b.pause && (
              <StatusLine state="paused" testId="medgemma-pause">
                {medgemmaPauseLine(b.pause, (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}
              </StatusLine>
            )}
            {b.lastPostponedAt && !b.pause && (
              <StatusLine state="no">{`${b.lastPostponedDetail ?? "A batch waited"} (${when(b.lastPostponedAt)})`}</StatusLine>
            )}
            {b.lastError && <StatusLine state="no">{`Last error: ${b.lastError} (${when(b.lastErrorAt)})`}</StatusLine>}
            {s.runsOn === "this_server" && (
              <StatusLine state={o.freeMemoryGb === null || o.freeMemoryGb >= MEDGEMMA_FREE_MEMORY_NEEDED_GB ? "ok" : "no"}>
                {o.freeMemoryGb === null
                  ? "Free memory on this server can't be read here"
                  : `Free memory on this server: ${o.freeMemoryGb} GB (a batch needs ${MEDGEMMA_FREE_MEMORY_NEEDED_GB})`}
              </StatusLine>
            )}
          </ul>
        )}
      </section>

      {/* Where and when */}
      <section className="flex flex-col gap-6 rounded-lg border p-4">
        <h3 className="font-semibold">Where it runs and when</h3>
        <div className="flex flex-col gap-1.5">
          <Label>Where the model runs</Label>
          <Select value={s.runsOn} disabled={off || vm.saving} onValueChange={(v) => vm.save({ runsOn: v as MedGemmaRunsOn })}>
            <SelectTrigger className="max-w-sm" aria-label="Where the model runs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(RUNS_ON_TEXT) as MedGemmaRunsOn[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {RUNS_ON_TEXT[k].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">{RUNS_ON_TEXT[s.runsOn].help}</p>
          <p className="text-sm text-muted-foreground">An outside service (such as OpenRouter): not in this version.</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Suggestions in batches</Label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-56">
              <Select
                value={String(s.scheduleHours)}
                disabled={off || vm.saving}
                onValueChange={(v) => vm.save({ scheduleHours: Number(v) as MedGemmaScheduleHours })}
              >
                <SelectTrigger aria-label="How often a batch runs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEDGEMMA_SCHEDULE_HOURS.map((h) => (
                    <SelectItem key={h} value={String(h)}>
                      {h === 1 ? "Every hour" : `Every ${h} hours`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <MedGemmaRunNow disabled={off || !(s.triageSpecialtyOn || s.lookFirstOn) || b.running} running={b.running} onDone={vm.refresh} headers={vm.headers} />
          </div>
          <p className="text-sm text-muted-foreground">
            Each batch takes up to 50 new patients with no specialty yet, one after another, and stops before the next batch is due.
          </p>
        </div>

        <SwitchRow
          id="medgemma-fast"
          label="Fast enough for Suggest now"
          help="Triage gets a Suggest now button on a patient's row. Only when the model answers in well under a minute: your own machine with 8 cores or more."
          checked={s.suggestNowFast}
          disabled={off || vm.saving}
          onChange={(v) => vm.save({ suggestNowFast: v })}
        />
      </section>

      {/* Requests and buttons */}
      <section className="flex flex-col gap-6 rounded-lg border p-4">
        <h3 className="font-semibold">What MedGemma does</h3>
        <SwitchRow
          id="medgemma-triage-specialty"
          label="Triage specialty suggestion"
          help="Suggests up to three specialties from your organization's list in the Specialty cell. Triage picks; nothing is saved because the model said so."
          checked={s.triageSpecialtyOn}
          disabled={off || vm.saving}
          onChange={(v) => vm.save({ triageSpecialtyOn: v })}
        />
        <div className="flex items-start justify-between gap-4" data-medgemma-look-first-switch>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Label htmlFor="medgemma-look-first">{LOOK_FIRST_WORDS.switchLabel}</Label>
              <MedGemmaBetaBadge note={null} />
            </div>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
              {LOOK_FIRST_ADMIN_EXPLANATION.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">
              {`Patients flagged so far: ${o.lookFirst.flagged} (of ${o.lookFirst.answered} forms read).`}
            </p>
          </div>
          <Switch
            id="medgemma-look-first"
            checked={s.lookFirstOn}
            disabled={off || vm.saving}
            onCheckedChange={(v) => vm.save({ lookFirstOn: v })}
          />
        </div>
        <SwitchRow
          id="medgemma-hide"
          label="Hide MedGemma buttons"
          help="Hides every MedGemma button and line, greyed ones included, for everyone."
          checked={s.hideButtons}
          disabled={vm.saving}
          onChange={(v) => vm.save({ hideButtons: v })}
        />
      </section>

      {/* Test prompt */}
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-semibold">Test prompt</h3>
        <p className="text-sm text-muted-foreground">Sends one short prompt to the model and shows its answer. Nothing is saved.</p>
        <Textarea
          aria-label="Test prompt"
          value={prompt}
          maxLength={MEDGEMMA_TEST_PROMPT_MAX}
          disabled={off}
          placeholder="Which specialty treats a sprained ankle?"
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div>
          <Button type="button" intent="outline" size="sm" disabled={off || vm.testing || !prompt.trim()} loading={vm.testing} onClick={() => vm.sendTest(prompt)}>
            Send
          </Button>
        </div>
        {vm.testing && (
          <p className="text-sm text-muted-foreground" data-testid="medgemma-test-waiting">
            Waiting for the model. If it was asleep, the first answer can take about 30 seconds.
          </p>
        )}
        {vm.test && !vm.testing && (
          <div className="rounded-md border p-3 text-sm" data-testid="medgemma-test-answer">
            {vm.test.error && !vm.test.text ? (
              <p className="text-muted-foreground">{vm.test.error}</p>
            ) : (
              <>
                <p className="whitespace-pre-wrap">{vm.test.text}</p>
                <p className="mt-1 text-caption text-muted-foreground">{`${vm.test.model ?? "Model"} · ${seconds(vm.test.ms)}`}</p>
              </>
            )}
          </div>
        )}
      </section>

      {/* Environment */}
      <section className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
        <h3 className="font-semibold">Set in the web app&apos;s environment</h3>
        <p>
          <code>MEDGEMMA_URL</code>: {o.env.url ?? "not set"}
        </p>
        <p>
          <code>MEDGEMMA_API_KEY</code>: {o.env.keySet ? "set" : "not set"}
        </p>
        <p>
          <code>MEDGEMMA_MODEL</code>: {o.env.model ?? "not set"}
        </p>
      </section>

      <RecordTable o={o} />
    </div>
  );
}
