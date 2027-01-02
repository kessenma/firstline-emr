// packages/shared/src/notifications/catalog.test.ts
import { describe, expect, test } from 'bun:test';
import { ADMIN_SECTIONS } from '../admin/constants';
import { CASE_NOTICE_KINDS } from '../my-cases/api';
import { ANESTHESIA_RECORD_MODULE, MODULES, SURGERY_MODULE } from '../modules';
import {
  NOTICE_CATEGORIES,
  NOTICE_KIND_IDS,
  NOTICE_KINDS,
  NOTICE_ROW_TYPES,
  caseListNoticeId,
  noticeKind,
  noticeLink,
  noticeModuleOf,
  noticePushType,
} from './catalog';
import { LEGACY_NOTICE_LINKS, legacyNoticeRedirect, noticeLinks } from './links';

const OPENS = /^(sheet:(newSignups|unassignedPatient|onboarding|announcement|feedback|mission|account)|screen:(PatientChart|MyCases|Messages|AdminSection|Profile|Call|AnesthesiaSettings)|web|list|none)$/;

describe('notice catalog', () => {
  test('ids are <area>.<name> in lower snake case', () => {
    for (const id of NOTICE_KIND_IDS) expect(id).toMatch(/^[a-z_]+\.[a-z_]+$/);
  });

  test('every entry is complete and uses known values', () => {
    for (const id of NOTICE_KIND_IDS) {
      const k = noticeKind(id);
      expect(k.about.length).toBeGreaterThan(5);
      expect(k.recipients.length).toBeGreaterThan(3);
      expect(k.sample.message.length).toBeGreaterThan(5);
      expect(k.opens).toMatch(OPENS);
      if (k.opensForAdmins) expect(k.opensForAdmins).toMatch(OPENS);
      if (k.store === 'notifications') expect(NOTICE_ROW_TYPES).toContain(k.rowType!);
      else expect(k.rowType).toBeNull();
      if (k.category !== null) expect(NOTICE_CATEGORIES).toContain(k.category);
    }
  });

  test('every sample link is a web path', () => {
    for (const id of NOTICE_KIND_IDS) {
      const k = noticeKind(id);
      if (!k.link) continue;
      const link = k.link(k.sample.params);
      expect(link).toMatch(/^\/[a-z]/);
      expect(link).not.toContain('undefined');
      expect(link).not.toContain('null');
    }
  });

  test('admin section links name sections that exist', () => {
    const ids = new Set(ADMIN_SECTIONS.map((s) => s.id));
    for (const id of NOTICE_KIND_IDS) {
      const k = noticeKind(id);
      const link = k.link?.(k.sample.params);
      if (!link?.startsWith('/admin?')) continue;
      const section = new URLSearchParams(link.split('?')[1]).get('section');
      expect([id, ids.has(section as never)]).toEqual([id, true]);
    }
    for (const l of LEGACY_NOTICE_LINKS) {
      const section = l.now.startsWith('/admin?') ? new URLSearchParams(l.now.split('?')[1]).get('section') : null;
      if (section) expect(ids.has(section as never)).toBe(true);
    }
  });

  test('every My cases kind has an entry, and nothing else is called case_list', () => {
    const caseIds = NOTICE_KIND_IDS.filter((id) => id.startsWith('case_list.'));
    expect(caseIds.sort()).toEqual(CASE_NOTICE_KINDS.map(caseListNoticeId).sort());
    for (const id of caseIds) {
      expect(NOTICE_KINDS[id].pushDataType).toBe('case_list');
      expect(NOTICE_KINDS[id].category).toBe('case_list');
    }
  });

  test('noticeLink and noticePushType read the entry', () => {
    expect(noticeLink('admin.new_signup')).toBe('/admin?section=new-signups');
    expect(noticeLink('patient.created', { patientId: 'p1' })).toBe('/patient/p1');
    expect(noticeLink('patient.specialty_case', { patientId: null })).toBeUndefined();
    expect(noticeLink('care_team.lead_request_accepted')).toBeUndefined();
    expect(noticeLink('anesthesia.lead_marked', { missionId: null })).toBe('/anesthesia-settings/org');
    expect(noticePushType('mission.updated')).toBe('mission_updated');
    expect(noticePushType('admin.profile_update_request')).toBeUndefined();
  });
});

describe('the module of each kind (org-modules plan, D12)', () => {
  // One check per kind, named in the test output, so a new kind has to say where it belongs.
  for (const id of NOTICE_KIND_IDS) {
    const want = id.startsWith('case_list.') ? SURGERY_MODULE : id.startsWith('anesthesia.') ? ANESTHESIA_RECORD_MODULE : null;
    test(`${id} → ${want ?? 'core (always sent)'}`, () => {
      expect(noticeModuleOf(id)).toBe(want);
    });
  }

  test('25 kinds belong to a module (14 My cases, 11 anesthesia), the rest are core', () => {
    const counts = new Map<string | null, number>();
    for (const id of NOTICE_KIND_IDS) counts.set(noticeModuleOf(id), (counts.get(noticeModuleOf(id)) ?? 0) + 1);
    expect(counts.get(SURGERY_MODULE)).toBe(14);
    expect(counts.get(ANESTHESIA_RECORD_MODULE)).toBe(11);
  });

  test('every module named is a known module', () => {
    const keys = MODULES.map((m) => m.key as string);
    for (const id of NOTICE_KIND_IDS) {
      const m = noticeModuleOf(id);
      if (m) expect(keys).toContain(m);
    }
  });
});

describe('link builders', () => {
  test('give the paths senders stored before, byte for byte', () => {
    expect(noticeLinks.patient('abc')).toBe('/patient/abc');
    expect(noticeLinks.patientSection('abc', 'medications')).toBe('/patient/abc?section=medications');
    expect(noticeLinks.patientDashboard()).toBe('/patient-dashboard');
    expect(noticeLinks.myCases()).toBe('/my-cases');
    expect(noticeLinks.messages()).toBe('/messages');
    expect(noticeLinks.messagesThread('t1')).toBe('/messages/t1');
    expect(noticeLinks.adminNotifications()).toBe('/messages/admin-notifications');
    expect(noticeLinks.myProfile()).toBe('/my-profile');
    expect(noticeLinks.myProfileTwoFactorAgain()).toBe('/my-profile?twoFactor=again');
    expect(noticeLinks.admin()).toBe('/admin');
    expect(noticeLinks.adminSection('beta-features')).toBe('/admin?section=beta-features');
    expect(noticeLinks.adminSection('password-reset', { email: 'a+b@x.org' })).toBe(
      `/admin?section=password-reset&email=${encodeURIComponent('a+b@x.org')}`,
    );
    expect(noticeLinks.anesthesiaSettings('m1')).toBe('/anesthesia-settings/m1');
    expect(noticeLinks.anesthesiaSettings(null)).toBe('/anesthesia-settings/org');
    expect(noticeLinks.notifications()).toBe('/notifications');
  });
});

describe('old link forms', () => {
  test('each goes where the fixed link goes', () => {
    expect(legacyNoticeRedirect('/admin/new-signups')).toBe(noticeLink('admin.new_signup')!);
    expect(legacyNoticeRedirect('/admin/user-feedback/')).toBe(noticeLink('admin.feedback')!);
    expect(legacyNoticeRedirect('/admin-dashboard', '?section=profileUpdateRequests&requestId=r1')).toBe(
      noticeLink('admin.profile_update_request')!,
    );
    expect(legacyNoticeRedirect('/admin-dashboard', '')).toBe('/admin');
    expect(legacyNoticeRedirect('/missions/m1')).toBe(noticeLink('mission.updated')!);
  });

  test('other paths are not touched', () => {
    for (const p of ['/admin', '/missions', '/missions/a/b', '/admin/new-signupsx', '/my-profile', '/patient/x']) {
      expect(legacyNoticeRedirect(p)).toBeNull();
    }
  });
});
