// apps/mobile/src/utils/__tests__/adminSections.test.ts
//
// The phone's admin section list is built from the shared one (@firstline/shared/admin,
// docs/features/admin-parity M0): titles and subtitles come from there, the phone keeps
// only the order, icons and views.
import fs from 'fs';
import path from 'path';
import { ADMIN_SECTIONS, PHONE_ONLY_ADMIN_SECTIONS } from '@firstline/shared/admin';
import {
  PHONE_ADMIN_SECTIONS,
  PHONE_ADMIN_SECTION_ORDER,
  adminHelpLines,
  phoneAdminSection,
  phoneSectionShown,
} from '../adminSections';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
// Read as text: importing them would pull in every admin view.
const dashboard = read('components/admin/AdminDashboardView.tsx');
const views = read('components/admin/sectionComponents.tsx');

describe('the phone admin section list', () => {
  it('keeps the sections in the order the phone showed them before', () => {
    // userLogs (Edit and Call Logs) is new in admin parity M1b, after Password & 2FA Reset.
    expect([...PHONE_ADMIN_SECTION_ORDER]).toEqual([
      'createUser',
      'newSignups',
      'existing',
      'denied',
      'profileUpdateRequests',
      'addAdmin',
      'pwReset',
      'userLogs',
      'notifications',
      'staffBot',
      'missions',
      // M3: the new Mission Join Requests section sits under Missions.
      'missionJoinRequests',
      'medOrder',
      // M6a: Care Team Conflicts, beside the other clinical section.
      'careTeamConflicts',
      // M6b: Chart Access Record, after the conflicts.
      'chartAccessRecord',
      'statistics',
      'clearTestData',
      // M6e: Testing, beside Clear Test Data (listed only where test accounts are on).
      'testing',
      'patientIntake',
      'imageStorage',
      'patientMedia',
      'analytics',
      'translationService',
      // M6c: Organization Profile, with the other organization settings.
      'organizationProfile',
      // M6a: Privacy Settings, before Beta Features (both are organization settings).
      'privacySettings',
      // M6d: Appearance and Legal Documents, with the other organization settings.
      'appearance',
      'legalDocuments',
      'betaFeatures',
      'userFeedback',
      // M6c: Server Setup, first of the server sections.
      'serverSetup',
      'powerSyncService',
      'phoneBuilds',
      'databaseBackup',
      'dataExchange',
      'verifyAuthMigration',
    ]);
  });

  it('has every shared section the phone has, and marks the rest link or none', () => {
    const onPhone = ADMIN_SECTIONS.filter(s => s.onPhone !== 'none').map(s => s.appId);
    const phoneOnly = PHONE_ONLY_ADMIN_SECTIONS.map(s => s.appId);
    expect([...PHONE_ADMIN_SECTION_ORDER].sort()).toEqual([...onPhone, ...phoneOnly].sort());
    for (const s of ADMIN_SECTIONS) {
      if (s.onPhone === 'none') {
        expect((PHONE_ADMIN_SECTION_ORDER as readonly string[]).includes(s.appId)).toBe(false);
      }
    }
  });

  it('takes titles and subtitles from the shared list', () => {
    expect(PHONE_ADMIN_SECTIONS).toHaveLength(PHONE_ADMIN_SECTION_ORDER.length);
    for (const s of PHONE_ADMIN_SECTIONS) {
      const shared =
        ADMIN_SECTIONS.find(x => x.appId === s.id) ??
        PHONE_ONLY_ADMIN_SECTIONS.find(x => x.appId === s.id);
      expect(shared).toBeDefined();
      expect(s.title).toBe(shared!.title);
      expect(s.subtitle).toBe(shared!.subtitle);
    }
    expect(phoneAdminSection('pwReset')?.title).toBe('Password & 2FA Reset');
    expect(phoneAdminSection('existing')?.title).toBe('Existing Clinicians & Triage');
    expect(phoneAdminSection('nothing')).toBeNull();
  });

  it('has a view and an icon for every section, in one file', () => {
    for (const id of PHONE_ADMIN_SECTION_ORDER) {
      expect(views).toMatch(new RegExp(`^  ${id}: \\{ icon: [A-Za-z0-9]+, render: `, 'm'));
    }
    // The dashboard writes no titles of its own and has no placeholder for missing sections.
    expect(dashboard).not.toMatch(/title: '/);
    expect(dashboard).not.toContain('component will be implemented here');
    expect(dashboard).toContain('PHONE_ADMIN_SECTIONS');
  });
});

describe('the help modal', () => {
  it('lists every phone section, with its title and subtitle', () => {
    const lines = adminHelpLines();
    expect(lines).toHaveLength(PHONE_ADMIN_SECTIONS.length);
    PHONE_ADMIN_SECTIONS.forEach((s, i) => {
      expect(lines[i]).toBe(`• ${s.title} - ${s.subtitle}`);
    });
  });

  it('is what the dashboard shows', () => {
    // M6e: the dashboard passes the sections it lists (Testing only where test accounts are on).
    expect(dashboard).toContain('adminHelpLines(');
    expect(dashboard).toContain('phoneSectionShown(s.id, { testAccountsOn })');
    expect(dashboard).not.toContain('Existing Users - View and manage active users');
  });
});

describe('sections listed on this server', () => {
  it('lists Testing only where the server has test accounts on; every other section always', () => {
    expect(phoneSectionShown('testing', { testAccountsOn: false })).toBe(false);
    expect(phoneSectionShown('testing', { testAccountsOn: true })).toBe(true);
    for (const id of PHONE_ADMIN_SECTION_ORDER.filter(x => x !== 'testing')) {
      expect(`${id}: ${phoneSectionShown(id, { testAccountsOn: false })}`).toBe(`${id}: true`);
    }
    // The dashboard filters with it and asks the server only off a demo.
    expect(dashboard).toContain('useTestAccountsOn(isDemo, refreshCount)');
  });
});
