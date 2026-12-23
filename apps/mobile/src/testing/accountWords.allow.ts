// apps/mobile/src/testing/accountWords.allow.ts
// The places in the phone app that may spell a stored account word themselves
// (src/config/__tests__/accountWords.guard.test.ts). Each entry is one file, one word and one
// kind of use, with exactly how often and why. A use that is not here fails the guard; so does
// an entry whose count no longer fits.
//
// Kinds: see src/testing/accountWordScan.ts. Before adding an entry, ask isClinician() or
// isTriage(), write CLINICIAN or TRIAGE from @firstline/shared/user, or take a SQL condition
// from src/db/accountTypeSql.ts: an entry is for a text people read that happens to be the
// word, and for a test whose job is to hold the written word.
import { CLINICIAN_WORDS, TRIAGE } from '@firstline/shared/user';
import type { AccountWordKind } from './accountWordScan';

export interface AllowedAccountWord {
  file: string;
  word: string;
  kind: AccountWordKind;
  /** Exactly how many times. One more, or one fewer, fails the guard. */
  count: number;
  why: string;
}

/** The word stored for a clinician until the cutover. */
const D = CLINICIAN_WORDS[0];
const T = TRIAGE;

const READ_WORD_SCAN =
  'The scanner of the word people READ (phase W2) tells a text from the stored value by its spelling, so it has to write it. It decides nothing about accounts.';
const READ_WORD_SCAN_TEST =
  "The W2 scanner's own samples: source lines written out with the stored value in them, to show it is left alone.";

export const ALLOWED_ACCOUNT_WORDS: readonly AllowedAccountWord[] = [
  // Texts people read that happen to be the word for a triage account.
  { file: 'apps/mobile/src/components/admin/sections/existingUsers/ExistingUsersView.tsx', word: T, kind: 'literal', count: 1, why: "The label of the admin's staff filter tab; the tab's key beside it is the constant." },
  { file: 'apps/mobile/src/components/admin/sections/statistics/StatisticsView.tsx', word: T, kind: 'literal', count: 1, why: 'The label of a slice in the account type chart, not a stored value.' },
  { file: 'apps/mobile/src/components/admin/sections/notifications/NotificationsView.tsx', word: T, kind: 'literal', count: 1, why: 'A word in the "sent to" line of a notice, not a stored value.' },
  { file: 'apps/mobile/src/i18n/words.ts', word: T, kind: 'literal', count: 1, why: 'The word people read, marked for translation with msg(). It is never stored, sent or compared: shown() only draws it. The same entry as the web has for lib/i18n/labels.ts.' },
  { file: 'apps/mobile/src/components/tablet/tabletTableColumns.ts', word: T, kind: 'literal', count: 1, why: "The heading of the tablet list's triage note column, not an account type." },
  // The scanner of the read word, and its test.
  { file: 'apps/mobile/src/testing/clinicianWordScan.ts', word: D, kind: 'literal', count: 1, why: READ_WORD_SCAN },
  { file: 'apps/mobile/src/testing/clinicianWordScan.ts', word: D, kind: 'pattern', count: 2, why: READ_WORD_SCAN },
  { file: 'apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts', word: D, kind: 'literal', count: 1, why: READ_WORD_SCAN_TEST },
  { file: 'apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts', word: D, kind: 'quoted', count: 10, why: READ_WORD_SCAN_TEST },
  // A demo role in the wrong case, which is the test's point.
  { file: 'apps/mobile/src/components/demo/__tests__/DemoDoctorEntry.test.tsx', word: D, kind: 'literal', count: 1, why: 'A demo role written with a capital letter, to show the clinician entry is not offered for it. A demo role is not an account type.' },
];
