// apps/web/components/patient-chart/anesthesia/AnesthesiaCaseView.tsx
// Opens one case on the chart: loads its record, shows it read-only (CaseRecordView) and prints
// it as one sheet in the paper layout (AnesthesiaPrintSheet, plan D15).
//
// Printing goes through react-to-print, as the chart's export does. The sheet is its own
// element that holds only what belongs on paper; it sits in a wrapper that is not shown on
// screen, and the wrapper is not part of what is copied to the printer.
"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { currentI18n } from "@firstline/shared/i18n";
import { SHEET_WIDTH, sheetScale } from "@/lib/anesthesia/pageLayout";
import {
  caseView,
  dayAndClock,
  type AnesthesiaAssessmentRow,
  type CaseRecordResponse,
  type CaseTemplateRow,
  type DrugListRow,
} from "@firstline/shared/anesthesia";
import { Button } from "@/components/ui/button";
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
  onBack: () => void;
}

/** One sheet of A4 on its side. */
export const CASE_PRINT_PAGE_STYLE =
  "@page { size: A4 landscape; margin: 9mm; }\n* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\nbody { margin: 0; }";

export function AnesthesiaCaseView(props: AnesthesiaCaseViewProps) {
  const { caseId, templates, drugs, patientAssessments, weightKg, weightLine, allergyLine, patient, organization, onBack } = props;
  const reader = currentI18n();
  const [record, setRecord] = useState<CaseRecordResponse | null>(null);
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

  const view = useMemo(
    () => (record ? caseView({ response: record, templates, drugs, patientAssessments, weightKg, nowMs: Date.now(), reader }) : null),
    [record, templates, drugs, patientAssessments, weightKg, reader],
  );
  // The sheet is printed in English for the host hospital (plan D15), whatever language the
  // screen is in: it gets the record's own wording, never the reader's.
  const printView = useMemo(
    () =>
      !record || !view || reader.lang === "en"
        ? view
        : caseView({ response: record, templates, drugs, patientAssessments, weightKg, nowMs: Date.now() }),
    [record, view, templates, drugs, patientAssessments, weightKg, reader],
  );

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
    pageStyle: CASE_PRINT_PAGE_STYLE,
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
      {view && <CaseRecordView view={view} weightLine={weightLine} allergyLine={allergyLine} />}
      {printView && (
        // Not shown on screen. Only the sheet inside is handed to the printer.
        <div style={{ position: "fixed", left: -20000, top: 0, visibility: "hidden", pointerEvents: "none" }} aria-hidden>
          <div ref={sheetRef} style={{ width: SHEET_WIDTH }}>
            <AnesthesiaPrintSheet
              view={printView}
              patient={patient}
              weightLine={props.printWeightLine ?? weightLine}
              allergyLine={props.printAllergyLine ?? allergyLine}
              organization={organization}
              printedAt={dayAndClock(new Date().toISOString())}
              width={SHEET_WIDTH}
              scale={scale}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default AnesthesiaCaseView;
