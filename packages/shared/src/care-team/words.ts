// packages/shared/src/care-team/words.ts
//
// Care-team words follow the modules (docs/features/org-modules/README.md, D8). With surgery
// off the lead reads "Lead clinician" and Assistant ("Assist the lead surgeon") is not offered;
// Consulting, Triage and Coordinator stay. The stored role keys never change: the lead is still
// stored as `surgeon`, so the chart rule, `isLeadRole()` and every client keep working.
//
// With surgery on (every organization that never chose a preset) every word is today's.

import { SURGERY_MODULE, isModuleOn, type ModulesSource } from '../modules';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from './constants';
import type { CareTeamRole } from './types';
import { getRolesForAccountType } from './utils';

/** The lead's word with surgery off. */
export const LEAD_CLINICIAN_WORD = 'Lead clinician';

/**
 * What the helpers below take: the organization profile (`useOrg()`, the phone's cached
 * profile), or the list of module keys that are on. Missing: the defaults (surgery on).
 */
export type CareTeamModules = ModulesSource | readonly string[] | null | undefined;

function surgeryOn(modules: CareTeamModules): boolean {
  const source: ModulesSource | null | undefined = Array.isArray(modules)
    ? { modules: modules as readonly string[] }
    : (modules as ModulesSource | null | undefined);
  return isModuleOn(source, SURGERY_MODULE);
}

const isRole = (role: string): role is CareTeamRole => Object.prototype.hasOwnProperty.call(ROLE_LABELS, role);

/** The word for a stored role: "Surgeon (Lead)" with surgery on, "Lead clinician" with it off. */
export function careTeamRoleWord(role: CareTeamRole | string, modules: CareTeamModules): string {
  if (!isRole(role)) return role;
  if (role === 'surgeon' && !surgeryOn(modules)) return LEAD_CLINICIAN_WORD;
  return ROLE_LABELS[role];
}

/** The line under a role in a role picker. */
export function careTeamRoleDescription(role: CareTeamRole | string, modules: CareTeamModules): string {
  if (!isRole(role)) return '';
  if (role === 'assistant' && !surgeryOn(modules)) return 'Assist the lead clinician on this case';
  return ROLE_DESCRIPTIONS[role];
}

/**
 * The short badge beside a member's name. Surgery on: the stored key, as the badges always
 * showed it ("surgeon"). Surgery off: "lead clinician" for the lead.
 */
export function careTeamRoleBadge(role: CareTeamRole | string, modules: CareTeamModules): string {
  if (role === 'surgeon' && !surgeryOn(modules)) return LEAD_CLINICIAN_WORD.toLowerCase();
  return role;
}

/** The roles someone of this account type may pick when joining; no Assistant with surgery off. */
export function careTeamRolesOffered(accountType: string, modules: CareTeamModules): CareTeamRole[] {
  const roles = getRolesForAccountType(accountType);
  return surgeryOn(modules) ? roles : roles.filter((r) => r !== 'assistant');
}

/** "lead surgeon" with surgery on, "lead clinician" with it off, for running text. */
export function leadWord(modules: CareTeamModules): string {
  return surgeryOn(modules) ? 'lead surgeon' : 'lead clinician';
}
