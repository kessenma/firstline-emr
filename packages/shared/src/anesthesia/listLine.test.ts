// packages/shared/src/anesthesia/listLine.test.ts
// The theatre list's line for a running case: each part is a fact as listFacts read it, in a
// fixed order, and nothing about the line depends on a value. Made-up people and numbers.
import { describe, expect, test } from 'bun:test';
import { keyFacts, type ListFacts } from './facts';
import { LEAD_ROLES, MISSION_ROLE_LABELS, leadLabelOf } from '../my-cases/missionRoleLabels';
import { AIRWAY_ITEMS, AIRWAY_EXPECTED_DIFFICULT_KEY } from './webAssessment';
import {
  LIST_FACTS_STATUSES,
  LIST_LINE_NOBODY_CHARTING,
  LIST_LINE_NOTHING_MISSING,
  carriesListFacts,
  listAirwayFact,
  listFactsLine,
  listFactsLineText,
  type CaseListFacts,
} from './listLine';

const iso = (clock: string) => `2026-03-03T${clock}:00.000Z`;
const at = (clock: string) => Date.parse(iso(clock));
/** A clock that does not depend on the computer's time zone. */
const utcClock = (moment: string) => moment.slice(11, 16);

const facts = (over: Partial<ListFacts> = {}): ListFacts => ({
  startedAt: iso('14:00'),
  sinceStartMs: 42 * 60_000,
  sinceStart: '42 min',
  chartingBy: 'Dr Made-up Charter',
  missingCount: 2,
  asa: null,
  lastRound: { at: iso('14:36'), time: '14:36', text: '121/77 · pulse 81 · SpO2 97', ageMs: 6 * 60_000, age: '6 min ago' },
  ...over,
});
const entry = (over: Partial<ListFacts> = {}, more: Partial<CaseListFacts> = {}) => ({
  caseStartedAt: iso('13:50'),
  lastRoundShown: true,
  facts: facts(over),
  ...more,
});
const line = (e = entry(), clock = '14:42') => listFactsLine({ entry: e, readAtMs: at(clock), clock: utcClock });
const texts = (e = entry(), clock = '14:42') => line(e, clock).map((part) => part.text);

describe('the line of a running case on the theatre list', () => {
  test('the parts, in their order, in the words of the facts', () => {
    expect(line()).toEqual([
      { key: 'clock', text: '42 min since anesthesia start' },
      { key: 'charting', text: 'Dr Made-up Charter charting' },
      { key: 'missing', text: '2 missing' },
      { key: 'round', text: '14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago' },
    ]);
    expect(listFactsLineText({ entry: entry(), readAtMs: at('14:42'), clock: utcClock })).toBe(
      '42 min since anesthesia start · Dr Made-up Charter charting · 2 missing · 14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago',
    );
  });

  test('the ASA class is written only when the facts name one', () => {
    expect(texts(entry({ asa: 'IV E' }))).toContain('ASA IV E');
    expect(line(entry({ asa: 'IV' })).map((part) => part.key)).toEqual(['clock', 'charting', 'missing', 'asa', 'round']);
    expect(line().some((part) => part.key === 'asa')).toBe(false);
  });

  test('a lead\'s label follows the charting person\'s name, in the labels file\'s words, and only when the answer carries one', () => {
    for (const role of LEAD_ROLES) {
      const label = leadLabelOf([{ userId: 'charter', role }], 'charter')!;
      expect(label).toBe(MISSION_ROLE_LABELS[role].label);
      expect(texts(entry({}, { chartingLead: label }))[1]).toBe(`Dr Made-up Charter (${label}) charting`);
    }
    // No label in the answer (nobody marked, or an older server): the name alone, as before.
    for (const none of [null, undefined, '']) expect(texts(entry({}, { chartingLead: none }))).toEqual(texts());
    // A label without anyone charting says nothing of a lead.
    expect(texts(entry({ chartingBy: null }, { chartingLead: 'Made-up label' }))[1]).toBe(LIST_LINE_NOBODY_CHARTING);
    // The label changes its own part and nothing else.
    expect(line(entry({}, { chartingLead: 'Made-up label' })).map((part) => part.key)).toEqual(line().map((part) => part.key));
  });

  test('the airway tick is on the line only when it was answered yes, in the key facts line\'s words', () => {
    const assessment = (airway: Record<string, unknown>) => ({ id: 'a1', happenedAt: iso('13:00'), enteredAt: iso('13:00'), status: 'active', asaClass: 2, asaEmergency: false, airway, history: {} }) as unknown as Parameters<typeof listAirwayFact>[0];
    const label = AIRWAY_ITEMS.find((item) => item.key === AIRWAY_EXPECTED_DIFFICULT_KEY)!.label;
    const yes = assessment({ [AIRWAY_EXPECTED_DIFFICULT_KEY]: 'yes' });
    expect(listAirwayFact(yes)).toBe(label);
    expect(label).toBe('Airway expected to be difficult');
    // The same words the chart's key facts line carries for the same assessment.
    expect(keyFacts([yes!]).line.split(' · ')).toContain(listAirwayFact(yes)!);
    // A no, no answer, an answer that is not one of the two, and no assessment: nothing.
    for (const other of [assessment({ [AIRWAY_EXPECTED_DIFFICULT_KEY]: 'no' }), assessment({}), assessment({ [AIRWAY_EXPECTED_DIFFICULT_KEY]: true }), null, undefined]) {
      expect(listAirwayFact(other)).toBeNull();
    }
    // Never worked out from another finding: the worst of each, without the tick, says nothing.
    expect(listAirwayFact(assessment({ mallampati: '4', mouth_opening: 'limited', neck_movement: 'limited', teeth: 'loose' }))).toBeNull();

    const withTick = line(entry({ asa: 'IV' }, { airway: label }));
    expect(withTick.map((part) => part.key)).toEqual(['clock', 'charting', 'missing', 'asa', 'airway', 'round']);
    expect(withTick[4].text).toBe(label);
    for (const none of [null, undefined, '']) expect(texts(entry({}, { airway: none }))).toEqual(texts());
  });

  test('while the start step is not charted the clock is the case\'s own, in other words', () => {
    const notCharted = { startedAt: null, sinceStartMs: null, sinceStart: null };
    expect(texts(entry(notCharted))[0]).toBe('started 52 min ago');
    expect(texts(entry(notCharted), '15:55')[0]).toBe('started 2 h 05 min ago');
    // The two clocks are never shown as one: the charted step wins, and its words differ.
    expect(texts()[0]).toBe('42 min since anesthesia start');
    expect(texts()[0]).not.toContain('started');
    // No start at all: no clock, and the rest of the line stands.
    const none = line(entry(notCharted, { caseStartedAt: null }));
    expect(none.map((part) => part.key)).toEqual(['charting', 'missing', 'round']);
  });

  test('nobody charting, nothing missing and no round yet are said in words', () => {
    expect(texts(entry({ chartingBy: null, missingCount: 0, lastRound: null }))).toEqual([
      '42 min since anesthesia start',
      LIST_LINE_NOBODY_CHARTING,
      LIST_LINE_NOTHING_MISSING,
      'No round yet',
    ]);
  });

  test('the last round never goes without its age, and is left out whole when the mission says so', () => {
    const round = line().find((part) => part.key === 'round')!;
    expect(round.text.endsWith('6 min ago')).toBe(true);
    expect(round.text.startsWith('14:36 · ')).toBe(true);
    const hidden = line(entry({ lastRound: null }, { lastRoundShown: false }));
    expect(hidden.map((part) => part.key)).toEqual(['clock', 'charting', 'missing']);
    expect(hidden.map((part) => part.text).join(' ')).not.toContain('round');
  });

  test('a value changes its own text and nothing else: same parts, same order, no added word', () => {
    const plain = line();
    const far = line(
      entry({
        missingCount: 40,
        lastRound: { at: iso('09:00'), time: '09:00', text: '40/20 · pulse 250 · SpO2 60', ageMs: 342 * 60_000, age: '5 h 42 min ago' },
      }),
    );
    expect(far.map((part) => part.key)).toEqual(plain.map((part) => part.key));
    expect(far.find((part) => part.key === 'round')!.text).toBe('09:00 · 40/20 · pulse 250 · SpO2 60 · 5 h 42 min ago');
    expect(far.find((part) => part.key === 'missing')!.text).toBe('40 missing');
    // A part is a key and a text: there is no field for a colour, a level or a mark.
    for (const part of [...plain, ...far]) expect(Object.keys(part).sort()).toEqual(['key', 'text']);
  });

  test('the cases that carry the line: started, not signed, not cancelled', () => {
    expect([...LIST_FACTS_STATUSES]).toEqual(['running', 'recovery']);
    expect(carriesListFacts({ status: 'running' })).toBe(true);
    expect(carriesListFacts({ status: 'recovery', cancelledAt: null })).toBe(true);
    for (const status of ['planned', 'signed', '', null, undefined]) expect(carriesListFacts({ status })).toBe(false);
    expect(carriesListFacts({ status: 'running', cancelledAt: iso('14:00') })).toBe(false);
  });
});
