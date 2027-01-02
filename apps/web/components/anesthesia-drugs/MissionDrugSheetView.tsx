// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/web/components/anesthesia-drugs/MissionDrugSheetView.tsx
//
// A mission's drugs sheet as it is drawn (docs/features/anesthesia/drugs-on-a-mission, phases
// DR2 and DR2A). This file holds no state and asks the server nothing: MissionDrugSheetPage.tsx
// loads, saves and hands the result here, so every state of the page can be drawn in a test.
//
// The page shows what people typed. It works one thing out of it, and asks the shared `shortBy`
// for it (D13): on one row with both numbers, where needed is the larger, the line "short by N
// <unit>" with the age of both numbers, in plain type. Nothing else: nothing is added,
// converted or rounded, rows keep the order the server sent (by name), and nothing is coloured
// or marked by a value or by its age. A number is drawn as its own digits with the row's unit
// beside it. An age is text, in the same type for a value typed a minute ago and one typed a
// year ago. No line says what to bring or how much is enough.
// It names no patient, no case and no author of a record: a name beside a value is the account
// that typed that value on this sheet.
//
// What the caller may do is the server's answer (`may`); this file draws a control only where
// that answer lists the move.
"use client";

import React from "react";
import Link from "next/link";
import {
  DRUG_SHEET_LIMITS,
  ON_SITE_VALUES,
  SHEET_FILTERS,
  SHEET_KEEPERS,
  SHEET_KEEPERS_WORDS,
  SHEET_READ_ONLY,
  SHEET_UNITS,
  SHEET_UNITS_NOTE,
  agoWords,
  anesthesiaSettingsPath,
  partStamp,
  sheetRowPasses,
  shortBy,
  type DrugSheetChange,
  type DrugSheetHistoryResponse,
  type DrugSheetResponse,
  type DrugSheetRowView,
  type OnSite,
  type SheetFilter,
  type SheetKeepers,
  type SheetPart,
} from "@firstline/shared/anesthesia";
import { currentI18n, t } from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { BetaBadge, BetaNoteLine } from "@/components/patient-chart/anesthesia/BetaBadge";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Heading, Text } from "@/components/ui/text";

export type SheetLoad = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; sheet: DrugSheetResponse };

/** The form of one row: a stored row being changed, or a new typed name (`rowId` null). */
export interface SheetDraft {
  rowId: string | null;
  name: string;
  strength: string;
  /** The row's one count unit, as typed. Both numbers are in it. */
  amountUnit: string;
  onSite: OnSite;
  /** As typed: a form field holds text. */
  amount: string;
  amountNote: string;
  needed: boolean;
  neededAmount: string;
  neededNote: string;
  note: string;
}

/** What is said after a save: the server's sentences, or what happened to a part. */
export interface SheetNotice {
  rowId: string | null;
  problem: boolean;
  lines: string[];
}

export type RowHistory = { rowId: string; load: "loading" | "failed" | DrugSheetHistoryResponse };

export interface SheetViewHandlers {
  retry(): void;
  filter(filter: SheetFilter): void;
  edit(rowId: string): void;
  addTyped(): void;
  change(patch: Partial<SheetDraft>): void;
  cancel(): void;
  save(): void;
  history(rowId: string | null): void;
  keepers(keepers: SheetKeepers): void;
  fromList(): void;
}

export interface MissionDrugSheetViewProps {
  mission: { id: string | null; name: string };
  load: SheetLoad;
  filter: SheetFilter;
  draft: SheetDraft | null;
  /** A save, the list or the keepers choice is on its way. */
  busy: boolean;
  notice: SheetNotice | null;
  history: RowHistory | null;
  /** The moment ages are counted from. */
  now: Date;
  /** How a stored time reads on this screen ("19 Dec 2026, 14:05"). */
  formatWhen(iso: string): string;
  /** What the records say was used and asked for (part 1 of the page), for a caller the server answers. */
  used?: React.ReactNode;
  /**
   * "Add names" (phase DR4): what the button does and, while it is open, the panel of names to
   * tick. Drawn only where the server's answer lists the move `keep`.
   */
  names?: { open(): void; panel: React.ReactNode | null };
  /** "Print or save the list" (phase DR4): what the button does and, while it is open, the list. For everyone who reads the sheet. */
  packing?: { open(): void; list: React.ReactNode | null };
  /** "Ask the clinic" and the reports that came back (phase DR5): drawn only for someone who keeps the sheet. */
  reports?: React.ReactNode;
  on: SheetViewHandlers;
}

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";
// The last track has a width of its own, not `auto`: the head has nothing in it and a row has its
// buttons, so an `auto` track made the head's columns wider than the rows' and the titles stood
// beside their values.
const ROW = "grid grid-cols-1 gap-x-4 gap-y-2 border-b border-border py-3 last:border-b-0 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_11rem]";

// ── Words ──────────────────────────────────────────────────────────────────────────────────

export function onSiteWord(value: unknown): string {
  if (value === "yes") return t("Yes");
  if (value === "no") return t("No");
  return t("Not known");
}

export function filterWord(filter: SheetFilter): string {
  if (filter === "needed") return t("Needed");
  if (filter === "needed_not_on_site") return t("Needed, not on site");
  if (filter === "short") return t("Short");
  return t("All");
}

export function partWord(part: SheetPart): string {
  if (part === "on_site") return t("On site");
  if (part === "needed") return t("Needed");
  return t("Row");
}

/** A part's values as plain words, exactly as stored: "Yes · in the cupboard". */
export function partValueWords(part: SheetPart, values: Record<string, unknown> | null | undefined): string {
  const v = values ?? {};
  const said = (x: unknown) => (x === null || x === undefined || x === "" ? null : String(x));
  const unit = said(v.unit);
  const pieces: (string | null)[] = [];
  if (part === "on_site") {
    pieces.push(onSiteWord(v.onSite));
    if (said(v.amount)) pieces.push(unit ? `${said(v.amount)} ${unit}` : said(v.amount));
    pieces.push(said(v.amountNote));
  } else if (part === "needed") {
    pieces.push(v.needed === true ? t("Needed") : t("Not needed"));
    if (said(v.neededAmount)) pieces.push(unit ? `${said(v.neededAmount)} ${unit}` : said(v.neededAmount));
    pieces.push(said(v.neededNote));
  } else {
    if ("name" in v) pieces.push([said(v.name), said(v.strength)].filter(Boolean).join(" "));
    if (typeof v.copiedFrom === "string") pieces.push(t("copied from {mission}", { mission: v.copiedFrom }));
    if (v.fromList === true) pieces.push(t("from the drug list"));
    if ("amountUnit" in v) pieces.push(said(v.amountUnit) ? t("unit: {unit}", { unit: String(v.amountUnit) }) : t("no unit"));
    if ("note" in v) pieces.push(said(v.note) ?? t("no note"));
  }
  // A number taken off the row because its unit was changed: the line says so, in words.
  if ("unitChangedTo" in v) pieces.push(said(v.unitChangedTo) ? t("number cleared: the unit is now {unit}", { unit: String(v.unitChangedTo) }) : t("number cleared: the row has no unit now"));
  return pieces.filter((p): p is string => !!p).join(" · ");
}

// ── Small parts ────────────────────────────────────────────────────────────────────────────

/**
 * Who typed a value and how long ago. The same markup whatever the age: no class, no colour
 * and no word depends on how old the value is.
 */
export function Stamp({ byName, at, now, formatWhen }: { byName: string | null; at: string | null; now: Date; formatWhen(iso: string): string }) {
  if (!at) return null;
  return (
    <Text role="caption" tone="muted" as="span" className="block break-words" data-stamp>
      {byName ? <bdi>{byName}</bdi> : null}
      {byName ? " · " : null}
      <time dateTime={at} title={formatWhen(at)}>
        {agoWords(at, now, currentI18n())}
      </time>
    </Text>
  );
}

/**
 * The one line the app works out (D13): how many more are needed than are on site, on this row,
 * with the age of both numbers. Plain type: the same as a value, with no colour, no icon and no
 * mark, whatever the number and whatever the ages. Nothing is drawn where `shortBy` gives nothing.
 *
 * The sheet and the list to pack from both draw it here, so neither works the figure out
 * itself. `onPaper` is the list's: the same words in the paper's own type, without the
 * screen's text colour.
 */
export function ShortByLine({ row, now, onPaper = false }: { row: DrugSheetRowView; now: Date; onPaper?: boolean }) {
  const n = shortBy(row);
  if (n === null) return null;
  const i18n = currentI18n();
  const unit = row.amountUnit ?? "";
  const words = (
    <bdi>
      {row.neededAt && row.onSiteAt
        ? t("short by {n} {unit} · needed typed {neededAge}, on site typed {onSiteAge}", { n: String(n), unit, neededAge: agoWords(row.neededAt, now, i18n), onSiteAge: agoWords(row.onSiteAt, now, i18n) })
        : t("short by {n} {unit}", { n: String(n), unit })}
    </bdi>
  );
  if (onPaper) return <div data-short-by>{words}</div>;
  return (
    <Text role="body" tone="default" className="break-words" data-short-by>
      {words}
    </Text>
  );
}

function Cell({ label, children, ...rest }: { label: string; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="min-w-0" {...rest}>
      <Text role="caption" tone="muted" as="span" className="block md:hidden">
        {label}
      </Text>
      {children}
    </div>
  );
}

/** One line of the history, or of the day's clashes, as a sentence. */
export function ChangeLine({ change, now, formatWhen }: { change: DrugSheetChange; now: Date; formatWhen(iso: string): string }) {
  const before = change.before;
  const was = before ? partValueWords(change.part, before) : null;
  const is = partValueWords(change.part, change.after);
  const wasBy = typeof before?.byName === "string" ? before.byName : null;
  const unseen = before?.unseen === true;
  return (
    <li className="py-1.5" data-change-line data-kept={change.kept ? "yes" : "no"}>
      <Text role="body" tone="default" className="break-words">
        <span className="font-medium">{partWord(change.part)}</span>
        {": "}
        <bdi>{is}</bdi>
        {!change.kept && ` (${t("not kept: an entry typed later stands")})`}
        {change.kept && unseen && ` (${t("typed while someone else had changed it")})`}
      </Text>
      {was !== null && (
        <Text role="caption" tone="muted" className="break-words">
          {change.kept ? t("Before") : t("Stands")}
          {": "}
          <bdi>{was}</bdi>
          {wasBy ? ` · ${wasBy}` : ""}
        </Text>
      )}
      <Stamp byName={change.byName} at={change.typedAt ?? change.at} now={now} formatWhen={formatWhen} />
      {change.typedAt === null && (
        <Text role="caption" tone="muted">
          {t("The device's clock was ahead, so the time it arrived is shown.")}
        </Text>
      )}
    </li>
  );
}

function RowForm({ draft, busy, on }: { draft: SheetDraft; busy: boolean; on: SheetViewHandlers }) {
  const id = draft.rowId ?? "new";
  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-border bg-background p-3"
      data-row-form={id}
      onSubmit={(event) => {
        event.preventDefault();
        on.save();
      }}
    >
      {draft.rowId === null && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`sheet-name-${id}`}>{t("Name")}</Label>
            <Input id={`sheet-name-${id}`} value={draft.name} maxLength={DRUG_SHEET_LIMITS.name} onChange={(e) => on.change({ name: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`sheet-strength-${id}`}>{t("Strength, as written on the pack")}</Label>
            <Input id={`sheet-strength-${id}`} value={draft.strength} maxLength={DRUG_SHEET_LIMITS.strength} onChange={(e) => on.change({ strength: e.target.value })} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`sheet-unit-${id}`}>{t("Count unit of this row, for a number")}</Label>
        <div className="max-w-xs">
          <Input
            id={`sheet-unit-${id}`}
            value={draft.amountUnit}
            maxLength={DRUG_SHEET_LIMITS.amountUnit}
            list={`sheet-units-${id}`}
            autoComplete="off"
            onChange={(e) => on.change({ amountUnit: e.target.value })}
            data-row-unit
          />
        </div>
        <datalist id={`sheet-units-${id}`}>
          {SHEET_UNITS.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
        <Text role="caption" tone="muted">
          {t("Pick one or type a word of your own. Both numbers of the row are in this unit. Leave it empty for a row without numbers.")}
        </Text>
        <Text role="caption" tone="muted" data-units-draft>
          {t("The list of units: {note}.", { note: SHEET_UNITS_NOTE })}
        </Text>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t("On site")}</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("On site")}>
          {ON_SITE_VALUES.map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              intent={draft.onSite === value ? "secondary" : "outline"}
              role="radio"
              aria-checked={draft.onSite === value}
              onClick={() => on.change({ onSite: value })}
              data-on-site-choice={value}
            >
              {onSiteWord(value)}
            </Button>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`sheet-on-site-number-${id}`}>{t("How many are on site, as a whole number (leave empty for none)")}</Label>
          <div className="max-w-xs">
            <Input id={`sheet-on-site-number-${id}`} value={draft.amount} inputMode="numeric" autoComplete="off" onChange={(e) => on.change({ amount: e.target.value })} data-row-amount />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`sheet-on-site-note-${id}`}>{t("A short note on what is on site")}</Label>
          <Input id={`sheet-on-site-note-${id}`} value={draft.amountNote} maxLength={DRUG_SHEET_LIMITS.amountNote} onChange={(e) => on.change({ amountNote: e.target.value })} />
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t("Needed")}</legend>
        <div className="flex items-center gap-2">
          <Checkbox id={`sheet-needed-${id}`} checked={draft.needed} onCheckedChange={(checked) => on.change({ needed: checked === true })} />
          <Label htmlFor={`sheet-needed-${id}`}>{t("Needed on this mission")}</Label>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`sheet-needed-number-${id}`}>{t("How many are needed, as a whole number (leave empty for none)")}</Label>
          <div className="max-w-xs">
            <Input id={`sheet-needed-number-${id}`} value={draft.neededAmount} inputMode="numeric" autoComplete="off" onChange={(e) => on.change({ neededAmount: e.target.value })} data-row-needed-amount />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`sheet-needed-note-${id}`}>{t("A short note on what is needed")}</Label>
          <Input id={`sheet-needed-note-${id}`} value={draft.neededNote} maxLength={DRUG_SHEET_LIMITS.neededNote} onChange={(e) => on.change({ neededNote: e.target.value })} />
        </div>
      </fieldset>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`sheet-note-${id}`}>{t("Note for this row")}</Label>
        <Input id={`sheet-note-${id}`} value={draft.note} maxLength={DRUG_SHEET_LIMITS.note} onChange={(e) => on.change({ note: e.target.value })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" intent="primary" size="sm" loading={busy} disabled={busy || (draft.rowId === null && draft.name.trim() === "")} data-row-save>
          {t("Save")}
        </Button>
        <Button type="button" size="sm" intent="outline" onClick={on.cancel} disabled={busy}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

function Notice({ notice }: { notice: SheetNotice }) {
  return (
    <Alert variant={notice.problem ? "destructive" : "default"} data-sheet-notice>
      <AlertDescription>
        {notice.lines.map((line, i) => (
          <span key={i} className="block break-words">
            {line}
          </span>
        ))}
      </AlertDescription>
    </Alert>
  );
}

function SheetRow({ row, props, canKeep }: { row: DrugSheetRowView; props: MissionDrugSheetViewProps; canKeep: boolean }) {
  const { draft, history, notice, now, formatWhen, on, busy } = props;
  const editing = draft?.rowId === row.id;
  const open = history?.rowId === row.id ? history : null;
  const onSite = partStamp(row, "on_site");
  const needed = partStamp(row, "needed");
  return (
    <li className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0" data-sheet-row={row.id}>
      <div className={`${ROW} border-b-0 py-0`}>
        <Cell label={t("Drug")} data-cell="drug">
          <Text role="body" tone="default" className="break-words font-medium">
            <bdi>{row.name}</bdi>
            {row.strength ? (
              <>
                {" "}
                <span className="font-normal">
                  <Clinical>{row.strength}</Clinical>
                </span>
              </>
            ) : null}
          </Text>
          {row.listState === "typed" && (
            <Text role="caption" tone="muted">
              {t("A typed name, not from the drug list")}
            </Text>
          )}
          {row.listState === "not_in_list" && (
            <Text role="caption" tone="muted">
              {t("Not in the drug list any more")}
            </Text>
          )}
        </Cell>
        <Cell label={t("On site")} data-cell="on-site">
          <Text role="body" tone="default" className="break-words">
            <bdi>{partValueWords("on_site", { ...row, unit: row.amountUnit })}</bdi>
          </Text>
          <Stamp byName={onSite.byName} at={onSite.at} now={now} formatWhen={formatWhen} />
          {row.source === "local_report" && row.reportedByName && (
            <Text role="caption" tone="muted" className="break-words" data-reported-by>
              {t("reported by {name}", { name: row.reportedByName })}
            </Text>
          )}
        </Cell>
        <Cell label={t("Needed")} data-cell="needed">
          <Text role="body" tone="default" className="break-words">
            <bdi>{partValueWords("needed", { ...row, unit: row.amountUnit })}</bdi>
          </Text>
          <Stamp byName={needed.byName} at={needed.at} now={now} formatWhen={formatWhen} />
          <ShortByLine row={row} now={now} />
        </Cell>
        <Cell label={t("Note")} data-cell="note">
          <Text role="body" tone={row.note ? "default" : "muted"} className="break-words">
            {row.note ? <bdi>{row.note}</bdi> : "—"}
          </Text>
        </Cell>
        <div className="flex flex-wrap items-start gap-2">
          {canKeep && !editing && (
            <Button type="button" size="sm" intent="outline" onClick={() => on.edit(row.id)} disabled={busy} aria-label={t("Change {name}", { name: row.name })} data-row-edit>
              {t("Change")}
            </Button>
          )}
          <Button type="button" size="sm" intent="ghost" onClick={() => on.history(open ? null : row.id)} aria-expanded={!!open} aria-label={t("History of {name}", { name: row.name })} data-row-history>
            {t("History")}
          </Button>
        </div>
      </div>
      {row.clashes.length > 0 && (
        <ul className="rounded-md border border-border px-3" aria-label={t("Changed by two people in the last day")} data-row-clashes>
          {row.clashes.map((change) => (
            <ChangeLine key={change.id} change={change} now={now} formatWhen={formatWhen} />
          ))}
        </ul>
      )}
      {notice && notice.rowId === row.id && <Notice notice={notice} />}
      {canKeep && editing && draft && <RowForm draft={draft} busy={busy} on={on} />}
      {open && (
        <div className="rounded-md border border-border px-3 py-2" data-row-history-list>
          {open.load === "loading" && (
            <Text role="body" tone="muted" ariaRole="status">
              {t("Loading the history…")}
            </Text>
          )}
          {open.load === "failed" && (
            <Text role="body" tone="default" ariaRole="alert">
              {t("The history could not be loaded.")}
            </Text>
          )}
          {typeof open.load === "object" && (
            <>
              {open.load.changes.length === 0 ? (
                <Text role="body" tone="muted">
                  {t("Nothing has been changed on this row yet.")}
                </Text>
              ) : (
                <ul className="divide-y divide-border">
                  {open.load.changes.map((change) => (
                    <ChangeLine key={change.id} change={change} now={now} formatWhen={formatWhen} />
                  ))}
                </ul>
              )}
              {open.load.capped && (
                <Text role="caption" tone="muted">
                  {t("Only the newest {count} lines are shown.", { count: DRUG_SHEET_LIMITS.history })}
                </Text>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function KeepersBlock({ sheet, busy, on }: { sheet: DrugSheetResponse; busy: boolean; on: SheetViewHandlers }) {
  const canChoose = sheet.may.includes("choose_keepers");
  return (
    <section className={BLOCK} aria-labelledby="sheet-keepers-title" data-block="keepers">
      <Heading level={2} role="cardTitle" id="sheet-keepers-title">
        {t("Who keeps this sheet")}
      </Heading>
      {canChoose ? (
        <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-labelledby="sheet-keepers-title">
          {SHEET_KEEPERS.map((choice) => (
            <label key={choice} className="flex items-start gap-2">
              <input
                type="radio"
                name="sheet-keepers"
                className="mt-1"
                checked={sheet.keepers === choice}
                disabled={busy}
                onChange={() => on.keepers(choice)}
                data-keepers-choice={choice}
              />
              <Text role="body" tone="default" as="span">
                {SHEET_KEEPERS_WORDS[choice]}
              </Text>
            </label>
          ))}
        </div>
      ) : (
        <Text role="body" tone="default" className="mt-2" data-keepers-now>
          {SHEET_KEEPERS_WORDS[sheet.keepers]}
        </Text>
      )}
      <Text role="caption" tone="muted" className="mt-2">
        {t("Everyone on the mission can read the sheet.")}
      </Text>
      {!sheet.may.includes("keep") && (
        <Text role="body" tone="muted" className="mt-2" data-read-only>
          {SHEET_READ_ONLY}
        </Text>
      )}
    </section>
  );
}

export function MissionDrugSheetView(props: MissionDrugSheetViewProps) {
  const { mission, load, filter, draft, notice, on, busy } = props;
  const recordOn = useModule(ANESTHESIA_RECORD_MODULE);
  if (!recordOn) return null;
  const sheet = load.phase === "ready" ? load.sheet : null;
  const canKeep = sheet?.may.includes("keep") === true;
  const shown = sheet ? sheet.rows.filter((row) => sheetRowPasses(filter, row)) : [];
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-24 pb-24 text-foreground" data-drug-sheet-page>
      <div className="space-y-2">
        <PageHeader title={t("Drugs on this mission")} description={mission.name} actions={<BetaBadge />} />
        <BetaNoteLine />
        <Text role="body" tone="default" data-sheet-sentence>
          {t("What people typed about what is on site and what is needed. The app works out one thing: on a row with both numbers, how many more are needed than are on site. The anesthesia record never reads it.")}
        </Text>
        <div className="flex flex-wrap gap-x-4">
          {recordOn && (
            <Button intent="link" asChild className="px-0">
              <Link href={`/theatre-list?mission=${mission.id ?? "org"}`}>{t("Back to the Theatre list")}</Link>
            </Button>
          )}
          <Button intent="link" asChild className="px-0">
            <Link href={anesthesiaSettingsPath(mission.id)}>{t("Anesthesia settings")}</Link>
          </Button>
        </div>
      </div>

      {load.phase === "loading" && (
        <Text role="body" tone="muted" ariaRole="status">
          {t("Loading the sheet…")}
        </Text>
      )}
      {load.phase === "failed" && (
        <section className={BLOCK} data-load-failed>
          <Alert variant="destructive">
            <AlertDescription>{t("The sheet could not be loaded. Check the connection and try again.")}</AlertDescription>
          </Alert>
          <Button intent="outline" className="mt-3" onClick={on.retry}>
            {t("Try again")}
          </Button>
        </section>
      )}

      {sheet && (
        <>
          <section className={BLOCK} aria-labelledby="sheet-title" data-block="sheet">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Heading level={2} role="cardTitle" id="sheet-title">
                {t("The sheet")}
              </Heading>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t("Show")}>
                {SHEET_FILTERS.map((f) => (
                  <Button key={f} type="button" size="sm" intent={filter === f ? "secondary" : "outline"} aria-pressed={filter === f} onClick={() => on.filter(f)} data-sheet-filter={f}>
                    {filterWord(f)}
                  </Button>
                ))}
              </div>
            </div>
            {notice && notice.rowId === null && (
              <div className="mt-3">
                <Notice notice={notice} />
              </div>
            )}
            {sheet.rows.length === 0 ? (
              <Text role="body" tone="muted" className="mt-3" data-sheet-empty>
                {t("Nothing is on this sheet yet.")}
              </Text>
            ) : (
              <>
                <div className={`${ROW} mt-3 hidden py-2 md:grid`} aria-hidden data-sheet-head>
                  {[t("Drug"), t("On site"), t("Needed"), t("Note"), ""].map((title, i) => (
                    <Text key={i} role="caption" tone="muted" as="span">
                      {title}
                    </Text>
                  ))}
                </div>
                {shown.length === 0 ? (
                  <Text role="body" tone="muted" className="mt-3" data-filter-empty>
                    {t("No row of the sheet answers this.")}
                  </Text>
                ) : (
                  <ul className="flex flex-col" data-sheet-rows>
                    {shown.map((row) => (
                      <SheetRow key={row.id} row={row} props={props} canKeep={canKeep} />
                    ))}
                  </ul>
                )}
              </>
            )}
            {canKeep && (
              <div className="mt-4 flex flex-col gap-3" data-sheet-add>
                {draft && draft.rowId === null ? (
                  <RowForm draft={draft} busy={busy} on={on} />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" intent="outline" onClick={on.fromList} disabled={busy} data-from-list>
                      {sheet.rows.length === 0 ? t("Start from the drug list") : t("Add the rest of the drug list")}
                    </Button>
                    <Button type="button" size="sm" intent="outline" onClick={on.addTyped} disabled={busy} data-add-typed>
                      {t("Add a typed name")}
                    </Button>
                    {props.names && (
                      <Button type="button" size="sm" intent="outline" onClick={props.names.open} disabled={busy} aria-expanded={props.names.panel !== null} data-add-names>
                        {t("Add names")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
            {props.packing && (
              <div className="mt-3 flex flex-wrap gap-2" data-sheet-pack>
                <Button type="button" size="sm" intent="outline" onClick={props.packing.open} aria-expanded={props.packing.list !== null} data-pack-list>
                  {t("Print or save the list")}
                </Button>
              </div>
            )}
          </section>
          {canKeep ? (props.names?.panel ?? null) : null}
          {props.packing?.list ?? null}
          {canKeep ? (props.reports ?? null) : null}
          <KeepersBlock sheet={sheet} busy={busy} on={on} />
        </>
      )}
      {props.used ?? null}
    </div>
  );
}

export default MissionDrugSheetView;
