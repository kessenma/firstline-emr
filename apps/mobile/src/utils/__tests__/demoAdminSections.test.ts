import fs from 'fs';
import path from 'path';
import { DEMO_BLOCKED_ADMIN_SECTIONS, isAdminSectionBlockedInDemo } from '../demoAdminSections';

// The dashboard's section list, read as text: importing the screen would pull in every
// admin view.
const dashboard = fs.readFileSync(
  path.join(__dirname, '../../components/admin/AdminDashboardView.tsx'),
  'utf8',
);

describe('admin sections blocked in the demo', () => {
  it('names only sections the dashboard has', () => {
    for (const id of DEMO_BLOCKED_ADMIN_SECTIONS) {
      expect(dashboard).toContain(`id: '${id}'`);
      expect(dashboard).toContain(`case '${id}':`);
    }
  });

  it('has no duplicates', () => {
    expect(new Set(DEMO_BLOCKED_ADMIN_SECTIONS).size).toBe(DEMO_BLOCKED_ADMIN_SECTIONS.length);
  });

  it('blocks what could harm the server or reach the outside world', () => {
    for (const id of ['createUser', 'addAdmin', 'pwReset', 'staffBot', 'powerSyncService', 'databaseBackup']) {
      expect(isAdminSectionBlockedInDemo(id)).toBe(true);
    }
  });

  it('leaves the sections a visitor is meant to try', () => {
    for (const id of ['newSignups', 'existing', 'missions', 'medOrder', 'notifications', 'userFeedback', 'clearTestData']) {
      expect(isAdminSectionBlockedInDemo(id)).toBe(false);
    }
    expect(isAdminSectionBlockedInDemo('not-a-section')).toBe(false);
  });

  it('is asked by the dashboard before a section renders', () => {
    expect(dashboard).toContain('isDemo && isAdminSectionBlockedInDemo(section.id)');
  });

  it('opens Beta features on a demo, as the web does, and tells the section it is a demo so it locks its switches', () => {
    expect(isAdminSectionBlockedInDemo('betaFeatures')).toBe(false);
    expect(dashboard).toContain('<BetaFeaturesView demo={isDemo} />');
  });
});
