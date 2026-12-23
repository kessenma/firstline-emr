// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx
// The printable copy of one case (plan D15): one sheet in the paper record's layout, in
// English, for the host hospital to file. Header facts on top, the page in the middle, then
// events, totals, the checklist pauses, the controlled-drug lines, what is missing, corrections
// and the signature.
//
// It is the element react-to-print copies, so it holds only what belongs on paper: no buttons,
// nothing that relies on a print-only style. A long case continues on a further stretch of
// columns below the first, as a second sheet of the paper form would.
//
// English whole, whatever language the screen is in: the build does not mark this file, and
// the caller gives it the record's own wording.
// i18n-auto: off
"use client";

import React from "react";
import { ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import {
  asaClassText,
  assessmentLines,
  RECORD_ENGLISH,
  readyLine,
  type CaseView,
} from "@firstline/shared/anesthesia";
import { pageStretches } from "@/lib/anesthesia/pageLayout";
import { AnesthesiaPageGrid, PAGE_KEY_LINE } from "./AnesthesiaPageGrid";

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
}

const LABEL_WIDTH = 112;
const TOTAL_WIDTH = 74;
/** Narrowest column that still holds a dose: below this the page is cut into stretches. */
const MIN_COLUMN = 26;

const box: React.CSSProperties = { border: "1px solid #999", borderRadius: 4, padding: "3px 6px" };
const title: React.CSSProperties = {
  fontSize: 8,
  fontWeight: 700,
  letterSpacing: 0.4,
  textTransform: "uppercase",
  color: "#555",
  marginBottom: 2,
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span style={{ color: "#555" }}>{`${label}: `}</span>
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
}: PrintSheetProps) {
  const { header, assessment } = view;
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
        color: "#111",
        background: "#fff",
        fontFamily: "Helvetica, Arial, sans-serif",
        fontSize: 9,
        lineHeight: 1.22,
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "2px solid #111", paddingBottom: 2 }}>
        <div>
          <span style={{ fontSize: 14, fontWeight: 700 }}>Anesthesia record</span>
          <span style={{ color: "#555" }}>{`  ${organization}`}</span>
        </div>
        <div style={{ fontSize: 10.5, fontWeight: 600 }}>{who}</div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 2.1fr 1.1fr 1.1fr", gap: 4 }}>
        <div style={box}>
          <div style={title}>Operation</div>
          <div style={{ fontWeight: 700 }}>{header.operation}</div>
          <Fact label="Date" value={header.day} />
          <Fact label="Technique" value={header.technique} />
          <Fact label="Staffing" value={header.mode} />
          {header.hospital && <Fact label="Hospital" value={header.hospital} />}
        </div>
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
            <div key={s.id} style={s.struck ? { textDecoration: "line-through", color: "#666" } : undefined}>
              {`${s.role}: ${s.name} (${s.when})`}
            </div>
          ))}
          {header.watcherNote && <div style={{ fontWeight: 700 }}>{header.watcherNote}</div>}
          <Fact label="Charted by" value={header.chartedBy} />
        </div>
        <div style={box}>
          <div style={title}>Monitors</div>
          <Fact label="In use" value={inUse.length > 0 ? inUse.join(", ") : "none"} />
          {notInUse.map((m) => (
            <div key={m.key}>{`Not in use: ${m.label}${m.reason ? ` (${m.reason})` : " (no reason given)"}`}</div>
          ))}
        </div>
      </div>

      {stretches.map((s, i) => (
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
      <div style={{ color: "#555", fontSize: 8.5 }}>{PAGE_KEY_LINE}</div>

      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr 1.35fr 1.35fr", gap: 4, alignItems: "start" }}>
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

        <div style={box}>
          <div style={title}>Totals</div>
          {view.totals.drugs.length === 0 && view.totals.fluids.length === 0 && <div>Nothing charted.</div>}
          {view.totals.drugs.map((t) => (
            <div key={t.id}>{`${t.label}: ${t.total}${t.routes.length > 0 ? ` (${t.routes.join(", ")})` : ""}`}</div>
          ))}
          {view.totals.fluids.map((t) => (
            <div key={t.id}>{`${t.label}: ${t.total}`}</div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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
          {view.controlledDrugs.length > 0 && (
            <div style={box}>
              <div style={title}>Controlled drugs</div>
              {view.controlledDrugs.map((c) => (
                <div key={c.id} style={c.struck ? { textDecoration: "line-through", color: "#666" } : undefined}>
                  {[
                    `${c.time} ${c.drug}`,
                    c.drawnUp ? `drawn up ${c.drawnUp}` : "",
                    c.given ? `given ${c.given}` : "none given",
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
          <div style={{ ...box, borderColor: "#111" }}>
            <div style={title}>Signature</div>
            <div style={{ fontWeight: 700 }}>{header.signed}</div>
          </div>
        </div>
      </div>

      <div style={{ color: "#555", fontSize: 8 }}>
        {`Printed ${printedAt}. Times are on the clock of the computer that printed this sheet. A record of what was charted; it carries no advice.`}
      </div>
      <div style={{ color: "#555", fontSize: 8 }} data-print-beta-note>
        {ANESTHESIA_BETA_PRINT_NOTE}
      </div>
    </div>
  );
}

export default AnesthesiaPrintSheet;
