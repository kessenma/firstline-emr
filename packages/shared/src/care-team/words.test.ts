// Care-team words follow the modules (words.ts, org-modules D8).
import { describe, expect, test } from 'bun:test';
import {
  LEAD_CLINICIAN_WORD,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  careTeamRoleBadge,
  careTeamRoleDescription,
  careTeamRolesOffered,
  careTeamRoleWord,
  getRolesForAccountType,
  isLeadRole,
  leadWord,
  type CareTeamRole,
} from './index';
import { CLINICIAN, TRIAGE } from '../user/accountTypes';

const ROLES: CareTeamRole[] = ['surgeon', 'assistant', 'consulting', 'triage', 'coordinator'];
const surgical = { modules: ['surgery'] };
const telehealth = { modules: [] as string[] };

describe('surgery on (and every profile that says nothing): today\'s words', () => {
  for (const source of [surgical, undefined, null, {}, ['surgery']]) {
    test(`words for ${JSON.stringify(source)}`, () => {
      for (const role of ROLES) {
        expect(careTeamRoleWord(role, source)).toBe(ROLE_LABELS[role]);
        expect(careTeamRoleDescription(role, source)).toBe(ROLE_DESCRIPTIONS[role]);
        expect(careTeamRoleBadge(role, source)).toBe(role);
      }
      expect(careTeamRolesOffered(CLINICIAN, source)).toEqual(getRolesForAccountType(CLINICIAN));
      expect(careTeamRolesOffered(CLINICIAN, source)).toEqual(['surgeon', 'assistant', 'consulting']);
      expect(leadWord(source)).toBe('lead surgeon');
    });
  }
});

describe('surgery off', () => {
  test('the lead reads Lead clinician; the other words stay', () => {
    expect(careTeamRoleWord('surgeon', telehealth)).toBe(LEAD_CLINICIAN_WORD);
    expect(careTeamRoleWord('surgeon', [])).toBe('Lead clinician');
    for (const role of ['consulting', 'triage', 'coordinator'] as const) {
      expect(careTeamRoleWord(role, telehealth)).toBe(ROLE_LABELS[role]);
    }
    expect(careTeamRoleBadge('surgeon', telehealth)).toBe('lead clinician');
    expect(careTeamRoleBadge('consulting', telehealth)).toBe('consulting');
    expect(careTeamRoleDescription('assistant', telehealth)).not.toMatch(/surgeon/i);
    expect(leadWord(telehealth)).toBe('lead clinician');
  });

  test('Assistant is not offered; Consulting, Triage and Coordinator stay', () => {
    expect(careTeamRolesOffered(CLINICIAN, telehealth)).toEqual(['surgeon', 'consulting']);
    expect(careTeamRolesOffered(TRIAGE, telehealth)).toEqual(getRolesForAccountType(TRIAGE));
  });

  test('the stored key stays surgeon, and it is still the lead', () => {
    expect(careTeamRolesOffered(CLINICIAN, telehealth)[0]).toBe('surgeon');
    expect(isLeadRole('surgeon')).toBe(true);
  });

  test('an unknown role is shown as stored', () => {
    expect(careTeamRoleWord('nurse', telehealth)).toBe('nurse');
    expect(careTeamRoleDescription('nurse', telehealth)).toBe('');
  });
});
