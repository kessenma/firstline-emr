// apps/mobile/src/utils/myCases/startChoice.ts
// "Peri-Op / In Surgery" on the phone (D7, Q26): joining a care team or picking a case no longer
// moves a patient to In Surgery; starting a case does. Choosing that status starts the patient's
// case of today through POST /api/my-cases/patients/{id}/start, which also makes today's case
// when there is none (contract: Round 2, Start or make today's case), as the web's status menu.
// Without a connection nothing changes and the person is told why.
// Pure: no React Native imports.

export const IN_SURGERY = 'Peri-Op / In Surgery';

export const START_NEEDS_CONNECTION =
  "Starting the case needs a connection to the server. Nothing was changed: try again when you're online.";

export type StartOutcome =
  /** Today's case started on the server (`made`: it was made first); the status follows by sync. */
  | { kind: 'started'; caseId: string | null; made: boolean }
  /** Nothing changed; `message` says why. */
  | { kind: 'not_started'; message: string };

/** What to tell the person after the start route answered (status 0 = no connection). */
export function outcomeOfStart(answer: { status: number; error?: string; data?: { made?: boolean; case?: { id?: string } } }): StartOutcome {
  if (answer.status >= 200 && answer.status < 300) {
    return { kind: 'started', caseId: answer.data?.case?.id ?? null, made: answer.data?.made === true || answer.status === 201 };
  }
  if (answer.status === 0) return { kind: 'not_started', message: START_NEEDS_CONNECTION };
  return { kind: 'not_started', message: answer.error || "The case couldn't be started." };
}

/** The alert after a start: title and text. */
export function startedWords(outcome: Extract<StartOutcome, { kind: 'started' }>): [string, string] {
  return outcome.made
    ? ['Case made and started', "The patient had no case today, so one was made. The patient is now Peri-Op / In Surgery; the list updates when the phone syncs."]
    : ['Case started', "Today's case started. The patient is now Peri-Op / In Surgery; the list updates when the phone syncs."];
}
