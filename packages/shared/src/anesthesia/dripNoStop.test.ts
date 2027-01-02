// packages/shared/src/anesthesia/dripNoStop.test.ts
// A drip with no stop on a case that is over (its end charted, or the record signed). The
// record must read true: it does not say the drip runs and it counts no time; it says that no
// stop was charted and when the drip was started. The Missing list names it, on a short case
// and on an operation, on the phone and on the web. Nothing is stopped, totalled or filled in.
// Made-up drugs; every number is a test value.
import { describe, expect, test } from 'bun:test';
import { createI18n } from '../i18n';
import { TEMPLATES } from './catalog';
import { dripNoStopLine, infusionsOf, type CaseInfusionStep } from './infusions';
import { caseIsOver, dripsWithNoStop, missingList } from './missing';
import { anesCase, event, infusionStep, record } from './testing';

const start = (id: string, drug: string, clock: string) => infusionStep('start', drug, clock, { id, rate: 7, rateUnit: 'ml/h' });
const stop = (id: string, clock: string, over: Partial<CaseInfusionStep> = {}) => infusionStep('stop', 'Test drug A', clock, { infusionId: id, ...over });

const running = record({ events: [event('anesthesia_start', '14:00')] });
const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '15:00')] });
const drips = [start('a', 'Test drug A', '14:10'), start('b', 'Test drug B', '14:20'), stop('b', '14:50')];
const template = TEMPLATES[0];

const full = (rec = ended, over: Partial<Parameters<typeof missingList>[0]> = {}) =>
  missingList({ anesCase: anesCase(), template, record: rec, drugs: [], weightKg: 60, nowMs: Date.now(), ...over });
const short = (rec = ended, over: Partial<Parameters<typeof missingList>[0]> = {}) =>
  missingList({ kind: 'short', shortKind: 'line_placement', anesCase: anesCase(), template, record: rec, drugs: [], weightKg: null, nowMs: Date.now(), ...over });

describe('a drip with no stop, once the case is over', () => {
  test('the line says no stop was charted and when the drip was started, never "running" and no length of time', () => {
    const [a] = infusionsOf(drips);
    expect(dripNoStopLine(a)).toBe('Test drug A drip: no stop charted, started 14:10');
    expect(dripNoStopLine(a)).not.toMatch(/running|min\b/);
    // A start that has not reached the record: nothing is guessed.
    expect(dripNoStopLine({ drug: ' Test drug A ', start: null })).toBe('Test drug A drip: no stop charted, started not charted');
  });

  test('the drug and the time go in as values: a reader in another language gets the same ones', () => {
    const de = createI18n('de', { '{drug} drip: no stop charted, started {time}': 'ZZ {drug} / {time}' });
    expect(dripNoStopLine(infusionsOf(drips)[0], de)).toBe('ZZ Test drug A / 14:10');
  });

  test('over: the end is charted, or the record is signed', () => {
    expect(caseIsOver({ record: running })).toBe(false);
    expect(caseIsOver({ record: ended })).toBe(true);
    expect(caseIsOver({ record: running, signed: true })).toBe(true);
  });

  test('while the case runs a drip with no stop is no gap', () => {
    expect(dripsWithNoStop({ record: running, infusionSteps: drips })).toEqual([]);
    expect(full(running, { infusionSteps: drips }).some((m) => m.key.startsWith('drip_no_stop'))).toBe(false);
    expect(short(running, { infusionSteps: drips }).some((m) => m.key.startsWith('drip_no_stop'))).toBe(false);
  });

  test('over: each drip with no stop is named, a stopped one is not, and a struck stop does not count', () => {
    expect(dripsWithNoStop({ record: ended, infusionSteps: drips })).toEqual([
      { key: 'drip_no_stop:a', text: 'Test drug A drip: no stop charted, started 14:10' },
    ]);
    const struck = [...drips, stop('a', '14:40', { status: 'entered_in_error' })];
    expect(dripsWithNoStop({ record: ended, infusionSteps: struck }).map((m) => m.key)).toEqual(['drip_no_stop:a']);
    expect(dripsWithNoStop({ record: ended, infusionSteps: [...drips, stop('a', '14:55')] })).toEqual([]);
    // Signed with no end charted: the case is over all the same.
    expect(dripsWithNoStop({ record: running, infusionSteps: drips, signed: true }).map((m) => m.key)).toEqual(['drip_no_stop:a']);
  });

  test('the Missing list of an operation and of a short case both name it', () => {
    const line = 'Test drug A drip: no stop charted, started 14:10';
    expect(full(ended, { infusionSteps: drips }).map((m) => m.text)).toContain(line);
    expect(short(ended, { infusionSteps: drips }).map((m) => m.text)).toContain(line);
    // The look's case: a short case with a note, finished, a drip never stopped. It said "Nothing is missing".
    const noted = record({ events: [...ended.events, event('note', '14:30', { detail: 'Made-up note' })] });
    expect(short(noted, { infusionSteps: [start('a', 'Test drug A', '14:10')], hasDrip: true }).map((m) => m.text)).toEqual([line]);
    // With no drip entries handed in, the lists are what they were.
    expect(short(noted, { hasDrip: true })).toEqual([]);
  });

  test('nothing is written: no stop entry is made and no total is filled in', () => {
    const steps = [start('a', 'Test drug A', '14:10')];
    const before = JSON.stringify(steps);
    dripsWithNoStop({ record: ended, infusionSteps: steps });
    full(ended, { infusionSteps: steps });
    expect(JSON.stringify(steps)).toBe(before);
    expect(infusionsOf(steps)[0].stops).toEqual([]);
  });
});
