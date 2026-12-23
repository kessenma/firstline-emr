// packages/shared/src/patient-portal/texts/health.ts
//
// My health: allergies, medicines, problems. Empty in Phase 1: the phase that first shows a text adds it here in all
// eight languages (English reviewed, the others unreviewed).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {} satisfies Record<string, PortalTextEntry>;

export type HealthKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly HealthKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
