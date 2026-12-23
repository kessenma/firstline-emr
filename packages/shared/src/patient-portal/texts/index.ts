// packages/shared/src/patient-portal/texts/index.ts
//
// Every patient-facing portal text, one file per area, all eight languages
// (docs/features/patient-portal/contract.md → Texts). `portalText(area, key, language)` reads
// one; texts.test.ts holds the rules (English always, eight languages or listed as
// untranslated, the same placeholders everywhere, no word that calls Telegram unsafe).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextArea, PortalTextEntry } from "./text";
import * as bot from "./bot";
import * as chat from "./chat";
import * as documents from "./documents";
import * as health from "./health";
import * as me from "./me";
import * as notices from "./notices";
import * as privacy from "./privacy";
import * as signIn from "./signIn";

export { fillText, placeholdersOf } from "./text";
export type { PortalTextArea, PortalTextEntry } from "./text";
export type { NoticesKey } from "./notices";

function area<T extends Record<string, PortalTextEntry>>(file: {
  TEXTS: T;
  UNTRANSLATED: readonly (keyof T & string)[];
  REVIEWED: readonly PatientLanguage[];
}): PortalTextArea<keyof T & string> & { texts: T } {
  return { texts: file.TEXTS, untranslated: file.UNTRANSLATED, reviewed: file.REVIEWED };
}

export const PORTAL_TEXTS = {
  signIn: area(signIn),
  chat: area(chat),
  me: area(me),
  documents: area(documents),
  health: area(health),
  bot: area(bot),
  notices: area(notices),
  privacy: area(privacy),
} as const;

export type PortalTextAreaName = keyof typeof PORTAL_TEXTS;
export type PortalTextKey<A extends PortalTextAreaName> = keyof (typeof PORTAL_TEXTS)[A]["texts"] &
  string;

/** The text in `language`, or English when that language has none yet. */
export function portalText<A extends PortalTextAreaName>(
  areaName: A,
  key: PortalTextKey<A>,
  language: PatientLanguage,
): string {
  const entry = (PORTAL_TEXTS[areaName].texts as Record<string, PortalTextEntry>)[key];
  if (!entry) return "";
  return entry[language] ?? entry.English;
}
