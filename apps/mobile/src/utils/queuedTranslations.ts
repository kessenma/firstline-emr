// apps/mobile/src/utils/queuedTranslations.ts
//
// A queued "save these translations" item (offline_queue, operation
// update_telegram_translations), read back when the phone is online again.
//
// The queue row holds the request body as JSON. Until the body got one shared definition
// (@firstline/shared/messaging), the phone named each message `messageId`, a name the route
// does not read: the server answered "saved" and stored nothing. A row written by that
// earlier build can still be in the queue after an update, so it is read here too and sent
// in the shape of today. The earlier name is read only here, never sent.
//
// Pure. Tested in __tests__/queuedTranslations.test.ts.

import { updateTranslationsBody, type UpdateTranslationsBody } from '@firstline/shared/messaging';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * The body to send for a queued row's data, or null when it holds no translation that can
 * be saved (no list, or no entry with both a message and a text).
 */
export function queuedTranslationsBody(data: unknown): UpdateTranslationsBody | null {
  const list = (data as { translations?: unknown } | null)?.translations;
  if (!Array.isArray(list)) return null;
  const items = list.flatMap((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const id = text(item.id) || text(item.messageId);
    const translatedText = text(item.translatedText);
    return id && translatedText ? [{ id, translatedText }] : [];
  });
  return items.length > 0 ? updateTranslationsBody(items) : null;
}
