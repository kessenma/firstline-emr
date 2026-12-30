import {
  SIGN_IN_APPROVAL_TEXT,
  actionDoneText,
  coverageSentence,
  deliveryDetail,
  staffBotOrgName,
  statsSentence,
  telegramStatusLabel,
} from '../staffBotAdmin';

describe('staff bot organization name and sign-in approval (as the web section)', () => {
  it('the name comes from Organization Profile, then the stored one', () => {
    expect(staffBotOrgName('Amman Clinic', 'Old name')).toBe('Amman Clinic');
    expect(staffBotOrgName(null, 'Old name')).toBe('Old name');
    expect(staffBotOrgName('  ', '')).toBe('no name');
    expect(staffBotOrgName(undefined, null)).toBe('no name');
  });

  it('the sign-in approval switch says what the web says', () => {
    expect(SIGN_IN_APPROVAL_TEXT.label).toBe('Let staff approve sign-ins in Telegram');
    expect(SIGN_IN_APPROVAL_TEXT.help).toMatch(/tap the number shown on the sign-in screen/);
  });
});

describe('staff bot admin wording', () => {
  it('coverage sentence', () => {
    expect(
      coverageSentence({ total: 7, push: 0, telegram: 3, both: 1, neither: 3, people: [] }),
    ).toBe('Of 7 approved staff: 0 by Apple push only, 3 by Telegram only, 1 by both, 3 by neither.');
  });

  it('telegram status', () => {
    expect(telegramStatusLabel(null)).toBe('Not connected');
    const t = { username: null, firstName: null, lastDeliveryAt: null, lastError: null };
    expect(telegramStatusLabel({ ...t, status: 'active' })).toBe('Connected');
    expect(telegramStatusLabel({ ...t, status: 'blocked' })).toBe('Blocked the bot');
    expect(telegramStatusLabel({ ...t, status: 'needs_relink' })).toBe('Needs to connect again');
    expect(telegramStatusLabel({ ...t, status: 'something_new' })).toBe('something_new');
  });

  it('delivery detail', () => {
    expect(deliveryDetail({ dropReason: 'quiet_hours', lastError: null, attempts: 0 })).toBe(
      'quiet hours',
    );
    expect(deliveryDetail({ dropReason: null, lastError: 'Forbidden', attempts: 1 })).toBe(
      'Forbidden',
    );
    expect(deliveryDetail({ dropReason: null, lastError: null, attempts: 3 })).toBe('3 tries');
    expect(deliveryDetail({ dropReason: null, lastError: null, attempts: 1 })).toBe('');
  });

  it('action results', () => {
    expect(actionDoneText('test', 1)).toBe('Test sent to 1 connected person.');
    expect(actionDoneText('disconnect', 2)).toBe('Disconnected 2 people.');
    expect(actionDoneText('remind', 3)).toBe("Reminder sent to 3 people who haven't connected.");
  });

  it('24-hour stats', () => {
    expect(statsSentence({ queued: 0, sent24h: 19, failed24h: 0, dropped24h: 2 })).toBe(
      'Last 24 hours: 19 sent, 0 failed, 2 not sent (quiet hours or settings).',
    );
    expect(statsSentence({ queued: 4, sent24h: 1, failed24h: 0, dropped24h: 0 })).toMatch(
      /4 waiting\.$/,
    );
  });
});
