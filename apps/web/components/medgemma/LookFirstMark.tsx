"use client";
// apps/web/components/medgemma/LookFirstMark.tsx
//
// The "look first" mark on a patient's row and card (docs/features/medgemma/telehealth.md,
// request (d)): a small neutral label and the Beta badge. No reason, no colour of urgency, no
// priority: it only says read this form first. The sentence behind the badge says what it is and
// that a patient without the mark is not checked as safe.
import { LOOK_FIRST_WORDS } from "@firstline/shared/medgemma";
import { MedGemmaBetaBadge } from "./MedGemmaBetaBadge";
import { useIsLookFirst } from "./useLookFirst";

/** Pure view (tested with renderToStaticMarkup). */
export function LookFirstMarkView({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} data-look-first>
      <span className="inline-flex shrink-0 items-center rounded-full border border-foreground/40 px-2 py-0.5 text-xs font-semibold text-foreground">
        {LOOK_FIRST_WORDS.mark}
      </span>
      <MedGemmaBetaBadge note={LOOK_FIRST_WORDS.note} />
    </span>
  );
}

/** The mark when this patient carries it (LookFirstContext), nothing otherwise. */
export function LookFirstMark({ patientId, className }: { patientId: string | number | null | undefined; className?: string }) {
  return useIsLookFirst(patientId) ? <LookFirstMarkView className={className} /> : null;
}
