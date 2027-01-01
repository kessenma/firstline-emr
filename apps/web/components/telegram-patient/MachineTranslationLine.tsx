// apps/web/components/telegram-patient/MachineTranslationLine.tsx
//
// The one line a patient page in a machine-written language carries (docs/features/languages
// D7, Kyle's answers to Q4 and Q17): in the page's language and in English. Draws nothing for
// English, Arabic, or a language an admin switched off. The texts are in
// @firstline/shared/constants/patientMachineLine (machine-written themselves, not confirmed).
"use client";

import { patientMachineLine } from "@firstline/shared/constants/patientMachineLine";
import { LANGUAGE_TO_BCP47 } from "@firstline/shared/constants/languages";

export function MachineTranslationLine({ language, className = "" }: { language: string; className?: string }) {
  const line = patientMachineLine(language);
  if (!line) return null;
  return (
    <div
      role="note"
      data-testid="machine-translation-line"
      className={`rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 ${className}`}
    >
      <p dir={line.rtl ? "rtl" : "ltr"} lang={LANGUAGE_TO_BCP47[line.language] ?? undefined}>
        {line.own}
      </p>
      <p dir="ltr" lang="en" className="mt-1 opacity-80">
        {line.english}
      </p>
    </div>
  );
}
