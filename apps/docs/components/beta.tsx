import Link from "next/link";
import type { ReactNode } from "react";
import { Callout } from "fumadocs-ui/components/callout";
import {
  ANESTHESIA_BETA_NOTE,
  BETA_FEATURES_LINK_TEXT,
  BETA_FEATURES_PATH,
  BETA_LABEL,
} from "@/lib/beta";

/**
 * Marks for features that are still Beta in the app. A feature marked Beta in the app is marked
 * Beta in the docs; what that means is explained once, on the Beta features page.
 *
 *   ## Anesthesia record <Beta />      a small badge beside a heading, a table cell or a name
 *   <BetaNote />                       the callout that opens every page about the anesthesia record
 *   <BetaNote>Another sentence.</BetaNote>   the same callout for another beta feature
 */
export function Beta() {
  return (
    <span className="not-prose ms-1.5 inline-flex items-center rounded-full border border-fd-foreground/40 bg-fd-muted px-2 py-0.5 align-middle text-xs font-semibold leading-none text-fd-foreground">
      {BETA_LABEL}
    </span>
  );
}

export function BetaNote({ children }: { children?: ReactNode }) {
  return (
    <Callout type="warn">
      {children ?? ANESTHESIA_BETA_NOTE}{" "}
      <Link href={BETA_FEATURES_PATH}>{BETA_FEATURES_LINK_TEXT}</Link>
    </Callout>
  );
}
