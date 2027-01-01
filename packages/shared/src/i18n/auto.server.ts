// packages/shared/src/i18n/auto.server.ts
//
// `@firstline/shared/i18n/auto` for server components (chosen by the `react-server` export
// condition), and `@firstline/shared/i18n/auto.server` for the web app's `requestI18n()`.
//
// The request's translator lives in React's per-request cache. A layout or page puts it
// there once (`setRequestI18n`); marked text in server components then finds it. A route
// handler or a server action has no such cache between calls: it uses the `t` that
// `requestI18n()` returns (plan F9). There is no module-level language here, on purpose.
import { cache, type ReactNode } from "react";
import { currentI18n, setI18nResolver, type I18n, type MessageValues } from "./core";
import { formatChildren } from "./rich";

const holder = cache((): { i18n: I18n | null } => ({ i18n: null }));

setI18nResolver(() => holder().i18n);

/** Sets the translator for the rest of this request's server render. */
export function setRequestI18n(i18n: I18n): void {
  holder().i18n = i18n;
}

/** The translator of this request's server render, or null when none was set. */
export function getRequestI18n(): I18n | null {
  return holder().i18n;
}

/** A marked text or attribute. Values become text the way a template literal makes them. */
export function __t(message: string, values?: Readonly<Record<string, unknown>>): string {
  return currentI18n().t(message, values as MessageValues | undefined);
}

/** A marked text with values between tags. Values are drawn the way React draws children. */
export function __tx(message: string, values?: Readonly<Record<string, unknown>>): ReactNode {
  return formatChildren(currentI18n(), message, values);
}
