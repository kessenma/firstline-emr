// What the phone's chat shows about where a patient's messages go (phases/12-phone-labels.md):
// the answer of GET /api/patient/{id}/channel read field by field, the badge, hint and banner it
// gives, the "sent on Telegram" marks, and the texts held equal to the web chart's.

import * as fs from 'fs';
import * as path from 'path';
import {
  NOTICES_BLOCKED_TEXT,
  PORTAL_COMPOSER_HINT,
  SENT_ON_TELEGRAM_LABEL,
  channelLabels,
  channelViewFromResponse,
  markSentOnTelegram,
  type PatientChannelView,
} from '../patientChannel';
import type { TelegramMessage } from '../../components/patient-chart/messaging/utils/telegramTypes';

const portalAnswer = {
  channel: 'portal',
  mode: 'portal',
  doorbell: 'ok',
  portalLastSeenAt: '2026-12-01T09:00:00.000Z',
  sentOnTelegram: ['m-2'],
};

function view(over: Partial<PatientChannelView> = {}): PatientChannelView {
  return {
    channel: 'portal',
    mode: 'portal',
    doorbell: 'ok',
    portalLastSeenAt: null,
    sentOnTelegram: [],
    ...over,
  };
}

function message(id: string, isSelf: boolean, sender = 'Patient'): TelegramMessage {
  return {
    _id: id,
    text: `text ${id}`,
    sender,
    timestamp: new Date('2026-12-01T08:00:00.000Z'),
    isSelf,
    type: 'text',
  };
}

describe('channelViewFromResponse', () => {
  it('takes a portal answer as it is', () => {
    expect(channelViewFromResponse({ status: 200, data: portalAnswer })).toEqual(portalAnswer);
  });

  it('takes a Telegram answer from a server without the sent-on-Telegram list', () => {
    expect(
      channelViewFromResponse({
        status: 200,
        data: { channel: 'telegram', mode: 'chooser', doorbell: null, portalLastSeenAt: null },
      }),
    ).toEqual({
      channel: 'telegram',
      mode: 'chooser',
      doorbell: null,
      portalLastSeenAt: null,
      sentOnTelegram: [],
    });
  });

  it.each([
    ['offline (network failure)', 0],
    ['an older server without the route', 404],
    ['a chart the caller may not open', 403],
    ['a signed-out phone', 401],
    ['a server error', 500],
  ])('gives nothing for %s', (_what, status) => {
    expect(channelViewFromResponse({ status, data: portalAnswer })).toBeNull();
  });

  it.each([
    ['no body', undefined],
    ['a string', 'portal'],
    ['an unknown channel', { ...portalAnswer, channel: 'sms' }],
    ['no channel', { mode: 'portal' }],
  ])('gives nothing for %s', (_what, data) => {
    expect(channelViewFromResponse({ status: 200, data })).toBeNull();
  });

  it('keeps only string ids and known values', () => {
    expect(
      channelViewFromResponse({
        status: 200,
        data: {
          channel: 'portal',
          mode: 'weird',
          doorbell: 'maybe',
          portalLastSeenAt: 12,
          sentOnTelegram: ['a', 3, '', null, 'b'],
        },
      }),
    ).toEqual({
      channel: 'portal',
      mode: 'telegram',
      doorbell: null,
      portalLastSeenAt: null,
      sentOnTelegram: ['a', 'b'],
    });
  });
});

describe('channelLabels', () => {
  it('portal patient: Portal badge and the composer hint', () => {
    expect(channelLabels(view())).toEqual({
      badge: 'Portal',
      composerHint: PORTAL_COMPOSER_HINT,
      noticesBlocked: null,
    });
  });

  it('portal patient whose notices are refused: the banner too', () => {
    expect(channelLabels(view({ doorbell: 'blocked' })).noticesBlocked).toBe(NOTICES_BLOCKED_TEXT);
  });

  it('Telegram patient: the Telegram badge only (a blocked doorbell does not matter there)', () => {
    expect(channelLabels(view({ channel: 'telegram', doorbell: 'blocked' }))).toEqual({
      badge: 'Telegram',
      composerHint: null,
      noticesBlocked: null,
    });
  });

  it('no answer, offline or a patient without a channel: nothing', () => {
    const none = { badge: null, composerHint: null, noticesBlocked: null };
    expect(channelLabels(null)).toEqual(none);
    expect(channelLabels(view({ channel: 'none' }))).toEqual(none);
    expect(channelLabels(view(), { isOffline: true })).toEqual(none);
    expect(channelLabels(view({ channel: 'telegram' }), { isOffline: true })).toEqual(none);
  });
});

describe('markSentOnTelegram', () => {
  const list = [message('m-1', false), message('m-2', false), message('m-3', true, 'Sam Staff')];

  it('marks the listed patient messages on their sender line', () => {
    const marked = markSentOnTelegram(list, view({ sentOnTelegram: ['m-2', 'm-3'] }));
    expect(marked.map(m => m.sender)).toEqual([
      'Patient',
      `Patient · ${SENT_ON_TELEGRAM_LABEL}`,
      'Sam Staff',
    ]);
    // The rest of the message is untouched, and so is the list it came from.
    expect(marked[1]).toEqual({ ...list[1], sender: `Patient · ${SENT_ON_TELEGRAM_LABEL}` });
    expect(list[1].sender).toBe('Patient');
    expect(marked[0]).toBe(list[0]);
  });

  it('gives back the same list when nothing is marked', () => {
    expect(markSentOnTelegram(list, null)).toBe(list);
    expect(markSentOnTelegram(list, view())).toBe(list);
    expect(markSentOnTelegram(list, view({ sentOnTelegram: ['other'] }))).toBe(list);
  });
});

describe('texts', () => {
  it('are the web chart\'s, word for word', () => {
    const web = fs.readFileSync(
      path.join(
        __dirname,
        '../../../../web/components/patient-chart/telegram-messages/PortalChannelBadge.tsx',
      ),
      'utf8',
    );
    for (const text of [PORTAL_COMPOSER_HINT, NOTICES_BLOCKED_TEXT, SENT_ON_TELEGRAM_LABEL]) {
      expect(web).toContain(JSON.stringify(text));
    }
  });
});
