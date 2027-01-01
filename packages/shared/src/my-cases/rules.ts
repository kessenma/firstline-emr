// packages/shared/src/my-cases/rules.ts
// Who may do what with a mission's case list (D2, D4, D5, D16, D17; contract: Who may do what).
// Pure. Routes call `decide` before writing; clients call it to show or hide buttons.
//
// Rights come from the account type, admin rights and the mission's markers only: planner and
// anesthesia lead are markers per mission, never account types.

import {
  ANESTHESIA_ROLES,
  type AssignmentRole,
  type AssignmentState,
  type CallGap,
  type CaseSettings,
} from './api';

export type RuleAction =
  | 'plan_case'
  | 'put_me_on'
  | 'assign_other'
  | 'arrange'
  | 'cancel'
  | 'remove_self'
  | 'remove_other'
  | 'accept'
  | 'edit_draft'
  | 'publish'
  | 'call'
  | 'answer_call'
  | 'close_call'
  | 'confirm'
  | 'start'
  | 'edit_settings'
  | 'edit_roles'
  | 'edit_local_staff'
  | 'import'
  | 'chat_post'
  // Round 2.
  | 'set_room_team'
  | 'start_new';

export const RULE_ACTIONS: readonly RuleAction[] = [
  'plan_case',
  'put_me_on',
  'assign_other',
  'arrange',
  'cancel',
  'remove_self',
  'remove_other',
  'accept',
  'edit_draft',
  'publish',
  'call',
  'answer_call',
  'close_call',
  'confirm',
  'start',
  'edit_settings',
  'edit_roles',
  'edit_local_staff',
  'import',
  'chat_post',
  'set_room_team',
  'start_new',
];

export interface CaseActor {
  userId: string;
  isAdmin: boolean;
  /** isClinician(accountType) from @firstline/shared/user. */
  isClinician: boolean;
  isPlanner: boolean;
  isAnesthesiaLead: boolean;
  /** On the case in question (a live, published assignment). */
  onCase: boolean;
  /** The roles the actor holds on the case (live). */
  onCaseRoles: readonly AssignmentRole[];
  /** The actor sent the call in question (close_call). */
  sentCall?: boolean;
}

export interface RuleContext {
  settings: Pick<CaseSettings, 'style' | 'dayArrangedBy' | 'anesthesiaSource'>;
  /** A planner is marked on the mission. */
  hasPlanner: boolean;
  /** The role being assigned, accepted or removed. */
  role?: AssignmentRole;
  /** The gap of the call being sent or answered. */
  gap?: CallGap;
  /** answer_call: the actor can fill the gap (specialty, account; worked out by the server). */
  eligible?: boolean;
}

export type Decision =
  | { allowed: true; via: 'live' | 'draft'; state?: AssignmentState }
  | { allowed: false; code: 'not_allowed' | 'use_draft' | 'local_staff'; reason: string };

export type PlanningMode = 'live' | 'draft';

/** D4: draft mode when the style is not Pick your own, or a planner is marked. */
export function planningMode(
  settings: Pick<CaseSettings, 'style'>,
  hasPlanner: boolean,
): PlanningMode {
  return settings.style !== 'pick_own' || hasPlanner ? 'draft' : 'live';
}

// Sentences (shown as they are).
export const NOT_ALLOWED_PLAN = 'Only planners and admins can plan cases on this mission.';
export const NOT_ALLOWED_PICK = 'On this mission the planner puts people on cases.';
export const NOT_ALLOWED_PICK_TYPE = 'Only clinicians can put themselves on a case.';
export const NOT_ALLOWED_ARRANGE_ON_CASE = 'Only people on this case and admins can arrange it.';
export const NOT_ALLOWED_ARRANGE_PLANNER = "The mission's planners arrange the day.";
export const NOT_ALLOWED_ASSIGN = 'Only planners, the head of anesthesia and admins can put others on a case.';
export const NOT_ALLOWED_ANESTHESIA_ONLY = 'The head of anesthesia plans anesthesia only.';
export const NOT_ALLOWED_DRAFT = 'Only planners and admins can change the draft.';
export const NOT_ALLOWED_PUBLISH = 'Only planners, the head of anesthesia and admins can publish.';
export const NOT_ALLOWED_CALL = 'Only people on this case, planners and admins can ask who can take it.';
export const NOT_ALLOWED_CALL_PLANNER = 'Only planners and admins can ask who can take this.';
export const NOT_ALLOWED_ANSWER = "You can't fill this place: it needs a matching specialty.";
export const NOT_ALLOWED_CLOSE = 'Only the sender, people on the case, planners and admins can close this call.';
export const NOT_ALLOWED_CONFIRM = 'Only a surgeon on this case, planners and admins can confirm it.';
export const NOT_ALLOWED_START = 'Only people on this case, planners and admins can start it.';
export const NOT_ALLOWED_ADMIN = 'Only an admin can change this.';
export const NOT_ALLOWED_STAFF_LIST = 'Only planners and admins can change the local staff list.';
export const NOT_ALLOWED_IMPORT = 'Only planners and admins can import a list.';
export const NOT_ALLOWED_CHAT = 'Only planners and admins can send the list to the mission chat.';
export const NOT_ALLOWED_NO_ASKS = 'There is nothing to accept on this mission.';
export const USE_DRAFT = "This change goes in the day's draft. Publish it when the day is ready.";
export const LOCAL_STAFF_NO_CALL = "This mission's anesthesia is given by local staff: no call is sent.";
export const NOT_ALLOWED_ROOM_TEAM = 'Only clinicians, planners and admins can set a room team.';
export const NOT_ALLOWED_START_NEW = "Only clinicians and admins can start a case that isn't on the list.";

const no = (reason: string, code: 'not_allowed' | 'use_draft' | 'local_staff' = 'not_allowed'): Decision => ({
  allowed: false,
  code,
  reason,
});
const live = (state?: AssignmentState): Decision => (state ? { allowed: true, via: 'live', state } : { allowed: true, via: 'live' });
const draft = (): Decision => ({ allowed: true, via: 'draft' });

const isAnesthesiaRole = (role: AssignmentRole | undefined) => !!role && ANESTHESIA_ROLES.includes(role);

/** Planner, admin, or (for anesthesia roles only) the anesthesia lead. */
function plansRole(actor: CaseActor, role: AssignmentRole | undefined): boolean {
  if (actor.isAdmin || actor.isPlanner) return true;
  return actor.isAnesthesiaLead && isAnesthesiaRole(role);
}

/** May arrange in live mode (Pick your own, no planner). */
function arrangesLive(actor: CaseActor, ctx: RuleContext): boolean {
  if (actor.isAdmin) return true;
  return ctx.settings.dayArrangedBy === 'anyone' ? true : actor.onCase;
}

export function decide(action: RuleAction, actor: CaseActor, ctx: RuleContext): Decision {
  const mode = planningMode(ctx.settings, ctx.hasPlanner);
  const style = ctx.settings.style;
  const planner = actor.isAdmin || actor.isPlanner;

  switch (action) {
    case 'plan_case': {
      if (planner && mode === 'draft') return no(USE_DRAFT, 'use_draft');
      if (style === 'planner_assigns') return no(NOT_ALLOWED_PLAN);
      if (actor.isClinician) return live(style === 'picks_need_ok' ? 'asked' : 'on');
      if (actor.isAdmin) return live();
      if (mode === 'live' && ctx.settings.dayArrangedBy === 'anyone') return live();
      return no(NOT_ALLOWED_PLAN);
    }
    case 'put_me_on': {
      if (style === 'planner_assigns') return no(NOT_ALLOWED_PICK);
      if (!actor.isClinician) return no(NOT_ALLOWED_PICK_TYPE);
      return live(style === 'picks_need_ok' ? 'asked' : 'on');
    }
    case 'assign_other':
    case 'remove_other': {
      if (mode === 'live') {
        if (actor.isAdmin || (actor.isAnesthesiaLead && isAnesthesiaRole(ctx.role))) return live('on');
        if (arrangesLive(actor, ctx)) return live('on');
        if (actor.isAnesthesiaLead) return no(NOT_ALLOWED_ANESTHESIA_ONLY);
        return no(NOT_ALLOWED_ASSIGN);
      }
      if (plansRole(actor, ctx.role)) return no(USE_DRAFT, 'use_draft');
      if (actor.isAnesthesiaLead) return no(NOT_ALLOWED_ANESTHESIA_ONLY);
      return no(NOT_ALLOWED_ASSIGN);
    }
    case 'arrange':
    case 'cancel': {
      if (mode === 'live') {
        return arrangesLive(actor, ctx) ? live() : no(NOT_ALLOWED_ARRANGE_ON_CASE);
      }
      return planner ? no(USE_DRAFT, 'use_draft') : no(NOT_ALLOWED_ARRANGE_PLANNER);
    }
    case 'remove_self':
      return live();
    case 'accept': {
      if (mode === 'live') return no(NOT_ALLOWED_NO_ASKS);
      if (plansRole(actor, ctx.role)) return draft();
      return actor.isAnesthesiaLead ? no(NOT_ALLOWED_ANESTHESIA_ONLY) : no(NOT_ALLOWED_DRAFT);
    }
    case 'edit_draft': {
      if (mode === 'live') return no(NOT_ALLOWED_DRAFT);
      if (planner) return draft();
      if (actor.isAnesthesiaLead) {
        if (ctx.role === undefined || isAnesthesiaRole(ctx.role)) return draft();
        return no(NOT_ALLOWED_ANESTHESIA_ONLY);
      }
      return no(NOT_ALLOWED_DRAFT);
    }
    case 'publish': {
      if (mode === 'live') return no(NOT_ALLOWED_DRAFT);
      return planner || actor.isAnesthesiaLead ? live() : no(NOT_ALLOWED_PUBLISH);
    }
    case 'call': {
      if (ctx.gap === 'anesthesia' && ctx.settings.anesthesiaSource === 'local_staff') {
        return no(LOCAL_STAFF_NO_CALL, 'local_staff');
      }
      if (planner) return live();
      if (actor.isAnesthesiaLead && ctx.gap === 'anesthesia') return live();
      if (style === 'pick_own') return actor.onCase ? live() : no(NOT_ALLOWED_CALL);
      return no(NOT_ALLOWED_CALL_PLANNER);
    }
    case 'answer_call': {
      if (!actor.isClinician || ctx.eligible === false) return no(NOT_ALLOWED_ANSWER);
      if (ctx.gap === 'anesthesia' && ctx.settings.anesthesiaSource === 'local_staff') {
        return no(LOCAL_STAFF_NO_CALL, 'local_staff');
      }
      return live(style === 'pick_own' ? 'on' : 'asked');
    }
    case 'close_call':
      return planner || actor.onCase || actor.sentCall ? live() : no(NOT_ALLOWED_CLOSE);
    case 'confirm':
      return planner || actor.onCaseRoles.includes('surgeon') ? live() : no(NOT_ALLOWED_CONFIRM);
    case 'start':
      return planner || actor.onCase ? live() : no(NOT_ALLOWED_START);
    case 'edit_settings':
    case 'edit_roles':
      return actor.isAdmin ? live() : no(NOT_ALLOWED_ADMIN);
    case 'edit_local_staff':
      return planner ? live() : no(NOT_ALLOWED_STAFF_LIST);
    case 'import': {
      if (!planner) return no(NOT_ALLOWED_IMPORT);
      return mode === 'draft' ? draft() : live();
    }
    case 'chat_post':
      return planner ? live() : no(NOT_ALLOWED_CHAT);
    case 'set_room_team': {
      // `ctx.role`: the assignment role of the team slot (anesthesia → anesthesia_provider).
      if (mode === 'live') {
        if (actor.isAdmin || actor.isClinician || ctx.settings.dayArrangedBy === 'anyone') return live();
        if (actor.isAnesthesiaLead && isAnesthesiaRole(ctx.role)) return live();
        return no(NOT_ALLOWED_ROOM_TEAM);
      }
      if (plansRole(actor, ctx.role)) return no(USE_DRAFT, 'use_draft');
      if (actor.isAnesthesiaLead) return no(NOT_ALLOWED_ANESTHESIA_ONLY);
      return no(NOT_ALLOWED_ARRANGE_PLANNER);
    }
    case 'start_new':
      // Q26: "In Surgery" with no planned case today makes one, live in every style.
      return actor.isClinician || actor.isAdmin ? live() : no(NOT_ALLOWED_START_NEW);
  }
}

// ── Helpers the routes and screens share ───────────────────────────────────────────────────

/**
 * What a case is missing (D16): a surgeon, an assistant, anesthesia. Live rows only.
 * `shortCase` (anesthesia round 2, D9): anesthesia work outside an operation never needs a
 * surgeon.
 */
export function gapsOf(
  liveRoles: readonly AssignmentRole[],
  opts: { wantsAssistant?: boolean; shortCase?: boolean } = {},
): CallGap[] {
  const out: CallGap[] = [];
  if (!opts.shortCase && !liveRoles.includes('surgeon')) out.push('surgeon');
  if (opts.wantsAssistant && !liveRoles.includes('assistant')) out.push('assistant');
  if (!liveRoles.some((r) => r === 'anesthesia_provider' || r === 'supervisor')) out.push('anesthesia');
  return out;
}

/** The roles that fill a gap. */
export function rolesForGap(gap: CallGap): AssignmentRole[] {
  if (gap === 'surgeon') return ['surgeon'];
  if (gap === 'assistant') return ['assistant'];
  return ['anesthesia_provider', 'supervisor'];
}

/** The role an answer to a call takes. */
export function roleForGap(gap: CallGap): AssignmentRole {
  return gap === 'anesthesia' ? 'anesthesia_provider' : gap;
}

export interface CallCandidate {
  userId: string;
  isClinician: boolean;
  approved: boolean;
  /** Specialty ids or names the person holds (compared as given, case-insensitive). */
  specialties: readonly string[];
}

/**
 * Who a call goes to (D16): approved clinicians, not already on the case, holding a specialty of
 * the patient (surgeon, assistant) or `anesthesiaSpecialty` (anesthesia).
 */
export function callRecipients(
  candidates: readonly CallCandidate[],
  gap: CallGap,
  patientSpecialties: readonly string[],
  onCaseUserIds: readonly string[],
  anesthesiaSpecialty: string,
): string[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const wanted =
    gap === 'anesthesia' ? new Set([norm(anesthesiaSpecialty)]) : new Set(patientSpecialties.map(norm));
  const on = new Set(onCaseUserIds);
  return candidates
    .filter((c) => c.approved && c.isClinician && !on.has(c.userId))
    .filter((c) => c.specialties.some((s) => wanted.has(norm(s))))
    .map((c) => c.userId);
}

/**
 * The care-team row being on a case gives (D8): a surgeon leads only when the patient has no
 * lead; everyone else joins as an assistant.
 */
export function careTeamRoleFor(
  role: AssignmentRole,
  patientHasLead: boolean,
): { role: 'surgeon' | 'assistant'; isLead: boolean } {
  if (role === 'surgeon') return patientHasLead ? { role: 'assistant', isLead: false } : { role: 'surgeon', isLead: true };
  return { role: 'assistant', isLead: false };
}

/** The anesthesia record's staff role a live assignment becomes at Start. */
export function startStaffRole(role: AssignmentRole): 'surgeon' | 'anesthesia_provider' | 'supervisor' | 'nurse' {
  if (role === 'assistant') return 'surgeon';
  return role;
}
