import type { SetupStep } from '@firstline/shared/admin';
import {
  finishedToggleText,
  progressText,
  showAgainText,
  stepDestination,
  tickedText,
  webAdminSectionUrl,
} from '../setupChecklist';

const step = (over: Partial<SetupStep>): SetupStep => ({
  id: 'staff',
  title: 'Add your staff',
  detail: '',
  done: false,
  manual: false,
  action: 'Open',
  target: { kind: 'section', section: 'create-user' },
  ...over,
});

describe('stepDestination', () => {
  const base = 'https://emr.example.org/';

  it('opens the app section when the app has one', () => {
    expect(stepDestination(step({}), base)).toEqual({ type: 'section', id: 'createUser' });
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'database-backups' } }), base),
    ).toEqual({ type: 'section', id: 'databaseBackup' });
  });

  it('opens the organization name and server steps in the app (admin parity M6c)', () => {
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'organization-profile' } }), base),
    ).toEqual({ type: 'section', id: 'organizationProfile' });
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'server-setup' } }), base),
    ).toEqual({ type: 'section', id: 'serverSetup' });
  });

  it('opens that section on the web admin for sections the app lacks', () => {
    expect(webAdminSectionUrl('https://emr.example.org/', 'appearance')).toBe(
      'https://emr.example.org/admin?section=appearance',
    );
    // Every shared section is on the phone since Data Exchange (admin parity M6f): a section
    // id the phone doesn't know (a newer server's) still opens the web admin.
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'section-from-a-newer-server' as never } }), base),
    ).toEqual({
      type: 'url',
      url: 'https://emr.example.org/admin?section=section-from-a-newer-server',
      inBrowser: true,
    });
  });

  it('opens Data Exchange in the app (admin parity M6f)', () => {
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'data-exchange' } }), base),
    ).toEqual({ type: 'section', id: 'dataExchange' });
  });

  it('takes the app sections from the shared list', () => {
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'staff-bot' } }), base),
    ).toEqual({ type: 'section', id: 'staffBot' });
    expect(
      stepDestination(step({ target: { kind: 'section', section: 'translation-service' } }), base),
    ).toEqual({ type: 'section', id: 'translationService' });
  });

  it('opens server pages and docs in the browser', () => {
    expect(stepDestination(step({ target: { kind: 'page', href: '/auth/setup-2fa' } }), base)).toEqual({
      type: 'url',
      url: 'https://emr.example.org/auth/setup-2fa',
      inBrowser: true,
    });
    const docs = 'https://docs.firstline.care/self-hosting/backups/';
    expect(stepDestination(step({ target: { kind: 'docs', href: docs } }), base)).toEqual({
      type: 'url',
      url: docs,
      inBrowser: true,
    });
  });
});

describe('wording', () => {
  it('matches the web dashboard', () => {
    expect(progressText({ doneCount: 3, total: 9 })).toBe(
      "3 of 9 done. Steps tick themselves when Firstline can see they're done.",
    );
    expect(finishedToggleText(false, 1)).toBe('Show 1 finished step');
    expect(finishedToggleText(false, 4)).toBe('Show 4 finished steps');
    expect(finishedToggleText(true, 4)).toBe('Hide finished steps');
    expect(showAgainText({ complete: false, doneCount: 5, total: 9 })).toBe(
      'Show the setup checklist again (5 of 9 done)',
    );
    expect(showAgainText({ complete: true, doneCount: 9, total: 9 })).toBe(
      'Show the setup checklist again (all 9 done)',
    );
  });

  it('says who ticked a manual step', () => {
    const s = step({ manual: true, done: true, doneAt: '2026-12-12T12:00:00Z', doneByName: 'Ada L' });
    expect(tickedText(s)).toBe('Ticked by Ada L on 12 Dec 2026.');
    expect(tickedText({ ...s, doneByName: null })).toBe('Ticked on 12 Dec 2026.');
    expect(tickedText(step({ done: true }))).toBeNull();
  });
});
