// apps/mobile/src/utils/__tests__/profileSync.test.ts
import {
  accountTypeChangeAction,
  profilePatchBody,
  userAfterProfileSave,
} from '../profileSync';

const loaded = {
  firstName: 'Rania',
  lastName: 'Awad',
  dob: '1990-01-01',
  gender: 'female',
  countries: ['Jordan'],
  languages: ['Arabic', 'English'],
  doctorSpecialty: ['General Surgery'],
  accountType: 'Triage',
  email: 'not-sent@example.com',
};

describe('profilePatchBody', () => {
  it('sends only the fields changed in the form', () => {
    expect(profilePatchBody(loaded, { ...loaded, languages: ['Arabic'] })).toEqual({
      languages: ['Arabic'],
    });
  });

  it('does not send back an account type the form only holds from loading', () => {
    // Switched to Doctor in Settings after the screen loaded; the person edits the last name.
    const body = profilePatchBody(loaded, { ...loaded, lastName: 'Awad-Haddad' });
    expect(body).toEqual({ lastName: 'Awad-Haddad' });
    expect(body).not.toHaveProperty('accountType');
  });

  it('sends the account type when the person picked another one in the form', () => {
    expect(profilePatchBody(loaded, { ...loaded, accountType: 'Doctor' })).toEqual({
      accountType: 'Doctor',
    });
  });

  it('treats empty, null and missing text as the same', () => {
    expect(profilePatchBody({ ...loaded, dob: null }, { ...loaded, dob: '' })).toEqual({});
  });

  it('compares lists by value and order', () => {
    expect(profilePatchBody(loaded, { ...loaded, countries: ['Jordan'] })).toEqual({});
    expect(
      profilePatchBody(loaded, { ...loaded, languages: ['English', 'Arabic'] }),
    ).toEqual({ languages: ['English', 'Arabic'] });
  });

  it('never sends fields the server does not store from this form', () => {
    const body = profilePatchBody(loaded, { ...loaded, email: 'x@example.com' } as never);
    expect(body).toEqual({});
  });
});

describe('accountTypeChangeAction', () => {
  it('does nothing before the profile has loaded or when both agree', () => {
    expect(
      accountTypeChangeAction({ authAccountType: 'Doctor', loaded: null, edited: null, isEditing: false }),
    ).toBe('none');
    expect(
      accountTypeChangeAction({ authAccountType: 'Triage', loaded, edited: loaded, isEditing: false }),
    ).toBe('none');
  });

  it('reloads when the type changed elsewhere and nothing is being edited', () => {
    expect(
      accountTypeChangeAction({ authAccountType: 'Doctor', loaded, edited: loaded, isEditing: false }),
    ).toBe('refetch');
  });

  it('takes the new type into an open edit', () => {
    expect(
      accountTypeChangeAction({
        authAccountType: 'Doctor',
        loaded,
        edited: { ...loaded, city: 'Amman' } as never,
        isEditing: true,
      }),
    ).toBe('merge');
  });

  it("keeps a type the person already picked in the form", () => {
    expect(
      accountTypeChangeAction({
        authAccountType: 'Doctor',
        loaded,
        edited: { ...loaded, accountType: 'Evac' },
        isEditing: true,
      }),
    ).toBe('keep');
  });
});

describe('userAfterProfileSave', () => {
  it('lays the saved fields over the signed-in user and keeps the rest', () => {
    const user = { id: 'u1', email: 'a@example.com', isAdmin: true, accountType: 'Triage', token: 't' };
    expect(userAfterProfileSave(user, { accountType: 'Doctor', firstName: 'R' })).toEqual({
      ...user,
      accountType: 'Doctor',
      firstName: 'R',
    });
  });
});
