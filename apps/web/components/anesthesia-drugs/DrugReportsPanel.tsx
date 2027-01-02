// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/web/components/anesthesia-drugs/DrugReportsPanel.tsx
//
// "Ask the clinic" on a mission's drugs sheet page (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5, D9), for the people who keep the sheet: make a link for one named person, read
// what came back, take lines or all of it onto the sheet, set it aside, end the link.
//
// A report is what someone outside typed: it is drawn beside the sheet as "not checked", as
// text, and nothing of it is on the sheet until a person takes it. A taken value takes the
// place of the sheet's; nothing here adds, compares or sorts a reported number. What can be
// done is the server's answer. While the anesthesia record is off (the modules seam) nothing
// is drawn and nothing is asked.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { t } from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Heading, Text } from "@/components/ui/text";
import {
  DRUG_REPORT_DAYS,
  DRUG_REPORT_LIMITS,
  type DrugReportEarlierView,
  type DrugReportLineView,
  type DrugReportMadeResponse,
  type DrugReportTakeResponse,
  type DrugReportView,
  type DrugReportsResponse,
} from "@/lib/anesthesia/drugReportSend";
import { closeReport, loadEarlierSends, loadReports, makeLink, takeLines } from "./drugReportsApi";
import { SheetApiError } from "./drugSheetApi";
import { partValueWords } from "./MissionDrugSheetView";

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";

type Load = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; answer: DrugReportsResponse };
interface Notice {
  problem: boolean;
  lines: string[];
}

/** What a reported line says, in the sheet's own words: "Yes · 20 ampoules · in the cupboard". */
export function reportedWords(line: { onSite: string; amount: number | null; unit: string | null; note: string | null }): string {
  return partValueWords("on_site", { onSite: line.onSite, amount: line.amount, amountNote: line.note, unit: line.unit });
}

/** How a link stands, in words. */
export function linkWords(report: DrugReportView, formatWhen: (iso: string) => string): string {
  if (report.link === "open") return t("The link works until {when}.", { when: formatWhen(report.expiresAt) });
  if (report.link === "expired") return t("The link ran out on {when}.", { when: formatWhen(report.expiresAt) });
  if (report.link === "locked") return t("Locked after too many wrong codes. Make a new link.");
  if (report.link === "mission_completed") return t("The mission is completed: the link has ended.");
  return t("The link has ended.");
}

/** Where a report stands, in words. Until someone takes it, it is "not checked" (D9). */
export function reportWords(report: DrugReportView, formatWhen: (iso: string) => string): string | null {
  if (!report.sentAt) return null;
  const by = { name: report.senderName ?? report.forName, when: formatWhen(report.sentAt) };
  if (report.state === "taken") return t("Reported by {name}, {when}. Taken by {by}.", { ...by, by: report.reviewedByName ?? t("Someone") });
  if (report.state === "set_aside") return t("Reported by {name}, {when}. Set aside by {by}.", { ...by, by: report.reviewedByName ?? t("Someone") });
  return t("Reported by {name}, {when}, not checked", by);
}

/** Why a line was left where it was, in words. */
export function leftWords(left: DrugReportTakeResponse["left"][number], name: string): string {
  if (left.why === "unit_changed") return t("{name}: not taken. The unit of this row has changed since the report. Type the number again in the row's unit.", { name });
  if (left.why === "exists") return t("{name}: not taken. This name is already on the sheet.", { name });
  if (left.why === "full") return t("{name}: not taken. The sheet holds no more rows.", { name });
  return t("{name}: not taken.", { name });
}

function problemLines(error: unknown): string[] {
  if (error instanceof SheetApiError) {
    if (error.status === 0) return [t("Could not reach the server. Check the connection and try again.")];
    if (error.details.length > 0) return error.details;
    if (error.message) return [error.message];
  }
  return [t("That did not work. Try again.")];
}

export interface DrugReportsPanelProps {
  mission: { id: string | null; name: string };
  formatWhen: (iso: string) => string;
  /** A line was taken: the sheet has changed and is read again. */
  onSheetChanged(): void;
}

export function DrugReportsPanel({ mission, formatWhen, onSheetChanged }: DrugReportsPanelProps) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [form, setForm] = useState<{ forName: string; forRole: string; days: number } | null>(null);
  const [made, setMade] = useState<DrugReportMadeResponse["made"] | null>(null);
  const [retyped, setRetyped] = useState<Record<string, string>>({});
  const [earlier, setEarlier] = useState<{ reportId: string; sends: DrugReportEarlierView[] | "loading" | "failed" } | null>(null);

  useEffect(() => {
    if (!on) return;
    let live = true;
    loadReports(mission.id)
      .then((answer) => {
        if (live) setLoad({ phase: "ready", answer });
      })
      .catch(() => {
        if (live) setLoad({ phase: "failed" });
      });
    return () => {
      live = false;
    };
  }, [on, mission.id, attempt]);

  const run = useCallback(
    async (work: () => Promise<DrugReportsResponse>, after?: (answer: DrugReportsResponse) => void) => {
      if (busy) return;
      setBusy(true);
      try {
        const answer = await work();
        setLoad({ phase: "ready", answer: { reports: answer.reports, canMake: answer.canMake } });
        setNotice(null);
        after?.(answer);
      } catch (error) {
        setNotice({ problem: true, lines: problemLines(error) });
        // The right, the report or the link changed while the page was open: ask again how it stands.
        if (error instanceof SheetApiError && error.status !== 0) setAttempt((n) => n + 1);
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const onMake = () => {
    if (!form || form.forName.trim() === "") return;
    void run(
      () => makeLink(mission.id, { forName: form.forName.trim(), forRole: form.forRole.trim() === "" ? null : form.forRole.trim(), days: form.days }),
      (answer) => {
        setMade((answer as DrugReportMadeResponse).made);
        setForm(null);
      },
    );
  };

  const onTake = (report: DrugReportView, which: { all: true } | { key: string; amount?: string }) =>
    void run(
      () => takeLines(mission.id, report.id, which),
      (answer) => {
        const left = (answer as DrugReportTakeResponse).left;
        const nameOf = (key: string) => report.lines.find((l) => l.key === key)?.name ?? report.added.find((a) => a.key === key)?.name ?? "";
        setNotice(left.length > 0 ? { problem: true, lines: left.map((l) => leftWords(l, nameOf(l.key))) } : { problem: false, lines: [t("Taken onto the sheet. Each row says who reported it.")] });
        onSheetChanged();
      },
    );

  const onEarlier = (reportId: string) => {
    if (earlier?.reportId === reportId) {
      setEarlier(null);
      return;
    }
    setEarlier({ reportId, sends: "loading" });
    loadEarlierSends(mission.id, reportId)
      .then((answer) => setEarlier((was) => (was?.reportId === reportId ? { reportId, sends: answer.earlier } : was)))
      .catch(() => setEarlier((was) => (was?.reportId === reportId ? { reportId, sends: "failed" } : was)));
  };

  const copy = (text: string) => void navigator.clipboard?.writeText(text).catch(() => undefined);

  if (!on) return null;
  const answer = load.phase === "ready" ? load.answer : null;

  return (
    <section className={BLOCK} aria-labelledby="drug-reports-title" data-block="drug-reports">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={2} role="cardTitle" id="drug-reports-title">
          {t("Reports from the clinic")}
        </Heading>
        {answer?.canMake && !form && (
          <Button type="button" size="sm" intent="outline" onClick={() => setForm({ forName: "", forRole: "", days: DRUG_REPORT_LIMITS.defaultDays })} disabled={busy} data-ask-clinic>
            {t("Ask the clinic")}
          </Button>
        )}
      </div>
      <Text role="body" tone="muted" className="mt-2">
        {t("A link lets one person at the clinic say which of the sheet's drugs are on site, without an account. What they send is not on the sheet until someone who keeps the sheet takes it.")}
      </Text>

      {load.phase === "loading" && (
        <Text role="body" tone="muted" className="mt-3" ariaRole="status">
          {t("Loading…")}
        </Text>
      )}
      {load.phase === "failed" && (
        <div className="mt-3">
          <Alert variant="destructive">
            <AlertDescription>{t("The reports could not be loaded. Check the connection and try again.")}</AlertDescription>
          </Alert>
          <Button type="button" size="sm" intent="outline" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
            {t("Try again")}
          </Button>
        </div>
      )}
      {answer && !answer.canMake && !form && (
        <Text role="caption" tone="muted" className="mt-2" data-no-more-links>
          {t("No more links can be made now: a mission has at most {count} open links, and none when it is completed.", { count: DRUG_REPORT_LIMITS.openLinks })}
        </Text>
      )}

      {form && (
        <form
          className="mt-4 flex flex-col gap-3 rounded-md border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            onMake();
          }}
          data-ask-clinic-form
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="drug-report-for-name">{t("Name of the person at the clinic")}</Label>
              <Input id="drug-report-for-name" value={form.forName} maxLength={DRUG_REPORT_LIMITS.personName} onChange={(e) => setForm({ ...form, forName: e.target.value })} data-for-name />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="drug-report-for-role">{t("Their role (optional)")}</Label>
              <Input id="drug-report-for-role" value={form.forRole} maxLength={DRUG_REPORT_LIMITS.personRole} onChange={(e) => setForm({ ...form, forRole: e.target.value })} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("The link works for")}>
            <Text role="body" tone="default" as="span">
              {t("The link works for")}
            </Text>
            {DRUG_REPORT_DAYS.map((days) => (
              <Button key={days} type="button" size="sm" intent={form.days === days ? "secondary" : "outline"} aria-pressed={form.days === days} onClick={() => setForm({ ...form, days })} data-link-days={days}>
                {t("{days} days", { days })}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" intent="primary" loading={busy} disabled={busy || form.forName.trim() === ""} data-make-link>
              {t("Make the link")}
            </Button>
            <Button type="button" size="sm" intent="outline" onClick={() => setForm(null)} disabled={busy}>
              {t("Cancel")}
            </Button>
          </div>
        </form>
      )}

      {made && (
        <div className="mt-4 flex flex-col gap-2 rounded-md border border-border p-3" data-made-link>
          <Text role="body" tone="default" className="font-medium">
            {t("Shown once. Copy both now, and pass the code on another way than the link if you can.")}
          </Text>
          <div className="flex flex-wrap items-center gap-2">
            <Text role="caption" tone="muted" as="span">
              {t("Link")}
            </Text>
            <code dir="ltr" className="break-all text-sm" data-made-link-url>
              {made.link}
            </code>
            <Button type="button" size="sm" intent="outline" onClick={() => copy(made.link)}>
              {t("Copy the link")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Text role="caption" tone="muted" as="span">
              {t("Code")}
            </Text>
            <code dir="ltr" className="text-lg tracking-widest" data-made-link-code>
              {made.code}
            </code>
            <Button type="button" size="sm" intent="outline" onClick={() => copy(made.code)}>
              {t("Copy the code")}
            </Button>
          </div>
          <div>
            <Button type="button" size="sm" intent="secondary" onClick={() => setMade(null)} data-made-link-done>
              {t("Done, I have both")}
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <div className="mt-3">
          <Alert variant={notice.problem ? "destructive" : "default"} data-reports-notice>
            <AlertDescription>
              {notice.lines.map((line, i) => (
                <span key={i} className="block break-words">
                  {line}
                </span>
              ))}
            </AlertDescription>
          </Alert>
        </div>
      )}

      {answer && answer.reports.length === 0 && (
        <Text role="body" tone="muted" className="mt-3" data-reports-empty>
          {t("No link has been made for this sheet yet.")}
        </Text>
      )}
      {answer && answer.reports.length > 0 && (
        <ul className="mt-3 flex flex-col gap-4" data-reports>
          {answer.reports.map((report) => {
            const said = reportWords(report, formatWhen);
            const canTake = report.state === "sent" || report.state === "set_aside";
            const untaken = report.lines.some((l) => !l.taken) || report.added.some((a) => !a.taken);
            return (
              <li key={report.id} className="flex flex-col gap-2 rounded-md border border-border p-3" data-report={report.id} data-report-state={report.state} data-link-state={report.link}>
                <Text role="body" tone="default" className="break-words font-medium">
                  {t("For {name}", { name: report.forName })}
                  {report.forRole ? (
                    <>
                      {" · "}
                      <span className="font-normal">
                        <bdi>{report.forRole}</bdi>
                      </span>
                    </>
                  ) : null}
                </Text>
                <Text role="caption" tone="muted">
                  {[
                    t("Made by {name}, {when}.", { name: report.madeByName ?? t("Someone"), when: formatWhen(report.madeAt) }),
                    linkWords(report, formatWhen),
                    t("Code passed: {opened}. Reports sent: {sent}.", { opened: report.opened, sent: report.sent }),
                  ].join(" ")}
                </Text>
                {said && (
                  <Text role="body" tone="default" className="break-words" data-report-said>
                    {said}
                    {report.senderRole ? (
                      <>
                        {" · "}
                        <bdi>{report.senderRole}</bdi>
                      </>
                    ) : null}
                  </Text>
                )}
                {(report.lines.length > 0 || report.added.length > 0) && (
                  <ul className="flex flex-col" data-report-lines>
                    {report.lines.map((line) => (
                      <ReportLine key={line.key} line={line} canTake={canTake} busy={busy} retyped={retyped[`${report.id}:${line.key}`] ?? ""} onRetyped={(value) => setRetyped((was) => ({ ...was, [`${report.id}:${line.key}`]: value }))} onTake={(amount) => onTake(report, amount === undefined ? { key: line.key } : { key: line.key, amount })} />
                    ))}
                    {report.added.map((name) => (
                      <li key={name.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 last:border-b-0" data-report-added={name.key}>
                        <div className="min-w-0">
                          <Text role="body" tone="default" className="break-words">
                            <bdi>{name.name}</bdi>
                            {name.note ? (
                              <>
                                {" · "}
                                <bdi>{name.note}</bdi>
                              </>
                            ) : null}
                          </Text>
                          <Text role="caption" tone="muted">
                            {t("A name the sender added. Taking it adds a row with On site: Yes.")}
                          </Text>
                        </div>
                        {name.taken ? (
                          <Text role="caption" tone="muted" as="span">
                            {t("Taken")}
                          </Text>
                        ) : canTake ? (
                          <Button type="button" size="sm" intent="outline" onClick={() => onTake(report, { key: name.key })} disabled={busy} aria-label={t("Take {name}", { name: name.name })} data-take-line>
                            {t("Take")}
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  {canTake && untaken && (
                    <Button type="button" size="sm" intent="primary" onClick={() => onTake(report, { all: true })} disabled={busy} data-take-all>
                      {t("Take all")}
                    </Button>
                  )}
                  {report.state === "sent" && (
                    <Button type="button" size="sm" intent="outline" onClick={() => void run(() => closeReport(mission.id, report.id, "set_aside"))} disabled={busy} data-set-aside>
                      {t("Set aside")}
                    </Button>
                  )}
                  {report.link !== "ended" && (
                    <Button type="button" size="sm" intent="outline" onClick={() => void run(() => closeReport(mission.id, report.id, "end"))} disabled={busy} data-end-link>
                      {t("End the link")}
                    </Button>
                  )}
                  {report.sent > 1 && (
                    <Button type="button" size="sm" intent="ghost" onClick={() => onEarlier(report.id)} aria-expanded={earlier?.reportId === report.id} data-earlier>
                      {t("Earlier reports from this link")}
                    </Button>
                  )}
                </div>
                {earlier?.reportId === report.id && (
                  <div className="rounded-md border border-border px-3 py-2" data-earlier-list>
                    {earlier.sends === "loading" && (
                      <Text role="body" tone="muted" ariaRole="status">
                        {t("Loading…")}
                      </Text>
                    )}
                    {earlier.sends === "failed" && (
                      <Text role="body" tone="muted">
                        {t("The earlier reports could not be loaded.")}
                      </Text>
                    )}
                    {Array.isArray(earlier.sends) &&
                      earlier.sends.map((send, i) => (
                        <div key={i} className="border-b border-border py-2 last:border-b-0">
                          <Text role="caption" tone="muted">
                            {t("Reported by {name}, {when}. A later report took its place.", { name: send.senderName ?? report.forName, when: send.sentAt ? formatWhen(send.sentAt) : "" })}
                          </Text>
                          {send.lines.map((line) => (
                            <Text key={line.rowId} role="body" tone="default" className="break-words">
                              <bdi>{line.name}</bdi>
                              {line.strength ? (
                                <>
                                  {" "}
                                  <Clinical>{line.strength}</Clinical>
                                </>
                              ) : null}
                              {": "}
                              <bdi>{reportedWords(line)}</bdi>
                            </Text>
                          ))}
                          {send.added.map((name, at) => (
                            <Text key={at} role="body" tone="default" className="break-words">
                              <bdi>{name.name}</bdi>
                              {name.note ? (
                                <>
                                  {" · "}
                                  <bdi>{name.note}</bdi>
                                </>
                              ) : null}
                            </Text>
                          ))}
                        </div>
                      ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ReportLine({ line, canTake, busy, retyped, onRetyped, onTake }: { line: DrugReportLineView; canTake: boolean; busy: boolean; retyped: string; onRetyped(value: string): void; onTake(amount?: string): void }) {
  // The number was reported in the unit the sender was shown. When the row's unit is another now,
  // it is typed again in the row's unit before the line can be taken.
  const counted = line.amount !== null;
  const otherUnit = counted && line.rowUnit !== line.unit;
  return (
    <li className="flex flex-col gap-2 border-b border-border py-2 last:border-b-0" data-report-line={line.key}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Text role="body" tone="default" className="break-words">
            <span className="font-medium">
              <bdi>{line.name}</bdi>
            </span>
            {line.strength ? (
              <>
                {" "}
                <Clinical>{line.strength}</Clinical>
              </>
            ) : null}
          </Text>
          <Text role="body" tone="default" className="break-words" data-reported>
            <bdi>{reportedWords(line)}</bdi>
          </Text>
        </div>
        {line.taken ? (
          <Text role="caption" tone="muted" as="span" data-line-taken>
            {t("Taken")}
          </Text>
        ) : canTake && !otherUnit ? (
          <Button type="button" size="sm" intent="outline" onClick={() => onTake()} disabled={busy} aria-label={t("Take {name}", { name: line.name })} data-take-line>
            {t("Take")}
          </Button>
        ) : null}
      </div>
      {!line.taken && canTake && otherUnit && (
        <div className="flex flex-col gap-1" data-line-retype>
          {line.rowUnit === null ? (
            <Text role="caption" tone="muted">
              {t("This row has no count unit now. Give the row a unit first, then type the number again here.")}
            </Text>
          ) : (
            <>
              <Label htmlFor={`retype-${line.key}`}>{t("The unit of this row is now {unit}. Type the number again in that unit to take this line.", { unit: line.rowUnit })}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="max-w-xs">
                  <Input id={`retype-${line.key}`} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={6} value={retyped} onChange={(e) => onRetyped(e.target.value)} />
                </div>
                <Button type="button" size="sm" intent="outline" onClick={() => onTake(retyped)} disabled={busy || retyped.trim() === ""} aria-label={t("Take {name}", { name: line.name })} data-take-line>
                  {t("Take")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export default DrugReportsPanel;
