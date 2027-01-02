// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/web/components/patient-chart/anesthesia/CaseRecordView.tsx
// One case, read-only, top to bottom (plan, the record on the chart): the header, the
// assessment before, the page in the paper layout, every entry with struck ones struck through
// beside what replaced them, totals, the checklist pauses, the controlled-drug lines, the
// Missing list, and who signed and when.
//
// Nothing here can be edited, and nothing is compared with anything: it shows what was charted.
// What each part holds is prepared by caseView() in @firstline/shared/anesthesia.
//
// Round 2: a case with drips lists them (InfusionLines), a case with a handoff says where the
// patient went and who took over, and a short case is drawn in the short layout: no page, no
// checklist pauses, no monitors. A case that has none of these is drawn exactly as before. The
// paper pages are handed in by the chart (PaperPages), since they are the chart's photos.
"use client";

import React from "react";
import { isRtl, t } from "@firstline/shared/i18n";
import { Clinical, T } from "@firstline/shared/i18n/react";
import { CHECKLIST_CREDIT, SHORT_CASE_MISSING_NOTE, type CaseView, type EntryLine } from "@firstline/shared/anesthesia";
import { RecordText } from "@/components/i18n/RecordText";
import { AssessmentCard } from "./AssessmentCard";
import { AnesthesiaPageGrid, PAGE_KEY_TEXT } from "./AnesthesiaPageGrid";
import { BetaBadge, BetaNoteLine } from "./BetaBadge";
import { InfusionLines } from "./InfusionLines";
import { KeyFacts } from "./KeyFacts";
import { PAPER_PAGES_TITLE } from "@/lib/anesthesia/paperPagesView";

const card = "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground";
const heading = "text-lg font-semibold text-foreground";
const label = "text-xs text-muted-foreground";

function Fact({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className={label}>{title}</span>
      <span className="text-sm text-foreground">{value}</span>
    </div>
  );
}

/** "7 of 7 ticked at 02:02, Dr. Omar Khalil": one sentence for each shape, so a translator can order it. */
function pauseDoneLine(p: CaseView["pauses"][number]): string {
  const values = { summary: p.summary ?? "", time: p.time ?? "", name: p.by ?? "" };
  if (p.by) return p.struck ? t("{summary} at {time}, {name} (struck through)", values) : t("{summary} at {time}, {name}", values);
  return p.struck ? t("{summary} at {time} (struck through)", values) : t("{summary} at {time}", values);
}

function Entry({ line }: { line: EntryLine }) {
  const replacedText = line.replacedBy ? `${line.replacedBy.time} ${line.replacedBy.text}` : "";
  return (
    <li
      className={`grid grid-cols-1 gap-x-4 gap-y-1 border-b border-border py-2 last:border-b-0 ${line.struck ? "md:grid-cols-2" : ""}`}
      data-entry={line.id}
      data-entry-struck={line.struck ? "yes" : "no"}
    >
      <div className="flex min-w-0 gap-3">
        <span className="w-28 shrink-0 text-sm font-medium tabular-nums text-foreground">
          <Clinical>{line.time}</Clinical>
        </span>
        <div className="flex min-w-0 flex-col">
          <span className={`text-sm ${line.struck ? "text-muted-foreground line-through" : "text-foreground"}`}>
            <RecordText>{line.text}</RecordText>
          </span>
          {/* It starts with a person's name: on a right-to-left screen the line says its direction. */}
          <span className={label} dir={isRtl() ? "rtl" : undefined}>
            {line.by}
            {line.addendum ? " · added after the record was signed" : ""}
            {line.corrects ? ` · corrects: ${line.corrects}` : ""}
          </span>
        </div>
      </div>
      {line.struck && (
        <div className="flex min-w-0 flex-col rounded-md border border-border bg-muted/50 px-3 py-2" data-entry-replacement>
          <span className={label}>{line.struckNote ?? "Struck through"}</span>
          {line.replacedBy ? (
            <span className="text-sm text-foreground">
              <T>Replaced by: <RecordText>{replacedText}</RecordText> <bdi>({line.replacedBy.by})</bdi></T>
            </span>
          ) : (
            <span className="text-sm text-foreground">Not replaced.</span>
          )}
        </div>
      )}
    </li>
  );
}

export interface CaseRecordViewProps {
  view: CaseView;
  weightLine: string;
  allergyLine: string;
  /** The case's paper pages (PaperPages), from the chart that holds the photos. Left out: no such part is drawn. */
  paperPages?: React.ReactNode;
}

export function CaseRecordView({ view, weightLine, allergyLine, paperPages }: CaseRecordViewProps) {
  const { header } = view;
  const short = view.short ?? null;
  return (
    <div className="flex flex-col gap-4" data-case-record>
      <section className={card} data-case-header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold text-foreground">{header.operation}</h3>
            <BetaBadge />
          </div>
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-sm font-medium text-foreground">{header.status}</span>
        </div>
        <BetaNoteLine />
        <KeyFacts assessment={view.assessment} />
        {short ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4" data-short-case>
            <Fact title={t("Short case")} value={short.kind} />
            <Fact title={t("Date")} value={header.day} />
            <Fact title={t("Where")} value={short.where ?? "not recorded"} />
            <Fact title={t("Started")} value={short.started ?? "not charted"} />
            <Fact title={t("Ended")} value={short.ended ?? "not charted"} />
            <Fact title={t("Weight (from the chart)")} value={weightLine} />
            <Fact title={t("Allergies (from the chart)")} value={allergyLine} />
            <Fact title={t("Charted by")} value={header.chartedBy} />
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Fact title={t("Date")} value={header.day} />
          <Fact title={t("Technique")} value={header.technique} />
          <Fact title={t("Staffing")} value={header.mode} />
          <Fact title={t("Template")} value={header.template} />
          <Fact title={t("Weight (from the chart)")} value={weightLine} />
          <Fact title={t("Allergies (from the chart)")} value={allergyLine} />
          <Fact title={t("Charted by")} value={header.chartedBy} />
          {header.hospital && <Fact title={t("Hospital")} value={header.hospital} />}
        </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1" data-case-people>
            <span className="text-sm font-semibold text-foreground">Who was on it</span>
            {header.staff.length === 0 && <span className="text-sm text-muted-foreground">Nobody is named on this case.</span>}
            {header.staff.map((s) => (
              <span key={s.id} className={`text-sm ${s.struck ? "text-muted-foreground line-through" : "text-foreground"}`}>
                {`${s.role}: ${s.name} (${s.when})`}
              </span>
            ))}
            {header.watcherNote && (
              <span className="w-fit rounded-md border border-amber-600/60 bg-amber-50 px-2 py-1 text-sm font-semibold text-amber-950 dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-100">
                {header.watcherNote}
              </span>
            )}
          </div>
          {!short && (
          <div className="flex flex-col gap-1" data-case-monitors>
            <span className="text-sm font-semibold text-foreground">Monitors</span>
            {header.monitors.map((m) => (
              <span key={m.key} className="text-sm text-foreground">
                {m.inUse
                  ? t("{monitor}: in use", { monitor: m.label })
                  : m.reason
                    ? t("{monitor}: not in use ({reason})", { monitor: m.label, reason: m.reason })
                    : t("{monitor}: not in use (no reason given)", { monitor: m.label })}
              </span>
            ))}
          </div>
          )}
        </div>
      </section>

      {(!short || view.assessment) && (
      <section className={card} data-case-before>
        <h4 className={heading}>Before</h4>
        {view.assessment ? (
          <AssessmentCard row={view.assessment} heading="The newest assessment" />
        ) : (
          <p className="text-sm text-muted-foreground">No assessment before is on the record.</p>
        )}
      </section>
      )}

      {!short && (
      <section className={card} data-case-page>
        <h4 className={heading}>The page</h4>
        <AnesthesiaPageGrid page={view.page} columnWidth={44} fit />
        <p className={label}>{t(PAGE_KEY_TEXT)}</p>
        {view.page.events.length > 0 && (
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3" data-case-page-events>
            {view.page.events.map((e, i) => (
              <li key={i} className="text-sm text-foreground">
                <span className="font-medium tabular-nums">
                  <Clinical>{isRtl() ? `${e.time}  ${e.mark}` : `${e.time}  ${e.mark}  `}</Clinical>
                </span>
                {isRtl() ? " " : null}
                <span>{e.label}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      <section className={card} data-case-entries>
        <h4 className={heading}>Entries, top to bottom</h4>
        {view.entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing has been charted on this case.</p>
        ) : (
          <ul className="flex flex-col">
            {view.entries.map((line) => (
              <Entry key={`${line.table}:${line.id}`} line={line} />
            ))}
          </ul>
        )}
      </section>

      {view.infusions && (
        <section className={card} data-case-drips>
          <h4 className={heading}>Drips</h4>
          <InfusionLines infusions={view.infusions} />
        </section>
      )}

      <section className={card} data-case-totals>
        <h4 className={heading}>Totals</h4>
        {view.totals.drugs.length === 0 && view.totals.fluids.length === 0 && !view.totals.drips && (
          <p className="text-sm text-muted-foreground">No dose and no fluid is charted.</p>
        )}
        <div className="grid grid-cols-1 gap-x-12 gap-y-4 md:grid-cols-2">
          {view.totals.drugs.length > 0 && (
            <ul className="flex flex-col gap-1">
              {view.totals.drugs.map((t) => (
                <li key={t.id} className="flex justify-between gap-4 text-sm text-foreground">
                  <span>{`${t.label}${t.routes.length > 0 ? ` (${t.routes.join(", ")})` : ""}`}</span>
                  <span className="font-semibold tabular-nums">
                    <Clinical>{t.total}</Clinical>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {view.totals.fluids.length > 0 && (
            <ul className="flex flex-col gap-1">
              {view.totals.fluids.map((t) => (
                <li key={t.id} className="flex justify-between gap-4 text-sm text-foreground">
                  <span>{t.label}</span>
                  <span className="font-semibold tabular-nums">
                    <Clinical>{t.total}</Clinical>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {view.totals.drips && (
          <ul className="flex flex-col gap-1" data-case-drip-totals>
            {view.totals.drips.map((t) => (
              <li key={t.id} className="flex justify-between gap-4 text-sm text-foreground md:max-w-[50%]">
                <span>{t.label}</span>
                <span className="font-semibold tabular-nums">{t.total}</span>
              </li>
            ))}
          </ul>
        )}
        <p className={label}>Sums of what was typed. Units are kept as typed and never converted.</p>
        {view.totals.drips && <p className={label}>A drip&apos;s total is the one a person entered. It is not added to the doses, and none is worked out here.</p>}
      </section>

      {!short && (
      <section className={card} data-case-pauses>
        <h4 className={heading}>Checklist pauses</h4>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {view.pauses.map((p) => (
            <div key={p.key} className={`flex flex-col gap-1 rounded-md border border-border p-3 ${p.struck ? "opacity-70" : ""}`}>
              <span className="text-sm font-semibold text-foreground">{p.title}</span>
              <span className={label}>{p.when}</span>
              <span className="text-sm text-foreground">
                {p.time === null ? t("Not done.") : pauseDoneLine(p)}
              </span>
              {p.time !== null && (
                <ul className="flex flex-col gap-1 pt-1">
                  {p.items.map((item) => (
                    <li key={item.key} className="text-xs text-foreground">
                      <span className="font-semibold">{item.answer === null ? "Not ticked: " : `${item.answer}: `}</span>
                      <span className={item.answer === null ? "text-muted-foreground" : ""}>{item.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        <p className={label}>{CHECKLIST_CREDIT}</p>
      </section>
      )}

      <section className={card} data-case-controlled>
        <h4 className={heading}>Controlled drugs</h4>
        {view.controlledDrugs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No controlled-drug line is on the record.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm text-foreground">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-1 pr-3 font-medium">Time</th>
                  <th className="py-1 pr-3 font-medium">Drug</th>
                  <th className="py-1 pr-3 font-medium">Drawn up</th>
                  <th className="py-1 pr-3 font-medium">Given (from the doses)</th>
                  <th className="py-1 pr-3 font-medium">Wasted</th>
                  <th className="py-1 pr-3 font-medium">Witness</th>
                  <th className="py-1 font-medium">Charted by</th>
                </tr>
              </thead>
              <tbody>
                {view.controlledDrugs.map((c) => (
                  <tr key={c.id} className={`border-b border-border last:border-b-0 ${c.struck ? "text-muted-foreground line-through" : ""}`}>
                    <td className="py-1 pr-3 tabular-nums">
                      <Clinical>{c.time}</Clinical>
                    </td>
                    <td className="py-1 pr-3">
                      <Clinical>{c.drug}</Clinical>
                    </td>
                    <td className="py-1 pr-3">{c.drawnUp ? <Clinical>{c.drawnUp}</Clinical> : "not recorded"}</td>
                    <td className="py-1 pr-3">
                      {c.drip ? (
                        <>
                          {c.given ? <Clinical>{c.given}</Clinical> : "no dose charted"}
                          {" · drip: "}
                          <Clinical>{c.drip}</Clinical>
                        </>
                      ) : c.given ? (
                        <Clinical>{c.given}</Clinical>
                      ) : (
                        "none charted"
                      )}
                    </td>
                    <td className="py-1 pr-3">{c.wasted ? <Clinical>{c.wasted}</Clinical> : "not recorded"}</td>
                    <td className="py-1 pr-3">{c.witness || "not recorded"}</td>
                    <td className="py-1">{c.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={card} data-case-missing>
        <h4 className={heading}>Missing</h4>
        {view.missing.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is listed as missing.</p>
        ) : (
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {view.missing.map((m) => (
              <li key={m.key} className="text-sm text-foreground">
                {m.text}
              </li>
            ))}
          </ul>
        )}
        <p className={label}>Gaps in the record. Nothing here judges a value.</p>
        {short && <p className={label}>{t("The short case's list: {note}.", { note: SHORT_CASE_MISSING_NOTE.toLowerCase() })}</p>}
      </section>

      {view.after && (
        <section className={card} data-case-after>
          <h4 className={heading}>After the case</h4>
          <span className={label}>Where the patient went and who took over</span>
          {view.after.all.length === 0 && <p className="text-sm text-muted-foreground">Every entry here was struck through; see the entries above.</p>}
          {view.after.all.map((h) => (
            <div key={h.id} className="flex min-w-0 gap-3" data-handoff={h.id}>
              <span className="w-28 shrink-0 text-sm font-medium tabular-nums text-foreground">{h.time}</span>
              <div className="flex min-w-0 flex-col">
                <span className="text-sm text-foreground">{h.text}</span>
                <span className={label}>{view.after && view.after.all.length >= 2 && h.id === view.after.current?.id ? t("{by} · the latest", { by: h.by }) : h.by}</span>
              </div>
            </div>
          ))}
        </section>
      )}

      {paperPages !== undefined && (
        <section className={card} data-case-paper>
          <h4 className={heading}>{PAPER_PAGES_TITLE}</h4>
          {paperPages}
        </section>
      )}

      <section className={card} data-case-signed>
        <h4 className={heading}>Signature</h4>
        <p className="text-sm font-medium text-foreground">{header.signed}</p>
      </section>
    </div>
  );
}

export default CaseRecordView;
