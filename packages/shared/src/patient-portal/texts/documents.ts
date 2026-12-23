// packages/shared/src/patient-portal/texts/documents.ts
//
// Documents: prescriptions, visit summaries, the intake form. Empty in Phase 1: the phase that first shows a text adds it here in all
// eight languages (English reviewed, the others unreviewed).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {} satisfies Record<string, PortalTextEntry>;

export type DocumentsKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly DocumentsKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
