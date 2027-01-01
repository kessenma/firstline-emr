// packages/shared/src/anesthesia/leadRights.test.ts
// What a mission's anesthesia lead may do, and who may move a request. The three things every
// right asks for: the marker by name, current membership, a mission that is not completed.
import { describe, expect, test } from 'bun:test';
import {
  ANESTHESIA_LEAD_MARKER,
  GIVE_TO_TARGET_MESSAGE,
  GUARDED_LISTS,
  LISTS_SWITCH_OFF_MESSAGE,
  ONLY_ADMIN_LIST_MESSAGE,
  TAKE_REFUSED_MESSAGE,
  GIVE_TO_REFUSED_MESSAGE,
  WITHDRAW_REFUSED_MESSAGE,
  CLOSE_REFUSED_MESSAGE,
  LEAD_IN_SENTENCE,
  decideListWrite,
  decideRequestMove,
  isToldAgain,
  leadsMission,
  mayChangeMissionAnesthesia,
  maySeeMissionAnesthesia,
  mayTakeRequest,
  type MissionStanding,
  type RequestStanding,
} from './leadRights';
import { LEAD_EDITABLE_LISTS } from './listChanges';
import { MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';

const standing = (over: Partial<MissionStanding> = {}): MissionStanding => ({
  isAdmin: false,
  markers: [],
  isCurrentMember: true,
  missionCompleted: false,
  ...over,
});

const LEAD = standing({ markers: [ANESTHESIA_LEAD_MARKER] });

describe('leading a mission', () => {
  test('the named marker, a current member, a mission that is not completed', () => {
    expect(leadsMission(LEAD)).toBe(true);
  });

  test('a marker left on someone who has gone gives nothing', () => {
    const left = standing({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false });
    expect(leadsMission(left)).toBe(false);
    expect(mayChangeMissionAnesthesia(left)).toBe(false);
    expect(maySeeMissionAnesthesia(left)).toBe(false);
  });

  test('a completed mission ends it', () => {
    const done = standing({ markers: [ANESTHESIA_LEAD_MARKER], missionCompleted: true });
    expect(leadsMission(done)).toBe(false);
    expect(mayChangeMissionAnesthesia(done)).toBe(false);
  });

  test('any other marker gives nothing: the marker is asked for by name, never counted', () => {
    for (const other of ['surgical_lead', 'planner', 'anesthesia_lead ', 'ANESTHESIA_LEAD', 'something_new']) {
      const s = standing({ markers: [other] });
      expect(leadsMission(s)).toBe(false);
      expect(mayChangeMissionAnesthesia(s)).toBe(false);
    }
    expect(leadsMission(standing({ markers: ['surgical_lead', 'planner', 'a', 'b', 'c'] }))).toBe(false);
  });

  test('an admin may change the settings with no marker and no membership', () => {
    expect(mayChangeMissionAnesthesia(standing({ isAdmin: true, isCurrentMember: false }))).toBe(true);
    expect(mayChangeMissionAnesthesia(standing({ isAdmin: true, missionCompleted: true }))).toBe(true);
  });

  test('a member without the marker reads and does not change', () => {
    expect(maySeeMissionAnesthesia(standing())).toBe(true);
    expect(mayChangeMissionAnesthesia(standing())).toBe(false);
  });
});

describe('the organization\'s lists', () => {
  const lead = { isAdmin: false, leadsAMission: true };

  test('an admin passes for every list, whatever the switch says', () => {
    for (const list of GUARDED_LISTS) {
      for (const switchOn of [true, false]) {
        expect(decideListWrite(list, { isAdmin: true, leadsAMission: false, switchOn })).toEqual({ allowed: true, as: 'admin' });
      }
    }
  });

  test('a lead passes for the two lists only, and only while the switch is on', () => {
    for (const list of GUARDED_LISTS) {
      const on = decideListWrite(list, { ...lead, switchOn: true });
      const off = decideListWrite(list, { ...lead, switchOn: false });
      if ((LEAD_EDITABLE_LISTS as readonly string[]).includes(list)) {
        expect(on).toEqual({ allowed: true, as: 'anesthesia_lead' });
        expect(off).toEqual({ allowed: false, code: 'lists_switch_off', message: LISTS_SWITCH_OFF_MESSAGE });
      } else {
        expect(on).toEqual({ allowed: false, code: 'not_allowed', message: ONLY_ADMIN_LIST_MESSAGE });
        expect(off).toEqual({ allowed: false, code: 'not_allowed', message: ONLY_ADMIN_LIST_MESSAGE });
      }
    }
  });

  test('the limit table and the clearance setting are never a lead\'s', () => {
    expect(GUARDED_LISTS).toContain('la_limit_tables');
    expect(GUARDED_LISTS).toContain('clearance_setting');
    expect([...LEAD_EDITABLE_LISTS].sort()).toEqual(['case_templates', 'drug_list']);
  });

  test('someone who leads no mission is refused as before, with the switch on or off', () => {
    for (const list of GUARDED_LISTS) {
      for (const switchOn of [true, false]) {
        expect(decideListWrite(list, { isAdmin: false, leadsAMission: false, switchOn })).toEqual({
          allowed: false,
          code: 'not_allowed',
          message: ONLY_ADMIN_LIST_MESSAGE,
        });
      }
    }
  });

  test('a list this file does not know is nobody\'s but an admin\'s', () => {
    expect(decideListWrite('beta_features', { ...lead, switchOn: true }).allowed).toBe(false);
  });

  test('a person who is both is recorded as an admin', () => {
    expect(decideListWrite('drug_list', { isAdmin: true, leadsAMission: true, switchOn: true })).toEqual({ allowed: true, as: 'admin' });
  });
});

describe('requests', () => {
  const person = (over: Partial<RequestStanding> = {}): RequestStanding => ({
    ...standing(),
    userId: 'u-1',
    isClinician: true,
    holdsAnesthesia: false,
    ...over,
  });
  const open = { askedById: 'asker', heldById: null };
  const held = { askedById: 'asker', heldById: 'holder' };

  test('who may take: anesthesia staff on the mission, its lead, an admin who is a clinician', () => {
    expect(mayTakeRequest(person({ holdsAnesthesia: true }))).toBe(true);
    expect(mayTakeRequest(person({ markers: [ANESTHESIA_LEAD_MARKER] }))).toBe(true);
    expect(mayTakeRequest(person({ isAdmin: true }))).toBe(true);
  });

  test('who may not: a surgeon, a member who is no clinician, an admin who is no clinician', () => {
    expect(mayTakeRequest(person())).toBe(false);
    expect(mayTakeRequest(person({ holdsAnesthesia: true, isClinician: false }))).toBe(false);
    expect(mayTakeRequest(person({ isAdmin: true, isClinician: false }))).toBe(false);
  });

  test('taking needs a clinician in every branch, the lead included; the lead keeps every other move', () => {
    const lead = person({ markers: [ANESTHESIA_LEAD_MARKER], isClinician: false });
    const staff = person({ userId: 'u-2', holdsAnesthesia: true });
    expect(mayTakeRequest(lead)).toBe(false);
    expect(mayTakeRequest({ ...lead, holdsAnesthesia: true })).toBe(false);
    expect(decideRequestMove('take', lead, open)).toEqual({ allowed: false, message: TAKE_REFUSED_MESSAGE });
    // Given to: the same rule is asked of the named person.
    expect(decideRequestMove('give_to', person({ isAdmin: true }), open, lead)).toEqual({ allowed: false, message: GIVE_TO_TARGET_MESSAGE });
    expect(decideRequestMove('give_to', person({ markers: [ANESTHESIA_LEAD_MARKER] }), open, lead).allowed).toBe(false);
    // What the lead still does, whatever the account is.
    expect(decideRequestMove('give_to', lead, open, staff).allowed).toBe(true);
    expect(decideRequestMove('withdraw', lead, held).allowed).toBe(true);
    expect(decideRequestMove('close', lead, held).allowed).toBe(true);
    expect(mayChangeMissionAnesthesia(lead)).toBe(true);
    expect(TAKE_REFUSED_MESSAGE).toContain('Only a clinician');
  });

  test('taking needs current membership, the lead included', () => {
    expect(mayTakeRequest(person({ holdsAnesthesia: true, isCurrentMember: false }))).toBe(false);
    expect(mayTakeRequest(person({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false }))).toBe(false);
    expect(mayTakeRequest(person({ markers: [ANESTHESIA_LEAD_MARKER], holdsAnesthesia: true, isCurrentMember: false }))).toBe(false);
  });

  test('a label-only marker takes nothing', () => {
    expect(mayTakeRequest(person({ markers: ['surgical_lead'] }))).toBe(false);
    expect(decideRequestMove('give_to', person({ markers: ['surgical_lead'] }), open, person({ holdsAnesthesia: true })).allowed).toBe(false);
    expect(decideRequestMove('close', person({ markers: ['surgical_lead'] }), held).allowed).toBe(false);
    expect(decideRequestMove('withdraw', person({ markers: ['surgical_lead'] }), held).allowed).toBe(false);
  });

  test('give back: the holder, nobody else', () => {
    expect(decideRequestMove('give_back', person({ userId: 'holder' }), held).allowed).toBe(true);
    expect(decideRequestMove('give_back', person({ userId: 'asker' }), held).allowed).toBe(false);
    expect(decideRequestMove('give_back', person({ isAdmin: true }), held).allowed).toBe(false);
    expect(decideRequestMove('give_back', person({ userId: 'holder' }), open).allowed).toBe(false);
  });

  test('give to: the lead and admins, to a named person who could take it', () => {
    const staff = person({ userId: 'u-2', holdsAnesthesia: true });
    const surgeon = person({ userId: 'u-3' });
    expect(decideRequestMove('give_to', person({ markers: [ANESTHESIA_LEAD_MARKER] }), open, staff).allowed).toBe(true);
    expect(decideRequestMove('give_to', person({ isAdmin: true, isClinician: false }), open, staff).allowed).toBe(true);
    expect(decideRequestMove('give_to', person({ holdsAnesthesia: true }), open, staff).allowed).toBe(false);
    expect(decideRequestMove('give_to', person({ isAdmin: true }), open, surgeon).allowed).toBe(false);
    expect(decideRequestMove('give_to', person({ isAdmin: true }), open, null).allowed).toBe(false);
    expect(decideRequestMove('give_to', person({ isAdmin: true }), open, { ...staff, isCurrentMember: false }).allowed).toBe(false);
  });

  test('withdraw: the asker, the lead and admins', () => {
    expect(decideRequestMove('withdraw', person({ userId: 'asker' }), held).allowed).toBe(true);
    expect(decideRequestMove('withdraw', person({ markers: [ANESTHESIA_LEAD_MARKER] }), held).allowed).toBe(true);
    expect(decideRequestMove('withdraw', person({ isAdmin: true }), held).allowed).toBe(true);
    expect(decideRequestMove('withdraw', person({ userId: 'holder', holdsAnesthesia: true }), held).allowed).toBe(false);
  });

  test('close: the holder, the lead and admins', () => {
    expect(decideRequestMove('close', person({ userId: 'holder' }), held).allowed).toBe(true);
    expect(decideRequestMove('close', person({ markers: [ANESTHESIA_LEAD_MARKER] }), held).allowed).toBe(true);
    expect(decideRequestMove('close', person({ isAdmin: true }), held).allowed).toBe(true);
    expect(decideRequestMove('close', person({ userId: 'asker' }), held).allowed).toBe(false);
  });

  test('an ex-member with a leftover lead marker moves nothing as a lead', () => {
    const left = person({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false });
    for (const move of ['take', 'give_back', 'give_to', 'withdraw', 'close'] as const) {
      expect(decideRequestMove(move, left, held, person({ holdsAnesthesia: true })).allowed).toBe(false);
    }
  });

  test('a request with no asker and no holder left belongs to nobody by accident', () => {
    const gone = { askedById: null, heldById: null };
    expect(decideRequestMove('withdraw', person(), gone).allowed).toBe(false);
    expect(decideRequestMove('close', person(), gone).allowed).toBe(false);
    expect(decideRequestMove('give_back', person(), gone).allowed).toBe(false);
  });

  test('told again: the lead and the planners, current members only', () => {
    expect(isToldAgain(standing({ markers: [ANESTHESIA_LEAD_MARKER] }))).toBe(true);
    expect(isToldAgain(standing({ markers: ['planner'] }))).toBe(true);
    expect(isToldAgain(standing({ markers: ['surgical_lead'] }))).toBe(false);
    expect(isToldAgain(standing({ markers: ['planner'], isCurrentMember: false }))).toBe(false);
    expect(isToldAgain(standing({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false }))).toBe(false);
    expect(isToldAgain(standing())).toBe(false);
  });
});

describe('the words of a refusal', () => {
  test("they name the mark by its label in lower case, read from the labels file", () => {
    expect(LEAD_IN_SENTENCE).toBe(MISSION_ROLE_LABELS.anesthesia_lead.label.toLowerCase());
    expect(TAKE_REFUSED_MESSAGE).toBe(`Only a clinician can take a request: anesthesia staff on this mission, the mission's ${LEAD_IN_SENTENCE}, or an admin.`);
    expect(GIVE_TO_REFUSED_MESSAGE).toBe(`Only the mission's ${LEAD_IN_SENTENCE} or an admin can give a request to someone.`);
    expect(WITHDRAW_REFUSED_MESSAGE).toBe(`Only the person who asked, the mission's ${LEAD_IN_SENTENCE} or an admin can withdraw a request.`);
    expect(CLOSE_REFUSED_MESSAGE).toBe(`Only the person who holds a request, the mission's ${LEAD_IN_SENTENCE} or an admin can close it.`);
    // The bare noun is the care team's word for one patient: no refusal here uses it.
    for (const sentence of [TAKE_REFUSED_MESSAGE, GIVE_TO_REFUSED_MESSAGE, WITHDRAW_REFUSED_MESSAGE, CLOSE_REFUSED_MESSAGE]) {
      expect({ sentence, noun: /\bleads?\b/i.test(sentence) }).toEqual({ sentence, noun: false });
    }
  });
});
