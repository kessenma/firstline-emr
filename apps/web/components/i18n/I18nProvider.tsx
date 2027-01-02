// apps/web/components/i18n/I18nProvider.tsx
//
// Gives the browser side of the app its language (docs/features/languages, contract.md →
// Web specifics). The root layout renders it only when UI_LANGUAGES offers more than English.
//
//   server, drawing the first HTML   the request's translator travels in `I18nContext`, so
//                                    two requests never share a language
//   browser                          one person, one language: set once, before any screen
//                                    under this provider draws its text
//
// The page carries only the language code. The catalog comes from the store: on the server
// it was loaded for this request already, in the browser its script ran before the app.
//
// Parts built on Radix (select, tabs, radio group, scroll area, menus, slider ...) do not read
// the page's `dir`: they ask Radix's own DirectionProvider, so it is given the same direction
// here. A part that must stay left to right in every language sets `dir="ltr"` itself.
"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DirectionProvider } from "@radix-ui/react-direction";
import { createI18n, setActiveI18n, type DisplayFormats, type I18n, type UiLanguage } from "@firstline/shared/i18n";
import { I18nContext } from "@firstline/shared/i18n/auto";
import { keptCatalog } from "@/lib/i18n/catalogStore";
import { RTL_CSS } from "@/lib/i18n/rtlCss";
import type { I18nBoot } from "@/lib/i18n/languages";

const BootContext = createContext<I18nBoot | null>(null);

/** The language in use and the ones on offer; null while the feature is off. */
export function useI18nBoot(): I18nBoot | null {
  return useContext(BootContext);
}

let browserI18n: I18n | null = null;
let browserFormats = "";

/** The person's display formats (README D21) travel with the translator. */
function translatorFor(lang: UiLanguage, formats: DisplayFormats | undefined): I18n {
  // On the server: a new one for each render, handed down by context only.
  if (typeof window === "undefined") return createI18n(lang, keptCatalog(lang), formats);
  const key = formats ? JSON.stringify(formats) : "";
  if (!browserI18n || browserI18n.lang !== lang || browserFormats !== key) {
    browserI18n = createI18n(lang, keptCatalog(lang), formats);
    browserFormats = key;
    setActiveI18n(browserI18n);
  }
  return browserI18n;
}

export function I18nProvider({
  boot,
  formats,
  children,
}: {
  boot: I18nBoot;
  /** Absent when all are defaults. */
  formats?: DisplayFormats;
  children: ReactNode;
}) {
  const i18n = translatorFor(boot.lang, formats);
  return (
    <BootContext.Provider value={boot}>
      <I18nContext.Provider value={i18n}>
        {/* Inert on a left-to-right page: every rule starts at an element that says dir="rtl". */}
        <style href="fl-i18n-rtl" precedence="medium">
          {RTL_CSS}
        </style>
        <DirectionProvider dir={boot.dir}>{children}</DirectionProvider>
      </I18nContext.Provider>
    </BootContext.Provider>
  );
}
