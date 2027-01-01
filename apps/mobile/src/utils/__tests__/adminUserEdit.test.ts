import { CLINICIAN, LAST_SPECIALTY_MESSAGE, TRIAGE } from '@firstline/shared/user';
import {
  CLINICIAN_NEEDS_A_SPECIALTY_MESSAGE,
  DOB_INVALID_MESSAGE,
  TOO_MANY_SPECIALTIES_MESSAGE,
  adminUserEdit,
  adminUserFormFromAnswer,
  dayOfLocalDate,
  dobDay,
  localDateOfDay,
  type AdminUserForm,
} from '../adminUserEdit';

const original = { firstName: 'Sara', lastName: 'Haddad' };

describe('adminUserEdit', () => {
  it('sends only the names that changed, trimmed', () => {
    expect(adminUserEdit(original, { firstName: ' Sarah ', lastName: 'Haddad' })).toEqual({
      kind: 'changes',
      changes: { firstName: 'Sarah' },
    });
    expect(adminUserEdit(original, { firstName: 'Sara', lastName: 'Khoury' })).toEqual({
      kind: 'changes',
      changes: { lastName: 'Khoury' },
    });
  });

  it('sends nothing when nothing changed', () => {
    expect(adminUserEdit(original, { firstName: 'Sara ', lastName: ' Haddad' })).toEqual({
      kind: 'unchanged',
    });
  });

  it('refuses empty names', () => {
    expect(adminUserEdit(original, { firstName: '  ', lastName: 'Haddad' }).kind).toBe('invalid');
    expect(adminUserEdit(original, { firstName: 'Sara', lastName: '' }).kind).toBe('invalid');
  });
});

// The whole form, as the web's admin edit sends it (PATCH /api/user/{id}, changed fields only).
describe('adminUserEdit with the whole profile', () => {
  const now = new Date(2026, 11, 29, 12);
  const loaded: AdminUserForm = {
    firstName: 'Sara',
    lastName: 'Haddad',
    accountType: CLINICIAN,
    doctorSpecialty: ['Cardiology'],
    languages: ['English'],
    countries: ['Jordan'],
    gender: 'Female',
    dob: '1990-05-01',
  };

  it('sends each changed field and nothing else', () => {
    const edited: AdminUserForm = {
      ...loaded,
      accountType: TRIAGE,
      doctorSpecialty: ['Cardiology', 'Neurology'],
      languages: ['English', 'Arabic'],
      countries: ['Jordan', 'Lebanon'],
      gender: 'Male',
      dob: '1991-02-03',
    };
    expect(adminUserEdit(loaded, edited, now)).toEqual({
      kind: 'changes',
      changes: {
        accountType: TRIAGE,
        doctorSpecialty: ['Cardiology', 'Neurology'],
        languages: ['English', 'Arabic'],
        countries: ['Jordan', 'Lebanon'],
        gender: 'Male',
        dob: '1991-02-03',
      },
    });
  });

  it('sends only the specialties when only they changed', () => {
    expect(adminUserEdit(loaded, { ...loaded, doctorSpecialty: ['Neurology'] }, now)).toEqual({
      kind: 'changes',
      changes: { doctorSpecialty: ['Neurology'] },
    });
  });

  it('clears gender and date of birth with null', () => {
    expect(adminUserEdit(loaded, { ...loaded, gender: null, dob: null }, now)).toEqual({
      kind: 'changes',
      changes: { gender: null, dob: null },
    });
  });

  it('refuses more specialties than the server takes', () => {
    const edit = adminUserEdit(loaded, { ...loaded, doctorSpecialty: ['A', 'B', 'C'] }, now);
    expect(edit).toEqual({ kind: 'invalid', message: TOO_MANY_SPECIALTIES_MESSAGE });
  });

  it("refuses to take a clinician's last specialty, unless the type changes too", () => {
    expect(adminUserEdit(loaded, { ...loaded, doctorSpecialty: [] }, now)).toEqual({
      kind: 'invalid',
      message: LAST_SPECIALTY_MESSAGE,
    });
    expect(adminUserEdit(loaded, { ...loaded, accountType: TRIAGE, doctorSpecialty: [] }, now)).toEqual({
      kind: 'changes',
      changes: { accountType: TRIAGE, doctorSpecialty: [] },
    });
  });

  it('asks for a specialty when someone becomes a clinician', () => {
    const triage = { ...loaded, accountType: TRIAGE, doctorSpecialty: [] };
    expect(adminUserEdit(triage, { ...triage, accountType: CLINICIAN }, now)).toEqual({
      kind: 'invalid',
      message: CLINICIAN_NEEDS_A_SPECIALTY_MESSAGE,
    });
    expect(
      adminUserEdit(triage, { ...triage, accountType: CLINICIAN, doctorSpecialty: ['Surgery'] }, now).kind,
    ).toBe('changes');
  });

  it('lets a clinician stored without a specialty save other fields', () => {
    const old = { ...loaded, doctorSpecialty: [] };
    expect(adminUserEdit(old, { ...old, languages: ['Arabic'] }, now)).toEqual({
      kind: 'changes',
      changes: { languages: ['Arabic'] },
    });
  });

  it('refuses a date of birth in the future or not a day', () => {
    expect(adminUserEdit(loaded, { ...loaded, dob: '2027-01-01' }, now)).toEqual({
      kind: 'invalid',
      message: DOB_INVALID_MESSAGE,
    });
    expect(adminUserEdit(loaded, { ...loaded, dob: '1990-02-30' }, now).kind).toBe('invalid');
  });

  it('refuses an account type the server does not store', () => {
    expect(adminUserEdit(loaded, { ...loaded, accountType: 'Admin' }, now).kind).toBe('invalid');
  });
});

describe('reading the profile answer', () => {
  it('takes the fields the form edits from GET /api/user/{id}', () => {
    expect(
      adminUserFormFromAnswer({
        id: 'u-1',
        email: 'sara@example.org',
        firstName: 'Sara',
        lastName: 'Haddad',
        accountType: CLINICIAN,
        doctorSpecialty: ['Cardiology'],
        languages: ['English'],
        countries: null,
        gender: 'Female',
        dob: '1990-05-01T00:00:00.000Z',
        image: 'x',
      }),
    ).toEqual({
      id: 'u-1',
      email: 'sara@example.org',
      firstName: 'Sara',
      lastName: 'Haddad',
      accountType: CLINICIAN,
      doctorSpecialty: ['Cardiology'],
      languages: ['English'],
      languageLevels: null,
      countries: [],
      gender: 'Female',
      dob: '1990-05-01',
    });
  });

  it('reads an unknown gender and a missing date as not set', () => {
    const form = adminUserFormFromAnswer({ gender: 'Other', dob: null });
    expect(form.gender).toBeNull();
    expect(form.dob).toBeNull();
  });

  it('keeps the stored day of a date of birth whatever the phone time zone', () => {
    expect(dobDay('1990-05-01T00:00:00.000Z')).toBe('1990-05-01');
    expect(dobDay('nope')).toBeNull();
    const local = localDateOfDay('1990-05-01');
    expect(local && dayOfLocalDate(local)).toBe('1990-05-01');
    expect(localDateOfDay(null)).toBeNull();
  });
});
