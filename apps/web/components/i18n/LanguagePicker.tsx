// apps/web/components/i18n/LanguagePicker.tsx
//
// The language menu (docs/features/languages, README → Admin and user experience). It draws
// nothing unless the server offers more than one language (UI_LANGUAGES).
//
// Picking a language stores it in the `fl_lang` cookie and loads the page again, so the
// server answers in the new language and direction from the first byte.
"use client";

import { FSI, LANGUAGE_NAMES, PDI, isUiLanguage, type UiLanguage } from "@firstline/shared/i18n";
import { languageCookie } from "@/lib/i18n/languages";
import { useI18nBoot } from "./I18nProvider";

// A language's name and its draft note are written in that language and never translated.
// Both notes are machine drafts until a native speaker has read them.
const DRAFT_NOTES: Partial<Record<UiLanguage, string>> = {
  de: "Entwurf, noch nicht geprüft",
  ar: "مسودة، لم تُراجع بعد",
};

/** Each name keeps the direction of its own first letter, whatever the page around it. */
function nameOf(code: UiLanguage, drafts: readonly UiLanguage[]): string {
  const note = drafts.includes(code) ? DRAFT_NOTES[code] : undefined;
  return FSI + (note ? `${LANGUAGE_NAMES[code]} (${note})` : LANGUAGE_NAMES[code]) + PDI;
}

export function LanguagePicker({ className }: { className?: string }) {
  const boot = useI18nBoot();
  if (!boot || boot.offered.length < 2) return null;

  const choose = (value: string) => {
    if (!isUiLanguage(value) || !boot.offered.includes(value) || value === boot.lang) return;
    document.cookie = languageCookie(value, window.location.protocol === "https:");
    window.location.reload();
  };

  return (
    <select
      aria-label="Language"
      value={boot.lang}
      onChange={(event) => choose(event.target.value)}
      className={className ?? "p-2 border border-border rounded bg-background text-sm text-foreground cursor-pointer"}
    >
      {boot.offered.map((code) => (
        <option key={code} value={code} lang={code} translate="no">
          {nameOf(code, boot.drafts)}
        </option>
      ))}
    </select>
  );
}
