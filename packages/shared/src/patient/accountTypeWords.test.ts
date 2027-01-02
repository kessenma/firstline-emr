// "Clinician" is a word people read; `Doctor` is what is stored (plan
// docs/features/specialties-and-demo-entry, D9). These tests hold both: the words the one map
// gives, and the stored values, which this change must leave exactly as they were.
import { describe, expect, test } from 'bun:test';
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPE_VALUES,
  ACCOUNT_TYPE_WORDS,
  accountTypeWord,
  isValidAccountType,
} from './enums';
import { getRoleTheme, roleThemes } from '../theme/role-icons';
import { STORED_ACCOUNT_TYPES, checkGatedValue, describeGatedValue, pendingLine, profileLogChangeNote } from '../user/profileChanges';
import { profileLogLines, type ProfileLogEntry } from '../user/profileLog';
import { PRESCRIBER_ACCOUNT_TYPES, PRESCRIBING_REFUSED_MESSAGE } from '../medications/prescribing';
import { READ_ONLY_MESSAGE, canWriteAnesthesia } from '../anesthesia/rules';
import { ANESTHESIA_BETA_NOTE } from '../beta-features/betaNotes';
import { GROUP_CHAT_TITLE_WORDS, groupChatTitleWord } from '../messaging/groupChatTitles';
import { getRecipientTabs } from '../patient-share/recipients';
import { ADMIN_SECTIONS } from '../admin/constants';
import { DEMO_TEMPLATE_EMAILS, demoVisitorRole } from '../demo/types';

describe('what is stored does not change', () => {
  test('the account types are the values they were', () => {
    expect([...ACCOUNT_TYPE_VALUES]).toEqual(['Doctor', 'Triage', 'Admin', 'Nurse', 'Coordinator']);
    expect([...STORED_ACCOUNT_TYPES]).toEqual(['Doctor', 'Triage']);
    expect(isValidAccountType('Doctor')).toBe(true);
    expect(isValidAccountType('Clinician')).toBe(false);
  });

  test('a request may ask for `Doctor`, never for the word', () => {
    expect(checkGatedValue('accountType', 'Doctor')).toEqual({ ok: true, value: 'Doctor' });
    expect(checkGatedValue('accountType', 'Clinician').ok).toBe(false);
  });

  test('the rules still read the stored value', () => {
    expect([...PRESCRIBER_ACCOUNT_TYPES]).toEqual(['Doctor']);
    expect(canWriteAnesthesia('Doctor')).toBe(true);
    // Readers also know the word the cutover will store (user/accountTypes.ts); nothing writes
    // it yet: the gated value above is still refused.
    expect(canWriteAnesthesia('Clinician')).toBe(true);
    expect(Object.keys(roleThemes)).toContain('Doctor');
    expect(roleThemes.Doctor.colorKey).toBe('doctor');
  });

  test('the demo still knows the role word `doctor`', () => {
    expect(Object.keys(DEMO_TEMPLATE_EMAILS)).toContain('doctor');
    expect(Object.keys(DEMO_TEMPLATE_EMAILS)).not.toContain('clinician');
    expect(demoVisitorRole('doctor-ab12@visitor.demo.firstline.local')).toBe('doctor');
    expect(demoVisitorRole('clinician-ab12@visitor.demo.firstline.local')).toBeNull();
  });

  test('ids of screens and tabs keep their names', () => {
    expect(getRecipientTabs().map((t) => t.id)).toEqual(['triage', 'doctors', 'specialty']);
    expect(ADMIN_SECTIONS.map((s) => s.id)).toEqual(
      expect.arrayContaining(['create-user', 'existing-users', 'denied-users']),
    );
  });

  test('the stored group chat titles are the keys of the display map, untouched', () => {
    expect(Object.keys(GROUP_CHAT_TITLE_WORDS)).toEqual(['All Doctors', 'All Triage and Doctors']);
  });
});

describe('the word people read', () => {
  test('one map: Doctor reads Clinician, the others read as stored', () => {
    expect(ACCOUNT_TYPE_WORDS).toEqual({
      Doctor: 'Clinician',
      Triage: 'Triage',
      Admin: 'Admin',
      Nurse: 'Nurse',
      Coordinator: 'Coordinator',
    });
    expect(accountTypeWord('Doctor')).toBe('Clinician');
    expect(accountTypeWord('doctor')).toBe('Clinician');
    expect(accountTypeWord('Triage')).toBe('Triage');
    expect(accountTypeWord('Evac')).toBe('Evac');
  });

  test('nothing is hidden: an unknown value is shown as it is, an empty one as nothing', () => {
    expect(accountTypeWord('Pharmacist')).toBe('Pharmacist');
    expect(accountTypeWord('')).toBe('');
    expect(accountTypeWord(null)).toBe('');
    expect(accountTypeWord(undefined)).toBe('');
  });

  test('the formal names and the role cards take the word from the map', () => {
    expect(ACCOUNT_TYPE_LABELS.Doctor).toBe('Clinician');
    expect(ACCOUNT_TYPE_LABELS.Triage).toBe('Triage Nurse');
    expect(getRoleTheme('Doctor').label).toBe('Clinician');
    expect(getRoleTheme('Triage').label).toBe('Triage');
  });

  test('profile requests: an account type by its word, a specialty as it is', () => {
    expect(describeGatedValue('Doctor', 'accountType')).toBe('Clinician');
    expect(describeGatedValue('Triage', 'accountType')).toBe('Triage');
    expect(describeGatedValue(['Spine', 'Foot & Ankle'], 'doctorSpecialty')).toBe('Spine, Foot & Ankle');
    // Without the field it cannot know, and says what is stored.
    expect(describeGatedValue('Doctor')).toBe('Doctor');
    expect(
      pendingLine({ id: 'r', fieldName: 'accountType', requestedValue: 'Doctor', status: 'pending' }),
    ).toBe('Requested: Clinician. Waiting for an admin.');
    expect(
      profileLogChangeNote({
        field: 'accountType',
        oldValue: 'Triage',
        newValue: 'Triage',
        decision: 'withdrawn',
        requestedValue: 'Doctor',
      }),
    ).toBe('Request withdrawn (asked for: Clinician)');
  });

  test('the profile log: an account type by its word, on the web and on the phone', () => {
    const entry: ProfileLogEntry = {
      id: 'a',
      userId: 'u1',
      changedBy: 'admin',
      changedByName: 'Ada Admin',
      changedAt: '2026-12-20T10:00:00.000Z',
      isAdminAction: true,
      changes: [{ field: 'accountType', oldValue: 'Triage', newValue: 'Doctor' }],
    };
    expect(profileLogLines(entry)).toEqual(['Account type changed from Triage to Clinician by Ada Admin']);
    // The entry itself still holds the stored value.
    expect(entry.changes[0].newValue).toBe('Doctor');
    // Another field that happens to hold the word is not touched.
    const other: ProfileLogEntry = { ...entry, changes: [{ field: 'lastName', oldValue: 'Doctor', newValue: 'Doktor' }] };
    expect(profileLogLines(other)).toEqual([
      'Last name changed from Doctor to Doktor by Ada Admin',
    ]);
  });

  test('group chats: the two system titles read with the word, any other title as stored', () => {
    expect(groupChatTitleWord('All Doctors')).toBe('All Clinicians');
    expect(groupChatTitleWord('All Triage and Doctors')).toBe('All Triage and Clinicians');
    expect(groupChatTitleWord('All Triage')).toBe('All Triage');
    expect(groupChatTitleWord('Specialty: Spine')).toBe('Specialty: Spine');
    expect(groupChatTitleWord('Doctors on call')).toBe('Doctors on call');
    expect(groupChatTitleWord(null)).toBeNull();
    expect(groupChatTitleWord(undefined)).toBeUndefined();
  });

  test('the rule messages say clinicians', () => {
    expect(PRESCRIBING_REFUSED_MESSAGE).toBe('Only clinicians can write or send prescriptions.');
    expect(READ_ONLY_MESSAGE).toBe('Only clinicians can add to an anesthesia record. This account can read it.');
    expect(getRecipientTabs().find((t) => t.id === 'doctors')?.label).toBe('Clinicians');
  });

  test('the anesthesia In review sentence is word for word what Kyle set on 1 Jan 2027', () => {
    expect(ANESTHESIA_BETA_NOTE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
  });
});
