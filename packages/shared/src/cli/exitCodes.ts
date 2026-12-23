// Docs: https://docs.firstline.care/command-line/automation/
// packages/shared/src/cli/exitCodes.ts
// Exit codes of the `firstline` command (OpenEMR plan, Phase 8 → Commands → Exit codes). Scripts
// and cron jobs branch on these numbers, so they never change meaning; new ones get new numbers.

export const ExitCode = {
  /** Done. */
  Ok: 0,
  /** Failed: a job failed, or something unexpected. */
  Failed: 1,
  /** Usage: bad option, file missing or too large, ambiguous mission, CLI version mismatch. */
  Usage: 2,
  /** Firstline refused the key: not paired, expired, revoked, missing scope, no longer an admin. */
  KeyRefused: 3,
  /** Not found: job, patient, mission. */
  NotFound: 4,
  /** Wrong state (409): a job of the same kind is running, or the job can't do that now. */
  WrongState: 5,
  /** Not set up on the server (503): FHIR_CONNECTION_KEY, object storage, no OpenEMR connection. */
  NotSetUp: 6,
  /** Done with problems: some records refused, not ready or failed (the report says which). */
  DoneWithProblems: 7,
  /** Server unreachable, TLS failure, or 5xx after retries; the resume line is printed. */
  Unreachable: 8,
  /** OpenEMR needs a person: sign in again, certificate changed, client disabled. */
  OpenEmrNeedsPerson: 9,
  /** Needs a decision: possible duplicates; the job waits in Data exchange (CD8, CD16). */
  NeedsDecision: 10,
  /** Interrupted (Ctrl-C); the job is left as it was. */
  Interrupted: 130,
} as const;

export type ExitCodeName = keyof typeof ExitCode;
export type ExitCodeValue = (typeof ExitCode)[ExitCodeName];

/** One line per code, for `--help` and the docs page. */
export const EXIT_CODE_MEANINGS: Readonly<Record<ExitCodeValue, string>> = {
  0: "Done",
  1: "Failed (a job failed, or something unexpected)",
  2: "Usage: bad option, file missing or too large, ambiguous mission, CLI version mismatch",
  3: "Firstline refused the key: not paired, expired, revoked, missing scope, no longer an admin",
  4: "Not found: job, patient, mission",
  5: "Wrong state: a job of the same kind is running, or the job can't do that now",
  6: "Not set up on the server (OpenEMR connection key, object storage, no OpenEMR connection)",
  7: "Done with problems: some records refused, not ready or failed (the report says which)",
  8: "Server unreachable, TLS failure, or server errors after retries; the resume line is printed",
  9: "OpenEMR needs a person: sign in again, certificate changed, client disabled",
  10: "Needs a decision: possible duplicates; the job waits in Data exchange",
  130: "Interrupted (Ctrl-C); the job is left as it was",
};
