// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx
// The printable copy of one case (plan D15): one sheet in the paper record's layout, in
// English, for the host hospital to file. Header facts on top, the page in the middle, then
// events, totals, the checklist pauses, the controlled-drug lines, what is missing, corrections
// and the signature.
//
// Round 2: drips with the totals a person entered, the line that says where the patient went
// and who took over, and "Paper pages: 2, kept in the chart". A short case prints as a list of
// its entries, not as the page. A record with none of these prints exactly as before.
//
// It is the element react-to-print copies, so it holds only what belongs on paper: no buttons,
// nothing that relies on a print-only style. A long case continues on a further stretch of
// columns below the first, as a second sheet of the paper form would.
//
// English whole, whatever language the screen is in: the build does not mark this file, and
// the caller gives it the record's own wording.
// i18n-auto: off
// Type (design-system Phase 10): the print roles in points from @firstline/shared/theme, in
// Inter (the wrapper in AnesthesiaCaseView carries the font classes into the print frame).
// The smallest text is a label (8 pt), so the sheet may be drawn down to 7/8 of its size
// (SMALLEST_SHEET_SCALE) and nothing on paper goes under 7 pt.
"use client";

import React from "react";
import { ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import {
  DRIP_TOTAL_KEY_LINE,
  SHORT_CASE_MISSING_NOTE,
  asaClassText,
  assessmentLines,
  RECORD_ENGLISH,
  readyLine,
  type CaseView,
  type InfusionLine,
} from "@firstline/shared/anesthesia";
import { printPaper, printRoleStyle, type PrintRoleName } from "@firstline/shared/theme";
import { pageStretches } from "@/lib/anesthesia/pageLayout";
import { paperPagesPrintLine } from "@/lib/anesthesia/paperPagesView";
import { AnesthesiaPageGrid, PAGE_KEY_LINE } from "./AnesthesiaPageGrid";
import { KeyFactsPrintLine } from "./KeyFacts";

export interface PrintPatient {
  name: string;
  recordNumber?: string | null;
  /** Date of birth as shown on the chart. */
  born?: string | null;
}

export interface PrintSheetProps {
  view: CaseView;
  patient: PrintPatient;
  weightLine: string;
  allergyLine: string;
  organization: string;
  /** "19 Dec 2026 16:02", when the sheet was made. */
  printedAt: string;
  /** Usable width in pixels: about 1030 for A4 on its side, about 700 upright. */
  width?: number;
  /** Below 1, the whole sheet is drawn that much smaller (a long record on one page). */
  scale?: number;
  /** How many paper pages the case has in the chart. Left out or 0: the sheet says nothing of them. */
  paperPageCount?: number;
}

/** One drip on one line: "14:10 7 ml/h for 25 min; 14:35 11 ml/h for 35 min · Stopped 15:10 · total 13 ml (typed)". */
export function dripPrintLine(drip: InfusionLine): string {
  const rates = drip.rates.map((r) => `${r.time} ${r.rate}${r.ranFor ? ` for ${r.ranFor}` : ""}`).join("; ");
  const totals = drip.stops.map((s) => (drip.stops.length > 1 ? `total at ${s.time}: ${s.total}` : `total: ${s.total}`));
  return [drip.startNote ?? "", rates, drip.stopped, ...totals].filter(Boolean).join(" · ");
}

/** Holds an 8 pt caps section title ("FLUIDS AND LOSSES") on one line. */
const LABEL_WIDTH = 136;
const TOTAL_WIDTH = 74;
/** Narrowest column that still holds a dose: below this the page is cut into stretches. */
const MIN_COLUMN = 26;

/** Size and line height of a print role, in points; the weight stays with each element. */
function size(role: PrintRoleName): React.CSSProperties {
  const { fontSize, lineHeight } = printRoleStyle(role);
  return { fontSize, lineHeight };
}

const box: React.CSSProperties = { border: `1px solid ${printPaper.rule}`, borderRadius: 4, padding: "3px 6px", breakInside: "avoid" };
const title: React.CSSProperties = {
  ...size("label"),
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: printPaper.muted,
  marginBottom: 2,
};
/** Page furniture (the key line, when it was printed): label size, regular weight. */
const furniture: React.CSSProperties = { ...size("label"), color: printPaper.muted };

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span style={{ color: printPaper.muted }}>{`${label}: `}</span>
      <span>{value}</span>
    </div>
  );
}

export function AnesthesiaPrintSheet({
  view,
  patient,
  weightLine,
  allergyLine,
  organization,
  printedAt,
  width = 1030,
  scale = 1,
  paperPageCount = 0,
}: PrintSheetProps) {
  const { header, assessment } = view;
  const short = view.short ?? null;
  const paperLine = paperPagesPrintLine(paperPageCount);
  const listed = view.entries.filter((e) => !e.struck);
  const room = width - LABEL_WIDTH - TOTAL_WIDTH - 2;
  const stretches = pageStretches(view.page, Math.max(6, Math.floor(room / MIN_COLUMN)));
  const inUse = header.monitors.filter((m) => m.inUse).map((m) => m.label);
  const notInUse = header.monitors.filter((m) => !m.inUse);
  const struck = view.entries.filter((e) => e.struck);
  const addenda = view.entries.filter((e) => e.addendum && !e.struck);
  const events = view.page.events;
  const assessed = assessment ? assessmentLines(assessment).filter((l) => l.value !== "not recorded") : [];
  const who = [patient.name, patient.recordNumber ? `Record no. ${patient.recordNumber}` : "", patient.born ? `Born ${patient.born}` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      data-anesthesia-print-sheet
      data-scale={scale}
      // A fixed sheet of values, times and a time axis: left to right in every language.
      dir="ltr"
      style={{
        width,
        zoom: scale === 1 ? undefined : scale,
        color: printPaper.text,
        background: printPaper.background,
        ...size("bodyDense"),
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `2px solid ${printPaper.text}`, paddingBottom: 2 }}>
        <div>
          <span style={{ ...size("title"), fontWeight: 700 }}>Anesthesia record</span>
          <span style={{ color: printPaper.muted }}>{`  ${organization}`}</span>
        </div>
        <div style={{ ...size("section"), fontWeight: 600 }}>{who}</div>
      </div>

      <KeyFactsPrintLine assessment={assessment} style={{ ...box, fontWeight: 600 }} labelStyle={{ color: printPaper.muted, fontWeight: 400 }} />

      <div style={{ display: "grid", gridTemplateColumns: short ? "1.25fr 1.6fr 1.25fr" : "1.25fr 1.6fr 1.25fr 1.3fr", gap: 4 }}>
        {short ? (
          <div style={box} data-print-short-case>
            <div style={title}>Short case</div>
            <div style={{ fontWeight: 700 }}>{header.operation}</div>
            <Fact label="Kind" value={short.kind} />
            <Fact label="Date" value={header.day} />
            <Fact label="Where" value={short.where ?? "not recorded"} />
            <Fact label="Started" value={short.started ?? "not charted"} />
            <Fact label="Ended" value={short.ended ?? "not charted"} />
          </div>
        ) : (
        <div style={box}>
          <div style={title}>Operation</div>
          <div style={{ fontWeight: 700 }}>{header.operation}</div>
          <Fact label="Date" value={header.day} />
          <Fact label="Technique" value={header.technique} />
          <Fact label="Staffing" value={header.mode} />
          {header.hospital && <Fact label="Hospital" value={header.hospital} />}
        </div>
        )}
        <div style={box}>
          <div style={title}>Patient and assessment before</div>
          <Fact label="Weight" value={weightLine} />
          <div>{allergyLine}</div>
          {assessment ? (
            <>
              {assessed
                .filter((l) => l.label !== "ASA class" && l.label !== "Consent")
                .map((l) => (
                  <Fact key={l.label} label={l.label} value={l.value} />
                ))}
              <div>
                {[
                  asaClassText(assessment) ? `ASA class ${asaClassText(assessment)}` : "",
                  assessment.consentNoted ? "Consent noted" : "Consent not noted",
                  readyLine(assessment),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </>
          ) : (
            <div>No assessment before on the record.</div>
          )}
        </div>
        <div style={box}>
          <div style={title}>People</div>
          {header.staff.length === 0 && <div>Nobody named on the case.</div>}
          {header.staff.map((s) => (
            <div key={s.id} style={s.struck ? { textDecoration: "line-through", color: printPaper.muted } : undefined}>
              {`${s.role}: ${s.name} (${s.when})`}
            </div>
          ))}
          {header.watcherNote && <div style={{ fontWeight: 700 }}>{header.watcherNote}</div>}
          <Fact label="Charted by" value={header.chartedBy} />
        </div>
        {!short && (
        <div style={box}>
          <div style={title}>Monitors</div>
          <Fact label="In use" value={inUse.length > 0 ? inUse.join(", ") : "none"} />
          {notInUse.map((m) => (
            <div key={m.key}>{`Not in use: ${m.label}${m.reason ? ` (${m.reason})` : " (no reason given)"}`}</div>
          ))}
        </div>
        )}
      </div>

      {short && (
        // A short case prints as a list of what was charted, oldest first, not as the page.
        <div style={box} data-print-short-entries>
          <div style={title}>Entries</div>
          {listed.length === 0 && <div>Nothing charted.</div>}
          <div style={{ columnCount: listed.length > 10 ? 2 : 1, columnGap: 14 }}>
            {listed.map((e) => (
              <div key={`${e.table}:${e.id}`} style={{ breakInside: "avoid" }}>
                <span style={{ fontWeight: 600 }}>{`${e.time}  `}</span>
                <span>{e.text}</span>
                <span style={{ color: printPaper.muted }}>{` (${e.by})`}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!short && stretches.map((s, i) => (
        <div key={i} style={{ breakInside: "avoid" }}>
          {stretches.length > 1 && <div style={title}>{`Part ${i + 1} of ${stretches.length}: ${s.label}`}</div>}
          <AnesthesiaPageGrid
            reader={RECORD_ENGLISH}
            page={s.page}
            columnWidth={Math.floor(room / Math.max(1, s.page.columns.length))}
            compact
            scroll={false}
            labelWidth={LABEL_WIDTH}
            totalWidth={TOTAL_WIDTH}
          />
        </div>
      ))}
      {!short && <div style={furniture}>{PAGE_KEY_LINE}</div>}

      {view.infusions && (
        <div style={box} data-print-drips>
          <div style={title}>Drips</div>
          {view.infusions.map((drip) => (
            <div key={drip.id} style={{ breakInside: "avoid" }}>
              <span style={{ fontWeight: 600 }}>{`${drip.drug}${drip.detail ? ` (${drip.detail})` : ""}: `}</span>
              <span>{dripPrintLine(drip)}</span>
            </div>
          ))}
          <div style={furniture}>{DRIP_TOTAL_KEY_LINE}</div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: short ? "1fr 1.35fr 1.35fr" : "1.15fr 1fr 1.35fr 1.35fr", gap: 4, alignItems: "start" }}>
        {!short && (
        <div style={box}>
          <div style={title}>Events</div>
          {events.length === 0 && <div>None charted.</div>}
          <div style={{ columnCount: events.length > 8 ? 2 : 1, columnGap: 10 }}>
            {events.map((e, i) => (
              <div key={i} style={{ breakInside: "avoid" }}>
                <span style={{ fontWeight: 600 }}>{`${e.time}  ${e.mark}  `}</span>
                <span>{e.label}</span>
              </div>
            ))}
          </div>
        </div>
        )}

        <div style={box}>
          <div style={title}>Totals</div>
          {view.totals.drugs.length === 0 && view.totals.fluids.length === 0 && !view.totals.drips && <div>Nothing charted.</div>}
          {view.totals.drugs.map((t) => (
            <div key={t.id}>{`${t.label}: ${t.total}${t.routes.length > 0 ? ` (${t.routes.join(", ")})` : ""}`}</div>
          ))}
          {view.totals.fluids.map((t) => (
            <div key={t.id}>{`${t.label}: ${t.total}`}</div>
          ))}
          {view.totals.drips?.map((t) => (
            <div key={t.id} data-print-drip-total>{`${t.label}: ${t.total}`}</div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {!short && (
          <div style={box}>
            <div style={title}>Checklist pauses</div>
            {view.pauses
              .filter((p) => !p.struck)
              .map((p) => (
                <div key={p.key}>
                  {p.time === null ? `${p.title}: not done` : `${p.title}: ${p.summary} at ${p.time}${p.by ? `, ${p.by}` : ""}`}
                </div>
              ))}
          </div>
          )}
          {view.controlledDrugs.length > 0 && (
            <div style={box}>
              <div style={title}>Controlled drugs</div>
              {view.controlledDrugs.map((c) => (
                <div key={c.id} style={c.struck ? { textDecoration: "line-through", color: printPaper.muted } : undefined}>
                  {[
                    `${c.time} ${c.drug}`,
                    c.drawnUp ? `drawn up ${c.drawnUp}` : "",
                    c.given ? `given ${c.given}` : c.drip ? "no dose given" : "none given",
                    c.drip ? `drip ${c.drip}` : "",
                    c.wasted ? `wasted ${c.wasted}` : "",
                    c.witness ? `witness ${c.witness}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={box}>
            <div style={title}>Missing from the record</div>
            {view.missing.length === 0 ? <div>Nothing is listed as missing.</div> : view.missing.map((m) => <div key={m.key}>{`– ${m.text}`}</div>)}
            {short && <div style={furniture}>{`The short case's list: ${SHORT_CASE_MISSING_NOTE.toLowerCase()}.`}</div>}
          </div>
          {(struck.length > 0 || addenda.length > 0) && (
            <div style={box}>
              <div style={title}>Corrections and addenda</div>
              {struck.map((e) => (
                <div key={`${e.table}:${e.id}`}>
                  <span style={{ textDecoration: "line-through" }}>{`${e.time} ${e.text}`}</span>
                  <span>{` (${e.struckNote ?? "struck through"}${e.replacedBy ? `; replaced by ${e.replacedBy.time} ${e.replacedBy.text}` : ""})`}</span>
                </div>
              ))}
              {addenda.map((e) => (
                <div key={`a:${e.table}:${e.id}`}>{`Added after signing: ${e.time} ${e.text} (${e.by})`}</div>
              ))}
            </div>
          )}
          {(view.after || paperLine) && (
            <div style={box} data-print-after>
              <div style={title}>After the case</div>
              {view.after?.all.length === 0 && <div>Every entry was struck through.</div>}
              {view.after?.all.map((h) => (
                <div key={h.id}>
                  <span style={{ fontWeight: 600 }}>{`${h.time}  `}</span>
                  <span>{h.text}</span>
                </div>
              ))}
              {paperLine && <div data-print-paper-pages>{paperLine}</div>}
            </div>
          )}
          <div style={{ ...box, borderColor: printPaper.text }}>
            <div style={title}>Signature</div>
            <div style={{ fontWeight: 700 }}>{header.signed}</div>
          </div>
        </div>
      </div>

      <div style={furniture}>
        {`Printed ${printedAt}. Times are on the clock of the computer that printed this sheet. A record of what was charted; it carries no advice.`}
      </div>
      <div style={furniture} data-print-beta-note>
        {ANESTHESIA_BETA_PRINT_NOTE}
      </div>
    </div>
  );
}

export default AnesthesiaPrintSheet;
