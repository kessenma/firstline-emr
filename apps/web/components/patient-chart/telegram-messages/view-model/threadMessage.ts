// apps/web/components/patient-chart/telegram-messages/view-model/threadMessage.ts
//
// One message of a thread's JSON list (GET /api/telegram-thread/<chat>/get) in the
// shape the chart's chat shows (TelegramMessage).
//
// The list names a message `id` (lib/telegram-db-helpers.ts, the demo seed); older entries
// may carry `_id`. A translation saved on a phone or on the web (update-translations) is
// stored on the entry as translatedText / isTranslated / showTranslated, and the chat
// (view/MessageRenderer.tsx) shows it from these fields. Dropping them here left the chart
// showing the original text only.

import type { TelegramMessage } from "./types";

/** A message as the thread's JSON list holds it. */
export interface ThreadListMessage {
  id?: string;
  _id?: string;
  text: string;
  originalMessage?: string;
  sender: string;
  timestamp: string | Date;
  type: string;
  mediaUrl?: string;
  encryptedMedia?: string;
  encryptionKey?: string;
  translatedText?: string | null;
  isTranslated?: boolean;
  showTranslated?: boolean;
}

export function messageFromThread(
  message: ThreadListMessage,
  extra: { signedUrl?: string | null; selfName: string },
): TelegramMessage {
  const translatedText =
    typeof message.translatedText === "string" && message.translatedText.trim() !== ""
      ? message.translatedText
      : undefined;
  const isTranslated = translatedText !== undefined && message.isTranslated !== false;
  return {
    _id: (message.id ?? message._id) as string,
    text: message.text,
    originalMessage: message.originalMessage,
    sender: message.sender,
    timestamp: new Date(message.timestamp),
    isSelf: message.sender === extra.selfName,
    type: message.type,
    mediaUrl: message.mediaUrl,
    encryptedMedia: message.encryptedMedia,
    encryptionKey: message.encryptionKey,
    signedUrl: extra.signedUrl ?? undefined,
    translatedText,
    isTranslated,
    // A translation stored without a choice (the demo seed) is shown, as the chat's own
    // "Translate" shows a new one; a stored choice for the original is kept.
    showTranslated: isTranslated && message.showTranslated !== false,
  };
}
