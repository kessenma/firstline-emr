// apps/mobile/src/utils/patientIntakeMessages.ts
//
// Admin → Telegram Intake Messages: the two texts the patient bot sends when a new patient
// starts a chat (the intake message) and after they finish (the confirmation). Same setting
// and same rules as the web admin's Patient Intake section
// (apps/web/components/adminDashboard/sections/patient-intake/PatientIntakeView.tsx and
// intakeEditorState.ts): GET/POST /api/admin/{GET,POST}/patient-intake.
//
// - The bot sends the ONE stored intake message to every patient. "Use the default message"
//   puts the stock message of the picked language in the editor (shared list,
//   @firstline/shared/admin `defaultTelegramPrompts`) and saves `mode: 'default'`.
// - After the form, the server sends the admin's own confirmation only when the mode is
//   custom and the text has words; otherwise its built-in thank-you in the patient's language
//   (apps/web/utils/telegram/postRegistrationConfirmation.ts).
// - Opening the stored settings: "default" stays on only when the stored intake message is a
//   stock one; its language is then picked. Anything else opens as the admin's own message.
//
// Pure; tested in __tests__/patientIntakeMessages.test.ts.
import {
  defaultTelegramPrompts,
  INTAKE_PROMPT_LANGUAGES,
  type PatientIntakeConfig,
} from '@firstline/shared/admin';
import type { SupportedLanguage } from '@firstline/shared/constants';

export type IntakeMode = 'default' | 'custom';

export { INTAKE_PROMPT_LANGUAGES };

/** What the editor holds. */
export interface IntakeDraft {
  mode: IntakeMode;
  /** The picked language; only used while `mode` is default. */
  language: SupportedLanguage;
  intakeMessage: string;
  confirmationMessage: string;
  /** "Send a custom confirmation message". Only meaningful in custom mode. */
  customConfirmation: boolean;
}

/** The body of POST /api/admin/POST/patient-intake. */
export interface IntakeSaveBody {
  intakeMessage: string;
  confirmationMessage: string;
  mode: IntakeMode;
}

export interface IntakeSaved {
  draft: IntakeDraft;
  /** Who saved the current texts last, for the "Last saved by" line. */
  updatedBy: string | null;
  updatedAt: string | null;
}

/** One row of "Previous settings". */
export interface IntakeHistoryRow {
  id: string;
  intakeMessage: string;
  confirmationMessage: string;
  modeLabel: 'Default' | 'Custom';
  /** The person's name or email; "Not recorded" when the row names no one. */
  updatedBy: string;
  updatedAt: string | null;
}

const ENGLISH: SupportedLanguage = 'English';

export const EMPTY_INTAKE_DRAFT: IntakeDraft = {
  mode: 'custom',
  language: ENGLISH,
  intakeMessage: '',
  confirmationMessage: '',
  customConfirmation: false,
};

export const EMPTY_INTAKE_SAVED: IntakeSaved = {
  draft: EMPTY_INTAKE_DRAFT,
  updatedBy: null,
  updatedAt: null,
};

/** The language whose stock intake message is exactly `message` (spaces aside), if any. */
export function stockIntakeLanguageOf(message: string | null | undefined): SupportedLanguage | null {
  if (!message) return null;
  const text = message.trim();
  for (const language of INTAKE_PROMPT_LANGUAGES) {
    if (defaultTelegramPrompts.intakeMessage[language].trim() === text) return language;
  }
  return null;
}

/** What the editor opens with for a stored row (the web's intakeEditorState, rule for rule). */
export function intakeDraftFromStored(stored: PatientIntakeConfig | null | undefined): IntakeDraft {
  const intakeMessage = stored?.intakeMessage ?? '';
  const confirmationMessage = stored?.confirmationMessage ?? '';
  const stockLanguage = stockIntakeLanguageOf(intakeMessage);
  const mode: IntakeMode = stored?.mode === 'default' && stockLanguage ? 'default' : 'custom';
  return {
    mode,
    language: stockLanguage ?? ENGLISH,
    intakeMessage,
    confirmationMessage,
    customConfirmation: mode === 'custom' && confirmationMessage.length > 0,
  };
}

function personName(by: PatientIntakeConfig['updatedBy'] | string | null | undefined): string | null {
  if (!by || typeof by !== 'object') return null;
  return [by.firstName, by.lastName].filter(Boolean).join(' ').trim() || by.email || null;
}

function isoOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The settings in use: the newest row (the route lists newest first), or empty ones. */
export function latestIntakeSaved(
  intakes: readonly PatientIntakeConfig[] | null | undefined,
): IntakeSaved {
  const latest = intakes?.[0];
  if (!latest) return EMPTY_INTAKE_SAVED;
  return {
    draft: intakeDraftFromStored(latest),
    updatedBy: personName(latest.updatedBy),
    updatedAt: isoOrNull(latest.updatedAt ?? latest.createdAt),
  };
}

/** Every stored row for "Previous settings", newest first, as the web's table shows them. */
export function intakeHistoryRows(
  intakes: readonly PatientIntakeConfig[] | null | undefined,
): IntakeHistoryRow[] {
  return (intakes ?? []).map(row => ({
    id: row.id,
    intakeMessage: row.intakeMessage ?? '',
    confirmationMessage: row.confirmationMessage ?? '',
    modeLabel: row.mode === 'default' ? 'Default' : 'Custom',
    updatedBy: personName(row.updatedBy) ?? 'Not recorded',
    updatedAt: isoOrNull(row.updatedAt),
  }));
}

/** The stock messages of a language in the draft. */
function withStock(draft: IntakeDraft, language: SupportedLanguage): IntakeDraft {
  return {
    ...draft,
    language,
    intakeMessage: defaultTelegramPrompts.intakeMessage[language],
    confirmationMessage: defaultTelegramPrompts.confirmationMessage[language],
  };
}

/** "Use the default message" on or off. On: the picked language's stock messages. */
export function withDefaultMessage(draft: IntakeDraft, on: boolean): IntakeDraft {
  if (!on) return { ...draft, mode: 'custom' };
  return { ...withStock(draft, draft.language), mode: 'default', customConfirmation: false };
}

/** A language picked. While "default" is on, its stock messages go in the editor. */
export function withLanguage(draft: IntakeDraft, language: SupportedLanguage): IntakeDraft {
  return draft.mode === 'default' ? withStock(draft, language) : { ...draft, language };
}

/** The admin types the intake message: it is their own message from then on. */
export function withIntakeMessage(draft: IntakeDraft, text: string): IntakeDraft {
  return { ...draft, intakeMessage: text, mode: 'custom' };
}

export function withConfirmationMessage(draft: IntakeDraft, text: string): IntakeDraft {
  return { ...draft, confirmationMessage: text, mode: 'custom' };
}

/** "Send a custom confirmation message". Turning it on leaves the default message. */
export function withCustomConfirmation(draft: IntakeDraft, on: boolean): IntakeDraft {
  return on
    ? { ...draft, customConfirmation: true, mode: 'custom' }
    : { ...draft, customConfirmation: false };
}

/**
 * What a save sends. Default: the stock texts as shown. Custom: the admin's texts; with the
 * confirmation switch off the confirmation is sent empty, so the server sends its built-in one
 * (a hidden text is never saved).
 */
export function intakeSaveBody(draft: IntakeDraft): IntakeSaveBody {
  if (draft.mode === 'default') {
    return {
      intakeMessage: draft.intakeMessage,
      confirmationMessage: draft.confirmationMessage,
      mode: 'default',
    };
  }
  return {
    intakeMessage: draft.intakeMessage.trim(),
    confirmationMessage: draft.customConfirmation ? draft.confirmationMessage.trim() : '',
    mode: 'custom',
  };
}

/** Why the draft can't be saved, or null. The server needs an intake message. */
export function intakeDraftProblem(draft: IntakeDraft): string | null {
  return draft.intakeMessage.trim() ? null : 'The intake message is required.';
}

/** True when a save would store something other than what is stored now. */
export function intakeDraftChanged(draft: IntakeDraft, saved: IntakeDraft): boolean {
  const a = intakeSaveBody(draft);
  const b = intakeSaveBody(saved);
  return (
    a.mode !== b.mode ||
    a.intakeMessage !== b.intakeMessage ||
    a.confirmationMessage !== b.confirmationMessage
  );
}

/** The plain preview: what the patient sees in Telegram, in order. */
export interface IntakePreview {
  /** The bot's first message, or a placeholder line when there is none yet. */
  intake: string;
  hasIntake: boolean;
  /** The admin's own confirmation, or null when the built-in one is sent. */
  confirmation: string | null;
}

export const BUILT_IN_CONFIRMATION_NOTE =
  "After the form, the server sends its built-in thank-you in the patient's language, with your organization's name.";

export function intakePreview(draft: IntakeDraft): IntakePreview {
  const body = intakeSaveBody(draft);
  const intake = body.intakeMessage.trim();
  const own = body.mode === 'custom' ? body.confirmationMessage.trim() : '';
  return {
    intake: intake || 'No intake message yet.',
    hasIntake: !!intake,
    confirmation: own || null,
  };
}
