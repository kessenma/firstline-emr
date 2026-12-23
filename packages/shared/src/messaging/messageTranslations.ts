// Saving translations on a patient chat's messages:
// PATCH /api/telegram-thread/<chat>/update-translations.
//
// The body and the answer are written once here, for the web route (and its test) and for the
// phone's two senders: the chat screen and the replay of its offline queue. The phone once
// named a message `messageId` where the route reads `id`; the route answered "saved" and
// stored nothing. Build the body here so the two sides cannot name the field differently again.

export interface MessageTranslationItem {
  /** The id of the message: the same in the thread's list and in the synced messages table. */
  id: string;
  /** The translation to store on that message. */
  translatedText: string;
  isTranslated: boolean;
  /** Whether the chat shows the translation or the original text. */
  showTranslated: boolean;
}

export interface UpdateTranslationsBody {
  translations: MessageTranslationItem[];
}

/** What the route answers with status 200. */
export interface UpdateTranslationsAnswer {
  /** False when nothing was stored. */
  success: boolean;
  /** How many of the items were stored on a message. */
  updatedCount: number;
  /** Ids that no message of the chat has. Nothing was stored for them. */
  unknownIds: string[];
}

/** The body for translations just made: each is marked translated and shown. */
export function updateTranslationsBody(
  items: ReadonlyArray<{ id: string; translatedText: string }>,
): UpdateTranslationsBody {
  return {
    translations: items.map(({ id, translatedText }) => ({
      id,
      translatedText,
      isTranslated: true,
      showTranslated: true,
    })),
  };
}

/** One item as the route takes it: a message id and a text; the two marks are optional. */
export function isMessageTranslationItem(
  value: unknown,
): value is Pick<MessageTranslationItem, 'id' | 'translatedText'> &
  Partial<Pick<MessageTranslationItem, 'isTranslated' | 'showTranslated'>> {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  const mark = (v: unknown) => v === undefined || typeof v === 'boolean';
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.translatedText === 'string' &&
    item.translatedText.length > 0 &&
    mark(item.isTranslated) &&
    mark(item.showTranslated)
  );
}
