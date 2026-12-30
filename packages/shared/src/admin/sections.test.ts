// packages/shared/src/admin/sections.test.ts
//
// One list of admin sections for the phone and the web (docs/features/admin-parity, M0):
// titles, subtitles, categories, the phone's id for each, whether the phone has it, and
// which sections and parts a demo shows without running.
import { describe, expect, test } from 'bun:test';
import {
  ADMIN_SECTIONS,
  ADMIN_WEB_ONLY_PARTS,
  PHONE_ONLY_ADMIN_SECTIONS,
  adminSectionMeta,
  adminSectionByAppId,
} from './constants';
import {
  DEMO_ADMIN_PART_DESCRIPTIONS,
  DEMO_ADMIN_SECTION_DESCRIPTIONS,
  demoAdminPartDescription,
  demoAdminSectionDescription,
} from './demoSections';

const ids = ADMIN_SECTIONS.map((s) => s.id);

describe('the shared admin section list', () => {
  test('ids and phone ids are unique, phone-only sections included', () => {
    expect(new Set(ids).size).toBe(ids.length);
    const appIds = [
      ...ADMIN_SECTIONS.map((s) => s.appId),
      ...PHONE_ONLY_ADMIN_SECTIONS.map((s) => s.appId),
    ];
    expect(new Set(appIds).size).toBe(appIds.length);
    for (const appId of appIds) expect(appId).toMatch(/^[a-z][a-zA-Z]+$/);
  });

  test('every section says whether the phone has it', () => {
    for (const s of ADMIN_SECTIONS) {
      expect(`${s.id}: ${['section', 'link', 'none'].includes(s.onPhone)}`).toBe(`${s.id}: true`);
    }
  });

  test('every section has a title and a subtitle', () => {
    for (const s of [...ADMIN_SECTIONS, ...PHONE_ONLY_ADMIN_SECTIONS]) {
      expect(s.title.trim().length).toBeGreaterThan(3);
      expect((s.subtitle ?? '').trim().length).toBeGreaterThan(3);
    }
  });

  test('titles agreed for both apps (D2)', () => {
    expect(adminSectionMeta('password-reset')?.title).toBe('Password & 2FA Reset');
    expect(adminSectionMeta('existing-users')?.title).toBe('Existing Clinicians & Triage');
    expect(adminSectionMeta('nothing')).toBeNull();
    expect(adminSectionMeta('toString')).toBeNull();
  });

  test('phone ids find their section', () => {
    expect(adminSectionByAppId('pwReset')?.id).toBe('password-reset');
    expect(adminSectionByAppId('existing')?.id).toBe('existing-users');
    expect(adminSectionByAppId('patientMedia')).toBeNull();
    expect(adminSectionByAppId('constructor')).toBeNull();
  });

  test('phone-only sections stay out of AdminSectionId (D3)', () => {
    // userLogs: the web's edit and call logs (inside Existing users) as a phone row (M1b).
    // testing: the web renders it on the server only where test accounts are on (M6e).
    expect(PHONE_ONLY_ADMIN_SECTIONS.map((s) => s.appId)).toEqual(['patientMedia', 'userLogs', 'testing']);
    for (const s of PHONE_ONLY_ADMIN_SECTIONS) {
      expect(ids as string[]).not.toContain(s.appId);
    }
  });

  test('parts that stay on the web belong to sections the phone has (Q6, Q7)', () => {
    const keys = Object.keys(ADMIN_WEB_ONLY_PARTS);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const [sectionId, part] = key.split('/');
      expect(`${key}: ${adminSectionMeta(sectionId)?.onPhone}`).toBe(`${key}: section`);
      expect(part.length).toBeGreaterThan(0);
      expect(ADMIN_WEB_ONLY_PARTS[key as keyof typeof ADMIN_WEB_ONLY_PARTS].why.length).toBeGreaterThan(20);
    }
  });
});

describe('the demo list (D4)', () => {
  const sections = Object.entries(DEMO_ADMIN_SECTION_DESCRIPTIONS);
  const parts = Object.entries(DEMO_ADMIN_PART_DESCRIPTIONS);

  test('names real sections, and translation service is one of them', () => {
    expect(sections.length).toBeGreaterThanOrEqual(10);
    for (const [id] of sections) expect(ids as string[]).toContain(id);
    expect(demoAdminSectionDescription('translation-service')).not.toBeNull();
  });

  test('every part belongs to a section the demo runs', () => {
    expect(parts.length).toBeGreaterThanOrEqual(2);
    for (const [key] of parts) {
      const [sectionId] = key.split('/');
      expect(ids as string[]).toContain(sectionId);
      expect(demoAdminSectionDescription(sectionId)).toBeNull();
      expect(demoAdminPartDescription(key)).not.toBeNull();
    }
    expect(demoAdminPartDescription('notifications/nothing')).toBeNull();
  });

  test('every entry says what it does', () => {
    for (const [id, description] of [...sections, ...parts]) {
      expect(`${id}: ${description.trim().length > 20}`).toBe(`${id}: true`);
    }
  });

  test('unknown ids are not blocked', () => {
    expect(demoAdminSectionDescription('new-signups')).toBeNull();
    expect(demoAdminSectionDescription('toString')).toBeNull();
  });
});
