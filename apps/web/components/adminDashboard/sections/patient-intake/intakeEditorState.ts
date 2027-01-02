// apps/web/components/adminDashboard/sections/patient-intake/intakeEditorState.ts
//
// What the Patient Intake editor shows for the stored settings (GET /api/admin/GET/patient-intake,
// newest row first). The editor shows the stored messages exactly as saved: they are what the
// Telegram bot sends (app/api/telegram-thread/new-thread/route.ts sends `intakeMessage` as is).
// "Default" stays ticked only when the stored message is one of the stock messages; the language
// picker then shows that message's language. A stored message that is not a stock one (written on
// the phone, or by the seed) opens as the admin's own message, so a Save keeps it.

import type { SupportedLanguage } from "@/data/languages.enum";
import { defaultTelegramPrompts } from "./default-telegram-prompts";

export interface StoredIntake {
  intakeMessage?: string | null;
  confirmationMessage?: string | null;
  mode?: string | null;
}

export interface IntakeEditorState {
  mode: "default" | "custom";
  language: SupportedLanguage;
  intakeMessage: string;
  confirmationMessage: string;
  useCustomConfirmation: boolean;
}

const ENGLISH = "English" as SupportedLanguage;

/** The language whose stock intake message is exactly `message`, if any. */
export function stockLanguageOf(message: string | null | undefined): SupportedLanguage | null {
  if (!message) return null;
  const text = message.trim();
  for (const [language, stock] of Object.entries(defaultTelegramPrompts.intakeMessage)) {
    if (stock.trim() === text) return language as SupportedLanguage;
  }
  return null;
}

export function intakeEditorState(stored: StoredIntake | null | undefined): IntakeEditorState {
  const intakeMessage = stored?.intakeMessage ?? "";
  const confirmationMessage = stored?.confirmationMessage ?? "";
  const stockLanguage = stockLanguageOf(intakeMessage);
  const mode = stored?.mode === "default" && stockLanguage ? "default" : "custom";
  return {
    mode,
    language: stockLanguage ?? ENGLISH,
    intakeMessage,
    confirmationMessage,
    useCustomConfirmation: mode === "custom" && confirmationMessage.length > 0,
  };
}
