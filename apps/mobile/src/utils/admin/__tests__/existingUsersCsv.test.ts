// Admin → Existing Users → Export CSV: the listed people, the web's columns, the words people read.
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import {
  EXISTING_USERS_CSV_HEADER,
  existingUsersCsv,
  existingUsersCsvFileName,
} from '../existingUsersCsv';

describe('existingUsersCsv', () => {
  it('writes one line per listed person under the header', () => {
    const csv = existingUsersCsv([
      {
        id: 'u1',
        firstName: 'Sara',
        lastName: 'Haddad',
        email: 'sara@example.org',
        accountType: CLINICIAN,
        doctorSpecialty: ['Cardiology', 'Neurology'],
        countries: ['Jordan'],
        approvalDate: '2026-03-04T10:00:00.000Z',
      },
      { id: 'u2', firstName: 'Omar', lastName: 'Said, Jr', email: 'omar@example.org', accountType: TRIAGE },
    ]);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(EXISTING_USERS_CSV_HEADER.join(','));
    expect(lines[1]).toBe('Sara Haddad,sara@example.org,Clinician,2026-03-04,"Cardiology, Neurology",Jordan');
    expect(lines[2]).toBe('"Omar Said, Jr",omar@example.org,Triage,,,');
    expect(lines).toHaveLength(3);
  });

  it('has only the header when no one is listed', () => {
    expect(existingUsersCsv([]).trimEnd()).toBe(EXISTING_USERS_CSV_HEADER.join(','));
  });

  it("names the file by the phone's day", () => {
    expect(existingUsersCsvFileName(new Date(2026, 11, 29, 23, 30))).toBe('existing-users-2026-12-29.csv');
  });

  it("writes the approval day as the phone's day, as the list shows it", () => {
    const late = new Date(2026, 10, 29, 23, 30);
    const csv = existingUsersCsv([
      { id: 'u', firstName: 'A', lastName: 'B', email: 'a@example.org', accountType: TRIAGE, approvalDate: late.toISOString() },
    ]);
    expect(csv).toContain(',2026-11-29,');
  });
});
