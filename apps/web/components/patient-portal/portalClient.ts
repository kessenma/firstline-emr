// apps/web/components/patient-portal/portalClient.ts
//
// Small client helpers every signed-in portal page uses: fetch with a time limit (slow mission
// networks: a request that hangs gives up and the page says so), the jump to the signed-out page
// on a 401, client ids for idempotent sends, and each language's name in its own script for the
// language menu.

import {
  LANGUAGE_TAGS,
  PATIENT_LANGUAGES,
  type PatientLanguage,
} from "@firstline/shared/org";
import {
  LanguagesListArabic,
  LanguagesListFarsi,
  LanguagesListFrench,
  LanguagesListPashto,
  LanguagesListSpanish,
  LanguagesListTurkish,
  LanguagesListUrdu,
} from "@firstline/shared/constants";
import { PORTAL_ROUTES } from "@firstline/shared/patient-portal";
import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * False while the server renders the page and while the browser hydrates it, true after. Clock
 * texts (message times, "today", "5 minutes ago") wait for it: the server's time zone and clock
 * aren't the patient's, and a different text would break hydration.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/** How long a request may take before the page gives up on it. */
export const REQUEST_TIMEOUT_MS = 20_000;
export const UPLOAD_TIMEOUT_MS = 90_000;

export class PortalRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
  ) {
    super(`portal request failed (${status}${code ? ` ${code}` : ""})`);
    this.name = "PortalRequestError";
  }
}

/** Leave for the signed-out page, which reads why from the cookie's session row. */
export function goSignedOut(language: PatientLanguage, reason?: string): void {
  const params = new URLSearchParams();
  if (reason) params.set("reason", reason);
  if (language !== "English") params.set("lang", LANGUAGE_TAGS[language]);
  const q = params.toString();
  window.location.replace(`${PORTAL_ROUTES.pages.signedOut}${q ? `?${q}` : ""}`);
}

/**
 * fetch for the portal API: same origin, never cached, aborted after `timeoutMs`. A 401 sends
 * the page to the signed-out page (and the promise never settles, so callers stop there).
 * Other failures throw PortalRequestError (status 0: network or time-out).
 */
export async function portalFetch(
  url: string,
  init: RequestInit & { timeoutMs?: number; language: PatientLanguage },
): Promise<Response> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, language, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin", cache: "no-store", ...rest, signal: controller.signal });
  } catch {
    throw new PortalRequestError(0, null);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) {
    goSignedOut(language);
    return new Promise<Response>(() => {});
  }
  if (!res.ok) {
    let code: string | null = null;
    try {
      code = ((await res.json()) as { code?: string })?.code ?? null;
    } catch {
      // No JSON body.
    }
    throw new PortalRequestError(res.status, code);
  }
  return res;
}

/** JSON request helper on top of portalFetch. */
export async function portalJson<T>(
  url: string,
  language: PatientLanguage,
  body?: unknown,
  method: string = body === undefined ? "GET" : "POST",
): Promise<T | null> {
  const res = await portalFetch(url, {
    method,
    language,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (res.status === 204) return null;
  return (await res.json()) as T;
}

/** A fresh client id for one message (contract: makes a resend idempotent). */
export function newClientId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const OWN_NAME_LISTS: Partial<Record<PatientLanguage, readonly string[]>> = {
  Arabic: LanguagesListArabic,
  Farsi: LanguagesListFarsi,
  Pashto: LanguagesListPashto,
  Turkish: LanguagesListTurkish,
  Urdu: LanguagesListUrdu,
  Spanish: LanguagesListSpanish,
  French: LanguagesListFrench,
};

/** A language's name in its own script ("العربية", "Français"), for the language menu. */
export function languageOwnName(language: PatientLanguage): string {
  const list = OWN_NAME_LISTS[language];
  const index = PATIENT_LANGUAGES.indexOf(language);
  return list?.[index] ?? language;
}

/** A language's name as `inLanguage` writes it ("Arabic" in French: "Arabe"). */
export function languageNameIn(language: PatientLanguage, inLanguage: PatientLanguage): string {
  const list = OWN_NAME_LISTS[inLanguage];
  return list?.[PATIENT_LANGUAGES.indexOf(language)] ?? language;
}

/** The BCP 47 tag for dates and times, with Western digits (numbers don't change in RTL). */
export function dateLocale(language: PatientLanguage): string {
  return `${LANGUAGE_TAGS[language]}-u-nu-latn`;
}