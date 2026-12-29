// packages/shared/src/anesthesia/bodyRead.ts
// Small readers for request bodies, used by the round 2 contract files (infusions.ts,
// handoffs.ts, shortCase.ts, requests.ts, missionSettings.ts, drugSheet.ts). Not part of the
// package's entry point: api.ts keeps its own copies for the first contract.
//
// A phone sends a local row as it is: booleans as 0 and 1, numbers sometimes as text, a JSON
// column as JSON text. These read all of those the same way.

export type Body = Record<string, unknown>;

export const has = (b: Body, k: string): boolean =>
  Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;

/** True when the key is absent, null or an empty string: "nothing was sent". */
export const blank = (b: Body, k: string): boolean => !has(b, k) || b[k] === null || b[k] === '';

/** Trimmed text of at most `max` characters, or null for nothing. Longer text is refused. */
export function text(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length > max ? undefined : t;
}

export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

export function bool(v: unknown): boolean | null {
  if (v === true || v === 1 || v === '1' || v === 'true') return true;
  if (v === false || v === 0 || v === '0' || v === 'false') return false;
  return null;
}

/** A JSON column: the value itself, or the JSON text a phone stores. Undefined when unreadable. */
export function json(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  if (v.trim() === '') return null;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return undefined;
  }
}

export function oneOf<T extends string>(v: unknown, list: readonly T[]): T | null {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null;
}

/** `YYYY-MM-DD` that is a real day, or null. */
export function day(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const ms = Date.parse(`${v}T00:00:00.000Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v ? v : null;
}

/** "a, b or c" for an error sentence. */
export function listed(values: readonly string[]): string {
  if (values.length < 2) return values.join('');
  return `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
}
