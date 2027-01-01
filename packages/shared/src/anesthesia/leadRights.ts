// packages/shared/src/anesthesia/leadRights.ts
// What a mission's anesthesia lead may do in the record's second round, and who may move a
// request for anesthesia (docs/features/anesthesia/round-2/contract.md, Routes; plan D1, D22,
// D26). Pure: the routes read the facts and ask here, and a guard test reads this file
// (apps/web/lib/anesthesia/leadRights.guard.test.ts).
//
// A lead is a mark an admin puts on a person for one mission. It is never a kind of account.
//
// Three things hold for every right below:
//   1. The marker is asked for BY NAME. Holding some other marker on the mission (a planner's,
//      a label such as a surgical lead's, one added later) gives nothing here.
//   2. The marker counts only while its holder is a current member of that mission. A marker
//      left on someone who has gone gives nothing.
//   3. The marker counts only while the mission is not completed.
// An organization that keeps no missions has one list of its own: no membership, never completed.
import { missionRoleInSentence } from '../my-cases/missionRoleLabels';

/** The one marker this file gives rights to. */
export const ANESTHESIA_LEAD_MARKER = 'anesthesia_lead';
/** The marker of the people told again when a request is passed up. It gives no right here. */
export const PLANNER_MARKER = 'planner';

/** One account's standing on one mission (or on the organization's own list). */
export interface MissionStanding {
  isAdmin: boolean;
  /** The names of the marker rows the account holds on this mission, as stored. */
  markers: readonly string[];
  /** A current member of the mission. True on the organization's own list. */
  isCurrentMember: boolean;
  /** The mission's status is completed. False on the organization's own list. */
  missionCompleted: boolean;
}

/** The account is this mission's anesthesia lead today: the named marker, a member, not completed. */
export function leadsMission(s: Pick<MissionStanding, 'markers' | 'isCurrentMember' | 'missionCompleted'>): boolean {
  return s.markers.includes(ANESTHESIA_LEAD_MARKER) && s.isCurrentMember && !s.missionCompleted;
}

/**
 * Who the second round's routes answer about a mission (its Anesthesia settings, its queue of
 * requests): its current members and admins. Everyone else gets the answer of a mission that
 * does not exist. A marker by itself is not enough.
 */
export function maySeeMissionAnesthesia(s: Pick<MissionStanding, 'isAdmin' | 'isCurrentMember'>): boolean {
  return s.isAdmin || s.isCurrentMember;
}

/** Who may change a mission's Anesthesia settings: an admin, or that mission's lead. */
export function mayChangeMissionAnesthesia(s: MissionStanding): boolean {
  return s.isAdmin || leadsMission(s);
}

// ── The organization's lists ───────────────────────────────────────────────────────────────

/** Every list the list gate guards. Only the first two can ever be a lead's to change. */
export const GUARDED_LISTS = ['drug_list', 'case_templates', 'la_limit_tables', 'clearance_setting'] as const;
export type GuardedList = (typeof GUARDED_LISTS)[number];

/** The two a lead may change while the admin's switch is on (LEAD_EDITABLE_LISTS, listChanges.ts). */
const LEAD_LISTS: readonly string[] = ['drug_list', 'case_templates'];

export const ONLY_ADMIN_LIST_MESSAGE = 'Only an admin can change this list.';
export const LISTS_SWITCH_OFF_MESSAGE = 'An admin has switched this off. Your change was not saved.';

export type ListWriteDecision =
  | { allowed: true; as: 'admin' | 'anesthesia_lead' }
  | { allowed: false; code: 'not_allowed' | 'lists_switch_off'; message: string };

/**
 * May this account change this list? An admin may, as before. A person who leads a mission
 * today may change the drug list and the case templates, and only while the organization's
 * switch is on. The limit table and the clearance setting stay with admins whatever the switch
 * says. A person who is both is recorded as an admin.
 */
export function decideListWrite(
  list: string,
  who: { isAdmin: boolean; leadsAMission: boolean; switchOn: boolean },
): ListWriteDecision {
  if (who.isAdmin) return { allowed: true, as: 'admin' };
  if (!who.leadsAMission || !LEAD_LISTS.includes(list)) {
    return { allowed: false, code: 'not_allowed', message: ONLY_ADMIN_LIST_MESSAGE };
  }
  if (!who.switchOn) return { allowed: false, code: 'lists_switch_off', message: LISTS_SWITCH_OFF_MESSAGE };
  return { allowed: true, as: 'anesthesia_lead' };
}

// ── Requests ───────────────────────────────────────────────────────────────────────────────

/** A person as the request rules see them on the request's mission. */
export interface RequestStanding extends MissionStanding {
  userId: string;
  isClinician: boolean;
  /** Holds the Anesthesia specialty. */
  holdsAnesthesia: boolean;
}

/**
 * The marker's word inside a sentence ("the mission's head of anesthesia"), from the one file
 * that spells it. Sentences written elsewhere (the notices, the settings page) read it here.
 */
export const LEAD_IN_SENTENCE = missionRoleInSentence(ANESTHESIA_LEAD_MARKER);

export const TAKE_REFUSED_MESSAGE = `Only a clinician can take a request: anesthesia staff on this mission, the mission's ${LEAD_IN_SENTENCE}, or an admin.`;
export const GIVE_BACK_REFUSED_MESSAGE = 'Only the person who holds a request can give it back.';
export const GIVE_TO_REFUSED_MESSAGE = `Only the mission's ${LEAD_IN_SENTENCE} or an admin can give a request to someone.`;
export const GIVE_TO_TARGET_MESSAGE = 'That person could not take this request.';
export const WITHDRAW_REFUSED_MESSAGE = `Only the person who asked, the mission's ${LEAD_IN_SENTENCE} or an admin can withdraw a request.`;
export const CLOSE_REFUSED_MESSAGE = `Only the person who holds a request, the mission's ${LEAD_IN_SENTENCE} or an admin can close it.`;

/**
 * Who may take a request. Always a clinician, since taking puts the person on the patient's
 * care team: an admin, the mission's anesthesia lead, or a current member of the mission who
 * holds Anesthesia. The marker is given to any approved account, so the lead is asked too.
 */
export function mayTakeRequest(s: Omit<RequestStanding, 'userId'>): boolean {
  if (!s.isClinician) return false;
  if (s.isAdmin) return true;
  if (leadsMission(s)) return true;
  return s.holdsAnesthesia && s.isCurrentMember;
}

export type RequestMove = 'take' | 'give_back' | 'give_to' | 'withdraw' | 'close';

export type RequestDecision = { allowed: true } | { allowed: false; message: string };

/**
 * May this person make this move on this request? `target` is the named person of `give_to`.
 * Whether the request is open, and whether the person may see it at all, is asked before this.
 */
export function decideRequestMove(
  move: RequestMove,
  actor: RequestStanding,
  request: { askedById: string | null; heldById: string | null },
  target?: Omit<RequestStanding, 'userId'> | null,
): RequestDecision {
  const no = (message: string): RequestDecision => ({ allowed: false, message });
  const leadOrAdmin = actor.isAdmin || leadsMission(actor);
  switch (move) {
    case 'take':
      return mayTakeRequest(actor) ? { allowed: true } : no(TAKE_REFUSED_MESSAGE);
    case 'give_back':
      return request.heldById !== null && request.heldById === actor.userId ? { allowed: true } : no(GIVE_BACK_REFUSED_MESSAGE);
    case 'give_to':
      if (!leadOrAdmin) return no(GIVE_TO_REFUSED_MESSAGE);
      return target && mayTakeRequest(target) ? { allowed: true } : no(GIVE_TO_TARGET_MESSAGE);
    case 'withdraw':
      return (request.askedById !== null && request.askedById === actor.userId) || leadOrAdmin
        ? { allowed: true }
        : no(WITHDRAW_REFUSED_MESSAGE);
    case 'close':
      return (request.heldById !== null && request.heldById === actor.userId) || leadOrAdmin
        ? { allowed: true }
        : no(CLOSE_REFUSED_MESSAGE);
  }
}

/** A stand-in for "someone who could take it": asks `give_to` only for the giver's own right. */
const SOMEONE_WHO_COULD_TAKE: Omit<RequestStanding, 'userId'> = {
  isAdmin: true,
  markers: [],
  isCurrentMember: false,
  missionCompleted: false,
  isClinician: true,
  holdsAnesthesia: false,
};

/** May this person give this request to someone at all? Who it goes to is asked when it is given. */
export function decideGiveToOwnRight(
  actor: RequestStanding,
  request: { askedById: string | null; heldById: string | null },
): RequestDecision {
  return decideRequestMove('give_to', actor, request, SOMEONE_WHO_COULD_TAKE);
}

/** The moves in the order a screen offers them. */
export const REQUEST_MOVES = ['take', 'give_back', 'give_to', 'close', 'withdraw'] as const satisfies readonly RequestMove[];

/**
 * What this person may do with this request now: the list the routes send beside a request, so
 * a screen shows a button only where the server would carry the move out. It is worked out by
 * the rules above and by nothing else, and PATCH decides by the same rules
 * (apps/web/lib/anesthesia/requests.ts; a database test holds that the two never disagree).
 *
 *   - A closed request allows nothing.
 *   - `take` is listed only while nobody holds the request: the second of two takers is refused.
 *   - `give_to` is listed by the giver's own right. The named person is checked when it is given.
 */
export function allowedRequestMoves(
  actor: RequestStanding,
  request: { askedById: string | null; heldById: string | null; closedAt?: unknown },
): RequestMove[] {
  if (request.closedAt !== null && request.closedAt !== undefined && request.closedAt !== '') return [];
  return REQUEST_MOVES.filter((move) => {
    if (move === 'take') return request.heldById === null && decideRequestMove('take', actor, request).allowed;
    if (move === 'give_to') return decideGiveToOwnRight(actor, request).allowed;
    return decideRequestMove(move, actor, request).allowed;
  });
}

/** Who is told again when a "now" request nobody took is passed up: the lead and the planners, members only. */
export function isToldAgain(s: Pick<MissionStanding, 'markers' | 'isCurrentMember' | 'missionCompleted'>): boolean {
  return s.isCurrentMember && (leadsMission(s) || s.markers.includes(PLANNER_MARKER));
}
