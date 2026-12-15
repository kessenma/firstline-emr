// One-line preview of a thread's latest message for the Messages list.
import { structuredMessagePreview } from "@firstline/shared/messaging";

interface PreviewMessage {
  type?: string | null;
  text?: string | null;
}

export const NO_MESSAGES_PREVIEW = "No messages yet...";

export function threadPreviewText(messages: PreviewMessage[] | null | undefined): string {
  const last = messages?.[0];
  if (!last) return NO_MESSAGES_PREVIEW;
  // Patient cards, lead requests and call summaries carry JSON in `text`.
  return structuredMessagePreview(last.type, last.text) ?? (last.text || NO_MESSAGES_PREVIEW);
}
