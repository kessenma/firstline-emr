import Link from "next/link";
import type { ReactNode } from "react";
import { Callout } from "fumadocs-ui/components/callout";
import {
  ANESTHESIA_BETA_NOTE,
  BETA_FEATURES_LINK_TEXT,
  BETA_FEATURES_PATH,
  BETA_LABEL,
  IN_REVIEW_LABEL,
  IN_REVIEW_LINK_TEXT,
  IN_REVIEW_PATH,
} from "@/lib/beta";

/**
 * Marks for features that are still being tried in the app. A feature carries the same mark
 * here as in the app; what the marks mean is explained once, on the Beta features page.
 *
 *   ## Anesthesia record <InReview />  the anesthesia record's own badge ("In review"), beside a
 *                                      heading, a table cell or a name
 *   ## Another feature <Beta />        the plain badge, for a beta feature without a word of its own
 *   <BetaNote />                       the callout that opens every page about the anesthesia record
 *   <BetaNote>Another sentence.</BetaNote>   the same callout for another beta feature
 */
const BADGE =
  "not-prose ms-1.5 inline-flex items-center rounded-full border border-fd-foreground/40 bg-fd-muted px-2 py-0.5 align-middle text-xs font-semibold leading-none text-fd-foreground";

export function InReview() {
  return <span className={BADGE}>{IN_REVIEW_LABEL}</span>;
}

export function Beta() {
  return (
    <span className={BADGE}>{BETA_LABEL}</span>
  );
}

export function BetaNote({ children }: { children?: ReactNode }) {
  return (
    <Callout type="warn">
      {children ?? ANESTHESIA_BETA_NOTE}{" "}
      {children ? (
        <Link href={BETA_FEATURES_PATH}>{BETA_FEATURES_LINK_TEXT}</Link>
      ) : (
        <Link href={IN_REVIEW_PATH}>{IN_REVIEW_LINK_TEXT}</Link>
      )}
    </Callout>
  );
}
