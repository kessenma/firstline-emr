import {
  afterEdit,
  afterScheduled,
  DRAFT_REMINDER_MINUTES,
  NO_SESSION,
  onBackground,
  onForeground,
  reminderText,
  shouldAskPermission,
} from '../myCases/reminder';

const draft = { scopeKey: 'm1', missionId: 'm1', day: '2026-12-29' };
const NOW = Date.parse('2026-12-28T18:00:00Z');

describe('draft reminder (D10)', () => {
  it('does nothing when nothing was edited on this phone', () => {
    expect(onBackground(NO_SESSION, { now: NOW, unpublishedChanges: 3, permission: 'granted' })).toEqual({ kind: 'nothing', why: 'no_edit' });
  });

  it('schedules one reminder 5 minutes after the app goes to the background', () => {
    const s = afterEdit(NO_SESSION, draft);
    const d = onBackground(s, { now: NOW, unpublishedChanges: 2, permission: 'granted' });
    expect(d).toEqual({ kind: 'schedule', at: NOW + DRAFT_REMINDER_MINUTES * 60_000, ...draft });
  });

  it('does not schedule once the list is published (no changes left)', () => {
    const s = afterEdit(NO_SESSION, draft);
    expect(onBackground(s, { now: NOW, unpublishedChanges: 0, permission: 'granted' })).toEqual({ kind: 'nothing', why: 'published' });
  });

  it('degrades quietly without permission: nothing is scheduled', () => {
    const s = afterEdit(NO_SESSION, draft);
    for (const permission of ['denied', 'not_asked', 'unknown'] as const) {
      expect(onBackground(s, { now: NOW, unpublishedChanges: 1, permission })).toEqual({ kind: 'nothing', why: 'no_permission' });
    }
  });

  it('cancels on return; a cancelled reminder may be scheduled again, a shown one never', () => {
    let s = afterScheduled(afterEdit(NO_SESSION, draft), NOW + 300_000);
    expect(onBackground(s, { now: NOW + 1, unpublishedChanges: 1, permission: 'granted' }).kind).toBe('nothing');
    // Back after 1 minute: cancelled before it showed.
    const early = onForeground(s, NOW + 60_000);
    expect(early.cancel).toBe(true);
    expect(early.session.delivered).toBe(false);
    s = early.session;
    expect(onBackground(s, { now: NOW + 120_000, unpublishedChanges: 1, permission: 'granted' }).kind).toBe('schedule');
    // Back after it showed: no second reminder in this editing session.
    s = afterScheduled(s, NOW + 420_000);
    const late = onForeground(s, NOW + 500_000);
    expect(late.session.delivered).toBe(true);
    expect(onBackground(afterEdit(late.session, draft), { now: NOW + 600_000, unpublishedChanges: 1, permission: 'granted' })).toEqual({
      kind: 'nothing',
      why: 'already_reminded',
    });
  });

  it('asks for permission once, never on a demo, never after an answer', () => {
    expect(shouldAskPermission({ askedBefore: false, permission: 'not_asked', isDemo: false })).toBe(true);
    expect(shouldAskPermission({ askedBefore: true, permission: 'not_asked', isDemo: false })).toBe(false);
    expect(shouldAskPermission({ askedBefore: false, permission: 'denied', isDemo: false })).toBe(false);
    expect(shouldAskPermission({ askedBefore: false, permission: 'granted', isDemo: false })).toBe(false);
    expect(shouldAskPermission({ askedBefore: false, permission: 'not_asked', isDemo: true })).toBe(false);
  });

  it('names no patient', () => {
    expect(reminderText('Tue 29 Dec')).toEqual({
      title: 'List not published',
      body: "Your list for Tue 29 Dec isn't published yet. Open the Theatre list to publish it.",
    });
  });
});
