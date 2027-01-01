// apps/web/lib/i18n/server.ts
//
// The display formats of one web request (docs/features/languages README D21): the signed-in
// person's number, date and time formats, read from the cookie `fl_formats`.
//
//   const { formats } = await requestI18n();
//
// for the root layout. The formats belong to the request and are never held in a module: a
// server answers many people at once (plan F9). Staff languages come later (plan PR 10);
// until then every text is the English in the code.
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import {
  DEFAULT_FORMATS,
  SOURCE_LANGUAGE,
  createI18n,
  isDefaultFormats,
  type Direction,
  type DisplayFormats,
  type I18n,
  type UiLanguage,
} from "@firstline/shared/i18n";
import { hasSessionCookie } from "@/lib/theme/bootTheme";
import { getOrgProfile } from "@/lib/org/profile";
import { FORMATS_COOKIE, formatsFromCookie } from "./formatsCookie";
import { setRequestI18n } from "@firstline/shared/i18n/auto.server";

export interface RequestI18n {
  lang: UiLanguage;
  dir: Direction;
  /** The text for a message: English until the languages land. */
  t: I18n["t"];
  plural: I18n["plural"];
  i18n: I18n;
  /** For the root layout: the person's display formats, present only when not all defaults. */
  formats?: DisplayFormats;
}

function answer(i18n: I18n): RequestI18n {
  return {
    lang: i18n.lang,
    dir: i18n.dir,
    t: i18n.t,
    plural: i18n.plural,
    i18n,
    ...(isDefaultFormats(i18n.formats) ? {} : { formats: i18n.formats }),
  };
}

const ENGLISH_ONLY = answer(createI18n(SOURCE_LANGUAGE));

/**
 * This request's display formats: the signed-in person's (cookie `fl_formats`, written by the
 * browser from their settings), else the defaults; and the organization's Arabic month set.
 */
export async function requestFormats(): Promise<DisplayFormats> {
  const cs = await cookies();
  const person = formatsFromCookie(cs.get(FORMATS_COOKIE)?.value, hasSessionCookie((name) => cs.has(name)));
  // The Arabic month names are the organization's (D22).
  const { arabicMonthNames } = await getOrgProfile();
  return { ...DEFAULT_FORMATS, ...person, arabicMonths: arabicMonthNames };
}

async function readRequestI18n(): Promise<RequestI18n> {
  const formats = await requestFormats();
  if (isDefaultFormats(formats)) return ENGLISH_ONLY;
  const english = createI18n(SOURCE_LANGUAGE, null, formats);
  // Dates in server components find the formats here for the rest of this render.
  setRequestI18n(english);
  return answer(english);
}

/**
 * This request's translator with the person's formats. Inside one server render every caller
 * shares one answer (React's per-request cache).
 */
export const requestI18n: () => Promise<RequestI18n> = cache(readRequestI18n);
