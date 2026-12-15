// A demo visitor's photo or voice note as a chat message, and where it sits in the thread.

import type { DemoMediaItem } from '../../../../../services/demoMedia';
import type { TelegramMessage } from '../telegramTypes';
import { demoMessageFrom, withDemoMessages } from '../demoMessages';

const at = (time: string) => new Date(time);

function stored(id: string, time: Date): TelegramMessage {
  return { _id: id, text: id, sender: 'Patient', timestamp: time, isSelf: false, type: 'text' };
}

function tried(id: string, time: Date, overrides: Partial<DemoMediaItem> = {}): DemoMediaItem {
  return {
    id,
    type: 'image',
    place: { kind: 'chat', telegramChatId: 'chat-42' },
    uri: `file:///caches/demo-media/${id}.jpg`,
    fileName: `${id}.jpg`,
    createdAt: time,
    sample: false,
    ...overrides,
  };
}

describe('demoMessageFrom', () => {
  it('draws a photo from the file on the phone, marked as a demo item', () => {
    const message = demoMessageFrom(tried('demo-media-1', at('2026-12-15T10:00:00Z')), 'Dana Reviewer');

    expect(message).toMatchObject({
      _id: 'demo-media-1',
      telegramChatId: 'chat-42',
      text: 'Image',
      sender: 'Dana Reviewer',
      isSelf: true,
      type: 'image',
      signedUrl: 'file:///caches/demo-media/demo-media-1.jpg',
      demoLocal: true,
    });
    // `mediaUrl` names a stored file. A demo item has none, so nothing looks it up.
    expect(message.mediaUrl).toBeUndefined();
  });

  it('draws a voice note with its length and format', () => {
    const message = demoMessageFrom(
      tried('demo-media-2', at('2026-12-15T10:00:00Z'), {
        type: 'audio',
        uri: 'file:///caches/demo-media/demo-media-2.wav',
        fileName: 'demo-media-2.wav',
        durationSeconds: 7.4,
      }),
      'Dana Reviewer',
    );

    expect(message).toMatchObject({
      type: 'audio',
      text: 'Audio message (7 seconds)',
      signedUrl: 'file:///caches/demo-media/demo-media-2.wav',
      format: 'wav',
      demoLocal: true,
    });
  });
});

describe('withDemoMessages', () => {
  it('returns the very same list when there is nothing from the demo', () => {
    const messages = [stored('a', at('2026-12-15T09:00:00Z'))];
    expect(withDemoMessages(messages, [], 'Dana Reviewer')).toBe(messages);
  });

  it('adds a demo item at the end of an older thread, and leaves the thread list alone', () => {
    const messages = [stored('a', at('2026-12-15T09:00:00Z')), stored('b', at('2026-12-15T09:30:00Z'))];

    const shown = withDemoMessages(messages, [tried('demo-media-1', at('2026-12-15T10:00:00Z'))], 'Dana');

    expect(shown.map((m) => m._id)).toEqual(['a', 'b', 'demo-media-1']);
    expect(messages.map((m) => m._id)).toEqual(['a', 'b']);
  });

  it('keeps a later message from the server after the demo item', () => {
    const messages = [stored('a', at('2026-12-15T09:00:00Z')), stored('c', at('2026-12-15T11:00:00Z'))];

    const shown = withDemoMessages(
      messages,
      [tried('demo-media-1', at('2026-12-15T10:00:00Z')), tried('demo-media-2', at('2026-12-15T10:05:00Z'))],
      'Dana',
    );

    expect(shown.map((m) => m._id)).toEqual(['a', 'demo-media-1', 'demo-media-2', 'c']);
  });

  it('treats a message whose time cannot be read as older', () => {
    const messages = [stored('a', at('2026-12-15T09:00:00Z')), stored('unreadable', new Date('not a date'))];

    const shown = withDemoMessages(messages, [tried('demo-media-1', at('2026-12-15T10:00:00Z'))], 'Dana');

    expect(shown.map((m) => m._id)).toEqual(['a', 'unreadable', 'demo-media-1']);
  });

  it('shows a demo item in an empty thread', () => {
    const shown = withDemoMessages([], [tried('demo-media-1', at('2026-12-15T10:00:00Z'))], 'Dana');
    expect(shown).toHaveLength(1);
    expect(shown[0].demoLocal).toBe(true);
  });
});
