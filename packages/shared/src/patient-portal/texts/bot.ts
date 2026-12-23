// packages/shared/src/patient-portal/texts/bot.ts
//
// Fixed bot texts for portal patients. Empty in Phase 1: the phase that first shows a text adds it here in all
// eight languages (English reviewed, the others unreviewed).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {} satisfies Record<string, PortalTextEntry>;

export type BotKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly BotKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
