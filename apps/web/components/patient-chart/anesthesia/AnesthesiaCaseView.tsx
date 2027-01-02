// apps/web/components/patient-chart/anesthesia/AnesthesiaCaseView.tsx
// Opens one case on the chart: loads its record, shows it read-only (CaseRecordView) and prints
// it as one sheet in the paper layout (AnesthesiaPrintSheet, plan D15).
//
// Printing goes through react-to-print, as the chart's export does. The sheet is its own
// element that holds only what belongs on paper; it sits in a wrapper that is not shown on
// screen, and the wrapper is not part of what is copied to the printer.
//
// The element that is copied carries the font classes (`fontVariables`, `print-fonts`): the
// print frame has none of the page's <html> classes, and without the font variables the frame
// falls back to the system face instead of Inter (design-system Phase 10).
//
// Round 2: the case's paper pages are the chart's photos that name it (PaperPages), and the
// person who took over after the case carries a lead's label when they hold one on the case's
// mission. The label is read from the mission's Cases settings, as the case lists read it; when
// that read is refused or fails, the name shows without a label and nothing else changes.
"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { currentI18n } from "@firstline/shared/i18n";
import { SHEET_WIDTH, sheetScale } from "@/lib/anesthesia/pageLayout";
import {
  caseView,
  dayAndClock,
  isShortCase,
  type AnesthesiaAssessmentRow,
  type CaseRecordResponse,
  type CaseTemplateRow,
  type DrugListRow,
} from "@firstline/shared/anesthesia";
import { Button } from "@/components/ui/button";
import { fontVariables } from "@/app/fonts";
import { getSettings } from "@/components/my-cases/casesApi";
import { paperPagesOf, type ChartPhoto } from "@/lib/anesthesia/paperPagesView";
import type { MarkerOfPerson } from "@firstline/shared/my-cases";
import { usePatientDashboard } from "../PatientViewModelContext";
import { PaperPages } from "./PaperPages";
import { printWithFonts } from "@/lib/print/printWithFonts";
import { fetchCaseRecord } from "./anesthesiaApi";
import { CaseRecordView } from "./CaseRecordView";
import { AnesthesiaPrintSheet, type PrintPatient } from "./AnesthesiaPrintSheet";

export interface AnesthesiaCaseViewProps {
  caseId: string;
  templates: readonly CaseTemplateRow[];
  /** The organization's drug list; empty means the built-in one. */
  drugs: readonly DrugListRow[];
  patientAssessments: readonly AnesthesiaAssessmentRow[];
  weightKg: number | null;
  weightLine: string;
  allergyLine: string;
  /** The same two lines in the record's own English, for the printed sheet. Left out: the lines above. */
  printWeightLine?: string;
  printAllergyLine?: string;
  patient: PrintPatient;
  organization: string;
  /** The viewer's account may write to the record: it may add a paper page. */
  mayWrite?: boolean;
  onBack: () => void;
}

/** One sheet of A4 upright, for a short case: a list, not the page. */
export const SHORT_CASE_PRINT_PAGE_STYLE =
  "@page { size: A4 portrait; margin: 12mm; }\n* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\nbody { margin: 0; background: #fff; }";
/** The room on a sheet of A4 upright inside those margins, in CSS pixels. */
export const SHORT_SHEET_WIDTH = 700;

/** One sheet of A4 on its side. */
export const CASE_PRINT_PAGE_STYLE =
  "@page { size: A4 landscape; margin: 9mm; }\n* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\nbody { margin: 0; background: #fff; }";

export function AnesthesiaCaseView(props: AnesthesiaCaseViewProps) {
  const { caseId, templates, drugs, patientAssessments, weightKg, weightLine, allergyLine, patient, organization, mayWrite = false, onBack } = props;
  const { photos } = usePatientDashboard();
  const reader = currentI18n();
  const [record, setRecord] = useState<CaseRecordResponse | null>(null);
  const [leads, setLeads] = useState<readonly MarkerOfPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    let live = true;
    setRecord(null);
    setError(null);
    fetchCaseRecord(caseId)
      .then((r) => live && setRecord(r))
      .catch((e) => live && setError(e instanceof Error ? e.message : "The case could not be loaded."));
    return () => {
      live = false;
    };
  }, [caseId]);

  // The markers of the case's mission, asked only when someone with an account took over. A
  // label for that name and nothing else: a refusal leaves the name as it is.
  const missionId = record?.case.missionId ?? null;
  const namesAnAccount = (record?.handoffs ?? []).some((h) => h.receiverUserId);
  useEffect(() => {
    let live = true;
    setLeads(null);
    if (!missionId || !namesAnAccount) return;
    getSettings(missionId)
      .then((s) => live && setLeads(s.roles))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [missionId, namesAnAccount]);

  const view = useMemo(
    () => (record ? caseView({ response: record, templates, drugs, patientAssessments, weightKg, nowMs: Date.now(), leads, reader }) : null),
    [record, templates, drugs, patientAssessments, weightKg, leads, reader],
  );
  // The sheet is printed in English for the host hospital (plan D15), whatever language the
  // screen is in: it gets the record's own wording, never the reader's.
  const printView = useMemo(
    () =>
      !record || !view || reader.lang === "en"
        ? view
        : caseView({ response: record, templates, drugs, patientAssessments, weightKg, nowMs: Date.now(), leads }),
    [record, view, templates, drugs, patientAssessments, weightKg, leads, reader],
  );
  const short = record ? isShortCase(record.case) : false;
  const sheetWidth = short ? SHORT_SHEET_WIDTH : SHEET_WIDTH;
  const paperPageCount = useMemo(() => paperPagesOf(photos as ChartPhoto[], caseId).length, [photos, caseId]);

  // The sheet is laid out off screen at its paper width, so its height can be measured and a
  // long record drawn a little smaller to stay on one page.
  useLayoutEffect(() => {
    const sheet = sheetRef.current?.firstElementChild as HTMLElement | null;
    if (!sheet) return;
    // The box on screen includes the scale already applied: divide it out.
    const natural = sheet.getBoundingClientRect().height / (Number(sheet.dataset.scale) || 1);
    const next = sheetScale(natural);
    if (next !== scale) setScale(next);
  }, [view, scale]);

  const print = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: record ? `anesthesia_${record.case.operation.replace(/[^a-z0-9]+/gi, "_").slice(0, 40)}` : "anesthesia",
    pageStyle: short ? SHORT_CASE_PRINT_PAGE_STYLE : CASE_PRINT_PAGE_STYLE,
    // Prints once the frame has loaded Inter (lib/print/printWithFonts.ts).
    print: (frame) => printWithFonts(frame),
  });

  return (
    <div className="flex flex-col gap-4" data-anesthesia-case-view>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          All cases
        </Button>
        <Button type="button" size="sm" onClick={() => print()} disabled={!view} data-anesthesia-print>
          <Printer className="mr-2 h-4 w-4" />
          Print
        </Button>
      </div>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {!view && !error && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the case…
        </div>
      )}
      {view && record && (
        <CaseRecordView
          view={view}
          weightLine={weightLine}
          allergyLine={allergyLine}
          paperPages={<PaperPages patientId={record.case.patientId} caseId={caseId} signedAt={record.case.signedAt} mayAdd={mayWrite} />}
        />
      )}
      {printView && (
        // Not shown on screen. Only the sheet inside is handed to the printer.
        <div style={{ position: "fixed", left: -20000, top: 0, visibility: "hidden", pointerEvents: "none" }} aria-hidden>
          <div ref={sheetRef} className={`${fontVariables} print-fonts`} style={{ width: sheetWidth }}>
            <AnesthesiaPrintSheet
              view={printView}
              patient={patient}
              weightLine={props.printWeightLine ?? weightLine}
              allergyLine={props.printAllergyLine ?? allergyLine}
              organization={organization}
              printedAt={dayAndClock(new Date().toISOString())}
              width={sheetWidth}
              scale={short ? 1 : scale}
              paperPageCount={paperPageCount}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default AnesthesiaCaseView;
