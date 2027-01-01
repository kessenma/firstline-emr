// apps/web/lib/profile/knownLanguages.ts
// Docs: https://docs.firstline.care/clinicians/getting-started/
// What a save may store in users.languages and users.language_levels (board voice-tinyasr Q10,
// Q12): the own-profile and admin PATCH /api/user/{id}, signup and an admin's new account. The
// list and the pure checks are shared with the phone (@firstline/shared/constants/knownLanguages);
// this adds the zod shape of the request body. Old free-text languages a person already has stay.

import { z } from "zod";
import {
  KNOWN_LANGUAGE_NAMES,
  LANGUAGE_LEVELS,
  checkKnownLanguages,
  checkLanguageLevels,
  pruneLanguageLevels,
  type LanguageLevels,
} from "@firstline/shared/constants/knownLanguages";

/** Only listed names as keys, only the three levels as values; null clears every level. */
export const languageLevelsSchema = z
  .partialRecord(z.enum(KNOWN_LANGUAGE_NAMES as [string, ...string[]]), z.enum(LANGUAGE_LEVELS))
  .nullable();

/** The two fields as a request body sends them (either may be left out). */
export const languagesBodySchema = z.object({
  languages: z.array(z.string()).optional(),
  languageLevels: languageLevelsSchema.optional(),
});

export interface HeldLanguages {
  languages: string[] | null | undefined;
  languageLevels: LanguageLevels | null | undefined;
}

export interface LanguageChange {
  field: "languages" | "languageLevels";
  oldValue: unknown;
  newValue: unknown;
}

export type LanguagesUpdate =
  | {
      ok: true;
      /** The columns to write (only those that change). */
      values: { languages?: string[]; languageLevels?: LanguageLevels | null };
      changes: LanguageChange[];
    }
  | { ok: false; message: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The update a body asks for, checked. Languages: listed names plus values already held.
 * Levels: checked with `languageLevelsSchema`, kept only for languages the person has; when only
 * the languages change, the levels of removed languages go with them.
 */
export function languagesUpdate(
  held: HeldLanguages,
  sent: { languages?: unknown; languageLevels?: unknown },
): LanguagesUpdate {
  const body = languagesBodySchema.safeParse({
    languages: sent.languages,
    languageLevels: sent.languageLevels,
  });
  if (!body.success) {
    const issue = body.error.issues[0];
    const field = issue?.path[0] === "languageLevels" ? "Language levels" : "Languages";
    return {
      ok: false,
      message:
        field === "Language levels"
          ? "Language levels must name listed languages, each native, fluent or basic."
          : "Languages must be a list of names.",
    };
  }
  const values: { languages?: string[]; languageLevels?: LanguageLevels | null } = {};
  const changes: LanguageChange[] = [];

  let languages = held.languages ?? [];
  if (body.data.languages !== undefined) {
    const checked = checkKnownLanguages(body.data.languages, held.languages);
    if (!checked.ok) return checked;
    if (!same(checked.value, held.languages ?? [])) {
      changes.push({ field: "languages", oldValue: held.languages ?? [], newValue: checked.value });
      values.languages = checked.value;
    }
    languages = checked.value;
  }

  let levels: LanguageLevels | null | undefined;
  if (body.data.languageLevels !== undefined) {
    const checked = checkLanguageLevels(body.data.languageLevels, languages);
    if (!checked.ok) return checked;
    levels = checked.value;
  } else if (values.languages !== undefined) {
    levels = pruneLanguageLevels(held.languageLevels, languages);
  }
  if (levels !== undefined && !same(levels, held.languageLevels)) {
    changes.push({ field: "languageLevels", oldValue: held.languageLevels ?? null, newValue: levels });
    values.languageLevels = levels;
  }
  return { ok: true, values, changes };
}

/** A new account's languages and levels (signup, an admin's new account). */
export function newAccountLanguages(sent: { languages?: unknown; languageLevels?: unknown }) {
  return languagesUpdate({ languages: null, languageLevels: null }, sent);
}
