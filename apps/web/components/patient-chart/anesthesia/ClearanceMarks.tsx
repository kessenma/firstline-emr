// apps/web/components/patient-chart/anesthesia/ClearanceMarks.tsx
// The two clearances beside the patient's status (plan D16): "Triage: cleared" and
// "Anesthesia: ready", with who and when, and what the organization still asks for before the
// status can be set to "Pre-Op / Cleared". Shown only while the anesthesia record is switched on.
//
// The marks are read from the server; the rules are in @firstline/shared/anesthesia
// (webClearance.ts). "Anesthesia: ready" is never set here: it follows the newest assessment.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";
import {
  CLEARANCE_MARK_TEXT,
  CLEARED_STATUS,
  canGiveTriageMark,
  dayAndClock,
  surgeryClearanceLabel,
  type ClearanceMark,
  type PatientClearanceResponse,
} from "@firstline/shared/anesthesia";
import { Button } from "@/components/ui/button";
import { fetchClearance, saveTriageMark } from "./anesthesiaApi";

const CHANGED_EVENT = "firstline:anesthesia-clearance-changed";

/** Tell every clearance strip on the page to read the marks again (after an assessment is saved). */
export function announceClearanceChange(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED_EVENT));
}

function Mark({ yes, text, detail, needed }: { yes: boolean; text: string; detail: string; needed: boolean }) {
  const Icon = yes ? CheckCircle2 : Circle;
  return (
    <div
      className={`flex min-w-0 items-start gap-2 rounded-md border px-3 py-2 ${
        yes
          ? "border-emerald-600/50 bg-emerald-50 text-emerald-950 dark:border-emerald-500/50 dark:bg-emerald-950/40 dark:text-emerald-100"
          : "border-border bg-muted text-foreground"
      }`}
      data-clearance-mark={yes ? "yes" : "no"}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold">{text}</span>
        <span className="text-xs opacity-80">{detail}</span>
        {!needed && <span className="text-xs opacity-80">Not asked for before surgery here.</span>}
      </div>
    </div>
  );
}

const markNames = (marks: readonly ClearanceMark[]) => marks.map((m) => `"${CLEARANCE_MARK_TEXT[m].yes}"`).join(" and ");

export function ClearanceMarksView({
  clearance,
  canMark,
  busy,
  onTriageMark,
}: {
  clearance: PatientClearanceResponse;
  canMark: boolean;
  busy: boolean;
  onTriageMark: (cleared: boolean) => void;
}) {
  const { triage, anesthesia, rule, needed, missing } = clearance;
  const cleared = clearance.status !== null && triage.fromStatus;
  const triageDetail = triage.fromStatus
    ? "From the status."
    : triage.markedAt
      ? `${triage.cleared ? "Given" : "Taken back"}${triage.markedByName ? ` by ${triage.markedByName}` : ""}, ${dayAndClock(triage.markedAt)}.`
      : "Not given yet.";
  const anesthesiaDetail = anesthesia.assessmentId
    ? `Newest assessment${anesthesia.byName ? ` by ${anesthesia.byName}` : ""}, ${dayAndClock(anesthesia.at)}.`
    : "No assessment yet.";

  return (
    <section
      aria-label="Clearances before surgery"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
      data-clearance-marks
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">Clearances before surgery</h3>
        <span className="text-sm text-muted-foreground">{`Status: ${clearance.status ?? "not set"}`}</span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Mark
          yes={triage.cleared}
          text={triage.cleared ? CLEARANCE_MARK_TEXT.triage.yes : CLEARANCE_MARK_TEXT.triage.no}
          detail={triageDetail}
          needed={needed.includes("triage")}
        />
        <Mark
          yes={anesthesia.ready}
          text={anesthesia.ready ? CLEARANCE_MARK_TEXT.anesthesia.yes : CLEARANCE_MARK_TEXT.anesthesia.no}
          detail={anesthesiaDetail}
          needed={needed.includes("anesthesia")}
        />
      </div>
      {rule !== "triage" && (
        <p className="text-sm text-muted-foreground" data-clearance-rule>
          {`This organization asks for: ${surgeryClearanceLabel(rule).toLowerCase()}. `}
          {cleared
            ? "The patient is past this step."
            : missing.length > 0
              ? `Still missing before the status can be set to ${CLEARED_STATUS}: ${markNames(missing)}.`
              : `Everything asked for is in. The status can now be set to ${CLEARED_STATUS}.`}
        </p>
      )}
      {clearance.triageMarkByHand && canMark && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onTriageMark(!triage.cleared)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {triage.cleared ? "Take back the triage mark" : "Mark triage cleared"}
          </Button>
          <span className="text-xs text-muted-foreground">Triage says so here, because the status waits for the anesthesia assessment.</span>
        </div>
      )}
    </section>
  );
}

/** Loads the marks of one patient and keeps them fresh after a change elsewhere on the chart. */
export function ClearanceMarks({ patientId }: { patientId: string }) {
  const { data: session } = useSession();
  const [clearance, setClearance] = useState<PatientClearanceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!patientId) return;
    try {
      setClearance(await fetchClearance(patientId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The clearances could not be loaded.");
    }
  }, [patientId]);

  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED_EVENT, again);
    return () => window.removeEventListener(CHANGED_EVENT, again);
  }, [load]);

  const onTriageMark = async (cleared: boolean) => {
    setBusy(true);
    try {
      setClearance(await saveTriageMark(patientId, cleared));
      setError(null);
      announceClearanceChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The mark could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  if (!clearance) {
    return error ? <p className="text-sm text-red-700 dark:text-red-400">{error}</p> : null;
  }
  const user = session?.user as { accountType?: string; isAdmin?: boolean } | undefined;
  return (
    <div className="flex flex-col gap-1">
      <ClearanceMarksView
        clearance={clearance}
        canMark={canGiveTriageMark(user?.accountType, user?.isAdmin)}
        busy={busy}
        onTriageMark={onTriageMark}
      />
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

export default ClearanceMarks;
