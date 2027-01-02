// packages/shared/src/notifications/samples.test.ts
import { describe, expect, test } from 'bun:test';
import { NOTICE_KIND_IDS, SAMPLE_IDS, noticeKind } from './catalog';
import { NOTICES_NEVER_SENT, NOTICES_NEED_HINTS, noticeKindLine, parseNoticeKind } from './cliSend';
import { NOTICE_AUDIENCE, buildSample, noticeKindsFor, receivesNotice, sampleNeeds } from './samples';

const refs = {
  patientId: '11111111-1111-4111-8111-111111111111',
  missionId: '22222222-2222-4222-8222-222222222222',
  threadId: '33333333-3333-4333-8333-333333333333',
  email: 'run-1.admin1@testaccount.invalid',
};

describe('who gets each kind', () => {
  test('every kind has an audience, and nothing else does', () => {
    expect(Object.keys(NOTICE_AUDIENCE).sort()).toEqual([...NOTICE_KIND_IDS].sort());
  });

  test('admin kinds reach admins only; account kinds reach everyone', () => {
    const triage = { admin: false, kind: 'triage' } as const;
    const triageAdmin = { admin: true, kind: 'triage' } as const;
    const clinician = { admin: false, kind: 'clinician' } as const;
    expect(receivesNotice('admin.new_signup', triage)).toBe(false);
    expect(receivesNotice('admin.new_signup', triageAdmin)).toBe(true);
    expect(receivesNotice('account.approved', clinician)).toBe(true);
    expect(receivesNotice('patient.created', clinician)).toBe(false);
    expect(receivesNotice('patient.created', triage)).toBe(true);
    expect(receivesNotice('case_list.put_on', clinician)).toBe(true);
    expect(receivesNotice('case_list.put_on', triageAdmin)).toBe(false);
    // An admin gets what the role gets, and more.
    for (const id of noticeKindsFor(triage)) expect(receivesNotice(id, triageAdmin)).toBe(true);
    expect(noticeKindsFor(triageAdmin).length).toBeGreaterThan(noticeKindsFor(triage).length);
  });

  test('every recipients line that says admins is an admin kind', () => {
    for (const id of NOTICE_KIND_IDS) {
      if (/^All admins/.test(noticeKind(id).recipients)) expect(`${id}: ${NOTICE_AUDIENCE[id]}`).toBe(`${id}: admins`);
    }
  });
});

describe('a sample from a person\'s own records', () => {
  test('what each kind needs, read from its sample', () => {
    expect(sampleNeeds('patient.created')).toEqual(['patient']);
    expect(sampleNeeds('patient.specialty_case')).toEqual([]);
    expect(sampleNeeds('anesthesia.lead_marked')).toEqual(['mission']);
    expect(sampleNeeds('messages.staff_message')).toEqual(['thread']);
    expect(sampleNeeds('admin.feedback')).toEqual([]);
  });

  test('with every record there, no link names a made-up id', () => {
    const madeUp = Object.values(SAMPLE_IDS);
    for (const id of NOTICE_KIND_IDS) {
      const built = buildSample(id, refs);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      for (const fake of madeUp) expect(`${id}: ${built.link ?? ''}`).not.toContain(fake);
      if (built.patientId) expect(built.patientId).toBe(refs.patientId);
    }
    expect(buildSample('admin.two_factor_reset_request', refs)).toMatchObject({ ok: true, link: `/admin?section=password-reset&email=${encodeURIComponent(refs.email)}` });
  });

  test('a missing record refuses the kind, naming what is missing', () => {
    expect(buildSample('patient.created', {})).toEqual({ ok: false, missing: ['patient'] });
    expect(buildSample('messages.staff_message', { patientId: refs.patientId })).toEqual({ ok: false, missing: ['thread'] });
    expect(buildSample('patient.telegram_message', {})).toEqual({ ok: true, params: { patientId: null }, patientId: null, link: '/patient-dashboard' });
  });
});

describe('the command line\'s list', () => {
  test('never sent: the call kinds, the device test push and announcements, each with a reason', () => {
    expect(Object.keys(NOTICES_NEVER_SENT).sort()).toEqual(['admin.announcement', 'call.ringing', 'call.stopped', 'push.test']);
    // Every kind without a row but these is the patient message, which goes by push and staff bot.
    const noRow = NOTICE_KIND_IDS.filter((id) => noticeKind(id).store !== 'notifications' && !(id in NOTICES_NEVER_SENT));
    expect(noRow).toEqual(['patient.telegram_message']);
  });

  test('kinds and "all" parse; nothing else does', () => {
    expect(parseNoticeKind('all')).toBe('all');
    expect(parseNoticeKind('call.missed')).toBe('call.missed');
    for (const bad of ['ALL', 'call', 'call.missed ', 3, null]) expect(parseNoticeKind(bad)).toBeNull();
  });

  test('each line says whether it is sent', () => {
    expect(noticeKindLine('account.approved').sends).toBe('yes');
    expect(noticeKindLine('call.ringing').sends).toStartWith('never: needs a live call');
    expect(noticeKindLine('anesthesia.lead_marked').sends).toBe("when the set has it: a mission of the account's own");
    for (const hint of Object.values(NOTICES_NEED_HINTS)) expect(hint).toStartWith('needs ');
  });
});
