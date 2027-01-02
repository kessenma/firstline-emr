// packages/shared/src/anesthesia/caseMission.test.ts
// Which mission a case started from a chart goes on: the one the patient is planned on; with
// none or several the person picks, and nothing is picked for them. Made-up missions only.
import { describe, expect, test } from 'bun:test';
import { createI18n } from '../i18n';
import {
  caseMissionWords,
  missionAcceptedForNewCase,
  missionChoiceForNewCase,
  missionOfNewCase,
  missionOffered,
  type CaseMissionFacts,
} from './caseMission';

const AMMAN = { id: 'm-amman', name: 'Made-up Amman', status: 'active' };
const BEIRUT = { id: 'm-beirut', name: 'Made-up Beirut', status: 'planned' };
const OLD = { id: 'm-old', name: 'Made-up last year', status: 'completed' };
const planned = (missionId: string | null, over: Partial<CaseMissionFacts['patientCases'][number]> = {}) => ({
  missionId,
  status: 'planned',
  cancelledAt: null,
  ...over,
});
const facts = (over: Partial<CaseMissionFacts> = {}): CaseMissionFacts => ({
  patientCases: [],
  missions: [AMMAN, BEIRUT, OLD],
  memberOf: [],
  ...over,
});

describe('the mission of a case started from a chart', () => {
  test('planned on exactly one mission: the case takes it, and the form says which', () => {
    const choice = missionChoiceForNewCase(facts({ patientCases: [planned(AMMAN.id)], memberOf: [BEIRUT.id] }));
    expect(choice).toEqual({ kind: 'one', mission: { id: AMMAN.id, name: AMMAN.name } });
    expect(caseMissionWords(choice)).toMatchObject({
      line: 'This case goes on Made-up Amman, the mission this patient is planned on.',
      question: null,
      hint: null,
    });
    // No answer is asked for, and an answer changes nothing.
    expect(missionOfNewCase(choice, undefined)).toEqual({ ok: true, missionId: AMMAN.id });
    expect(missionOfNewCase(choice, BEIRUT.id)).toEqual({ ok: true, missionId: AMMAN.id });
  });

  test('two planned cases on the same mission are one mission', () => {
    const choice = missionChoiceForNewCase(facts({ patientCases: [planned(AMMAN.id), planned(AMMAN.id)] }));
    expect(choice.kind).toBe('one');
  });

  test('planned on several: the person picks among them, "No mission" is not offered, nothing is picked beforehand', () => {
    const choice = missionChoiceForNewCase(facts({ patientCases: [planned(BEIRUT.id), planned(AMMAN.id)], memberOf: [AMMAN.id] }));
    expect(choice).toEqual({
      kind: 'pick',
      from: 'planned',
      // In the order the app lists its missions.
      missions: [
        { id: AMMAN.id, name: AMMAN.name },
        { id: BEIRUT.id, name: BEIRUT.name },
      ],
      noMission: false,
    });
    expect(caseMissionWords(choice)).toMatchObject({
      line: null,
      question: 'Which mission is this case on?',
      hint: 'This patient is planned on more than one mission.',
    });
    expect(missionOfNewCase(choice, undefined)).toEqual({ ok: false, error: 'Say which mission this case is on.' });
    expect(missionOfNewCase(choice, null)).toEqual({ ok: false, error: 'Say which mission this case is on.' });
    expect(missionOfNewCase(choice, BEIRUT.id)).toEqual({ ok: true, missionId: BEIRUT.id });
    expect(missionOfNewCase(choice, OLD.id).ok).toBe(false);
  });

  test('planned on none: the person picks among the missions they are on, or "No mission"', () => {
    const choice = missionChoiceForNewCase(facts({ memberOf: [BEIRUT.id, AMMAN.id, OLD.id] }));
    expect(choice).toEqual({
      kind: 'pick',
      from: 'mine',
      missions: [
        { id: AMMAN.id, name: AMMAN.name },
        { id: BEIRUT.id, name: BEIRUT.name },
      ],
      noMission: true,
    });
    expect(caseMissionWords(choice)).toMatchObject({
      question: 'Which mission is this case on?',
      hint: 'This patient is not planned on a mission. Pick one of yours, or no mission.',
      noMission: 'No mission',
    });
    expect(missionOfNewCase(choice, undefined).ok).toBe(false);
    expect(missionOfNewCase(choice, null)).toEqual({ ok: true, missionId: null });
    expect(missionOfNewCase(choice, AMMAN.id)).toEqual({ ok: true, missionId: AMMAN.id });
    // A mission the question did not offer is no answer.
    expect(missionOfNewCase(choice, 'm-somewhere-else').ok).toBe(false);
  });

  test('planned on none and on no mission that is open: nothing is asked, the case has no mission', () => {
    for (const memberOf of [[], [OLD.id], ['m-the-app-does-not-hold']]) {
      const choice = missionChoiceForNewCase(facts({ memberOf }));
      expect(choice).toEqual({ kind: 'none' });
      expect(caseMissionWords(choice)).toMatchObject({ line: null, question: null, hint: null });
      expect(missionOfNewCase(choice, undefined)).toEqual({ ok: true, missionId: null });
    }
    expect(missionChoiceForNewCase({ patientCases: [], missions: [], memberOf: [] })).toEqual({ kind: 'none' });
  });

  test('a completed mission is not one the patient is planned on', () => {
    // Only the completed one: as if planned on none.
    expect(missionChoiceForNewCase(facts({ patientCases: [planned(OLD.id)] }))).toEqual({ kind: 'none' });
    // A completed one beside an open one: the open one is the only one.
    expect(missionChoiceForNewCase(facts({ patientCases: [planned(OLD.id), planned(AMMAN.id)] }))).toMatchObject({
      kind: 'one',
      mission: { id: AMMAN.id },
    });
  });

  test('a cancelled plan does not count, nor a case that is not planned any more, nor one with no mission', () => {
    const cancelled = planned(AMMAN.id, { cancelledAt: '2001-01-01T00:00:00.000Z' });
    expect(missionChoiceForNewCase(facts({ patientCases: [cancelled] }))).toEqual({ kind: 'none' });
    expect(missionChoiceForNewCase(facts({ patientCases: [cancelled, planned(BEIRUT.id)] }))).toMatchObject({
      kind: 'one',
      mission: { id: BEIRUT.id },
    });
    for (const status of ['running', 'recovery', 'signed', null]) {
      expect(missionChoiceForNewCase(facts({ patientCases: [planned(AMMAN.id, { status })] }))).toEqual({ kind: 'none' });
    }
    expect(missionChoiceForNewCase(facts({ patientCases: [planned(null)] }))).toEqual({ kind: 'none' });
  });

  test('a mission the app does not hold is never offered', () => {
    expect(missionChoiceForNewCase(facts({ patientCases: [planned('m-unknown')] }))).toEqual({ kind: 'none' });
  });

  test('what a choice offers', () => {
    const one = missionChoiceForNewCase(facts({ patientCases: [planned(AMMAN.id)] }));
    expect(missionOffered(one, AMMAN.id)).toBe(true);
    expect(missionOffered(one, BEIRUT.id)).toBe(false);
    const mine = missionChoiceForNewCase(facts({ memberOf: [BEIRUT.id] }));
    expect(missionOffered(mine, BEIRUT.id)).toBe(true);
    expect(missionOffered(mine, AMMAN.id)).toBe(false);
    expect(missionOffered({ kind: 'none' }, AMMAN.id)).toBe(false);
  });

  test('the server stores a named mission only when the patient has a case on it or the caller is on it', () => {
    const links = { patientCaseMissions: [AMMAN.id, null], memberOf: [BEIRUT.id] };
    expect(missionAcceptedForNewCase(links, AMMAN.id)).toBe(true);
    expect(missionAcceptedForNewCase(links, BEIRUT.id)).toBe(true);
    expect(missionAcceptedForNewCase(links, OLD.id)).toBe(false);
    expect(missionAcceptedForNewCase(links, '')).toBe(false);
    expect(missionAcceptedForNewCase({ patientCaseMissions: [], memberOf: [] }, AMMAN.id)).toBe(false);
  });

  test('the server never leaves out a mission the form offered from the same rows', () => {
    const states = [
      planned(AMMAN.id),
      planned(BEIRUT.id),
      planned(OLD.id),
      planned(AMMAN.id, { cancelledAt: '2001-01-01T00:00:00.000Z' }),
      planned(BEIRUT.id, { status: 'running' }),
      planned(null),
    ];
    const members = [[], [AMMAN.id], [BEIRUT.id, OLD.id], [AMMAN.id, BEIRUT.id]];
    let offered = 0;
    // Every set of the patient's cases, with every membership.
    for (let mask = 0; mask < 1 << states.length; mask++) {
      const patientCases = states.filter((_, i) => mask & (1 << i));
      for (const memberOf of members) {
        const choice = missionChoiceForNewCase(facts({ patientCases, memberOf }));
        const links = { patientCaseMissions: patientCases.map((c) => c.missionId), memberOf };
        for (const m of [AMMAN, BEIRUT, OLD]) {
          if (!missionOffered(choice, m.id)) continue;
          offered++;
          expect({ mask, memberOf, mission: m.id, accepted: missionAcceptedForNewCase(links, m.id) }).toEqual({ mask, memberOf, mission: m.id, accepted: true });
        }
      }
    }
    expect(offered).toBeGreaterThan(100);
  });

  test("another reader gets the sentences in their language; a mission's name stays as it is", () => {
    const reader = createI18n('de', {
      'This case goes on {mission}, the mission this patient is planned on.': 'ZZ eins {mission}',
      'Which mission is this case on?': 'ZZ frage',
      'No mission': 'ZZ keine',
      'Say which mission this case is on.': 'ZZ fehlt',
      'Made-up Amman': 'ZZ never looked up',
    });
    const one = missionChoiceForNewCase(facts({ patientCases: [planned(AMMAN.id)] }));
    expect(caseMissionWords(one, reader).line).toBe('ZZ eins Made-up Amman');
    const pick = missionChoiceForNewCase(facts({ memberOf: [AMMAN.id] }));
    expect(caseMissionWords(pick, reader)).toMatchObject({ question: 'ZZ frage', noMission: 'ZZ keine' });
    expect(missionOfNewCase(pick, undefined, reader)).toEqual({ ok: false, error: 'ZZ fehlt' });
    // The choice itself holds the name as stored.
    expect(pick).toMatchObject({ missions: [{ name: 'Made-up Amman' }] });
  });
});
