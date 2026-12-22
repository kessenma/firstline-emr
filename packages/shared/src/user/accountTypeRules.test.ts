// Every shared rule that asks "is this a clinician?" or "is this triage?" (plan
// docs/features/specialties-and-demo-entry, "The one risk" and D23). Three things are held:
//
//   1. the word stored today (`Doctor`) and the word stored after the cutover (`Clinician`)
//      get the same answer from every rule, so no rule can be left on the old word;
//   2. `Triage` is answered as it always was;
//   3. a word nobody knows gets no clinician right and opens no chart.
//
// The words are written out here on purpose: this file holds the helpers to them.
import { describe, expect, test } from 'bun:test';
import { canWriteAnesthesia } from '../anesthesia/rules';
import { evaluateChartAccess, UNKNOWN_ACCOUNT_TYPE_MESSAGE } from '../care-team/chart-access';
import { getAutoEnrolRole, getRolesForAccountType } from '../care-team/utils';
import { canPrescribe } from '../medications/prescribing';
import { getDashboardHelpSections } from '../patient-dashboard/help-content';
import {
  getFilteredPriorityOptions,
  getFilteredStatusOptions,
  isDoctorUser,
  isTriageUser,
  shouldShowCareTeamScope,
} from '../patient-dashboard/utils';
import { isDoctorOnMission, isDoctorWithSpecialty, isTriageRecipient } from '../patient-share/recipients';
import { getStepsForAccountType } from '../signup/steps';
import { getTotalSteps } from '../signup/validation';
import { canRemoveSpecialty, removesLastSpecialty } from './profileChanges';

const CLINICIAN_WORDS_TODAY_AND_AFTER = ['Doctor', 'Clinician'];
// Words the code has met in lists and types but no account can hold, other spellings, and
// what a session shows for a word it does not know.
const UNKNOWN_WORDS = ['Nurse', 'Admin', 'Coordinator', 'Evac', 'Unknown', 'doctor', 'clinician', 'triage', 'DOCTOR', 'Doctors', ' Doctor'];

const session = (accountType: string | null) => ({ user: { accountType: accountType as string } });
const outside = { specialties: ['Cardiology'], careTeam: [] };
const mine = { specialties: ['Cardiology'], careTeam: [{ userId: 'u1' }] };

/** What every rule answers for one account type. */
function answers(accountType: string | null) {
  const user = { id: 'u1', accountType, doctorSpecialty: ['Spine'], missions: ['m1'] } as never;
  return {
    prescribes: canPrescribe({ accountType }),
    writesAnesthesia: canWriteAnesthesia(accountType),
    chartOutside: evaluateChartAccess({ accountType, userId: 'u1', doctorSpecialties: ['Spine'], patient: outside }).reason,
    chartOnTeam: evaluateChartAccess({ accountType, userId: 'u1', doctorSpecialties: ['Spine'], patient: mine }).reason,
    chartInSpecialty: evaluateChartAccess({ accountType, userId: 'u1', doctorSpecialties: ['cardiology'], patient: outside }).reason,
    chartWithLook: evaluateChartAccess({ accountType, userId: 'u1', patient: outside, hasChartLook: true }).reason,
    chartAsAdmin: evaluateChartAccess({ accountType, isAdmin: true, userId: 'u1', patient: outside }).reason,
    careTeamRoles: getRolesForAccountType(accountType as string).join(','),
    autoEnrol: getAutoEnrolRole(accountType),
    dashboardClinician: isDoctorUser(session(accountType)),
    dashboardTriage: isTriageUser(session(accountType)),
    careTeamScope: shouldShowCareTeamScope(accountType ?? undefined),
    statusOptions: getFilteredStatusOptions(session(accountType)).length,
    priorityOptions: getFilteredPriorityOptions(session(accountType)).length,
    help: getDashboardHelpSections(accountType).map((s) => s.bullets.join(' ')).join(' | '),
    signupSteps: getStepsForAccountType(accountType as never).length,
    signupTotal: getTotalSteps(accountType as never),
    recipientTriage: isTriageRecipient(user),
    recipientClinician: isDoctorOnMission(user, 'm1'),
    recipientSpecialty: isDoctorWithSpecialty(user, 'Spine'),
    lastSpecialtyKept: removesLastSpecialty(accountType, ['Spine'], []),
    mayRemoveOnlySpecialty: canRemoveSpecialty(accountType, ['Spine']),
  };
}

describe('the rules that ask what kind of account this is', () => {
  test('a clinician, under the word stored today', () => {
    expect(answers('Doctor')).toMatchObject({
      prescribes: true,
      writesAnesthesia: true,
      chartOutside: 'specialty-mismatch',
      chartOnTeam: 'allowed-care-team',
      chartInSpecialty: 'allowed-specialty-match',
      chartWithLook: 'allowed-chart-look',
      chartAsAdmin: 'allowed-admin',
      careTeamRoles: 'surgeon,assistant,consulting',
      autoEnrol: null,
      dashboardClinician: true,
      dashboardTriage: false,
      careTeamScope: true,
      signupSteps: 6,
      signupTotal: 6,
      recipientTriage: false,
      recipientClinician: true,
      recipientSpecialty: true,
      lastSpecialtyKept: true,
      mayRemoveOnlySpecialty: false,
    });
  });

  test('the word stored after the cutover is answered exactly like the word stored today', () => {
    const [today, after] = CLINICIAN_WORDS_TODAY_AND_AFTER.map(answers);
    expect(after).toEqual(today);
  });

  test('triage, as it always was', () => {
    expect(answers('Triage')).toMatchObject({
      prescribes: false,
      writesAnesthesia: false,
      chartOutside: 'allowed-non-doctor',
      chartOnTeam: 'allowed-non-doctor',
      chartInSpecialty: 'allowed-non-doctor',
      chartWithLook: 'allowed-non-doctor',
      chartAsAdmin: 'allowed-admin',
      careTeamRoles: 'coordinator',
      autoEnrol: 'triage',
      dashboardClinician: false,
      dashboardTriage: true,
      careTeamScope: true,
      signupSteps: 5,
      signupTotal: 5,
      recipientTriage: true,
      recipientClinician: false,
      recipientSpecialty: false,
      lastSpecialtyKept: false,
      mayRemoveOnlySpecialty: true,
    });
    expect(answers('Triage').statusOptions).toBeGreaterThan(answers('Doctor').statusOptions);
  });

  test('a word nobody knows: no clinician right, no triage tool, and no chart', () => {
    for (const word of UNKNOWN_WORDS) {
      const a = answers(word);
      expect({ word, ...a }).toMatchObject({
        word,
        prescribes: false,
        writesAnesthesia: false,
        // Before D23 each of these four was "allowed-non-doctor".
        chartOutside: 'unknown-account-type',
        chartOnTeam: 'unknown-account-type',
        chartInSpecialty: 'unknown-account-type',
        chartWithLook: 'unknown-account-type',
        // An admin opens every chart whatever the word.
        chartAsAdmin: 'allowed-admin',
        careTeamRoles: '',
        dashboardClinician: false,
        dashboardTriage: false,
        careTeamScope: false,
        recipientTriage: false,
        recipientClinician: false,
        recipientSpecialty: false,
        lastSpecialtyKept: false,
      });
      // Only the word `Coordinator` has a rule of its own here, and it is not a triage rule.
      expect(a.autoEnrol).toBe(word === 'Coordinator' ? 'coordinator' : null);
      const refused = evaluateChartAccess({ accountType: word, userId: 'u1', patient: mine });
      expect(refused).toEqual({ allowed: false, reason: 'unknown-account-type', message: UNKNOWN_ACCOUNT_TYPE_MESSAGE });
    }
  });

  test('no account type at all (a screen asking before its session has loaded) is answered as before', () => {
    for (const absent of [null, undefined, '']) {
      const r = evaluateChartAccess({ accountType: absent, userId: 'u1', patient: outside });
      expect(r).toEqual({ allowed: true, reason: 'allowed-non-doctor', message: null });
      expect(canPrescribe({ accountType: absent })).toBe(false);
      expect(canWriteAnesthesia(absent)).toBe(false);
    }
  });
});
