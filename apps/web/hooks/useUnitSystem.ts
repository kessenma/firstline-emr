// apps/web/hooks/useUnitSystem.ts
"use client";
// The signed-in person's units for heights, weights and temperatures (Q74): `user_settings.
// unit_system`, metric until they pick otherwise on their profile page. Shares the settings
// query (and its cache) with the profile page, so a change there shows everywhere at once.
import { useCallback } from "react";
import { unitSystemOr, type UnitSystem } from "@firstline/shared/visits";
import { useUserSettings } from "@/components/user-profile/settings/UserSettingsViewModel";

export function useUnitSystem(): {
  unitSystem: UnitSystem;
  setUnitSystem: (next: UnitSystem, opts?: { onError?: (e: unknown) => void }) => void;
  isLoading: boolean;
} {
  const { settings, updateSettings, isLoading } = useUserSettings();
  const unitSystem = unitSystemOr(settings?.unitSystem);
  const setUnitSystem = useCallback(
    (next: UnitSystem, opts?: { onError?: (e: unknown) => void }) => {
      updateSettings({ settings: { unitSystem: next } }, { onError: opts?.onError });
    },
    [updateSettings],
  );
  return { unitSystem, setUnitSystem, isLoading };
}
