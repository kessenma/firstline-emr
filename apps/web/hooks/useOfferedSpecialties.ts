// apps/web/hooks/useOfferedSpecialties.ts
"use client";
//
// The specialty names a web picker offers (docs/features/org-modules/README.md, Phase 4, D7):
// the organization profile's `specialtyFields` (lib/specialties/offered.ts, put into `useOrg()`
// by the root layout), read with `offeredSpecialtyNames`. Fields in use only: a telehealth
// organization offers its Medicine and mental health names and no orthopedic ones; a surgical
// organization offers the eight orthopedic names as before. A profile without the field (it
// could not be read) offers the eight, as every picker did before.
//
// `holder`: "patients" for triage, filters and patient forms (names that go on patients);
// "people" for sign-up, the profile and admin user forms.

import { useMemo } from "react";
import { offeredSpecialtyNames, specialtyChoices, type SpecialtyHolder } from "@firstline/shared/org";
import { useOrg } from "@/components/org/OrgProvider";

export type { SpecialtyHolder } from "@firstline/shared/org";

/** The names offered for new picks, in the catalogue's order. */
export function useOfferedSpecialtyNames(holder: SpecialtyHolder = "patients"): string[] {
  const org = useOrg();
  return useMemo(() => offeredSpecialtyNames(org, holder), [org, holder]);
}

/**
 * The choices of a picker for someone who already holds names: the offered names, then the held
 * ones that are not offered (so they stay visible and can be taken off).
 */
export function useSpecialtyChoices(
  holder: SpecialtyHolder,
  held: readonly (string | null | undefined)[] | null | undefined,
): string[] {
  const offered = useOfferedSpecialtyNames(holder);
  const heldKey = (held ?? []).filter((n): n is string => typeof n === "string").join("\u0000");
  return useMemo(() => specialtyChoices(offered, heldKey ? heldKey.split("\u0000") : []), [offered, heldKey]);
}
