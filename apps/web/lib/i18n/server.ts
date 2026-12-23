// apps/web/lib/i18n/server.ts
//
// The language of one web request (docs/features/languages, contract.md → Web specifics).
//
//   const { t, lang } = await requestI18n();
//
// for server pages, route handlers and server actions. The language belongs to the request
// and is never held in a module: a server answers many people at once (plan F9).
//
// With UI_LANGUAGES unset (or English only) the feature is off: nothing is read from the
// request, every text is the English in the code, and `boot` is absent so the root layout
// renders as it did before.
import "server-only";
import { cache, type ReactNode } from "react";
import { cookies, headers } from "next/headers";
import {
  SOURCE_LANGUAGE,
  createI18n,
  offeredLanguages,
  type Direction,
  type I18n,
  type UiLanguage,
} from "@firstline/shared/i18n";
import { setRequestI18n } from "@firstline/shared/i18n/auto.server";
import { loadCatalog, reviewStatusFile } from "./catalogs";
import { LANGUAGE_COOKIE, draftLanguages, pickLanguage, type I18nBoot } from "./languages";

export interface RequestI18n {
  lang: UiLanguage;
  dir: Direction;
  /** The text for a message in this request's language: `t("Save")`, `t("Hello {name}", { name })`. */
  t: I18n["t"];
  plural: I18n["plural"];
  i18n: I18n;
  /** For the root layout: what the browser side needs. Absent while the feature is off. */
  boot?: I18nBoot;
}

/** The languages this server offers, read when asked (the setting may differ per process). */
export function offeredUiLanguages(): UiLanguage[] {
  return offeredLanguages(process.env.UI_LANGUAGES);
}

function answer(i18n: I18n, boot?: I18nBoot): RequestI18n {
  return { lang: i18n.lang, dir: i18n.dir, t: i18n.t, plural: i18n.plural, i18n, ...(boot ? { boot } : {}) };
}

const ENGLISH_ONLY = answer(createI18n(SOURCE_LANGUAGE));

async function readRequestI18n(): Promise<RequestI18n> {
  const offered = offeredUiLanguages();
  if (offered.length < 2) return ENGLISH_ONLY;

  const lang = pickLanguage({
    cookie: (await cookies()).get(LANGUAGE_COOKIE)?.value,
    acceptLanguage: (await headers()).get("accept-language"),
    offered,
  });
  const loaded = await loadCatalog(lang);
  const i18n = createI18n(lang, loaded?.catalog);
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
