// One-line preview of a thread's latest message for the Messages list.
import { structuredMessagePreview } from '@firstline/shared/messaging';

interface PreviewMessage {
  type?: string | null;
  text?: string | null;
}

export const NO_MESSAGES_PREVIEW = 'No messages yet...';

export function threadPreviewText(messages: PreviewMessage[] | null | undefined): string {
  const last = messages?.[0];
  if (!last) return NO_MESSAGES_PREVIEW;

  if (last.type === 'image') return '📷 Photo';
  if (last.type === 'audio') return '🎤 Voice message';

  // Patient cards, lead requests and call summaries carry JSON in `text`.
  const structured = structuredMessagePreview(last.type, last.text);
  if (structured) return structured;

  return last.text || NO_MESSAGES_PREVIEW;
}
