// apps/web/components/patient-chart/anesthesia/AssessmentCard.tsx
// One stored assessment, read-only: its lines, then Ready or not with who and when. A struck
// one (replaced by a correction) is drawn struck through and says who struck it.
"use client";

import React from "react";
import {
  READY_LABEL,
  NOT_READY_LABEL,
  assessmentLines,
  dayAndClock,
  type AnesthesiaAssessmentRow,
} from "@firstline/shared/anesthesia";

export function AssessmentCard({ row, heading }: { row: AnesthesiaAssessmentRow; heading?: string }) {
  const struck = row.status === "entered_in_error";
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border border-border p-3 ${struck ? "bg-muted/50" : "bg-card"}`}
      data-assessment={row.id}
      data-assessment-struck={struck ? "yes" : "no"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{heading ?? "Assessment"}</span>
        <span
          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
            row.ready && !struck
              ? "border-emerald-600/50 bg-emerald-50 text-emerald-950 dark:border-emerald-500/50 dark:bg-emerald-950/40 dark:text-emerald-100"
              : "border-border bg-muted text-foreground"
          }`}
        >
          {row.ready ? READY_LABEL : NOT_READY_LABEL}
        </span>
      </div>
      <dl className={`grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-[160px_1fr] ${struck ? "text-muted-foreground line-through" : "text-foreground"}`}>
        {assessmentLines(row).map((line) => (
          <React.Fragment key={line.label}>
            <dt className="text-sm text-muted-foreground">{line.label}</dt>
            <dd className="text-sm">{line.value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {`${row.authorName || "Unknown"}, ${dayAndClock(row.happenedAt)}.`}
        {struck ? ` Struck through${row.struckByName ? ` by ${row.struckByName}` : ""}${row.struckAt ? `, ${dayAndClock(row.struckAt)}` : ""}: a newer assessment replaced it.` : ""}
      </p>
    </div>
  );
}

export default AssessmentCard;
