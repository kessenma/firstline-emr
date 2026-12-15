// apps/web/components/patient-chart/telegram-messages/view-model/demoChatMessages.ts
//
// Photos and voice notes a visitor tried in a patient chat on a demo, in the
// shape the thread shows (docs/features/demo-mode-plan.md, D10). They are
// added to the list for display only: they never enter the messages the
// server sent, the message cache or any request.

import type { DemoMediaItem } from "@/lib/demo/tryMedia";
import type { TelegramMessage } from "./types";

// One message object per kept item, so the thread doesn't see a new message
// every time the list is built again.
const converted = new WeakMap<DemoMediaItem, TelegramMessage>();

export function demoChatMessage(item: DemoMediaItem): TelegramMessage {
  const known = converted.get(item);
  if (known) return known;
  const message: TelegramMessage = {
    _id: item.id,
    text: item.kind === "voice" ? "Audio sent" : "Image sent",
    sender: "You",
    timestamp: new Date(item.addedAt),
    isSelf: true,
    type: item.kind === "voice" ? "audio" : "image",
    // No mediaUrl: there is no stored file to ask the server for.
    signedUrl: item.url,
    demoLocal: true,
  };
  converted.set(item, message);
  return message;
}

const timeOf = (message: TelegramMessage): number => {
  const time = new Date(message.timestamp).getTime();
  return Number.isNaN(time) ? 0 : time;
};

/**
 * The thread with the kept items put in by time (the device's clock). With no
 * items the same list comes back, so nothing changes anywhere else. The
 * server's messages keep their order.
 */
export function withDemoMessages(
  messages: TelegramMessage[],
  items: readonly DemoMediaItem[],
): TelegramMessage[] {
  if (items.length === 0) return messages;
  const out = [...messages];
  for (const item of items) {
    const message = demoChatMessage(item);
    // After every message that is not later than it, the kept ones included.
    let at = out.length;
    while (at > 0 && timeOf(out[at - 1]) > item.addedAt) at--;
    out.splice(at, 0, message);
  }
  return out;
}

/** The kept photos of one chat, for the chart's Telegram media gallery. */
export function demoChatPhotos(
  items: readonly DemoMediaItem[],
): { url: string; fileName: string; demoLocal: true }[] {
  return items
    .filter((item) => item.kind === "photo")
    .map((item) => ({ url: item.url, fileName: item.fileName, demoLocal: true as const }));
}
