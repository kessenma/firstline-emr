// Docs: https://docs.firstline.care/patients/for-local-staff/
// apps/web/components/anesthesia-drugs/LocalReportView.tsx
//
// The page for local staff (docs/features/anesthesia/drugs-on-a-mission, phase DR5, D8): what
// a person outside the organization sees after opening a link. First the six-digit code; then
// the organization's name, the mission, who asks, and the sheet's drug names with their
// strengths and count units; then one thing to do: send a report.
//
// The page knows nothing by itself: without the code every answer of the server is the same,
// so the page says the same whatever is wrong. It shows no patient, no case and no member of
// staff but the person asking, and nothing of what the sheet holds about a drug. What a person
// types is sent as text and a whole number; the server checks all of it again.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ON_SITE_VALUES, readSheetNumber, type OnSite } from "@firstline/shared/anesthesia";
import { t } from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Heading, Text } from "@/components/ui/text";
import { DRUG_REPORT_API_PREFIX, DRUG_REPORT_LIMITS, type LocalReportPage, type LocalReportRow } from "@/lib/anesthesia/drugReportSend";

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";
const CODE_LENGTH = 6;

/** What the person filled in for one row. Nothing picked means the row is not part of the report. */
export interface LocalLineDraft {
  onSite: OnSite | null;
  amount: string;
  note: string;
}

export interface LocalReportDraft {
  senderName: string;
  senderRole: string;
  /** By the row's place in the list the page was given. */
  lines: Record<number, LocalLineDraft>;
  added: { name: string; note: string }[];
}

export const EMPTY_LOCAL_DRAFT: LocalReportDraft = { senderName: "", senderRole: "", lines: {}, added: [] };
const EMPTY_LINE: LocalLineDraft = { onSite: null, amount: "", note: "" };

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** Whether every number typed is one the report can carry: whole, 1 to 999999, in digits. */
export function localDraftNumbersOk(draft: LocalReportDraft): boolean {
  return Object.values(draft.lines).every((line) => readSheetNumber(line.amount) !== undefined);
}

/**
 * The body of a send, or null while there is nothing to send: the person's name, and at least one
 * answered row or added name. A row is named as the page showed it; a number rides with the unit
 * that was shown beside it, and only on a row that has one and was answered Yes.
 */
export function localSendBody(draft: LocalReportDraft, rows: readonly LocalReportRow[]): Record<string, unknown> | null {
  const lines = rows.flatMap((row, i) => {
    const line = draft.lines[i];
    if (!line || line.onSite === null) return [];
    const counted = line.onSite === "yes" && row.unit !== null ? (readSheetNumber(line.amount) ?? null) : null;
    return [{ name: row.name, strength: row.strength, onSite: line.onSite, amount: counted, unit: counted === null ? null : row.unit, note: orNull(line.note) }];
  });
  const added = draft.added.filter((a) => a.name.trim() !== "").map((a) => ({ name: a.name.trim(), note: orNull(a.note) }));
  if (draft.senderName.trim() === "" || (lines.length === 0 && added.length === 0)) return null;
  return { senderName: draft.senderName.trim(), senderRole: orNull(draft.senderRole), lines, added };
}

type Phase = { at: "asking" } | { at: "code" } | { at: "list"; page: LocalReportPage } | { at: "sent" };
type Trouble = { kind: "rejected" } | { kind: "wait"; ms: number | null } | { kind: "network" } | { kind: "again" } | { kind: "refused" } | { kind: "number" };

/** mm:ss, so a wait reads as a wait. */
function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function onSiteWord(value: OnSite): string {
  if (value === "yes") return t("Yes");
  if (value === "no") return t("No");
  return t("Not known");
}

function troubleWords(trouble: Trouble, leftMs: number): string {
  if (trouble.kind === "rejected") return t("This link or code does not work. Check the code and try again, or ask the person who sent it for a new link.");
  if (trouble.kind === "wait") {
    return trouble.ms !== null && leftMs > 0 ? t("Too many tries. Wait {time}, then try again.", { time: clock(leftMs) }) : t("Too many tries. Wait a while, then try again.");
  }
  if (trouble.kind === "again") return t("Type the code again to go on. What you filled in is still here.");
  if (trouble.kind === "refused") return t("This could not be sent. Open the link again and try once more.");
  if (trouble.kind === "number") return t("A number is a whole number from 1 to 999999, typed in digits. Anything else goes in the note.");
  return t("Could not reach the server. Check the connection and try again.");
}

export function LocalReportView({ linkId }: { linkId: string }) {
  const [phase, setPhase] = useState<Phase>({ at: "asking" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [leftMs, setLeftMs] = useState(0);
  const [draft, setDraft] = useState<LocalReportDraft>(EMPTY_LOCAL_DRAFT);
  const api = `${DRUG_REPORT_API_PREFIX}${encodeURIComponent(linkId)}`;

  // A browser that passed the check a moment ago is shown the list again (a reload).
  useEffect(() => {
    let live = true;
    fetch(api, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(async (response) => (response.ok ? ((await response.json()) as LocalReportPage) : null))
      .catch(() => null)
      .then((page) => {
        if (live) setPhase(page ? { at: "list", page } : { at: "code" });
      });
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    if (trouble?.kind !== "wait" || trouble.ms === null) return;
    setLeftMs(trouble.ms);
    const timer = setInterval(() => setLeftMs((was) => (was > 1000 ? was - 1000 : 0)), 1000);
    return () => clearInterval(timer);
  }, [trouble]);

  const onCode = useCallback(async () => {
    if (busy || code.length !== CODE_LENGTH) return;
    setBusy(true);
    try {
      const response = await fetch(`${api}/unlock`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = (await response.json().catch(() => null)) as (LocalReportPage & { retryAfterMs?: unknown }) | null;
      if (response.ok && body) {
        setPhase({ at: "list", page: body });
        setTrouble(null);
        setCode("");
      } else if (response.status === 429) {
        setTrouble({ kind: "wait", ms: typeof body?.retryAfterMs === "number" ? body.retryAfterMs : null });
      } else {
        setTrouble({ kind: "rejected" });
      }
    } catch {
      setTrouble({ kind: "network" });
    } finally {
      setBusy(false);
    }
  }, [api, busy, code]);

  const onSend = useCallback(async () => {
    if (busy || phase.at !== "list") return;
    if (!localDraftNumbersOk(draft)) {
      setTrouble({ kind: "number" });
      return;
    }
    const body = localSendBody(draft, phase.page.rows);
    if (!body) return;
    setBusy(true);
    try {
      const response = await fetch(api, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        setPhase({ at: "sent" });
        setTrouble(null);
        setDraft(EMPTY_LOCAL_DRAFT);
      } else if (response.status === 400) {
        setTrouble({ kind: "refused" });
      } else {
        // The half hour after the code ran out, or the link has ended: the code is asked again.
        setPhase({ at: "code" });
        setTrouble({ kind: "again" });
      }
    } catch {
      setTrouble({ kind: "network" });
    } finally {
      setBusy(false);
    }
  }, [api, busy, draft, phase]);

  const setLine = (i: number, patch: Partial<LocalLineDraft>) =>
    setDraft((was) => {
      const next = { ...(was.lines[i] ?? EMPTY_LINE), ...patch };
      // A number goes with Yes only: another answer takes it away.
      if (next.onSite !== "yes") next.amount = "";
      return { ...was, lines: { ...was.lines, [i]: next } };
    });
  const setAdded = (i: number, patch: Partial<{ name: string; note: string }>) =>
    setDraft((was) => ({ ...was, added: was.added.map((a, at) => (at === i ? { ...a, ...patch } : a)) }));

  const waiting = trouble?.kind === "wait" && trouble.ms !== null && leftMs > 0;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 px-4 py-8 text-foreground" data-local-report={phase.at}>
      {phase.at === "asking" && (
        <Text role="body" tone="muted" ariaRole="status">
          {t("Loading…")}
        </Text>
      )}

      {phase.at === "code" && (
        <section className={BLOCK} aria-labelledby="local-report-code-title" data-local-code>
          <Heading level={1} role="cardTitle" id="local-report-code-title">
            {t("Drugs at your clinic")}
          </Heading>
          <Text role="body" tone="default" className="mt-2">
            {t("Someone on a visiting medical team sent you this link, and a six-digit code. Type the code to go on.")}
          </Text>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void onCode();
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="local-report-code">{t("Six-digit code")}</Label>
              <div className="max-w-xs">
                <Input
                  id="local-report-code"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={CODE_LENGTH}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
                  data-local-code-input
                />
              </div>
            </div>
            {trouble && (
              <Alert variant={trouble.kind === "again" ? "default" : "destructive"} data-local-trouble={trouble.kind}>
                <AlertDescription>{troubleWords(trouble, leftMs)}</AlertDescription>
              </Alert>
            )}
            <div>
              <Button type="submit" intent="primary" loading={busy} disabled={busy || waiting || code.length !== CODE_LENGTH} data-local-code-send>
                {t("Continue")}
              </Button>
            </div>
          </form>
        </section>
      )}

      {phase.at === "list" && (
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            void onSend();
          }}
          data-local-list
        >
          <section className={BLOCK} aria-labelledby="local-report-title">
            <Text role="caption" tone="muted" data-local-org>
              <bdi>{phase.page.organizationName}</bdi>
              {phase.page.missionName ? (
                <>
                  {" · "}
                  <bdi>{phase.page.missionName}</bdi>
                </>
              ) : null}
            </Text>
            <Heading level={1} role="cardTitle" id="local-report-title" className="mt-1">
              {t("Drugs at your clinic")}
            </Heading>
            <Text role="body" tone="default" className="mt-2" data-local-asks>
              {phase.page.askedByName ? t("{name} asks which of these drugs your clinic has.", { name: phase.page.askedByName }) : t("The team asks which of these drugs your clinic has.")}
            </Text>
            <Text role="body" tone="muted" className="mt-2">
              {t("Answer what you know and leave the rest. Your answers go to the team as a report: someone there reads it before anything is used. This page shows and asks nothing about patients.")}
            </Text>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="local-report-name">{t("Your name")}</Label>
                <Input id="local-report-name" value={draft.senderName} maxLength={DRUG_REPORT_LIMITS.personName} autoComplete="name" onChange={(e) => setDraft((was) => ({ ...was, senderName: e.target.value }))} data-local-sender />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="local-report-role">{t("Your role at the clinic (optional)")}</Label>
                <Input id="local-report-role" value={draft.senderRole} maxLength={DRUG_REPORT_LIMITS.personRole} onChange={(e) => setDraft((was) => ({ ...was, senderRole: e.target.value }))} />
              </div>
            </div>
          </section>

          <section className={BLOCK} aria-labelledby="local-report-rows-title">
            <Heading level={2} role="cardTitle" id="local-report-rows-title">
              {t("The list")}
            </Heading>
            {phase.page.rows.length === 0 ? (
              <Text role="body" tone="muted" className="mt-3">
                {t("The team has not listed any drug yet. You can add names below.")}
              </Text>
            ) : (
              <ul className="mt-2 flex flex-col" data-local-rows>
                {phase.page.rows.map((row, i) => {
                  const line = draft.lines[i] ?? EMPTY_LINE;
                  return (
                    <li key={i} className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0" data-local-row={i}>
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
                      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Is {name} at your clinic?", { name: row.name })}>
                        {ON_SITE_VALUES.map((value) => (
                          <Button
                            key={value}
                            type="button"
                            size="sm"
                            intent={line.onSite === value ? "secondary" : "outline"}
                            aria-pressed={line.onSite === value}
                            onClick={() => setLine(i, { onSite: line.onSite === value ? null : value })}
                            data-local-choice={value}
                          >
                            {onSiteWord(value)}
                          </Button>
                        ))}
                      </div>
                      {line.onSite === "yes" && row.unit !== null && (
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`local-report-count-${i}`}>{t("How many {unit}? (leave empty if you do not know)", { unit: row.unit })}</Label>
                          <div className="max-w-xs">
                            <Input id={`local-report-count-${i}`} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={6} value={line.amount} onChange={(e) => setLine(i, { amount: e.target.value })} data-local-amount />
                          </div>
                        </div>
                      )}
                      {line.onSite !== null && (
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`local-report-note-${i}`}>{t("A short note (optional)")}</Label>
                          <Input id={`local-report-note-${i}`} value={line.note} maxLength={DRUG_REPORT_LIMITS.note} onChange={(e) => setLine(i, { note: e.target.value })} data-local-note />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={BLOCK} aria-labelledby="local-report-added-title">
            <Heading level={2} role="cardTitle" id="local-report-added-title">
              {t("Something else your clinic has")}
            </Heading>
            <Text role="body" tone="muted" className="mt-1">
              {t("A drug that is not on the list: its name, and a short note if you like.")}
            </Text>
            <ul className="mt-2 flex flex-col gap-3" data-local-added>
              {draft.added.map((a, i) => (
                <li key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`local-report-added-name-${i}`}>{t("Name")}</Label>
                    <Input id={`local-report-added-name-${i}`} value={a.name} maxLength={DRUG_REPORT_LIMITS.addedName} onChange={(e) => setAdded(i, { name: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`local-report-added-note-${i}`}>{t("A short note (optional)")}</Label>
                    <Input id={`local-report-added-note-${i}`} value={a.note} maxLength={DRUG_REPORT_LIMITS.note} onChange={(e) => setAdded(i, { note: e.target.value })} />
                  </div>
                  <Button type="button" size="sm" intent="ghost" onClick={() => setDraft((was) => ({ ...was, added: was.added.filter((_, at) => at !== i) }))}>
                    {t("Remove")}
                  </Button>
                </li>
              ))}
            </ul>
            {draft.added.length < DRUG_REPORT_LIMITS.addedNames && (
              <Button type="button" size="sm" intent="outline" className="mt-3" onClick={() => setDraft((was) => ({ ...was, added: [...was.added, { name: "", note: "" }] }))} data-local-add-name>
                {t("Add a name")}
              </Button>
            )}
          </section>

          {trouble && (
            <Alert variant="destructive" data-local-trouble={trouble.kind}>
              <AlertDescription>{troubleWords(trouble, leftMs)}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" intent="primary" loading={busy} disabled={busy || localSendBody(draft, phase.page.rows) === null} data-local-send>
              {t("Send the report")}
            </Button>
            <Text role="caption" tone="muted">
              {t("Sending again later takes the place of this report.")}
            </Text>
          </div>
        </form>
      )}

      {phase.at === "sent" && (
        <section className={BLOCK} data-local-sent>
          <Heading level={1} role="cardTitle">
            {t("Sent. Thank you.")}
          </Heading>
          <Text role="body" tone="default" className="mt-2">
            {t("The team has your report. You can close this page. If something changes, open the link again and send once more: the new report takes the place of this one.")}
          </Text>
        </section>
      )}
    </div>
  );
}

export default LocalReportView;
