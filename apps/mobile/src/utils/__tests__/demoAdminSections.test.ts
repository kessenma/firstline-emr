import fs from 'fs';
import path from 'path';
import {
  ADMIN_SECTIONS,
  DEMO_ADMIN_SECTION_DESCRIPTIONS,
  adminSectionByAppId,
} from '@firstline/shared/admin';
import {
  DEMO_BLOCKED_ADMIN_SECTIONS,
  demoAdminSectionNote,
  isAdminSectionBlockedInDemo,
} from '../demoAdminSections';

// Read as text: importing them would pull in every admin view.
const dashboard = fs.readFileSync(
  path.join(__dirname, '../../components/admin/AdminDashboardView.tsx'),
  'utf8',
);
const views = fs.readFileSync(
  path.join(__dirname, '../../components/admin/sectionComponents.tsx'),
  'utf8',
);

describe('admin sections blocked in the demo', () => {
  it('names only sections of the shared list', () => {
    for (const id of DEMO_BLOCKED_ADMIN_SECTIONS) {
      expect(adminSectionByAppId(id)).not.toBeNull();
    }
  });

  it('is the web list, from one source (@firstline/shared/admin)', () => {
    const web = Object.keys(DEMO_ADMIN_SECTION_DESCRIPTIONS)
      .map(id => ADMIN_SECTIONS.find(s => s.id === id)?.appId)
      .sort();
    expect([...DEMO_BLOCKED_ADMIN_SECTIONS].sort()).toEqual(web);
  });

  it('has no duplicates', () => {
    expect(new Set(DEMO_BLOCKED_ADMIN_SECTIONS).size).toBe(DEMO_BLOCKED_ADMIN_SECTIONS.length);
  });

  it('blocks what could harm the server or reach the outside world', () => {
    for (const id of ['createUser', 'addAdmin', 'pwReset', 'staffBot', 'powerSyncService', 'databaseBackup']) {
      expect(isAdminSectionBlockedInDemo(id)).toBe(true);
    }
  });

  it('blocks Translation Service, as the web does, with the web description', () => {
    expect(isAdminSectionBlockedInDemo('translationService')).toBe(true);
    expect(demoAdminSectionNote('translationService')).toBe(
      DEMO_ADMIN_SECTION_DESCRIPTIONS['translation-service'],
    );
    expect(demoAdminSectionNote('newSignups')).toBeNull();
  });

  it('leaves the sections a visitor is meant to try', () => {
    for (const id of ['newSignups', 'existing', 'missions', 'medOrder', 'notifications', 'userFeedback', 'clearTestData']) {
      expect(isAdminSectionBlockedInDemo(id)).toBe(false);
    }
    expect(isAdminSectionBlockedInDemo('not-a-section')).toBe(false);
    expect(isAdminSectionBlockedInDemo('toString')).toBe(false);
  });

  it('is asked by the dashboard before a section renders, and the note shows the description', () => {
    expect(dashboard).toContain('isDemo && isAdminSectionBlockedInDemo(section.id)');
    expect(dashboard).toContain('<DemoSectionNote description={demoAdminSectionNote(section.id)} />');
  });

  it('opens Beta features on a demo, as the web does, and tells the section it is a demo so it locks its switches', () => {
    expect(isAdminSectionBlockedInDemo('betaFeatures')).toBe(false);
    expect(views).toContain('<BetaFeaturesView demo={isDemo} />');
  });
});
