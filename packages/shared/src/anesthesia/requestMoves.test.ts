// packages/shared/src/anesthesia/requestMoves.test.ts
// The list of moves the routes send beside a request (leadRights.ts, allowedRequestMoves): it is
// the rules themselves, asked once per move, with two things a single rule cannot see (a closed
// request, a request someone already holds).
import { describe, expect, test } from 'bun:test';
import {
  ANESTHESIA_LEAD_MARKER,
  REQUEST_MOVES,
  allowedRequestMoves,
  decideGiveToOwnRight,
  decideRequestMove,
  type RequestMove,
  type RequestStanding,
} from './leadRights';
import { REQUEST_ACTIONS } from './requests';

const person = (userId: string, over: Partial<RequestStanding> = {}): RequestStanding => ({
  userId,
  isAdmin: false,
  markers: [],
  isCurrentMember: true,
  missionCompleted: false,
  isClinician: true,
  holdsAnesthesia: false,
  ...over,
});

const PEOPLE: Record<string, RequestStanding> = {
  asker: person('asker'),
  holder: person('holder', { holdsAnesthesia: true }),
  anesthesiaStaff: person('anes', { holdsAnesthesia: true }),
  lead: person('lead', { markers: [ANESTHESIA_LEAD_MARKER] }),
  leadNotClinician: person('lead-triage', { markers: [ANESTHESIA_LEAD_MARKER], isClinician: false }),
  surgicalLeadOnly: person('label', { markers: ['surgical_lead'] }),
  planner: person('planner', { markers: ['planner'] }),
  exLead: person('ex', { markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false }),
  leadOfCompleted: person('done', { markers: [ANESTHESIA_LEAD_MARKER], missionCompleted: true }),
  adminClinician: person('admin-doc', { isAdmin: true, isCurrentMember: false }),
  adminNotClinician: person('admin', { isAdmin: true, isClinician: false, isCurrentMember: false }),
  member: person('member'),
};

const OPEN = { askedById: 'asker', heldById: null, closedAt: null };
const TAKEN = { askedById: 'asker', heldById: 'holder', closedAt: null };
const CLOSED = { askedById: 'asker', heldById: 'holder', closedAt: '2027-01-02T10:00:00.000Z' };

const moves = (who: keyof typeof PEOPLE, request: typeof OPEN | typeof TAKEN | typeof CLOSED) => allowedRequestMoves(PEOPLE[who], request);

describe('the moves a screen may offer', () => {
  test('the list knows every move the route takes', () => {
    expect([...REQUEST_MOVES].sort()).toEqual([...REQUEST_ACTIONS].sort());
  });

  test('an open request nobody holds', () => {
    expect(moves('asker', OPEN)).toEqual(['withdraw']);
    expect(moves('anesthesiaStaff', OPEN)).toEqual(['take']);
    expect(moves('lead', OPEN)).toEqual(['take', 'give_to', 'close', 'withdraw']);
    expect(moves('adminClinician', OPEN)).toEqual(['take', 'give_to', 'close', 'withdraw']);
    // An admin or a lead who is no clinician hands it on, and never takes it.
    expect(moves('adminNotClinician', OPEN)).toEqual(['give_to', 'close', 'withdraw']);
    expect(moves('leadNotClinician', OPEN)).toEqual(['give_to', 'close', 'withdraw']);
  });

  test('a request someone holds: nobody else is offered to take it', () => {
    expect(moves('holder', TAKEN)).toEqual(['give_back', 'close']);
    expect(moves('asker', TAKEN)).toEqual(['withdraw']);
    expect(moves('anesthesiaStaff', TAKEN)).toEqual([]);
    expect(moves('lead', TAKEN)).toEqual(['give_to', 'close', 'withdraw']);
    expect(moves('adminClinician', TAKEN)).toEqual(['give_to', 'close', 'withdraw']);
  });

  test('a closed request allows nothing, for anyone', () => {
    for (const who of Object.keys(PEOPLE)) expect(`${who}: ${moves(who, CLOSED).join(',')}`).toBe(`${who}: `);
  });

  test('a member with no part in it, a planner and a label-only marker are offered nothing', () => {
    for (const who of ['member', 'planner', 'surgicalLeadOnly'] as const) {
      expect(`${who}: ${moves(who, OPEN).join(',')}`).toBe(`${who}: `);
      expect(`${who}: ${moves(who, TAKEN).join(',')}`).toBe(`${who}: `);
    }
  });

  test('a marker left on someone who has gone, or on a completed mission, offers nothing', () => {
    for (const who of ['exLead', 'leadOfCompleted'] as const) {
      expect(`${who}: ${moves(who, OPEN).join(',')}`).toBe(`${who}: `);
      expect(`${who}: ${moves(who, TAKEN).join(',')}`).toBe(`${who}: `);
    }
  });

  test('every listed move is one the rule allows, and every move left out is one it refuses or a state closes', () => {
    for (const [name, who] of Object.entries(PEOPLE)) {
      for (const request of [OPEN, TAKEN]) {
        const listed = allowedRequestMoves(who, request);
        for (const move of REQUEST_MOVES as readonly RequestMove[]) {
          const rule = move === 'give_to' ? decideGiveToOwnRight(who, request).allowed : decideRequestMove(move, who, request).allowed;
          // The one thing the list adds to the rule: a held request is not offered for taking.
          const expected = move === 'take' ? rule && request.heldById === null : rule;
          expect(`${name} ${move} ${request.heldById ?? 'open'}: ${listed.includes(move)}`).toBe(`${name} ${move} ${request.heldById ?? 'open'}: ${expected}`);
        }
      }
    }
  });

  test('giving to a person asks the giver first, then the person', () => {
    expect(decideGiveToOwnRight(PEOPLE.lead, OPEN).allowed).toBe(true);
    expect(decideGiveToOwnRight(PEOPLE.member, OPEN).allowed).toBe(false);
    expect(decideRequestMove('give_to', PEOPLE.lead, OPEN, PEOPLE.member).allowed).toBe(false);
    expect(decideRequestMove('give_to', PEOPLE.lead, OPEN, PEOPLE.anesthesiaStaff).allowed).toBe(true);
  });
});
