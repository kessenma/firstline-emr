// apps/mobile/src/utils/accountKind.ts
//
// Two stored account types compared with each other (a filter's choice with a person's type,
// the type an account has with the one a switch offers). Comparing them as texts would tell a
// clinician stored as `Doctor` from one stored as `Clinician`, the word after the cutover
// (plan docs/features/specialties-and-demo-entry, D23), so the comparison goes through the
// shared helper. Whether ONE type is a clinician or triage is asked of isClinician() and
// isTriage() in @firstline/shared/user directly.

import { isClinician } from '@firstline/shared/user';

/** True when both are clinicians (under either stored word), or both are the same word. */
export function sameAccountKind(a: unknown, b: unknown): boolean {
  if (isClinician(a) || isClinician(b)) return isClinician(a) && isClinician(b);
  return typeof a === 'string' && a !== '' && a === b;
}
