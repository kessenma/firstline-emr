// apps/web/components/patient-chart/anesthesia/BetaBadge.tsx
// The "Beta" mark of the anesthesia record: a small badge that says, on hover or tap, that the
// record has not yet been reviewed by an anesthesiologist. The words are in
// @firstline/shared/beta-features (betaNotes.ts), shared with the phone.
"use client";

import React from "react";
import { ANESTHESIA_BETA_NOTE, BETA_BADGE_LABEL } from "@firstline/shared/beta-features";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/**
 * Hover shows the sentence as the browser's own tooltip; a tap or click opens it beside the
 * badge. A click never reaches what the badge sits on (a section header that opens and closes).
 */
export function BetaBadge({ className = "" }: { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={ANESTHESIA_BETA_NOTE}
          aria-label={ANESTHESIA_BETA_NOTE}
          onClick={stop}
          data-beta-badge
          className={`inline-flex shrink-0 items-center rounded-full border border-foreground/40 bg-muted px-2 py-0.5 text-xs font-semibold text-foreground ${className}`}
        >
          {BETA_BADGE_LABEL}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3 text-sm" onClick={stop}>
        {ANESTHESIA_BETA_NOTE}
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
      {ANESTHESIA_BETA_NOTE}
    </p>
  );
}

export default BetaBadge;
