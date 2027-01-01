// packages/shared/src/beta-features/betaNotes.ts
// Words shown about beta features, kept here so the web app and the phone say the same thing.
//
// 1. The anesthesia record is marked wherever it shows, until an anesthesiologist has looked it
//    over (Kyle, Dec 2026): a small badge, one sentence behind it, and one line at the foot of
//    the printed page. Since 1 Jan 2027 its badge reads "In review", not "Beta": "Beta" read
//    like "the software won't work". The admin section is still called Beta Features, and a
//    feature without words of its own still gets the plain word "Beta".
// 2. On the public demo the anesthesia record is always on, and its switch is locked: one
//    visitor switching it off would switch it off for everyone.
//
// No imports on purpose: client components and the demo seed both read this file.

/** The plain word on a badge: for a beta feature that has no word of its own. */
export const BETA_BADGE_LABEL = 'Beta';

/** The word on the anesthesia record's badge. Do not reword: Kyle's word (1 Jan 2027). */
export const ANESTHESIA_BADGE_LABEL = 'In review';

/**
 * What the badge says when hovered or tapped, and the line under a case's header.
 * Do not reword: Kyle's sentence (1 Jan 2027).
 */
export const ANESTHESIA_BETA_NOTE = 'Built from research. Not yet reviewed by an anesthesiologist.';

/**
 * The sentence behind the badge beside a feature's name in the admin list. Only the anesthesia
 * record has one; any other feature gets the badge with its word alone.
 */
export function betaNoteFor(key: string): string | null {
  return key === 'anesthesia_record' ? ANESTHESIA_BETA_NOTE : null;
}

/**
 * The word on the badge beside a feature's name (the admin lists of Beta features and of
 * modules). Only the anesthesia record has a word of its own; any other feature gets "Beta".
 */
export function betaBadgeLabelFor(key: string): string {
  return key === 'anesthesia_record' ? ANESTHESIA_BADGE_LABEL : BETA_BADGE_LABEL;
}

/**
 * The word on a badge that stands beside a sentence (Start here): the anesthesia record's word
 * beside its own sentence, the plain word beside any other.
 */
export function betaBadgeLabelBeside(note: string | null | undefined): string {
  return note === ANESTHESIA_BETA_NOTE ? ANESTHESIA_BADGE_LABEL : BETA_BADGE_LABEL;
}

/** The one small line at the foot of the printed page. Do not reword (1 Jan 2027). */
export const ANESTHESIA_BETA_PRINT_NOTE = "Recorded with Firstline's anesthesia record (in review).";

/**
 * Beta features a demo server has switched on for every visitor (keys of BETA_FEATURES; the
 * test beside this file checks each is one). The demo seed writes their switches, and no visitor
 * can change them.
 */
export const BETA_FEATURES_ON_IN_DEMO: readonly string[] = ['anesthesia_record'];

export function isAlwaysOnInDemo(key: string): boolean {
  return BETA_FEATURES_ON_IN_DEMO.includes(key);
}

/** Shown beside a locked switch on a demo. Do not reword. */
export const ALWAYS_ON_IN_DEMO_NOTE = 'Always on in the demo.';
