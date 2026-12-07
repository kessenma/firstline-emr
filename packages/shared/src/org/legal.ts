// packages/shared/src/org/legal.ts
//
// Turning a draft into what a reader sees. The same function runs in the admin
// preview (browser) and at publish time (server), so the preview is exact.

import { parseLegalMarkdown } from "../legal-content/markdown";
import type { LegalDocument } from "../legal-content/types";
import {
  fillOrDropLines,
  fillPlaceholders,
  findUnknownPlaceholders,
  PLACEHOLDER_LABELS,
  type Placeholder,
  type PlaceholderValues,
} from "./placeholders";
import {
  LANGUAGE_TAGS,
  LEGAL_DOCUMENT_LABELS,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
} from "./types";

/** "16 December 2026" in the document's language. */
export function formatEffectiveDate(date: Date, language: PatientLanguage): string {
  try {
    return new Intl.DateTimeFormat(LANGUAGE_TAGS[language], {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export interface RenderInput {
  kind: LegalDocumentKind;
  language: PatientLanguage;
  markdown: string;
  checkboxes: ConsentCheckbox[];
  /** Organization details; `effective_date` is filled from `effectiveAt`. */
  values: PlaceholderValues;
  effectiveAt: Date;
  /**
   * "publish": missing values stay as {{…}} and are reported (publishing is refused).
   * "preview": missing values show as "[Address not set]".
   * "builtin": lines with missing values are dropped (fresh-install fallback).
   */
  mode: "publish" | "preview" | "builtin";
}

export interface RenderResult {
  content: LegalDocument;
  checkboxes: ConsentCheckbox[];
  markdown: string;
  missing: Placeholder[];
  unknown: string[];
}

export function renderLegalDraft(input: RenderInput): RenderResult {
  const values: PlaceholderValues = {
    ...input.values,
    effective_date: formatEffectiveDate(input.effectiveAt, input.language),
  };
  const missingText = (name: Placeholder) => `[${PLACEHOLDER_LABELS[name]} not set]`;
  const missing: Placeholder[] = [];
  const fill = (text: string): string => {
    if (input.mode === "builtin") return fillOrDropLines(text, values);
    const r = fillPlaceholders(text, values, input.mode === "preview" ? missingText : undefined);
    for (const m of r.missing) if (!missing.includes(m)) missing.push(m);
    return r.text;
  };

  const markdown = fill(input.markdown);
  const checkboxes = input.checkboxes
    .map((c) => ({ ...c, text: fill(c.text).trim() }))
    .filter((c) => c.text !== "");

  let content = parseLegalMarkdown(markdown, {
    fallbackTitle: LEGAL_DOCUMENT_LABELS[input.kind],
    lastUpdated: formatEffectiveDate(input.effectiveAt, input.language),
    contactEmail: values["org.email"]?.trim() ?? "",
  });
  if (input.mode === "builtin") {
    content = { ...content, sections: content.sections.filter((s) => s.content.length > 0) };
  }

  const unknown = [
    ...findUnknownPlaceholders(input.markdown),
    ...input.checkboxes.flatMap((c) => findUnknownPlaceholders(c.text)),
  ].filter((v, i, a) => a.indexOf(v) === i);

  return { content, checkboxes, markdown, missing, unknown };
}

/** Reasons a draft can't be published, as sentences for the admin. Empty when it can. */
export function publishProblems(kind: LegalDocumentKind, result: RenderResult, rawMarkdown: string): string[] {
  const problems: string[] = [];
  if (rawMarkdown.trim() === "") problems.push("The document is empty.");
  if (result.missing.length > 0) {
    problems.push(
      `Fill in ${result.missing.map((m) => PLACEHOLDER_LABELS[m]).join(", ")} in the organization profile first, or remove ${result.missing.length === 1 ? "that placeholder" : "those placeholders"}.`,
    );
  }
  if (result.unknown.length > 0) {
    problems.push(`Unknown placeholder${result.unknown.length === 1 ? "" : "s"}: ${result.unknown.map((u) => `{{${u}}}`).join(", ")}.`);
  }
  if (kind === "patient_agreement") {
    if (result.checkboxes.length === 0 || !result.checkboxes.some((c) => c.required)) {
      problems.push("The patient agreement needs at least one required checkbox.");
    }
    const keys = result.checkboxes.map((c) => c.key);
    if (new Set(keys).size !== keys.length) problems.push("Two checkboxes have the same key.");
  }
  return problems;
}
