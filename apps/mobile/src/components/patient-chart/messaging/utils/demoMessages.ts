// apps/mobile/src/components/patient-chart/messaging/utils/demoMessages.ts
//
// A demo visitor's photo or voice note as a message in the patient chat (demo plan D10).
// These are made for the screen only: they are never put into the thread's own list, the
// local database or a queue, so a sync, a refresh or a reconnect has nothing to send.

import type { DemoMediaItem } from '../../../../services/demoMedia';
import type { TelegramMessage } from './telegramTypes';

function extensionOf(name: string): string | undefined {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(name.split(/[?#]/)[0]);
  return match ? match[1].toLowerCase() : undefined;
}

/** What the bubble needs to draw one demo item. */
export function demoMessageFrom(item: DemoMediaItem, sender: string): TelegramMessage {
  const telegramChatId = item.place.kind === 'chat' ? item.place.telegramChatId : undefined;
  return {
    _id: item.id,
    telegramChatId,
    text:
      item.type === 'image'
        ? 'Image'
        : `Audio message (${Math.round(item.durationSeconds ?? 0)} seconds)`,
    sender,
    timestamp: item.createdAt,
    isSelf: true,
    type: item.type,
    // The file on this phone. No `mediaUrl`: that names a stored file, and there is none.
    signedUrl: item.uri,
    format: item.type === 'audio' ? extensionOf(item.fileName) : undefined,
    demoLocal: true,
  };
}

function timeOf(message: TelegramMessage): number {
  const time = message.timestamp instanceof Date ? message.timestamp.getTime() : NaN;
  return Number.isFinite(time) ? time : NaN;
}

/**
 * The thread with the demo items placed by time. With no demo items it returns the very
 * same list, so nothing changes on a server that isn't a demo. A message whose time can't
 * be read counts as older than every demo item.
 */
export function withDemoMessages(
  messages: TelegramMessage[],
  items: DemoMediaItem[],
  sender: string,
): TelegramMessage[] {
  if (items.length === 0) return messages;

  const merged = [...messages];
  for (const item of items) {
    const message = demoMessageFrom(item, sender);
    const time = timeOf(message);
    let index = merged.length;
    while (index > 0 && timeOf(merged[index - 1]) > time) index -= 1;
    merged.splice(index, 0, message);
  }
  return merged;
}
