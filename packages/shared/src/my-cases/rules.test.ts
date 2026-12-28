// The planning rule as a table: every style × actor × action (contract: Who may do what).
//
// Codes: L live, A live as an ask, d belongs in the draft (allowed there), D refused on a live
// route with use_draft, x not allowed, s refused because anesthesia is given by local staff,
// - not a case that happens (no planner can exist on a mission without one).
import { describe, expect, test } from 'bun:test';
import {
  careTeamRoleFor,
  callRecipients,
  decide,
  gapsOf,
  planningMode,
  RULE_ACTIONS,
  startStaffRole,
  type CaseActor,
  type Decision,
  type RuleAction,
  type RuleContext,
} from './rules';
import { DEFAULT_CASE_SETTINGS, type CaseSettings } from './api';

const actor = (over: Partial<CaseActor>): CaseActor => ({
  userId: 'u',
  isAdmin: false,
  isClinician: false,
  isPlanner: false,
  isAnesthesiaLead: false,
  onCase: false,
  onCaseRoles: [],
  ...over,
});

const ACTORS: Record<string, CaseActor> = {
  admin: actor({ isAdmin: true }), // a triage account with admin rights
  planner: actor({ isPlanner: true }), // a triage account marked planner
  lead: actor({ isClinician: true, isAnesthesiaLead: true }),
  clinOn: actor({ isClinician: true, onCase: true, onCaseRoles: ['surgeon'] }),
  clin: actor({ isClinician: true }),
  triage: actor({}),
};
const ORDER = ['admin', 'planner', 'lead', 'clinOn', 'clin', 'triage'] as const;

const settings = (style: CaseSettings['style'], over: Partial<CaseSettings> = {}) => ({
  ...DEFAULT_CASE_SETTINGS,
  style,
  ...over,
});
const CONTEXTS: Record<string, RuleContext> = {
  P0: { settings: settings('pick_own'), hasPlanner: false },
  P1: { settings: settings('pick_own'), hasPlanner: true },
  OK: { settings: settings('picks_need_ok'), hasPlanner: true },
  PA: { settings: settings('planner_assigns'), hasPlanner: true },
};

function code(d: Decision): string {
  if (!d.allowed) return d.code === 'use_draft' ? 'D' : d.code === 'local_staff' ? 's' : 'x';
  if (d.via === 'draft') return 'd';
  return d.state === 'asked' ? 'A' : 'L';
}

// action → context → codes for admin, planner, lead, clinOn, clin, triage
const TABLE: Record<RuleAction, Record<string, string>> = {
  plan_case: { P0: 'L - L L L x', P1: 'D D L L L x', OK: 'D D A A A x', PA: 'D D x x x x' },
  put_me_on: { P0: 'x - L L L x', P1: 'x x L L L x', OK: 'x x A A A x', PA: 'x x x x x x' },
  assign_other: { P0: 'L - x L x x', P1: 'D D x x x x', OK: 'D D x x x x', PA: 'D D x x x x' },
  remove_other: { P0: 'L - x L x x', P1: 'D D x x x x', OK: 'D D x x x x', PA: 'D D x x x x' },
  arrange: { P0: 'L - x L x x', P1: 'D D x x x x', OK: 'D D x x x x', PA: 'D D x x x x' },
  cancel: { P0: 'L - x L x x', P1: 'D D x x x x', OK: 'D D x x x x', PA: 'D D x x x x' },
  remove_self: { P0: 'L - L L L L', P1: 'L L L L L L', OK: 'L L L L L L', PA: 'L L L L L L' },
  accept: { P0: 'x - x x x x', P1: 'd d x x x x', OK: 'd d x x x x', PA: 'd d x x x x' },
  edit_draft: { P0: 'x - x x x x', P1: 'd d d x x x', OK: 'd d d x x x', PA: 'd d d x x x' },
  publish: { P0: 'x - x x x x', P1: 'L L L x x x', OK: 'L L L x x x', PA: 'L L L x x x' },
  call: { P0: 'L - x L x x', P1: 'L L x L x x', OK: 'L L x x x x', PA: 'L L x x x x' },
  answer_call: { P0: 'x - L L L x', P1: 'x x L L L x', OK: 'x x A A A x', PA: 'x x A A A x' },
  close_call: { P0: 'L - x L x x', P1: 'L L x L x x', OK: 'L L x L x x', PA: 'L L x L x x' },
  confirm: { P0: 'L - x L x x', P1: 'L L x L x x', OK: 'L L x L x x', PA: 'L L x L x x' },
  start: { P0: 'L - x L x x', P1: 'L L x L x x', OK: 'L L x L x x', PA: 'L L x L x x' },
  edit_settings: { P0: 'L - x x x x', P1: 'L x x x x x', OK: 'L x x x x x', PA: 'L x x x x x' },
  edit_roles: { P0: 'L - x x x x', P1: 'L x x x x x', OK: 'L x x x x x', PA: 'L x x x x x' },
  edit_local_staff: { P0: 'L - x x x x', P1: 'L L x x x x', OK: 'L L x x x x', PA: 'L L x x x x' },
  import: { P0: 'L - x x x x', P1: 'd d x x x x', OK: 'd d x x x x', PA: 'd d x x x x' },
  chat_post: { P0: 'L - x x x x', P1: 'L L x x x x', OK: 'L L x x x x', PA: 'L L x x x x' },
  // Round 2.
  set_room_team: { P0: 'L - L L L x', P1: 'D D x x x x', OK: 'D D x x x x', PA: 'D D x x x x' },
  start_new: { P0: 'L - L L L x', P1: 'L x L L L x', OK: 'L x L L L x', PA: 'L x L L L x' },
};

describe('decide: every style × actor × action', () => {
  test('the table names every action', () => {
    expect(Object.keys(TABLE).sort()).toEqual([...RULE_ACTIONS].sort());
  });

  for (const action of RULE_ACTIONS) {
    for (const [ctxName, ctx] of Object.entries(CONTEXTS)) {
      test(`${action} on ${ctxName}`, () => {
        const want = TABLE[action][ctxName]!.split(' ');
        const got = ORDER.map((name, i) =>
          want[i] === '-' ? '-' : code(decide(action, ACTORS[name]!, { ...ctx, role: 'surgeon', gap: 'surgeon', eligible: true, ...(action === 'edit_draft' ? { role: undefined } : {}) })),
        );
        expect(`${action}/${ctxName}: ${got.join(' ')}`).toBe(`${action}/${ctxName}: ${want.join(' ')}`);
      });
    }
  }
});

describe('decide: the cases the table leaves out', () => {
  const P0 = CONTEXTS.P0!;
  const P1 = CONTEXTS.P1!;

  test('a refusal always says why', () => {
    for (const action of RULE_ACTIONS) {
      for (const ctx of Object.values(CONTEXTS)) {
        for (const a of Object.values(ACTORS)) {
          const d = decide(action, a, { ...ctx, role: 'surgeon', gap: 'surgeon', eligible: true });
          if (!d.allowed) expect(d.reason.length).toBeGreaterThan(10);
        }
      }
    }
  });

  test('Who arranges the day = anyone: any approved account arranges and plans, live', () => {
    const anyone: RuleContext = { settings: settings('pick_own', { dayArrangedBy: 'anyone' }), hasPlanner: false };
    for (const name of ['triage', 'clin', 'lead'] as const) {
      expect(code(decide('arrange', ACTORS[name]!, anyone))).toBe('L');
      expect(code(decide('cancel', ACTORS[name]!, anyone))).toBe('L');
    }
    expect(code(decide('plan_case', ACTORS.triage!, anyone))).toBe('L');
    // With a planner marked the setting no longer applies.
    expect(code(decide('arrange', ACTORS.clin!, { ...anyone, hasPlanner: true }))).toBe('x');
  });

  test('the anesthesia lead plans anesthesia roles only, and calls only for anesthesia', () => {
    const lead = ACTORS.lead!;
    expect(code(decide('assign_other', lead, { ...P0, role: 'anesthesia_provider' }))).toBe('L');
    expect(code(decide('assign_other', lead, { ...P1, role: 'supervisor' }))).toBe('D');
    expect(code(decide('assign_other', lead, { ...P1, role: 'assistant' }))).toBe('x');
    expect(code(decide('accept', lead, { ...P1, role: 'anesthesia_provider' }))).toBe('d');
    expect(code(decide('edit_draft', lead, { ...P1, role: 'nurse' }))).toBe('x');
    expect(code(decide('edit_draft', lead, { ...P1, role: 'anesthesia_provider' }))).toBe('d');
    expect(code(decide('call', lead, { ...CONTEXTS.PA!, gap: 'anesthesia' }))).toBe('L');
    expect(code(decide('call', lead, { ...CONTEXTS.PA!, gap: 'assistant' }))).toBe('x');
  });

  test('anesthesia given by local staff: no anesthesia call is sent or answered', () => {
    const local: RuleContext = { settings: settings('pick_own', { anesthesiaSource: 'local_staff' }), hasPlanner: false, gap: 'anesthesia', eligible: true };
    expect(code(decide('call', ACTORS.admin!, local))).toBe('s');
    expect(code(decide('answer_call', ACTORS.clin!, local))).toBe('s');
    expect(code(decide('call', ACTORS.admin!, { ...local, gap: 'surgeon' }))).toBe('L');
  });

  test('a clinician who cannot fill the gap may not answer', () => {
    expect(code(decide('answer_call', ACTORS.clin!, { ...P0, gap: 'surgeon', eligible: false }))).toBe('x');
  });

  test('the sender of a call may close it', () => {
    expect(code(decide('close_call', { ...ACTORS.clin!, sentCall: true }, P1))).toBe('L');
  });

  test('only a surgeon on the case confirms; any role on the case starts', () => {
    const nurseOn = actor({ isClinician: true, onCase: true, onCaseRoles: ['nurse'] });
    expect(code(decide('confirm', nurseOn, P1))).toBe('x');
    expect(code(decide('start', nurseOn, P1))).toBe('L');
  });

  test('an admin who is also a clinician picks for themselves like a clinician', () => {
    const both = actor({ isAdmin: true, isClinician: true });
    expect(code(decide('put_me_on', both, CONTEXTS.OK!))).toBe('A');
    expect(code(decide('plan_case', both, P0))).toBe('L');
  });
});

describe('planningMode', () => {
  test('draft unless Pick your own with no planner', () => {
    expect(planningMode({ style: 'pick_own' }, false)).toBe('live');
    expect(planningMode({ style: 'pick_own' }, true)).toBe('draft');
    expect(planningMode({ style: 'picks_need_ok' }, false)).toBe('draft');
    expect(planningMode({ style: 'planner_assigns' }, false)).toBe('draft');
  });
});

describe('helpers', () => {
  test('gapsOf: surgeon and anesthesia by default, assistant when wanted', () => {
    expect(gapsOf([])).toEqual(['surgeon', 'anesthesia']);
    expect(gapsOf(['surgeon', 'supervisor'])).toEqual([]);
    expect(gapsOf(['surgeon'], { wantsAssistant: true })).toEqual(['assistant', 'anesthesia']);
  });

  test('callRecipients: approved clinicians with the specialty, not on the case', () => {
    const c = (userId: string, specialties: string[], over: { isClinician?: boolean; approved?: boolean } = {}) => ({
      userId,
      specialties,
      isClinician: over.isClinician ?? true,
      approved: over.approved ?? true,
    });
    const people = [
      c('a', ['Spine']),
      c('b', [' spine ']),
      c('c', ['Hand']),
      c('d', ['Spine'], { approved: false }),
      c('e', ['Spine'], { isClinician: false }),
      c('f', ['Anesthesia']),
    ];
    expect(callRecipients(people, 'surgeon', ['Spine'], ['a'], 'Anesthesia')).toEqual(['b']);
    expect(callRecipients(people, 'anesthesia', ['Spine'], [], 'Anesthesia')).toEqual(['f']);
    expect(callRecipients(people, 'assistant', ['Foot'], [], 'Anesthesia')).toEqual([]);
  });

  test('careTeamRoleFor: a surgeon leads only when the patient has no lead (D8)', () => {
    expect(careTeamRoleFor('surgeon', false)).toEqual({ role: 'surgeon', isLead: true });
    expect(careTeamRoleFor('surgeon', true)).toEqual({ role: 'assistant', isLead: false });
    expect(careTeamRoleFor('anesthesia_provider', false)).toEqual({ role: 'assistant', isLead: false });
  });

  test('startStaffRole: an assistant is on the record as a surgeon', () => {
    expect(startStaffRole('assistant')).toBe('surgeon');
    expect(startStaffRole('supervisor')).toBe('supervisor');
  });
});
