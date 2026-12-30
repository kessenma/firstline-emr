// apps/mobile/src/utils/admin/listAnswer.ts
//
// One list read by an admin screen (backups, files in storage): the rows, or the sentence to
// show when the server refused or failed. A refusal must not look like an empty list ("No
// backups yet") when the server said 401, 403 or 500. Pure: no React Native imports.

import { failureMessage, NO_CONNECTION_MESSAGE } from '../apiFailure';

export interface ListAnswer<T> {
  items: T[];
  /** Null when the list was read; otherwise what to show instead of "nothing here". */
  error: string | null;
}

/** Reads a list answer: `body[key]` on a 2xx, the server's sentence otherwise. */
export async function readListAnswer<T>(
  response: { ok: boolean; status: number; text: () => Promise<string> },
  key: string,
  fallback: string,
): Promise<ListAnswer<T>> {
  const text = await response.text().catch(() => '');
  if (!response.ok) return { items: [], error: failureMessage(response.status, text, fallback) };
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    const items = body?.[key];
    return Array.isArray(items) ? { items: items as T[], error: null } : { items: [], error: `${fallback} (unexpected answer)` };
  } catch {
    return { items: [], error: `${fallback} (unexpected answer)` };
  }
}

/** The answer for a request that never got one (no connection, server down). */
export function unreachableList<T>(): ListAnswer<T> {
  return { items: [], error: NO_CONNECTION_MESSAGE };
}
