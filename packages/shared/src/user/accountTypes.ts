// @firstline/shared/user — the stored account words, and the only place they are written.
//
// An account is stored as one of two words (the Postgres `account_type` enum): the one for
// people who treat patients, and `Triage`. The first is `Doctor` today and becomes `Clinician`
// in the cutover (docs/features/specialties-and-demo-entry, D22 and D23). So that the rename is
// one line here, nothing else in packages/shared/src or apps/web spells either word as a value:
// code asks isClinician() or isTriage(), writes CLINICIAN or TRIAGE, and types with
// StoredAccountType (apps/web/lib/accountWords.guard.test.ts fails otherwise).
//
// The rule every caller relies on: a word these helpers do not know is neither a clinician nor
// triage. It gets no clinician right and opens no chart.

/** The word stored today for an account that treats patients. Writers store this one. */
export const CLINICIAN = 'Doctor' as const;

/** The word stored for a triage account. */
export const TRIAGE = 'Triage' as const;

/**
 * Every word that is, or will be, stored for a clinician. Readers accept all of them, from before
 * the rename, so a comparison can never be left on the old word.
 */
export const CLINICIAN_WORDS: readonly string[] = ['Doctor', 'Clinician'];

/** What the database can store today, in the enum's order. */
export const STORED_ACCOUNT_TYPES = [CLINICIAN, TRIAGE] as const;
export type StoredAccountType = (typeof STORED_ACCOUNT_TYPES)[number];

/**
 * A third word some forms and sessions carry. The database's enum does not hold it, so no
 * account has it; it is neither a clinician nor triage.
 */
export const EVAC = 'Evac' as const;

/** What a session says for a stored word this code does not know. */
export const UNKNOWN_ACCOUNT_TYPE = 'Unknown' as const;

/** The account types a session can carry. */
export type SessionAccountType =
  | StoredAccountType
  | typeof EVAC
  | typeof UNKNOWN_ACCOUNT_TYPE;

/** True for an account that treats patients, under the word stored today or after the rename. */
export function isClinician(accountType: unknown): boolean {
  return typeof accountType === 'string' && CLINICIAN_WORDS.includes(accountType);
}

/** True for a triage account. */
export function isTriage(accountType: unknown): boolean {
  return accountType === TRIAGE;
}

/** True for a clinician or a triage account: the two kinds of account there are. */
export function isKnownAccountType(accountType: unknown): boolean {
  return isClinician(accountType) || isTriage(accountType);
}

/** True for a word the database stores today: what a writer may be handed. */
export function isStoredAccountType(accountType: unknown): accountType is StoredAccountType {
  return accountType === CLINICIAN || accountType === TRIAGE;
}

/**
 * The account type a session shows for a stored one. A clinician is given as the word stored
 * today, whichever word the row holds; a word nobody knows is given as "Unknown", never as
 * triage.
 */
export function sessionAccountType(stored: unknown): SessionAccountType {
  if (isClinician(stored)) return CLINICIAN;
  if (isTriage(stored)) return TRIAGE;
  if (stored === EVAC) return EVAC;
  return UNKNOWN_ACCOUNT_TYPE;
}
