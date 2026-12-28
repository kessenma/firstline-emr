// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/utils/myCases/actor.ts
// Who the signed-in person is on a mission's case list (contract: Who may do what), and which
// buttons that gives. The rule is the server's own `decide` from @firstline/shared/my-cases, so
// the phone never offers what the server would refuse. Pure: no React Native imports.

import { isClinician } from '@firstline/shared/user';
import {
  decide,
  planningMode,
  type CaseActor,
  type CaseSettings,
  type RuleAction,
} from '@firstline/shared/my-cases';
import type { PhoneMissionRole } from './rows';
import { isLive, type CaseItem } from './list';

export interface SignedInPerson {
  id: string;
  accountType?: string | null;
  isAdmin?: boolean;
}

export interface MissionContext {
  scopeKey: string;
  settings: CaseSettings;
  roles: readonly PhoneMissionRole[];
}

export const hasPlannerOn = (ctx: MissionContext): boolean => ctx.roles.some((r) => r.scopeKey === ctx.scopeKey && r.role === 'planner');

export function actorFor(person: SignedInPerson, ctx: MissionContext, item?: Pick<CaseItem, 'assignments'>): CaseActor {
  const mine = ctx.roles.filter((r) => r.scopeKey === ctx.scopeKey && r.userId === person.id);
  const live = item ? item.assignments.filter((a) => a.userId === person.id && isLive(a)) : [];
  return {
    userId: person.id,
    isAdmin: !!person.isAdmin,
    isClinician: isClinician(person.accountType ?? undefined),
    isPlanner: mine.some((r) => r.role === 'planner'),
    isAnesthesiaLead: mine.some((r) => r.role === 'anesthesia_lead'),
    onCase: live.length > 0,
    onCaseRoles: live.map((a) => a.role),
  };
}

export function allowed(
  action: RuleAction,
  person: SignedInPerson,
  ctx: MissionContext,
  item?: Pick<CaseItem, 'assignments'>,
  extra: { role?: CaseActor['onCaseRoles'][number]; gap?: 'surgeon' | 'assistant' | 'anesthesia' } = {},
) {
  return decide(action, actorFor(person, ctx, item), {
    settings: ctx.settings,
    hasPlanner: hasPlannerOn(ctx),
    ...(extra.role ? { role: extra.role } : {}),
    ...(extra.gap ? { gap: extra.gap } : {}),
  });
}

/** The mission plans through drafts, and this person edits the draft (planner, lead, admin). */
export function editsDraft(person: SignedInPerson, ctx: MissionContext): boolean {
  if (planningMode(ctx.settings, hasPlannerOn(ctx)) !== 'draft') return false;
  const d = allowed('edit_draft', person, ctx);
  return d.allowed;
}

/** The empty-state line: how to get on a case in this mission's style (Screens: My cases). */
export function howToGetOn(ctx: Pick<MissionContext, 'settings'>, planner: boolean): string {
  switch (ctx.settings.style) {
    case 'planner_assigns':
      return planner
        ? 'Plan cases on the Theatre list and publish them.'
        : 'The planner puts people on cases. Published cases show here.';
    case 'picks_need_ok':
      return 'Open a patient chart and ask to be on a case. The planner accepts it.';
    default:
      return 'Open a patient chart and plan a case, or put yourself on one from the Theatre list.';
  }
}
