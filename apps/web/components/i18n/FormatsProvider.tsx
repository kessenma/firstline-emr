// apps/web/components/i18n/FormatsProvider.tsx
//
// The person's display formats in the browser while the languages feature is off
// (docs/features/languages README D21). The root layout renders it only when the formats are
// not all defaults; with the defaults the page is the one it always was. With languages on,
// I18nProvider carries the formats itself.
//
//   server, drawing the first HTML   an English translator with the formats travels in
//                                    `I18nContext`, so two requests never share them
//   browser                          set once for the tab before any screen draws
"use client";

import type { ReactNode } from "react";
import { createI18n, setActiveI18n, type DisplayFormats, type I18n } from "@firstline/shared/i18n";
import { I18nContext } from "@firstline/shared/i18n/auto";

let browserI18n: I18n | null = null;
let browserKey = "";

function englishWith(formats: DisplayFormats): I18n {
  if (typeof window === "undefined") return createI18n("en", null, formats);
  const key = JSON.stringify(formats);
  if (!browserI18n || browserKey !== key) {
    browserI18n = createI18n("en", null, formats);
    browserKey = key;
    setActiveI18n(browserI18n);
  }
  return browserI18n;
}

export function FormatsProvider({ formats, children }: { formats: DisplayFormats; children: ReactNode }) {
  return <I18nContext.Provider value={englishWith(formats)}>{children}</I18nContext.Provider>;
}
