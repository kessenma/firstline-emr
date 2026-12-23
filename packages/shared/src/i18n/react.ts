// packages/shared/src/i18n/react.ts
//
// The two hand marks that are React components. Imported from `@firstline/shared/i18n/react`,
// apart from the rest of the facade, so code that never draws a screen (server code, the
// command line) can use `t` and `msg` without React.
import { Fragment, createElement, type ReactElement, type ReactNode } from "react";
import { LRI, PDI, currentI18n } from "./core";
import { formatRich } from "./rich";

export interface TProps {
  /** The English sentence, as JSX. This is what is drawn when there is no translation. */
  children?: ReactNode;
  /** Tells two meanings of the same English apart. */
  context?: string;
  /** Filled in by the build-time marker. Never written by hand. */
  message?: string;
  /** Filled in by the build-time marker. Never written by hand. */
  values?: Readonly<Record<string, unknown>>;
  /** Filled in by the build-time marker. Never written by hand. */
  components?: readonly ReactElement[];
}

/**
 * A sentence with elements inside it, kept whole so a translator can reorder it:
 *
 *   <T>No link? Send this code to the bot: <Code>{code}</Code></T>
 *
 * The children are the message. In English, and wherever the marker has not run (every
 * test), the children are drawn exactly as written. Values inside must be plain names
 * (`{code}`, `{user.name}`), not calls.
 */
export function T(props: TProps): ReactNode {
  const { children, message } = props;
  if (message === undefined) return children;
  const i18n = currentI18n();
  const rich = formatRich(i18n, message, props.values, props.components, props.context);
  if (rich !== null) return rich;
  // No translation on a right-to-left screen: the English stays one left-to-right run.
  return i18n.dir === "rtl" ? createElement(Fragment, null, LRI, children, PDI) : children;
}

/** The phone (and its tests): a `window` but no `document`. A browser has both, a server neither. */
function onPhone(): boolean {
  const g = globalThis as { window?: unknown; document?: unknown };
  return g.window !== undefined && g.document === undefined;
}

/**
 * A clinical value that is never translated and always reads left to right: a dose with its
 * unit, a code, a record number, a phone number.
 *
 * Web: `<bdi translate="no" dir="ltr">`, which also keeps a browser's own page translation
 * away from it. Phone: the value held left to right inside the surrounding text.
 *
 * `oneLine` keeps the value whole when the line around it wraps, so a number is never parted
 * from its unit ("78" at the end of a line and "/min" on the next). Web only: on the phone the
 * prop does nothing, a text inside a text cannot be kept from wrapping there. Use it for short
 * values; a long one would run out of a narrow screen.
 */
export function Clinical(props: { children?: ReactNode; oneLine?: boolean }): ReactNode {
  if (onPhone()) {
    return currentI18n().dir === "rtl" ? createElement(Fragment, null, LRI, props.children, PDI) : props.children;
  }
  if (props.oneLine) {
    return createElement("bdi", { translate: "no", dir: "ltr", style: { whiteSpace: "nowrap" } }, props.children);
  }
  return createElement("bdi", { translate: "no", dir: "ltr" }, props.children);
}
