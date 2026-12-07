// packages/shared/src/org/placeholders.ts
//
// Legal document templates use {{org.name}}-style placeholders. They are filled
// in when a document is published, so the text a person agreed to never changes
// afterwards (plan D7).

export const PLACEHOLDERS = [
  "org.name",
  "org.legal_name",
  "org.address",
  "org.email",
  "org.phone",
  "org.website",
  "effective_date",
] as const;

export type Placeholder = (typeof PLACEHOLDERS)[number];

export type PlaceholderValues = Partial<Record<Placeholder, string | null | undefined>>;

/** Profile field an admin fills in for each placeholder (for "fill in X first" messages). */
export const PLACEHOLDER_LABELS: Record<Placeholder, string> = {
  "org.name": "Organization name",
  "org.legal_name": "Legal name",
  "org.address": "Address",
  "org.email": "Contact email",
  "org.phone": "Contact phone",
  "org.website": "Website",
  "effective_date": "Effective date",
};

const PATTERN = /\{\{\s*([a-z_.]+)\s*\}\}/g;

function isPlaceholder(name: string): name is Placeholder {
  return (PLACEHOLDERS as readonly string[]).includes(name);
}

/** Known placeholders used in the text, in order of first use. Unknown ones are ignored. */
export function findPlaceholders(text: string): Placeholder[] {
  const found: Placeholder[] = [];
  for (const match of text.matchAll(PATTERN)) {
    const name = match[1];
    if (isPlaceholder(name) && !found.includes(name)) found.push(name);
  }
  return found;
}

/** Unknown `{{…}}` names, so the editor can point out typos like {{org.nmae}}. */
export function findUnknownPlaceholders(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(PATTERN)) {
    const name = match[1];
    if (!isPlaceholder(name) && !found.includes(name)) found.push(name);
  }
  return found;
}

export interface FillResult {
  text: string;
  /** Placeholders used in the text that have no value. */
  missing: Placeholder[];
}

/**
 * Replace known placeholders. `org.legal_name` falls back to `org.name`.
 * Missing values are replaced with `missingText(name)` (for previews) or left
 * as-is when it isn't given.
 */
export function fillPlaceholders(
  text: string,
  values: PlaceholderValues,
  missingText?: (name: Placeholder) => string,
): FillResult {
  const missing: Placeholder[] = [];
  const resolved: PlaceholderValues = {
    ...values,
    "org.legal_name": values["org.legal_name"]?.trim() || values["org.name"],
  };
  const out = text.replace(PATTERN, (whole, name: string) => {
    if (!isPlaceholder(name)) return whole;
    const value = resolved[name]?.trim();
    if (value) return value;
    if (!missing.includes(name)) missing.push(name);
    return missingText ? missingText(name) : whole;
  });
  return { text: out, missing };
}

/**
 * Fill placeholders and drop every line that uses one without a value. Used for
 * the built-in documents shown before an admin publishes anything, so a fresh
 * install never shows "{{org.address}}" or "Contact us at ." to a reader.
 */
export function fillOrDropLines(text: string, values: PlaceholderValues): string {
  return text
    .split("\n")
    .filter((line) => fillPlaceholders(line, values).missing.length === 0)
    .map((line) => fillPlaceholders(line, values).text)
    .join("\n");
}
