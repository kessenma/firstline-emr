// Which outbound messaging channels exist, and how to label them.
//
// Telegram is the only one today, but the labels and brand colour were already
// hardcoded at each call site ("Send on Telegram", #24A1DE, the Telegram mark).
// Adding WhatsApp that way means finding every one of them. Registering the
// channel here instead makes it one entry plus one icon per platform.
//
// Icons are deliberately NOT here: web renders a DOM <svg>, mobile needs
// react-native-svg, and no single component serves both. Each platform keeps a
// thin icon map keyed by `MessagingChannel`.

import { msg, type I18n, type MessageDescriptor } from '../i18n';
import { ENGLISH_READER } from './reader';

export type MessagingChannel = 'telegram';

export interface ChannelDescriptor {
  id: MessagingChannel;
  /** The channel's own name, never translated. */
  label: string;
  /** Official brand colour, for the icon tint. */
  brandColor: string;
  sendLabel: string;
  sendingLabel: string;
  sentLabel: string;
  failedLabel: string;
  /** Shown when the patient has no address on any channel. */
  unreachableLabel: string;
}

export const MESSAGING_CHANNELS: Record<MessagingChannel, ChannelDescriptor> = {
  telegram: {
    id: 'telegram',
    label: 'Telegram',
    brandColor: '#24A1DE',
    sendLabel: 'Send on Telegram',
    sendingLabel: 'Sending…',
    sentLabel: 'Sent on Telegram',
    failedLabel: 'Send failed — retry',
    unreachableLabel: 'This patient has no Telegram chat',
  },
};

/**
 * The channels' lines, marked for the list of texts. The table above keeps its English:
 * `channelLabels()` draws the reader's words. channels.test.ts fails when a line of the table
 * is not marked here.
 */
const CHANNEL_LINES: readonly MessageDescriptor[] = [
  msg('Send on Telegram'),
  msg('Sending…'),
  msg('Sent on Telegram'),
  msg('Send failed — retry'),
  msg('This patient has no Telegram chat'),
];
const CHANNEL_LINE_KEYS: ReadonlySet<string> = new Set(CHANNEL_LINES.map((m) => m.message));

/** True when the text is one of the marked lines. For the test. */
export function isChannelLine(text: string): boolean {
  return CHANNEL_LINE_KEYS.has(text);
}

/**
 * A channel's lines in the reader's language. The channel's own name, its id and its colour
 * are as in the table. With no reader named: the table's English.
 */
export function channelLabels(
  channel: MessagingChannel,
  i18n: I18n = ENGLISH_READER,
): ChannelDescriptor {
  const d = MESSAGING_CHANNELS[channel];
  if (i18n.lang === 'en') return d;
  const line = (text: string) => (CHANNEL_LINE_KEYS.has(text) ? i18n.t(text) : text);
  return {
    id: d.id,
    label: d.label,
    brandColor: d.brandColor,
    sendLabel: line(d.sendLabel),
    sendingLabel: line(d.sendingLabel),
    sentLabel: line(d.sentLabel),
    failedLabel: line(d.failedLabel),
    unreachableLabel: line(d.unreachableLabel),
  };
}

/** Just the identifying fields a channel lookup needs off a patient record. */
export interface ChannelAddressable {
  telegramChatId?: string | null;
}

/**
 * Which channel this patient is currently reachable on, or `null`.
 *
 * Order matters once there is more than one: the first channel with an address
 * wins, so put the preferred one first.
 */
export function getPatientChannel(
  patient: ChannelAddressable | null | undefined,
): MessagingChannel | null {
  if (patient?.telegramChatId?.trim()) return 'telegram';
  return null;
}

export function getChannelDescriptor(
  channel: MessagingChannel | null | undefined,
): ChannelDescriptor | null {
  return channel ? MESSAGING_CHANNELS[channel] : null;
}
