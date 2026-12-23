// apps/web/components/patient-chart/visits/LatestVitalsCard.tsx
"use client";
// Dashboard card on Patient Info: the last visit's date and the latest value of each vital.
// The BMI worked out from a visit's height and weight is shown beside the typed BMI field,
// which stays on the patient row (D3, Q75).
import { t } from "@firstline/shared/i18n";
import { VISIT_CONTEXT, shown } from "@/lib/i18n/labels";
import React from "react";
import { AlertTriangle, HeartPulse } from "lucide-react";
import { useOptionalVisits } from "./VisitsContext";
import { useUnitSystem } from "@/hooks/useUnitSystem";
import { MeasureValue } from "@/components/units/MeasureValue";
import { Clinical } from "@firstline/shared/i18n/react";
import {
  CLASS_LABELS,
  formatNumber,
  formatObservationValue,
  formatVisitDate,
  isMeasureVital,
  isObservationOutsideRange,
  latestVitals,
  latestVisitBmi,
} from "./visitsHelpers";

export function LatestVitalsCard({ typedBmi, onOpenVisits }: { typedBmi?: string | null; onOpenVisits?: () => void }) {
  const visits = useOptionalVisits();
  const { unitSystem } = useUnitSystem();
  if (!visits) return null;
  const { encounters, observations, loading } = visits;
  const last = encounters[0] ?? null;
  const latest = latestVitals(observations);
  const withBmi = latestVisitBmi(encounters, observations);
  const typed = typedBmi?.trim() || null;

  return (
    <section
      aria-labelledby="latest-vitals-heading"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="latest-vitals-heading" className="flex items-center gap-2 text-lg font-semibold">
          <HeartPulse className="h-5 w-5 text-primary" aria-hidden />
          Latest vitals
        </h3>
        <span className="text-sm text-muted-foreground">
          {loading && !last
            ? "Loading..."
            : last
              ? t("Last visit: {when} · {kind}", { when: formatVisitDate(last.startAt), kind: shown(CLASS_LABELS[last.class] ?? last.class, VISIT_CONTEXT) })
              : "No visits yet"}
        </span>
      </div>
      {latest.length === 0 ? (
        <p className="text-sm text-muted-foreground">No vitals recorded.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {latest.map(({ key, obs }) => {
            const flag = isObservationOutsideRange(obs);
            return (
              <div key={key} className="flex flex-col">
                <dt className="text-xs text-muted-foreground">{shown(obs.text)}</dt>
                <dd
                  className={`flex items-center gap-1 font-medium ${flag ? "text-amber-600" : "text-foreground"}`}
                  title={formatVisitDate(obs.effectiveAt)}
                >
                  {flag && <AlertTriangle className="h-3.5 w-3.5" aria-label="Outside the usual range" />}
                  {isMeasureVital(key) && obs.valueNum != null ? (
                    <MeasureValue value={obs.valueNum} unit={obs.unit} system={unitSystem} fallback={formatObservationValue(obs)} />
                  ) : (
                    <Clinical>{formatObservationValue(obs)}</Clinical>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border pt-2 text-sm">
        <span>
          <span className="text-muted-foreground">BMI (typed): </span>
          <span className="font-medium">{typed ?? "not entered"}</span>
        </span>
        <span>
          <span className="text-muted-foreground">BMI (worked out): </span>
          <span className="font-medium">
            {withBmi?.bmi != null ? <Clinical>{`${formatNumber(withBmi.bmi)} kg/m²`}</Clinical> : "needs height and weight in one visit"}
          </span>
          {withBmi?.bmi != null && (
            <span className="text-muted-foreground">{` · ${t("visit of {when}", { when: formatVisitDate(withBmi.visit.startAt, false) })}`}</span>
          )}
        </span>
        {onOpenVisits && (
          <button type="button" className="ml-auto text-sm text-primary underline-offset-4 hover:underline" onClick={onOpenVisits}>
            All visits
          </button>
        )}
      </div>
    </section>
  );
}

export default LatestVitalsCard;
