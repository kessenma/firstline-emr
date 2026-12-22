// What the phone stores, sends, compares and names is `Doctor`, as before the word "Clinician"
// came to its screens (plan docs/features/specialties-and-demo-entry, D9 and phase W2; the
// shared half is packages/shared/src/patient/accountTypeWords.test.ts, the web's
// apps/web/lib/clinicianWord.stored.test.ts). "Clinician" is a word people read: it is never a
// value. These tests fail if the word reaches a comparison, a query, a request, the local
// schema, the sync rules or a screen's name.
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
import { STORED_ACCOUNT_TYPES } from '@firstline/shared/user';
import { GROUP_CHAT_TITLE_WORDS, groupChatTitleWord } from '@firstline/shared/messaging';
import { UserTypeStep } from '../../screens/signup/steps/UserTypeStep';
import { DEMO_DOCTOR_ENTRY_LABEL, DEMO_DOCTOR_ROLE } from '../../utils/demoEntry';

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
    expect(view.queryByText('Doctor')).toBeNull();
    fireEvent.press(view.getByText('Clinician'));
    expect(mockUpdateFormData).toHaveBeenLastCalledWith({ accountType: 'Doctor' });
    fireEvent.press(view.getByText('Triage'));
    expect(mockUpdateFormData).toHaveBeenLastCalledWith({ accountType: 'Triage' });
  });

  it('the demo entry says clinician and asks the server for the role `doctor`', () => {
    expect(DEMO_DOCTOR_ENTRY_LABEL).toBe('Enter as a clinician');
    expect(DEMO_DOCTOR_ROLE).toBe('doctor');
  });

  it('a profile request offers the stored account types; only their words differ', () => {
    expect([...STORED_ACCOUNT_TYPES]).toEqual(['Doctor', 'Triage']);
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

  it('the local queries still ask for the stored value', () => {
    expect(read('hooks/useAvailableSpecialties.ts')).toContain("account_type = 'Doctor'");
    const asked = FILES.filter((f) => /account_?[tT]ype\s*={1,3}\s*'Doctor'/.test(f.source)).length;
    expect(asked).toBeGreaterThan(10);
  });

  it('the system group chats are told by their stored titles, and shown by their words', () => {
    const thread = read('screens/messages/threads/useThreadDetailViewModel.ts');
    expect(thread).toContain("['All Doctors', 'All Triage', 'All Triage and Doctors'].includes(title)");
    expect(Object.keys(GROUP_CHAT_TITLE_WORDS)).toEqual(['All Doctors', 'All Triage and Doctors']);
    expect(groupChatTitleWord('All Doctors')).toBe('All Clinicians');
    expect(groupChatTitleWord('All Triage and Doctors')).toBe('All Triage and Clinicians');
    // Any other title is shown as stored.
    expect(groupChatTitleWord('All Triage')).toBe('All Triage');
    expect(groupChatTitleWord('Doctors on call')).toBe('Doctors on call');
  });

  it("the admin's staff filter keeps its key and changes its label", () => {
    expect(read('components/admin/sections/existingUsers/ExistingUsersView.tsx')).toContain(
      "renderFilterTab('Doctor', 'Clinicians', doctorCount)",
    );
  });

  it('the local schema keeps its column names', () => {
    const schema = read('db/powerSyncSchema.ts');
    for (const column of [
      'account_type: column.text',
      'doctor_specialty: column.text',
      'editor_account_type: column.text',
      'last_editor_account_type: column.text',
      'has_specialty_without_doctors: column.integer',
      'notify_doctors: column.integer',
    ]) {
      expect(schema).toContain(column);
    }
    // No column, table or index took the new word.
    expect(schema).not.toMatch(/clinicians?_|_clinicians?\b|Clinician/);
  });

  it('the sync rules keep the stored names and no rule knows the word', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'apps/powersync-server/config/sync-rules.yaml'), 'utf8');
    expect(rules).toContain('account_type');
    expect(rules).toContain('doctor_specialty');
    const withoutComments = rules.replace(/#.*$/gm, '');
    expect(withoutComments).not.toMatch(/clinician/i);
  });

  it('screens and tabs keep their names', () => {
    const names = ['AdminStackNavigator', 'HomeStackNavigator', 'MainNavigator', 'PatientStackNavigator']
      .flatMap((file) => [...read(`navigation/${file}.tsx`).matchAll(/\bname="([A-Za-z]+)"/g)].map((m) => m[1]))
      .sort();
    expect(names).toEqual([
      'Admin',
      'AdminDashboard',
      'AdminUserDetail',
      'AnesthesiaCase',
      'AnesthesiaCases',
      'AnesthesiaLimits',
      'AnesthesiaStart',
      'CreatePatient',
      'Dashboard',
      'Home',
      'HomeMain',
      'Messages',
      'Notifications',
      'PatientChart',
      'PatientDashboard',
      'PowerSyncTest',
      'Profile',
    ]);
  });
});
