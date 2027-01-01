// apps/web/components/patient-chart/anesthesia/BetaBadge.tsx
// The mark of the anesthesia record ("In review"): a small badge that says, on hover or tap, that
// the record has not yet been reviewed by an anesthesiologist. The words are in
// @firstline/shared/beta-features (betaNotes.ts), shared with the phone.
"use client";

import React from "react";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { shown } from "@/lib/i18n/labels";

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

const badge =
  "inline-flex shrink-0 items-center rounded-full border border-foreground/40 bg-muted px-2 py-0.5 text-xs font-semibold text-foreground";

/**
 * Hover shows the sentence as the browser's own tooltip; a tap or click opens it beside the
 * badge. A click never reaches what the badge sits on (a section header that opens and closes).
 *
 * `note` is the sentence behind the badge: the anesthesia record's unless another is given.
 * With `null` (a beta feature that has no sentence) the badge is the word alone.
 *
 * `label` is the word on the badge: the anesthesia record's ("In review") unless another is
 * given (the plain "Beta" of a feature that has no word of its own).
 */
export function BetaBadge({
  className = "",
  note = ANESTHESIA_BETA_NOTE,
  label = ANESTHESIA_BADGE_LABEL,
}: {
  className?: string;
  note?: string | null;
  label?: string;
}) {
  if (note === null) {
    return (
      <span data-beta-badge className={`${badge} ${className}`}>
        {shown(label)}
      </span>
    );
  }
  // The sentence in the reader's language when it is one of the marked ones; another feature's
  // own sentence is drawn as given.
  const sentence = shown(note);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" title={sentence} aria-label={`${shown(label)}: ${sentence}`} onClick={stop} data-beta-badge className={`${badge} ${className}`}>
          {shown(label)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3 text-sm" onClick={stop}>
        {sentence}
      </PopoverContent>
    </Popover>
  );
}

/** The badge for a chart section's header: only the Anesthesia section carries one. */
export function ChartSectionBetaBadge({ sectionId }: { sectionId: string }) {
  return sectionId === "anesthesia" ? <BetaBadge className="ml-3" /> : null;
}

/** The sentence itself, as a visible line. */
export function BetaNoteLine({ className = "" }: { className?: string }) {
  return (
    <p className={`text-sm text-muted-foreground ${className}`} data-beta-note>
      {shown(ANESTHESIA_BETA_NOTE)}
    </p>
  );
}

export default BetaBadge;
