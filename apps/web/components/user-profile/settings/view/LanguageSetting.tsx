// apps/web/components/user-profile/settings/view/LanguageSetting.tsx
"use client";
// The language of the app for a signed-in person, next to their units. Drawn only when the
// server offers more than one language (UI_LANGUAGES); otherwise this is nothing at all, so
// the page is the same as before. The menu itself, with the draft note beside a language
// nobody has reviewed yet, is the one the sign-in page uses.
import React from "react";
import { Languages } from "lucide-react";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";
import { useI18nBoot } from "@/components/i18n/I18nProvider";

export default function LanguageSetting() {
  const boot = useI18nBoot();
  if (!boot || boot.offered.length < 2) return null;

  return (
    <section
      aria-labelledby="language-setting-heading"
      className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="language-setting-heading" className="flex items-center gap-2 text-lg font-medium">
          <Languages className="h-5 w-5 text-primary" aria-hidden />
          Language
        </h3>
        <LanguagePicker />
      </div>
      <p className="text-sm text-muted-foreground">
        The app is shown in this language on this device. What is written in a record stays as it was written.
      </p>
    </section>
  );
}
