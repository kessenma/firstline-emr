// packages/shared/src/patient-portal/texts/privacy.ts
//
// The privacy statement where patients choose or are moved to the portal. Empty in Phase 1: the phase that first shows a text adds it here in all
// eight languages (English reviewed, the others unreviewed).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {} satisfies Record<string, PortalTextEntry>;

export type PrivacyKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly PrivacyKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
