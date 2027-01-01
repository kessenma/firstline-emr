// packages/shared/src/constants/patientMachineLine.ts
//
// The one line a patient page in a machine-written language carries (docs/features/languages
// D7, Kyle's answers to Q4 and Q17): a machine translated the text, no person has checked it.
// Shown in the page's language and in English, also next to a consent text.
//
// NOT CONFIRMED: the lines below were written by a machine too (2026-12-24, package
// lang-p6-settings). They are listed in docs/features/languages/drafts-patient-line.md for a
// reader of each language.
import {
  isDraftPatientLanguageOff,
  isMachineWrittenPatientLanguage,
  type MachineWrittenPatientLanguage,
} from "./patientDraftLanguages";

export const PATIENT_MACHINE_LINE_ENGLISH =
  "A machine translated this text. No person has checked it yet. Ask the staff if something is unclear.";

/** The line in each machine-written language. Machine-written itself: not confirmed. */
export const PATIENT_MACHINE_LINES: Readonly<Record<MachineWrittenPatientLanguage, string>> = {
  German:
    "Dieser Text wurde maschinell übersetzt. Noch hat ihn kein Mensch geprüft. Fragen Sie das Personal, wenn etwas unklar ist.",
  Farsi:
    "این متن را ماشین ترجمه کرده است. هنوز هیچ انسانی آن را بررسی نکرده است. اگر چیزی روشن نیست، از کارکنان بپرسید.",
  Pashto:
    "دا متن ماشین ژباړلی دی. تر اوسه کوم انسان نه دی کتلی. که کوم شی روښانه نه وي، له کارکوونکو وپوښتئ.",
  Turkish:
    "Bu metni bir makine çevirdi. Henüz hiçbir kişi kontrol etmedi. Anlaşılmayan bir şey olursa personele sorun.",
  Urdu:
    "اس متن کا ترجمہ مشین نے کیا ہے۔ ابھی تک کسی شخص نے اسے نہیں جانچا۔ اگر کچھ واضح نہ ہو تو عملے سے پوچھیں۔",
  Spanish:
    "Una máquina tradujo este texto. Ninguna persona lo ha revisado todavía. Pregunte al personal si algo no está claro.",
  French:
    "Une machine a traduit ce texte. Personne ne l'a encore vérifié. Demandez au personnel si quelque chose n'est pas clair.",
};

export interface PatientMachineLine {
  /** The page's language, as stored ("Farsi"). */
  language: MachineWrittenPatientLanguage;
  /** The line in that language. */
  own: string;
  /** The same line in English. */
  english: string;
  /** True for a right-to-left language (Farsi, Pashto, Urdu). */
  rtl: boolean;
}

const RTL: ReadonlySet<string> = new Set(["Farsi", "Pashto", "Urdu"]);

/**
 * The line for a patient page in `language`, or null: English and Arabic (read by a person)
 * carry none, nor does a language that is switched off (the page is then English).
 */
export function patientMachineLine(language: unknown): PatientMachineLine | null {
  if (!isMachineWrittenPatientLanguage(language)) return null;
  if (isDraftPatientLanguageOff(language)) return null;
  const name = (Object.keys(PATIENT_MACHINE_LINES) as MachineWrittenPatientLanguage[]).find(
    (n) => n.toLowerCase() === String(language).trim().toLowerCase(),
  )!;
  return { language: name, own: PATIENT_MACHINE_LINES[name], english: PATIENT_MACHINE_LINE_ENGLISH, rtl: RTL.has(name) };
}
