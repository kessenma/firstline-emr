// apps/web/components/my-cases/PlannerTools.tsx
"use client";
//
// What a planner has beside the list: the Draft bar with its Publish button (stays in view,
// hard to miss: D4, D8), the Publish dialog (send to the mission chat, publish-conflicts), the
// printable day list and its chat post (D12), the spreadsheet import with its fix-the-rows step
// and dry run (D17, Q29), and
// handing a person's open cases to someone else (a surgeon leaving early).

import { Clinical } from "@firstline/shared/i18n/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import { AlertTriangle, Download, FileUp, Printer, Send, Upload } from "lucide-react";
import {
  dayLabel,
  type DayListResponse,
  type ImportColumn,
  type ImportResponse,
  type PublishConflict,
} from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/hooks/useToast";
import * as api from "./casesApi";
import { unpublishedLine } from "./caseListView";
import type { ValidationIssue } from "../create-patient/csvMatch";
import { IMPORT_TEMPLATE_HEADER, parseImportCsv, type ParsedImport } from "./importCsv";
import { autoCorrect, fixColumnsFor, rowErrors, rowsForImport, setCell, type FixRow } from "./importFix";
import { ImportFixRows } from "./ImportFixRows";
import type { PersonChoice } from "./useCaseActions";
import { t, plural } from "@firstline/shared/i18n";

// ─── Draft bar ──────────────────────────────────────────────────────────────────────────────

export function DraftBar({
  count,
  label,
  saving,
  alsoEditing,
  error,
  onPublish,
}: {
  count: number;
  label: string;
  saving: boolean;
  alsoEditing: string[];
  error: string | null;
  onPublish: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Draft"
      className="sticky bottom-24 z-30 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-foreground bg-card px-4 py-3 shadow-lg"
    >
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold">{count > 0 ? t("Draft · {changes}", { changes: unpublishedLine(count) }) : "Draft · nothing to publish"}</span>
        <span className="text-caption text-muted-foreground">
          {error
            ? error
            : saving
              ? "Saving…"
              : count > 0
                ? "Nobody else sees these changes until you publish."
                : "Changes you make here wait in the draft until you publish."}
        </span>
        {alsoEditing.length > 0 && (
          <span className="text-caption font-medium text-amber-800 dark:text-amber-300">{plural(alsoEditing.length, { one: "{names} is also editing", other: "{names} are also editing" }, { names: alsoEditing.join(", ") })}</span>
        )}
      </div>
      <Button type="button" intent="primary" size="lg" disabled={count === 0} onClick={onPublish} leftIcon={<Send className="h-4 w-4" />}>
        {label}
      </Button>
    </div>
  );
}

// ─── Publish ────────────────────────────────────────────────────────────────────────────────

export function PublishDialog({
  open,
  onOpenChange,
  missionId,
  days,
  count,
  label,
  canPostToChat,
  flush,
  onPublished,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missionId: string | null;
  days: string[];
  count: number;
  label: string;
  canPostToChat: boolean;
  flush: () => Promise<void>;
  onPublished: () => void;
}) {
  const { setToast } = useToast();
  const [sendToChat, setSendToChat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState<PublishConflict[]>([]);

  useEffect(() => {
    if (open) {
      setSendToChat(false);
      setConflicts([]);
    }
  }, [open]);

  const run = async (override: string[] = []) => {
    setBusy(true);
    try {
      await flush();
      const res = await api.publish({ missionId, days, sendToChat: canPostToChat && sendToChat, override });
      const published = { changes: plural(res.changes, { one: "# change", other: "# changes" }), told: plural(res.told, { one: "# person", other: "# people" }) };
      setToast({
        title: "Published",
        description: res.chat ? t("{changes}; {told} told. Sent to the mission chat.", published) : t("{changes}; {told} told.", published),
        variant: "success",
      });
      onOpenChange(false);
      onPublished();
    } catch (e) {
      if (e instanceof api.MyCasesApiError && e.code === "publish_conflict") setConflicts(e.conflicts);
      else setToast({ title: "Not published", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const overridable = conflicts.filter((c) => c.overridable);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{label}?</DialogTitle>
          <DialogDescription>
            {t("{changes} for {days}. Everyone whose cases change is told once; their charts reach their phones.", { changes: unpublishedLine(count), days: days.map(dayLabel).join(", ") || t("no day") })}
          </DialogDescription>
        </DialogHeader>
        {conflicts.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-md border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4" aria-hidden />
              Changed by someone else since this draft started
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {conflicts.map((c) => (
                <li key={`${c.day}-${c.caseId}`}>{c.overridable ? `${dayLabel(c.day)}: ${c.what}${c.changedByName ? ` (${c.changedByName})` : ""}` : t("{day}: {what}{by} — can't be published over", { day: dayLabel(c.day), what: c.what, by: c.changedByName ? ` (${c.changedByName})` : "" })}</li>
              ))}
            </ul>
            <p>Publish anyway to keep your draft&apos;s version, or close and look at the list first.</p>
          </div>
        ) : (
          canPostToChat && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={sendToChat} onCheckedChange={(v) => setSendToChat(v === true)} />
              {t("Also send the list to the mission chat")}
            </label>
          )
        )}
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Not yet
          </Button>
          {conflicts.length > 0 ? (
            <Button type="button" intent="primary" loading={busy} disabled={overridable.length === 0} onClick={() => void run(overridable.map((c) => c.caseId))}>
              Publish anyway
            </Button>
          ) : (
            <Button type="button" intent="primary" loading={busy} onClick={() => void run()}>
              {label}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Day list: print and chat ───────────────────────────────────────────────────────────────

export function DayListDialog({
  open,
  onOpenChange,
  missionId,
  day,
  canPostToChat,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missionId: string | null;
  day: string;
  canPostToChat: boolean;
}) {
  const { setToast } = useToast();
  const [list, setList] = useState<DayListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const print = useReactToPrint({
    contentRef: sheet,
    documentTitle: `day-list-${day}`,
    pageStyle: "@page { size: auto; margin: 12mm; }\nbody { background: #fff; }",
  });

  useEffect(() => {
    if (!open) return;
    setList(null);
    setError(null);
    api
      .getDayList(missionId, day)
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load the list."));
  }, [open, missionId, day]);

  const post = async () => {
    setPosting(true);
    try {
      await api.postToChat(missionId, day);
      setToast({ title: "Sent to the mission chat", variant: "success" });
    } catch (e) {
      setToast({ title: "Not sent", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setPosting(false);
    }
  };

  let room: string | null = null;
  // Place in each room as printed (stored positions may be blank: "last"); no time column
  // unless some row has one.
  let place = 0;
  const withTimes = !!list?.rows.some((r) => r.time);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Day list</DialogTitle>
          <DialogDescription>Initials and record numbers only. Cancelled cases are left out; standby comes last.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {!list && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
        {list && (
          <div className="max-h-[60vh] overflow-y-auto rounded-md border border-border">
            <div ref={sheet} data-day-list-sheet className="bg-white p-4 text-black">
              <h2 className="mb-2 text-lg font-semibold">{t("{title}: {day}", { title: list.title, day: dayLabel(list.day) })}</h2>
              {list.rows.length === 0 && <p className="text-sm">No cases.</p>}
              {list.rows.length > 0 && (
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-black text-left">
                      <th className="py-1 pr-2">#</th>
                      {withTimes && <th className="py-1 pr-2">Time</th>}
                      <th className="py-1 pr-2">Patient</th>
                      <th className="py-1 pr-2">Record</th>
                      <th className="py-1 pr-2">Operation</th>
                      <th className="py-1 pr-2">Surgeon</th>
                      <th className="py-1 pr-2">Assistant</th>
                      <th className="py-1">Anesthesia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.rows.flatMap((r, i) => {
                      const head = r.standby ? "Standby" : r.room;
                      const out = [];
                      if (head !== room) {
                        room = head;
                        place = 0;
                        out.push(
                          <tr key={`h-${i}`}>
                            <td colSpan={withTimes ? 8 : 7} className="pt-3 pb-1 font-semibold">
                              {head}
                            </td>
                          </tr>,
                        );
                      }
                      out.push(
                        <tr key={`r-${i}`} className="border-b border-neutral-300 align-top">
                          <td className="py-1 pr-2 font-mono">{r.standby ? "SB" : (place += 1)}</td>
                          {withTimes && <td className="py-1 pr-2 font-mono">{r.time ?? ""}</td>}
                          <td className="py-1 pr-2">{r.initials}</td>
                          <td className="py-1 pr-2 font-mono"><Clinical>{r.mrn}</Clinical></td>
                          <td className="py-1 pr-2">{r.operation}</td>
                          <td className="py-1 pr-2">{r.surgeons.join(", ") || "Needed"}</td>
                          <td className="py-1 pr-2">{(r.assistants ?? []).join(", ")}</td>
                          <td className="py-1">{r.anesthesia.join(", ")}</td>
                        </tr>,
                      );
                      return out;
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
        <DialogFooter className="gap-2">
          {canPostToChat && (
            <Button type="button" intent="outline" loading={posting} disabled={!list} onClick={() => void post()} leftIcon={<Send className="h-4 w-4" />}>
              Send to mission chat
            </Button>
          )}
          <Button type="button" intent="primary" disabled={!list} onClick={() => print()} leftIcon={<Printer className="h-4 w-4" />}>
            Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Import ─────────────────────────────────────────────────────────────────────────────────

export function ImportDialog({
  open,
  onOpenChange,
  missionId,
  rooms = [],
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missionId: string | null;
  /** The mission's rooms (a room cell must be one of them when the mission has any). */
  rooms?: readonly string[];
  onImported: () => void;
}) {
  const { setToast } = useToast();
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [fileName, setFileName] = useState("");
  // The fix-the-rows step (Q29): the rows as cells, the values fixed on reading.
  const [rows, setRows] = useState<FixRow[]>([]);
  const [corrected, setCorrected] = useState<ValidationIssue[]>([]);
  const [dry, setDry] = useState<{ res: ImportResponse; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctx = useMemo(() => ({ rooms: [...rooms] }), [rooms]);

  useEffect(() => {
    if (open) {
      setParsed(null);
      setRows([]);
      setCorrected([]);
      setDry(null);
      setFileName("");
      setError(null);
    }
  }, [open]);

  const keyOf = (r: readonly FixRow[]) => JSON.stringify(r);
  const errors = useMemo(() => rows.flatMap((r) => rowErrors(r, ctx)), [rows, ctx]);
  const fresh = dry && dry.key === keyOf(rows) ? dry.res : null;
  // Rows the server matched to nobody (or to two patients), shown on the row until it changes.
  const unmatched = useMemo((): ValidationIssue[] => {
    if (!dry) return [];
    const was: FixRow[] = JSON.parse(dry.key);
    return dry.res.unmatched.flatMap((u) => {
      const r = was[u.index];
      const now = r && rows.find((x) => x.line === r.line);
      return now && keyOf([now]) === keyOf([r]) ? [{ row: r.line, field: "mrn", originalValue: r.cells.mrn ?? "", message: u.text, type: "error" as const }] : [];
    });
  }, [dry, rows]);
  const issues = [...corrected.filter((c) => rows.some((r) => r.line === c.row && r.cells[c.field as keyof FixRow["cells"]] === c.correctedValue)), ...errors, ...unmatched];

  const check = async (next: FixRow[]) => {
    setBusy(true);
    setError(null);
    try {
      setDry({ res: await api.importCases({ missionId, rows: rowsForImport(next), dryRun: true }), key: keyOf(next) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The dry run failed.");
    } finally {
      setBusy(false);
    }
  };

  const read = async (file: File) => {
    setFileName(file.name);
    setDry(null);
    setError(null);
    const p = parseImportCsv(await file.text());
    setParsed(p);
    const fixed = p.cells.map((cells, i) => autoCorrect({ line: p.lines[i] ?? i + 2, cells }, ctx));
    const next = fixed.map((f) => f.row);
    setRows(next);
    setCorrected(fixed.flatMap((f) => f.corrected));
    if (next.length > 0 && next.every((r) => rowErrors(r, ctx).length === 0)) await check(next);
  };

  const write = async () => {
    setBusy(true);
    try {
      const res = await api.importCases({ missionId, rows: rowsForImport(rows), dryRun: false });
      setToast({
        title: res.via === "draft" ? "Added to the drafts" : "Cases planned",
        description: res.via === "draft" ? plural(res.written, { one: "# case. Publish when the days are ready.", other: "# cases. Publish when the days are ready." }) : plural(res.written, { one: "# case.", other: "# cases." }),
        variant: "success",
      });
      onOpenChange(false);
      onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The import failed.");
    } finally {
      setBusy(false);
    }
  };

  const applyFix = (i: ValidationIssue) => {
    if (i.suggestedValue !== undefined) setRows((r) => setCell(r, i.row, i.field as ImportColumn, i.suggestedValue!));
  };
  const template = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(`${IMPORT_TEMPLATE_HEADER}\n`)}`, []);
  // Problems of the file as a whole (no header, empty); a row's problems show in the table.
  const fileProblems = (parsed?.problems ?? []).filter((p) => !/^Line \d+:/.test(p));
  const lineOf = (index: number) => (fresh ? (JSON.parse(dry!.key) as FixRow[])[index]?.line : undefined) ?? index + 2;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Not the scroll area: its content grows to the widest row, so the fix table scrolls itself. */}
      <DialogContent scrollable={false} style={{ maxWidth: "min(1000px, 95vw)" }}>
        <DialogHeader>
          <DialogTitle>Import from a spreadsheet</DialogTitle>
          <DialogDescription>
            A CSV file with one case per row. Patients are matched by record number, else by name and date of birth. Fix rows in the table before planning them; rows that match nobody are marked, and the import never creates patients.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] min-w-0 flex-col gap-3 overflow-y-auto py-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
              <FileUp className="h-4 w-4" aria-hidden />
              {fileName || "Choose a CSV file"}
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])} />
            </label>
            <a href={template} download="cases-template.csv" className="inline-flex items-center gap-1 text-sm underline">
              <Download className="h-4 w-4" aria-hidden />
              Template
            </a>
          </div>
          {fileProblems.map((p) => (
            <p key={p} className="text-sm text-red-700 dark:text-red-400">
              {p}
            </p>
          ))}
          {parsed && parsed.ignored.length > 0 && <p className="text-caption text-muted-foreground">{t("Columns not read: {columns}", { columns: parsed.ignored.join(", ") })}</p>}
          {rows.length > 0 && (
            <ImportFixRows
              rows={rows}
              columns={fixColumnsFor(rows)}
              issues={issues}
              rooms={rooms}
              onCell={(line, field, value) => setRows((r) => setCell(r, line, field, value))}
              onRemove={(line) => setRows((r) => r.filter((x) => x.line !== line))}
              onApply={applyFix}
              onApplyAll={() => issues.filter((i) => i.type === "error" && i.suggestedValue !== undefined).forEach(applyFix)}
            />
          )}
          {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          {busy && !fresh && <p className="text-sm text-muted-foreground">Checking the rows…</p>}
          {fresh && (
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-medium">{`Dry run: ${fresh.matched.length} matched, ${fresh.unmatched.length} not matched. Nothing is saved yet.`}</p>
              {fresh.matched.some((m) => m.notes.length > 0) && (
                <div className="max-h-32 overflow-y-auto rounded-md border border-border">
                  {fresh.matched
                    .filter((m) => m.notes.length > 0)
                    .map((m) => (
                      <div key={m.index} className="flex flex-wrap gap-x-3 border-b border-border px-3 py-1.5 last:border-0">
                        <span className="font-mono text-caption">{t("Row {row}", { row: lineOf(m.index) })}</span>
                        <span>{m.initials}</span>
                        <span>{dayLabel(m.plannedOn)}</span>
                        {m.notes.map((n) => (
                          <span key={n} className="text-caption text-amber-800 dark:text-amber-300">
                            {n}
                          </span>
                        ))}
                      </div>
                    ))}
                </div>
              )}
              {fresh.unmatched.length > 0 && <p className="text-caption text-muted-foreground">Rows not matched are left out when you plan, or fix them and check again.</p>}
            </div>
          )}
        </div>
        <DialogFooter className="gap-2" style={{ position: "static" }}>
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {rows.length > 0 && !fresh && (
            <Button type="button" intent="outline" loading={busy} disabled={errors.length > 0} onClick={() => void check(rows)}>
              Check the rows
            </Button>
          )}
          <Button
            type="button"
            intent="primary"
            loading={busy && !!fresh}
            disabled={!fresh || fresh.matched.length === 0 || errors.length > 0}
            onClick={() => void write()}
            leftIcon={<Upload className="h-4 w-4" />}
          >
            {fresh ? plural(fresh.matched.length, { one: "Plan # case", other: "Plan # cases" }) : "Plan the cases"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Hand over a person's open cases ────────────────────────────────────────────────────────

export function HandOverDialog({
  open,
  onOpenChange,
  people,
  replacements,
  countFor,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** People on cases in view. */
  people: Array<PersonChoice & { key: string }>;
  /** Who can take them over. */
  replacements: Array<PersonChoice & { key: string }>;
  countFor: (who: PersonChoice) => number;
  onSubmit: (from: PersonChoice, to: PersonChoice | null) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("none");
  useEffect(() => {
    if (open) {
      setFrom("");
      setTo("none");
    }
  }, [open]);
  const fromP = people.find((p) => p.key === from) ?? null;
  const toP = replacements.find((p) => p.key === to) ?? null;
  const n = fromP ? countFor(fromP) : 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Hand over someone&apos;s cases</DialogTitle>
          <DialogDescription>For someone who leaves the mission early: their open cases from today on, in one step. The change goes into the draft.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label>Whose cases</Label>
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger>
                <SelectValue placeholder="Pick a person" />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fromP && <p className="text-caption text-muted-foreground">{plural(n, { one: "# open case", other: "# open cases" })}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Give them to</Label>
            <Select value={to} onValueChange={setTo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nobody yet (leave the place open)</SelectItem>
                {replacements
                  .filter((p) => p.key !== from)
                  .map((p) => (
                    <SelectItem key={p.key} value={p.key}>
                      {p.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            intent="primary"
            disabled={!fromP || n === 0}
            onClick={() => {
              if (fromP) onSubmit(fromP, toP);
              onOpenChange(false);
            }}
          >
            Hand over
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
