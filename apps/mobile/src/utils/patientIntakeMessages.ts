// apps/mobile/src/utils/patientIntakeMessages.ts
//
// Admin → Telegram Intake Messages: the two texts the patient bot sends when a new patient
// starts a chat (the intake message) and after they finish (the confirmation). Same setting
// as the web admin's Patient Intake section: GET/POST /api/admin/{GET,POST}/patient-intake.
// Pure; tested in __tests__/patientIntakeMessages.test.ts.
import type { PatientIntakeConfig } from '@firstline/shared/admin';

export interface IntakeMessages {
  intakeMessage: string;
  confirmationMessage: string;
}

export interface IntakeMessagesState extends IntakeMessages {
  /** Who saved the current texts last, for the "Last saved by" line. */
  updatedBy: string | null;
  updatedAt: string | null;
}

export const EMPTY_INTAKE_MESSAGES: IntakeMessagesState = {
  intakeMessage: '',
  confirmationMessage: '',
  updatedBy: null,
  updatedAt: null,
};

/** The newest saved texts (the route lists them newest first), or empty ones. */
export function latestIntakeMessages(
  intakes: readonly PatientIntakeConfig[] | null | undefined,
): IntakeMessagesState {
  const latest = intakes?.[0];
  if (!latest) return EMPTY_INTAKE_MESSAGES;
  const by = latest.updatedBy;
  const name = by ? [by.firstName, by.lastName].filter(Boolean).join(' ') || by.email || null : null;
  const at = latest.updatedAt ?? latest.createdAt ?? null;
  return {
    intakeMessage: latest.intakeMessage ?? '',
    confirmationMessage: latest.confirmationMessage ?? '',
    updatedBy: name,
    updatedAt: at ? new Date(at).toISOString() : null,
  };
}

/** Why the texts can't be saved, or null. The server needs an intake message. */
export function intakeMessagesProblem(messages: IntakeMessages): string | null {
  return messages.intakeMessage.trim() ? null : 'The intake message is required.';
}

export function intakeMessagesChanged(a: IntakeMessages, b: IntakeMessages): boolean {
  return a.intakeMessage !== b.intakeMessage || a.confirmationMessage !== b.confirmationMessage;
}
