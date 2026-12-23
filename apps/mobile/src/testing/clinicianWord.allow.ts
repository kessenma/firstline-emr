// apps/mobile/src/testing/clinicianWord.allow.ts
// The texts in the phone app that still say "doctor" on purpose, and the places that print an
// account type as it is stored on purpose (see src/config/__tests__/clinicianWord.guard.test.ts,
// which fails for a text that is not listed here and for an entry that no longer exists).
//
// `text` is the text, or a part of it that is enough to tell it apart within the file.
// `kind` says which rule keeps it:
//   stored     a value that is stored, sent or compared. Stored values do not change; where
//              people read one, a display map gives the word.
//   physician  it means a physician, not the kind of account.
//
// Kyle's answer to Q40 was "Change everything, including the prescription", so there is no
// kind for texts a patient reads: those say "clinician" too.

export type AllowedKind = 'stored' | 'physician';

export interface AllowedDoctorText {
  file: string;
  text: string;
  kind: AllowedKind;
  why: string;
}

const THREAD = 'apps/mobile/src/screens/messages/threads/useThreadDetailViewModel.ts';
const SYSTEM_GROUP =
  "Compared with the stored title (internal_message_threads.title) to tell a system group chat, which can't be left; never shown. People read the title through groupChatTitleWord().";

export const ALLOWED_DOCTOR_TEXTS: readonly AllowedDoctorText[] = [
  { file: THREAD, text: 'All Doctors', kind: 'stored', why: SYSTEM_GROUP },
  { file: THREAD, text: 'All Triage and Doctors', kind: 'stored', why: SYSTEM_GROUP },
];

/** Places that print an account type as stored, on purpose. None today. */
export const ALLOWED_RAW_ACCOUNT_TYPES: readonly AllowedDoctorText[] = [];
