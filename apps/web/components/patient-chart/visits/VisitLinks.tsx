// apps/web/components/patient-chart/visits/VisitLinks.tsx
"use client";
// Small pieces other chart sections use to point at visits: the visit picker on the note and
// prescription forms, the visit tag on a note, and a call's visit in the call history. Clicking
// a visit opens it in the Visits section.
import { VISIT_CONTEXT, shown } from "@/lib/i18n/labels";
import { t } from "@firstline/shared/i18n";
import React from "react";
import { CalendarCheck } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOptionalVisits } from "./VisitsContext";
import { STATUS_LABELS, linkableVisits, visitLabel } from "./visitsHelpers";

const NO_VISIT = "none";

/** Visit picker for the note and prescription forms. `value` null = no visit. */
export function NoteVisitPicker({
  value,
  onChange,
  id = "note-visit",
}: {
  value: string | null;
  onChange: (visitId: string | null) => void;
  id?: string;
}) {
  const visits = useOptionalVisits();
  if (!visits) return null;
  const options = linkableVisits(visits.encounters);
  // A note can point at a visit the list no longer shows (removed): keep it selectable.
  const known = value === null || options.some((v) => v.id === value);
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>Visit</Label>
      <Select value={value ?? NO_VISIT} onValueChange={(v) => onChange(v === NO_VISIT ? null : v)}>
        <SelectTrigger id={id} aria-label="Visit">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_VISIT}>No visit</SelectItem>
          {!known && value && <SelectItem value={value}>A removed visit</SelectItem>}
          {options.map((v) => (
            <SelectItem key={v.id} value={v.id}>
              {visitLabel(v)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** "Visit: 12 Dec 2026 · In person" on a note; opens the visit. Nothing when the note has none. */
export function NoteVisitTag({ encounterId, className = "" }: { encounterId?: string | null; className?: string }) {
  const visits = useOptionalVisits();
  if (!visits || !encounterId) return null;
  const visit = visits.encounters.find((v) => v.id === encounterId);
  if (!visit) return null;
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        visits.focusVisit(visit.id);
      }}
      aria-label={t("Open visit {visit}", { visit: visitLabel(visit, false) })}
    >
      <CalendarCheck className="h-3.5 w-3.5" aria-hidden />
      {t("Visit: {visit}", { visit: visitLabel(visit, false) })}
    </button>
  );
}

/** A call's visit in the call history ("Visit · Finished"); opens it. */
export function CallVisitLink({ callId }: { callId: string }) {
  const visits = useOptionalVisits();
  if (!visits) return null;
  const visit = visits.encounters.find((v) => v.videoCallSessionId === callId);
  if (!visit) return null;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline"
      onClick={() => visits.focusVisit(visit.id)}
      aria-label={t("Open the visit for this call ({status})", { status: shown(STATUS_LABELS[visit.status], VISIT_CONTEXT) })}
    >
      <CalendarCheck className="h-3.5 w-3.5" aria-hidden />
      {t("Visit · {status}", { status: shown(STATUS_LABELS[visit.status] ?? visit.status, VISIT_CONTEXT) })}
    </button>
  );
}
