// packages/shared/src/messaging/channels.test.ts
//
// The channels' lines and the reader (reader.ts): the table keeps its English, every line of
// it is marked for the list of texts, and a reader gets the lines in their language while the
// channel's name, id and colour stay as they are.
import { describe, expect, test } from 'bun:test';
import { createI18n, messageKey } from '../i18n';
import { MESSAGING_CHANNELS, channelLabels, isChannelLine, type MessagingChannel } from './channels';
import { ENGLISH_READER, i18nFor } from './reader';

const CHANNELS = Object.keys(MESSAGING_CHANNELS) as MessagingChannel[];
const LINES = ['sendLabel', 'sendingLabel', 'sentLabel', 'failedLabel', 'unreachableLabel'] as const;

describe('the channels table', () => {
  test('every line a person reads is marked', () => {
    for (const channel of CHANNELS) {
      for (const line of LINES) expect(isChannelLine(MESSAGING_CHANNELS[channel][line])).toBe(true);
    }
  });

  test("the channel's own name is not a marked line", () => {
    for (const channel of CHANNELS) expect(isChannelLine(MESSAGING_CHANNELS[channel].label)).toBe(false);
  });
});

describe('channelLabels', () => {
  test('with no reader, and for an English reader, it is the table itself', () => {
    for (const channel of CHANNELS) {
      expect(channelLabels(channel)).toBe(MESSAGING_CHANNELS[channel]);
      expect(channelLabels(channel, ENGLISH_READER)).toBe(MESSAGING_CHANNELS[channel]);
    }
  });

  test('a reader gets the lines in their language; name, id and colour stay', () => {
    const german = createI18n('de', {
      [messageKey('Send on Telegram')]: 'Über Telegram senden',
      [messageKey('Sent on Telegram')]: 'Über Telegram gesendet',
    });
    const shown = channelLabels('telegram', german);
    expect(shown.sendLabel).toBe('Über Telegram senden');
    expect(shown.sentLabel).toBe('Über Telegram gesendet');
    // no translation in this catalog: the English line
    expect(shown.failedLabel).toBe(MESSAGING_CHANNELS.telegram.failedLabel);
    expect(shown.label).toBe('Telegram');
    expect(shown.id).toBe('telegram');
    expect(shown.brandColor).toBe(MESSAGING_CHANNELS.telegram.brandColor);
    // the table is not written to
    expect(MESSAGING_CHANNELS.telegram.sendLabel).toBe('Send on Telegram');
  });
});

describe('i18nFor', () => {
  test('no reader named means English', () => {
    const w = i18nFor();
    expect(w.translated).toBe(false);
    expect(w.t('Sent {sent} · not opened yet', { sent: 'Dec 22, 2026' })).toBe('Sent Dec 22, 2026 · not opened yet');
    expect(i18nFor(createI18n('ar')).translated).toBe(true);
  });
});
