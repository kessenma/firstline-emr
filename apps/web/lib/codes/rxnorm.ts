// lib/codes/rxnorm.ts
//
// RxNorm (US National Library of Medicine): reads RXNCONSO.RRF and keeps the part Firstline ships.
// Pure: no database, no file system.
//
// Licence (read 2026-12-13): the "RxNorm Current Prescribable Content" download
// (https://www.nlm.nih.gov/research/umls/rxnorm/docs/prescribe.html) holds only SAB=RXNORM and
// SAB=MTHSPL data, "without any licensing restrictions", no UMLS account. NLM's RxNorm terms of
// service (https://www.nlm.nih.gov/research/umls/rxnorm/docs/termsofservice.html) say RxNorm's own
// names and codes are public domain, ask for the acknowledgement in RXNORM_NOTICE, and ask anyone
// who redistributes the data to keep it current or say clearly that it may not be. Everything
// from other sources (First Databank, Micromedex, …) needs a UMLS licence: only SAB=RXNORM rows
// are kept here, so the full monthly release can be read too without carrying any of that.
//
// Relative imports only (see systems.ts).

import type { ParsedCodeFile, ParsedConcept } from "./parse";

/** NLM's requested acknowledgement, verbatim (RxNorm terms of service). */
export const RXNORM_NOTICE =
  "This product uses publicly available data courtesy of the U.S. National Library of Medicine " +
  "(NLM), National Institutes of Health, Department of Health and Human Services; NLM is not " +
  "responsible for the product and does not endorse or recommend this or any other product.";

/**
 * Term types kept, in order of preference when one RXCUI has several names: ingredients (IN),
 * precise ingredients (PIN, e.g. the salt), multiple-ingredient sets (MIN), generic clinical
 * drugs (SCD: ingredient, strength, dose form) and generic packs (GPCK). Left out to keep the list
 * small: branded drugs and packs (SBD, BPCK, brand names alone), synonyms, components and
 * dose-form groups, which repeat these. A by-hand load of the same file can't add them either.
 */
export const RXNORM_TERM_TYPES = ["IN", "PIN", "MIN", "SCD", "GPCK"] as const;

/** CVF bit NLM sets on every name in the Current Prescribable Content. */
export const PRESCRIBABLE_CVF = 4096;

const RXCUI = /^\d{1,10}$/;

/** RxCUIs are plain digits. */
export function normalizeRxcui(raw: string): string | null {
  const code = raw.trim();
  return RXCUI.test(code) ? String(Number(code)) : null;
}

export interface RxnormParsed extends ParsedCodeFile {
  /** Rows kept, by term type. */
  byTermType: Record<string, number>;
}

/** True when the first line looks like an RXNCONSO.RRF row (18 pipe-separated fields). */
export function looksLikeRxnconso(text: string): boolean {
  const first = text.slice(0, 4000).split(/\r?\n/, 1)[0] ?? "";
  return first.split("|").length === 19 && RXCUI.test(first.split("|")[0]);
}

/**
 * RXNCONSO.RRF columns: RXCUI|LAT|TS|LUI|STT|SUI|ISPREF|RXAUI|SAUI|SCUI|SDUI|SAB|TTY|CODE|STR|
 * SRL|SUPPRESS|CVF| (trailing pipe). Keeps SAB=RXNORM, English, not suppressed, flagged
 * prescribable, of the kept term types; one name per RXCUI.
 */
export function parseRxnconso(text: string): RxnormParsed {
  const rank = new Map<string, number>(RXNORM_TERM_TYPES.map((t, i) => [t, i]));
  const best = new Map<string, { display: string; rank: number; tty: string }>();
  const order: string[] = [];
  const badLines: number[] = [];
  let lineNo = 0;
  let start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    const line = text.slice(start, end).replace(/\r$/, "");
    start = end + 1;
    lineNo++;
    if (!line) continue;
    const f = line.split("|");
    if (f.length < 18) {
      if (badLines.length < 20) badLines.push(lineNo);
      continue;
    }
    const [rxcui, lat] = f;
    const sab = f[11];
    const tty = f[12];
    const str = f[14];
    const suppress = f[16];
    const cvf = Number(f[17] || 0);
    if (sab !== "RXNORM" || lat !== "ENG" || suppress !== "N") continue;
    if ((cvf & PRESCRIBABLE_CVF) === 0) continue;
    const r = rank.get(tty);
    if (r === undefined) continue;
    const code = normalizeRxcui(rxcui);
    const display = str.trim();
    if (!code || !display) {
      if (badLines.length < 20) badLines.push(lineNo);
      continue;
    }
    const prev = best.get(code);
    if (!prev) order.push(code);
    if (!prev || r < prev.rank) best.set(code, { display, rank: r, tty });
  }
  const byTermType: Record<string, number> = {};
  order.sort((a, b) => Number(a) - Number(b));
  const concepts: ParsedConcept[] = order.map((code) => {
    const b = best.get(code)!;
    byTermType[b.tty] = (byTermType[b.tty] ?? 0) + 1;
    return { code, display: b.display };
  });
  return { format: "rrf", concepts, skippedHeaders: 0, badLines, byTermType };
}
