/**
 * Words the docs use for beta features, in one place: the <BetaNote> callout
 * (components/beta.tsx) and the Markdown copies of pages (lib/code-refs-markdown.ts) both read
 * them. What Beta means is explained once, on the Beta features page.
 *
 * The anesthesia record has a mark of its own since 1 Jan 2027: "In review" in place of "Beta"
 * (the app's words are in packages/shared/src/beta-features/betaNotes.ts). The admin section
 * and this page are still called Beta features.
 */

/** The page that explains what Beta means and lists the beta features. */
export const BETA_FEATURES_PATH = "/admin/beta-features/";

export const BETA_LABEL = "Beta";

/** The word on the anesthesia record's badge, as in the app. */
export const IN_REVIEW_LABEL = "In review";

/** Where the Beta features page explains the anesthesia record's own mark. */
export const IN_REVIEW_PATH = "/admin/beta-features/#in-review";

/** The note that opens every page about the anesthesia record. */
export const ANESTHESIA_BETA_NOTE =
  "In review. The anesthesia record is built from research and has not yet been reviewed by an anesthesiologist. It is off until an admin switches it on.";

export const BETA_FEATURES_LINK_TEXT = "What Beta means";

export const IN_REVIEW_LINK_TEXT = "What In review means";
