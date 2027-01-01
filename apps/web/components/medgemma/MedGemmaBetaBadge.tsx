// apps/web/components/medgemma/MedGemmaBetaBadge.tsx
//
// The Beta mark of a MedGemma request (the "look first" flag): the same small badge as the other
// Beta marks, with its sentence as the browser's own tooltip and for screen readers. Kept here
// rather than borrowed from the anesthesia record, so MedGemma does not depend on a module's
// screens (lib/modules.guard.test.ts).
import { BETA_BADGE_LABEL } from "@firstline/shared/beta-features";

const badge =
  "inline-flex shrink-0 items-center rounded-full border border-foreground/40 bg-muted px-2 py-0.5 text-xs font-semibold text-foreground";

/** With `note` null the badge is the word alone. */
export function MedGemmaBetaBadge({ note, className = "" }: { note: string | null; className?: string }) {
  return (
    <span data-beta-badge className={`${badge} ${className}`} {...(note ? { title: note, "aria-label": `${BETA_BADGE_LABEL}: ${note}` } : {})}>
      {BETA_BADGE_LABEL}
    </span>
  );
}
