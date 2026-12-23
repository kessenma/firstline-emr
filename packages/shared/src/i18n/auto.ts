// packages/shared/src/i18n/auto.ts
//
// `@firstline/shared/i18n/auto` for the browser, the phone and tests. Only code written by
// the build-time marker calls `__t` and `__tx`; people write `t`, `msg`, `plural`, `<T>`.
// (Server components get `auto.server.ts` through the `react-server` export condition.)
//
//   browser, phone   one person, one language: the translator set with `setActiveI18n`
//   server, while it draws the first HTML of a browser component: the request's translator,
//                    read from `I18nContext`, so two requests never share a language
import * as React from "react";
import { createContext, use, type ReactNode } from "react";
import { currentI18n, setI18nResolver, type I18n, type MessageValues } from "./core";
import { formatChildren } from "./rich";

/** The request's translator during the server's HTML pass. The web's `I18nProvider` sets it. */
export const I18nContext = createContext<I18n | null>(null);

/**
 * True while React is drawing a component. Context can only be read then, and asking
 * outside a render logs an "Invalid hook call" error each time. React keeps the hooks of the
 * render in progress in `H`; when a React has no such field we just try.
 */
function insideRender(): boolean {
  const internals = (React as unknown as Record<string, { H?: unknown } | undefined>)
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (!internals || !("H" in internals)) return true;
  return internals.H !== null && internals.H !== undefined;
}

if ((globalThis as { window?: unknown }).window === undefined) {
  setI18nResolver(() => {
    if (!insideRender()) return null;
    try {
      return use(I18nContext);
    } catch {
      return null;
    }
  });
}

/** A marked text or attribute. Values become text the way a template literal makes them. */
export function __t(message: string, values?: Readonly<Record<string, unknown>>): string {
  return currentI18n().t(message, values as MessageValues | undefined);
}

/** A marked text with values between tags. Values are drawn the way React draws children. */
export function __tx(message: string, values?: Readonly<Record<string, unknown>>): ReactNode {
  return formatChildren(currentI18n(), message, values);
}
