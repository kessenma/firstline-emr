// Web-only parts of phone admin sections (admin parity D5): the row opens the web admin at the
// part's section, or the part's own page, with the shared line on why.
import { ADMIN_WEB_ONLY_PARTS } from '@firstline/shared/admin';
import { anesthesiaSettingsPath } from '@firstline/shared/anesthesia';
import { webOnlyPartSection, webOnlyPartUrl, webOnlyPartWhy, type AdminWebOnlyPart } from '../webOnlyParts';

describe('webOnlyPartUrl', () => {
  it('opens the web admin at the part\'s section', () => {
    expect(webOnlyPartUrl('https://clinic.example.org', 'missions-management/cases-settings')).toBe(
      'https://clinic.example.org/admin?section=missions-management',
    );
    expect(webOnlyPartUrl('https://clinic.example.org///', 'database-backups/restore')).toBe(
      'https://clinic.example.org/admin?section=database-backups',
    );
  });

  it("opens a part's own page when it has one", () => {
    const path = anesthesiaSettingsPath('m1');
    expect(webOnlyPartUrl('http://localhost:3204', 'missions-management/anesthesia-settings', path)).toBe(
      'http://localhost:3204/anesthesia-settings/m1',
    );
    expect(webOnlyPartUrl('http://localhost:3204/', 'missions-management/anesthesia-settings', 'x/y')).toBe(
      'http://localhost:3204/x/y',
    );
  });

  it('gives nothing without a server address', () => {
    expect(webOnlyPartUrl('', 'missions-management/cases-settings')).toBeNull();
    expect(webOnlyPartUrl(null, 'missions-management/cases-settings')).toBeNull();
  });
});

describe('webOnlyPartSection and webOnlyPartWhy', () => {
  it('reads every part from the shared list', () => {
    for (const part of Object.keys(ADMIN_WEB_ONLY_PARTS) as AdminWebOnlyPart[]) {
      expect(webOnlyPartSection(part)).toBe(part.split('/')[0]);
      expect(webOnlyPartWhy(part)).toBe(ADMIN_WEB_ONLY_PARTS[part].why);
    }
  });
});
