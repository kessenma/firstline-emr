// apps/web/lib/i18n/server.ts
//
// The language of one web request (docs/features/languages, contract.md → Web specifics).
//
//   const { t, lang } = await requestI18n();
//
// for server pages, route handlers and server actions. The language belongs to the request
// and is never held in a module: a server answers many people at once (plan F9).
//
// With UI_LANGUAGES unset (or English only) the feature is off: every text is the English in
// the code, and `boot` is absent so the root layout renders as it did before. The person's
// display formats (README D21) are read either way: they are settings of their own, like units.
import "server-only";
import { cache, type ReactNode } from "react";
import { cookies, headers } from "next/headers";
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
import { loadCatalog, reviewStatusFile } from "./catalogs";
import { LANGUAGE_COOKIE, draftLanguages, pickLanguage, type I18nBoot } from "./languages";
import { offeredUiLanguages } from "./offered";

// The setting is read in `./offered` only; callers that import it from here keep working.
export { offeredUiLanguages };

export interface RequestI18n {
  lang: UiLanguage;
  dir: Direction;
  /** The text for a message in this request's language: `t("Save")`, `t("Hello {name}", { name })`. */
  t: I18n["t"];
  plural: I18n["plural"];
  i18n: I18n;
  /** For the root layout: what the browser side needs. Absent while the feature is off. */
  boot?: I18nBoot;
  /** For the root layout: the person's display formats, present only when not all defaults. */
  formats?: DisplayFormats;
}

function answer(i18n: I18n, boot?: I18nBoot): RequestI18n {
  return {
    lang: i18n.lang,
    dir: i18n.dir,
    t: i18n.t,
    plural: i18n.plural,
    i18n,
    ...(boot ? { boot } : {}),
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
  const offered = offeredUiLanguages();
  const formats = await requestFormats();
  if (offered.length < 2) {
    if (isDefaultFormats(formats)) return ENGLISH_ONLY;
    const english = createI18n(SOURCE_LANGUAGE, null, formats);
    setRequestI18n(english);
    return answer(english);
  }

  const lang = pickLanguage({
    cookie: (await cookies()).get(LANGUAGE_COOKIE)?.value,
    acceptLanguage: (await headers()).get("accept-language"),
    offered,
  });
  const loaded = await loadCatalog(lang);
  const i18n = createI18n(lang, loaded?.catalog, formats);
  // Marked text in server components finds the translator here for the rest of this render.
  setRequestI18n(i18n);
  return answer(i18n, {
    lang: i18n.lang,
    dir: i18n.dir,
    offered,
    drafts: draftLanguages(reviewStatusFile(), offered),
    ...(loaded ? { catalogSrc: loaded.src } : {}),
  });
}

/**
 * This request's language and translator. Inside one server render every caller shares one
 * answer (React's per-request cache); a route handler or a server action gets its own each
 * time it asks, which is why they keep the `t` they were given.
 */
export const requestI18n: () => Promise<RequestI18n> = cache(readRequestI18n);

type ServerComponent<P> = (props: P) => ReactNode | Promise<ReactNode>;

/**
 * For a server page that is not `async`: its text is drawn only after the request's language
 * is known. (Next starts a page before the root layout has finished, so a page that does not
 * wait would draw its marked text in English.) An `async` page awaits `requestI18n()` itself.
 *
 * While the feature is off this returns the very same component.
 */
export function withRequestI18n<P>(Page: ServerComponent<P>): ServerComponent<P> {
  if (offeredUiLanguages().length < 2) return Page;
  return async function WithRequestI18n(props: P) {
    await requestI18n();
    return Page(props);
  };
}
