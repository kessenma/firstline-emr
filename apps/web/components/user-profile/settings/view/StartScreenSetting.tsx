// apps/web/components/user-profile/settings/view/StartScreenSetting.tsx
"use client";
// Start screen (D14): what the app opens on after signing in, on the web and the phone.
// The web's "Patient dashboard" keeps today's landing page (Home); My cases opens My cases.
import React, { useState } from "react";
import { LayoutList } from "lucide-react";
import { START_SCREENS, type StartScreen } from "@firstline/shared/my-cases";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { useUserSettings } from "../UserSettingsViewModel";

const WORDS: Record<StartScreen, string> = { dashboard: "Patient dashboard", my_cases: "My cases" };

export default function StartScreenSetting() {
  const { settings, updateSettings, isLoading } = useUserSettings();
  const [pending, setPending] = useState<StartScreen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved: StartScreen = settings?.startScreen === "my_cases" ? "my_cases" : "dashboard";
  const shown = pending ?? saved;
  return (
    <section aria-labelledby="start-screen-heading" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="start-screen-heading" className="flex items-center gap-2 text-lg font-medium">
          <LayoutList className="h-5 w-5 text-primary" aria-hidden />
          Start screen
        </h3>
        <ToggleGroup
          label="Start screen"
          value={shown}
          options={START_SCREENS.map((v) => ({ value: v, label: WORDS[v], disabled: isLoading || pending !== null }))}
          onValueChange={(next) => {
            if (next === saved) return;
            setPending(next);
            setError(null);
            updateSettings(
              { settings: { startScreen: next } },
              {
                onSettled: () => setPending(null),
                onError: () => setError("Couldn't save your start screen. Try again."),
              },
            );
          }}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Where the app opens after you sign in. On the web, Patient dashboard keeps the usual Home page; My cases opens your cases for today.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
