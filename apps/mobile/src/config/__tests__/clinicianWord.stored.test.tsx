// What the phone stores, sends and names is the stored account word, as before the word
// "Clinician" came to its screens (plan docs/features/specialties-and-demo-entry, D9 and phase
// W2; the shared half is packages/shared/src/patient/accountTypeWords.test.ts, the web's
// apps/web/lib/clinicianWord.stored.test.ts). The word people read is never written as a
// value: these tests fail if it reaches a comparison, a query, a request, the local schema,
// the sync rules or a screen's name.
//
// The stored word itself is taken from the constant CLINICIAN (@firstline/shared/user) since
// phase G7. The cutover made it the word people read, so "the word never is a value" below
// now holds that no file spells it: it reaches a comparison, a query or a request through
// the constant and the helpers only. What the
// phone sends is held in accountWords.sent.test.tsx; that no file spells a stored word, in
// accountWords.guard.test.ts.
import React from 'react';
import fs from 'fs';
import path from 'path';
import { fireEvent, render } from '@testing-library/react-native';

const mockUpdateFormData = jest.fn();
jest.mock('../../screens/signup/SignupContext', () => ({
  useSignupContext: () => ({ formData: { accountType: null }, updateFormData: mockUpdateFormData }),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, FadeIn: {}, FadeOut: {} };
});
jest.mock('../../components/ui/RoleIcon', () => ({ RoleIcon: () => null }));

import { accountTypeWord } from '@firstline/shared/patient';
import { CLINICIAN, CLINICIAN_WORDS, STORED_ACCOUNT_TYPES, TRIAGE } from '@firstline/shared/user';
import { GROUP_CHAT_TITLE_WORDS, groupChatTitleWord, isAccountGroupChatTitle } from '@firstline/shared/messaging';
import { UserTypeStep } from '../../screens/signup/steps/UserTypeStep';
import { DEMO_DOCTOR_ENTRY_LABEL, DEMO_DOCTOR_ROLE } from '../../utils/demoEntry';
import { accountIsClinicianSql, accountIsTriageSql } from '../../db/accountTypeSql';

/** The word a clinician was stored under before the cutover, from the helper. */
const WORD_OF_TODAY = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

const MOBILE = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(MOBILE, '..', '..');
const read = (file: string) => fs.readFileSync(path.join(MOBILE, 'src', file), 'utf8');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '__tests__' || name === '__mocks__' || name === 'assets') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}
const FILES = sourceFiles(path.join(MOBILE, 'src')).map((full) => ({
  rel: path.relative(MOBILE, full),
  source: fs.readFileSync(full, 'utf8'),
}));

describe('stored and sent values stay as they were', () => {
  it('sign-up shows the word and sends the stored value', () => {
    const view = render(<UserTypeStep />);
    expect(view.getByText('Clinician')).toBeTruthy();
    expect(view.queryByText(WORD_OF_TODAY)).toBeNull();
    fireEvent.press(view.getByText('Clinician'));
    expect(mockUpdateFormData).toHaveBeenLastCalledWith({ accountType: CLINICIAN });
    fireEvent.press(view.getByText('Triage'));
    expect(mockUpdateFormData).toHaveBeenLastCalledWith({ accountType: TRIAGE });
  });

  it('the demo entry says clinician and asks the server for the role `doctor`', () => {
    expect(DEMO_DOCTOR_ENTRY_LABEL).toBe('Enter as a clinician');
    expect(DEMO_DOCTOR_ROLE).toBe('doctor');
  });

  it('a profile request offers the stored account types; only their words differ', () => {
    expect([...STORED_ACCOUNT_TYPES]).toEqual([CLINICIAN, TRIAGE]);
    expect(STORED_ACCOUNT_TYPES.map((type) => accountTypeWord(type))).toEqual(['Clinician', 'Triage']);
    // The sheet marks and sends `type`, and prints its word.
    const sheet = read('screens/user-profile/components/ProfileChangeRequestSheet.tsx');
    expect(sheet).toContain('{accountTypeWord(type)}');
    expect(sheet).not.toMatch(/onSubmit\([^)]*accountTypeWord/);
  });

  it('the word never is a value: no comparison, assignment, query or key holds it', () => {
    const asValue = [
      /[!=]==?\s*['"]Clinicians?['"]/, // compared with
      /['"]Clinicians?['"]\s*[!=]==?/,
      /\b(accountType|account_type|role|type|speaker)\s*[:=]\s*['"]Clinicians?['"]/i, // assigned or sent
      /=\s*'Clinicians?'\s*(AND|OR|\)|`)/, // in a local query
      /case\s+['"]Clinicians?['"]/,
      /includes\(\s*['"]Clinicians?['"]/,
    ];
    const hits = FILES.flatMap((f) =>
      f.source
        .split('\n')
        .map((line, i) => ({ line, at: `${f.rel}:${i + 1}` }))
        .filter(({ line }) => asValue.some((rule) => rule.test(line)))
        .map(({ line, at }) => `${at}  ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });

  it('the word is not what a screen stores or sends: accountTypeWord() is only ever printed', () => {
    // Never inside a request body, a local write or a field update.
    const written = /(JSON\.stringify|updateField|updateFormData|execute|setFormValues|body:)[^\n;]*accountTypeWord\(/;
    const hits = FILES.filter((f) => written.test(f.source)).map((f) => f.rel);
    expect(hits).toEqual([]);
  });

  it('the local queries ask for the stored words, through the one module that builds them', () => {
    expect(read('hooks/useAvailableSpecialties.ts')).toContain('WHERE ${accountIsClinicianSql()} AND authorized = 1');
    const counts = read('viewModels/admin/useStatisticsViewModel.ts');
    expect(counts).toContain('AND ${accountIsClinicianSql()}');
    expect(counts).toContain('AND ${accountIsTriageSql()}');
    // What they ask: the word of today is among the clinician's words, the read word is not
    // made one by being read, and triage keeps its word.
    expect(accountIsClinicianSql()).toContain(`'${CLINICIAN}'`);
    expect(accountIsClinicianSql()).toContain(`'${WORD_OF_TODAY}'`);
    expect(accountIsTriageSql()).toBe(`account_type = '${TRIAGE}'`);
    // And code that decides from a row asks the shared helper: many files do.
    const asking = FILES.filter((f) => /\bisClinician\(/.test(f.source)).length;
    expect(asking).toBeGreaterThan(15);
  });

  it('the system group chats are told by their stored titles, and shown by their words', () => {
    const thread = read('screens/messages/threads/useThreadDetailViewModel.ts');
    // Since the cutover the server stores the titles as people read them. The titles from
    // before are still told as system groups (a row this phone holds from before its one
    // download), by the one list both apps share.
    expect(thread).toContain('isAccountGroupChatTitle(title) ||');
    expect(thread).not.toMatch(/'All (Doctors|Clinicians|Triage)/);
    for (const title of ['All Doctors', 'All Triage and Doctors', 'All Clinicians', 'All Triage', 'All Triage and Clinicians']) {
      expect(`${title}: ${isAccountGroupChatTitle(title)}`).toBe(`${title}: true`);
    }
    expect(isAccountGroupChatTitle('Doctors on call')).toBe(false);
    expect(Object.keys(GROUP_CHAT_TITLE_WORDS)).toEqual(['All Doctors', 'All Triage and Doctors']);
    expect(groupChatTitleWord('All Doctors')).toBe('All Clinicians');
    expect(groupChatTitleWord('All Triage and Doctors')).toBe('All Triage and Clinicians');
    // Any other title is shown as stored.
    expect(groupChatTitleWord('All Triage')).toBe('All Triage');
    expect(groupChatTitleWord('Doctors on call')).toBe('Doctors on call');
  });

  it("the admin's staff filter keeps its key and changes its label", () => {
    expect(read('components/admin/sections/existingUsers/ExistingUsersView.tsx')).toContain(
      "renderFilterTab(CLINICIAN, 'Clinicians', doctorCount)",
    );
  });

  it('the local schema names the columns as the database does since the cutover', () => {
    const schema = read('db/powerSyncSchema.ts');
    for (const column of [
      'account_type: column.text',
      'editor_account_type: column.text',
      'last_editor_account_type: column.text',
      'has_specialty_without_clinicians: column.integer',
      'prescriber_name: column.text',
      'prescriber_specialty: column.text',
      'notify_doctors: column.integer',
    ]) {
      expect(schema).toContain(column);
    }
    // The names the cutover took away are in no column.
    for (const gone of ['doctor_specialty: column', 'has_specialty_without_doctors', 'prescribing_dr']) {
      expect(`${gone}: ${schema.includes(gone)}`).toBe(`${gone}: false`);
    }
  });

  it('the sync rules name the stored columns, and no rule asks an account type', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'apps/powersync-server/config/sync-rules.yaml'), 'utf8');
    const withoutComments = rules.replace(/#.*$/gm, '');
    expect(withoutComments).toContain('account_type');
    expect(withoutComments).not.toMatch(/doctor_specialty|prescribing_dr|has_specialty_without_doctors/);
    // The word is in one column's name and nowhere else: no rule compares with a stored word.
    expect(withoutComments.replace(/has_specialty_without_clinicians/g, '')).not.toMatch(/clinician|doctor/i);
    expect(withoutComments).not.toMatch(/account_type\s*(=|!=|<>|\bIN\b)/i);
  });

  it('screens and tabs keep their names', () => {
    const names = ['AdminStackNavigator', 'HomeStackNavigator', 'MainNavigator', 'PatientStackNavigator']
      .flatMap((file) => [...read(`navigation/${file}.tsx`).matchAll(/\bname="([A-Za-z]+)"/g)].map((m) => m[1]))
      .sort();
    expect(names).toEqual([
      'Admin',
      'AdminDashboard',
      'AdminUserDetail',
      'AnesthesiaAssessment',
      'AnesthesiaCase',
      'AnesthesiaCases',
      'AnesthesiaLimits',
      'AnesthesiaSettings',
      'AnesthesiaShortCase',
      'AnesthesiaStart',
      'CreatePatient',
      'Dashboard',
      'Home',
      'HomeMain',
      'Messages',
      'ModuleOff',
      'MyCases',
      'Notifications',
      'PatientChart',
      'PatientDashboard',
      'PowerSyncTest',
      'Profile',
      'TheatreList',
    ]);
  });
});
