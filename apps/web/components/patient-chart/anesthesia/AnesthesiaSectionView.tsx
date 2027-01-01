// apps/web/components/patient-chart/anesthesia/AnesthesiaSectionView.tsx
// The Anesthesia section of the web chart, shown only while the beta feature is switched on.
// It lists the patient's cases, opens one read-only, and holds the assessment before: the
// newest one, a form for a doctor, and the ones a correction replaced. Above them: asking for
// anesthesia (RequestCard.tsx).
//
// Cases are charted on the phone; the web reads them. The web writes the assessment and the
// request for anesthesia, nothing else.
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { currentI18n } from "@firstline/shared/i18n";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import {
  READ_ONLY_MESSAGE,
  byHappened,
  canWriteAnesthesia,
  caseListLine,
  chartAllergyLine,
  chartWeightLine,
  chartWeightOf,
  newestAssessment,
  type AnesthesiaAssessmentRow,
  type CaseTemplateRow,
  type DrugListRow,
  type SurgicalCaseRow,
} from "@firstline/shared/anesthesia";
import { Button } from "@/components/ui/button";
import { useOrg } from "@/components/org/OrgProvider";
import { dobDisplay } from "@/lib/patients/dobDisplay";
import { usePatientDashboard } from "../PatientViewModelContext";
import { useOptionalClinicalLists } from "../clinical-lists/ClinicalListsContext";
import { useOptionalVisits } from "../visits/VisitsContext";
import { fetchAssessments, fetchCases, fetchDrugList, fetchTemplates } from "./anesthesiaApi";
import { AnesthesiaCaseView } from "./AnesthesiaCaseView";
import { AssessmentCard } from "./AssessmentCard";
import { AssessmentForm } from "./AssessmentForm";
import { ClearanceMarks, announceClearanceChange } from "./ClearanceMarks";
import { RequestCard } from "./RequestCard";

const card = "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground";

export function AnesthesiaSectionView({ patientId }: { patientId: string }) {
  const { data: session } = useSession();
  const org = useOrg();
  const { patientViewModel } = usePatientDashboard();
  const visits = useOptionalVisits();
  const lists = useOptionalClinicalLists();

  const [cases, setCases] = useState<SurgicalCaseRow[] | null>(null);
  const [assessments, setAssessments] = useState<AnesthesiaAssessmentRow[]>([]);
  const [templates, setTemplates] = useState<CaseTemplateRow[]>([]);
  // The organization's drug list: a drug it marked as an antibiotic counts in a case's Missing list.
  const [drugs, setDrugs] = useState<DrugListRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);

  const load = useCallback(async () => {
    if (!patientId) return;
    try {
      const [c, a, t, d] = await Promise.all([fetchCases(patientId), fetchAssessments(patientId), fetchTemplates(), fetchDrugList()]);
      setCases(c.cases);
      setAssessments(a.entries);
      setTemplates(t.templates);
      setDrugs(d.drugs);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The anesthesia record could not be loaded.");
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const patient = patientViewModel?.patient;
  const weight = useMemo(
    () =>
      chartWeightOf(
        { value: patient?.weightValue, unit: patient?.weightUnit },
        (visits?.observations ?? []).filter((o) => o.code === VITAL_SIGNS.weight.code),
      ),
    [patient?.weightValue, patient?.weightUnit, visits?.observations],
  );
  // For the screen, in the reader's language; for the printed sheet, the record's own English.
  const reader = currentI18n();
  const weightLine = chartWeightLine(weight, reader);
  const allergyLine = chartAllergyLine(lists?.items ?? [], reader);
  const newest = newestAssessment(assessments);
  const earlier = byHappened(assessments.filter((a) => a.id !== newest?.id)).reverse();
  const mayWrite = canWriteAnesthesia((session?.user as { accountType?: string } | undefined)?.accountType);
  // Until the assessments are in, nobody can tell a first assessment from a correction: the
  // button waits, so a correction is never saved as a second, separate assessment.
  const loaded = cases !== null;

  if (openCaseId) {
    return (
      <div className="p-4">
        <AnesthesiaCaseView
          caseId={openCaseId}
          templates={templates}
          drugs={drugs}
          patientAssessments={assessments}
          weightKg={weight?.kg ?? null}
          weightLine={weightLine}
          allergyLine={allergyLine}
          printWeightLine={chartWeightLine(weight)}
          printAllergyLine={chartAllergyLine(lists?.items ?? [])}
          patient={{
            name: [patient?.firstName, patient?.lastName].filter(Boolean).join(" ") || "Patient",
            recordNumber: patientViewModel?.getPrimaryDetails().recordNumber ?? null,
            born: patient?.dob ? dobDisplay(patient.dob) : null,
          }}
          organization={org.displayName}
          mayWrite={mayWrite}
          onBack={() => setOpenCaseId(null)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-4" data-anesthesia-section>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      <ClearanceMarks patientId={patientId} />

      <RequestCard patientId={patientId} />

      <section className={card} data-anesthesia-before>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-foreground">Before: assessment</h3>
          {mayWrite && loaded && !formOpen && (
            <Button type="button" size="sm" onClick={() => setFormOpen(true)} data-assessment-open>
              {newest ? "Correct the assessment" : "New assessment"}
            </Button>
          )}
        </div>
        {!mayWrite && <p className="text-xs text-muted-foreground">{READ_ONLY_MESSAGE}</p>}
        {formOpen ? (
          <AssessmentForm
            patientId={patientId}
            replaces={newest}
            weightLine={weightLine}
            allergyLine={allergyLine}
            onCancel={() => setFormOpen(false)}
            onSaved={() => {
              setFormOpen(false);
              announceClearanceChange();
              void load();
            }}
          />
        ) : newest ? (
          <AssessmentCard row={newest} heading="The newest assessment" />
        ) : loaded ? (
          <p className="text-sm text-muted-foreground">No assessment yet.</p>
        ) : (
          !error && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          )
        )}
        {!formOpen && earlier.length > 0 && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="w-fit text-sm text-primary underline-offset-4 hover:underline"
              onClick={() => setShowEarlier((v) => !v)}
            >
              {showEarlier ? "Hide the earlier ones" : `Show the earlier ones (${earlier.length})`}
            </button>
            {showEarlier && earlier.map((row) => <AssessmentCard key={row.id} row={row} heading="An earlier assessment" />)}
          </div>
        )}
      </section>

      <section className={card} data-anesthesia-cases>
        <h3 className="text-lg font-semibold text-foreground">Cases</h3>
        {cases === null && !error && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}
        {cases !== null && cases.length === 0 && (
          <p className="text-sm text-muted-foreground">No case yet. A case is started and charted in the phone app.</p>
        )}
        {cases !== null && cases.length > 0 && (
          <ul className="flex flex-col">
            {cases.map((c) => {
              const line = caseListLine(c, reader);
              return (
                <li key={c.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setOpenCaseId(c.id)}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-accent hover:text-accent-foreground"
                    data-anesthesia-case={c.id}
                  >
                    <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-[2fr_1fr_1.5fr_1fr_1.5fr]">
                      <span className="text-sm font-semibold">{line.operation}</span>
                      <span className="text-sm">{line.day}</span>
                      <span className="text-sm">{line.short ? `Short case · ${line.short}` : line.mode}</span>
                      <span className="text-sm">{line.status}</span>
                      <span className="text-sm">{`Charted by ${line.chartedBy}`}</span>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default AnesthesiaSectionView;
