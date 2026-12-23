// apps/web/components/i18n/RecordText.tsx
//
// A line of a clinical record that is a sentence with values in it ("Round: pulse 84 · BP
// 128/82", "Fluid in 500 ml"). Like `<Clinical>` it is kept away from a browser's own page
// translation. Unlike a bare value it may be written in the reader's language, so on a
// right-to-left screen it takes the direction of its words: an Arabic line then reads right
// to left with each value held left to right inside it (the i18n facade isolates the values),
// and a line that is only values ("Ketamine 163 mg IV") reads left to right as it always did.
//
// The browser's own `dir="auto"` would not do: it reads the first letter of the text, and a
// dose line starts with the drug name, which is a value. So the values are skipped here.
//
// In English and German it draws exactly what `<Clinical>` draws.
import { createElement, type ReactNode } from "react";
import { isRtl } from "@firstline/shared/i18n";

const OPEN = /[\u2066-\u2068]/;
const CLOSE = "\u2069";
const RTL_LETTER = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const LETTER = /\p{L}/u;

/**
 * The direction of a record line for a right-to-left reader: that of its first letter outside
 * the isolated values. A line with no words of its own is a value: left to right.
 */
export function recordLineDir(text: string): "rtl" | "ltr" {
  let depth = 0;
  for (const ch of text) {
    if (OPEN.test(ch)) depth++;
    else if (ch === CLOSE) depth = Math.max(0, depth - 1);
    else if (depth === 0 && LETTER.test(ch)) return RTL_LETTER.test(ch) ? "rtl" : "ltr";
  }
  return "ltr";
}

export function RecordText({ children }: { children?: ReactNode }) {
  const dir = !isRtl() ? "ltr" : typeof children === "string" ? recordLineDir(children) : "auto";
  return createElement("bdi", { translate: "no", dir }, children);
}

export default RecordText;
