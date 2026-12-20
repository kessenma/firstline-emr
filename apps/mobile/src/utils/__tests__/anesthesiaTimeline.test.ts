import {
  backTimed,
  daysAgoLabel,
  entryTimeLabel,
  formatClock,
  formatDay,
  formatElapsed,
  formatMinutes,
  isLateEntry,
  isoAt,
  MINUTE_MS,
  toMs,
} from '../anesthesia/clock';
import { active, activeRecord, byHappened, entryCount, isStruck, latest, strikePatch } from '../anesthesia/entries';
import {
  isPause,
  isStepDone,
  nextStep,
  openSteps,
  skippedAndNotDone,
  stepLabel,
  stepTimes,
  tourniquetIsUp,
  withSkipped,
} from '../anesthesia/steps';
import { caseTimers, lastRoundMs, ROUND_INTERVAL_MS, spinalAtMs, tourniquetUpSinceMs } from '../anesthesia/timers';
import { templateByKey } from '../anesthesia/catalog';
import { at, checklist, dose, event, iso, reading, record } from '../../testing/anesthesiaFixtures';

describe('anesthesia clock', () => {
  test('reads the ISO strings the app writes, and the space form SQLite and Postgres give', () => {
    expect(toMs('2026-03-03T14:05:00.000Z')).toBe(Date.UTC(2026, 2, 3, 14, 5));
    expect(toMs('2026-03-03 14:05:00.000Z')).toBe(Date.UTC(2026, 2, 3, 14, 5));
    expect(toMs('2026-03-03 14:05:00+00')).toBe(Date.UTC(2026, 2, 3, 14, 5));
    expect(toMs(null)).toBeNull();
    expect(toMs('')).toBeNull();
    expect(toMs('not a time')).toBeNull();
  });

  test('clock and day read in the phone’s own time zone', () => {
    expect(formatClock(iso('14:05'))).toBe('14:05');
    expect(formatClock(iso('09:03'))).toBe('09:03');
    expect(formatClock(null)).toBe('--:--');
    expect(formatDay(iso('14:05'))).toBe('3 Mar 2026');
    expect(formatDay(undefined)).toBe('');
    expect(isoAt(at('14:05'))).toBe(iso('14:05'));
  });

  test('elapsed timers: minutes and seconds, then hours', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(42 * 1000)).toBe('0:42');
    expect(formatElapsed(42 * MINUTE_MS)).toBe('42:00');
    expect(formatElapsed(65 * MINUTE_MS + 9000)).toBe('1:05:09');
    expect(formatElapsed(-5000)).toBe('0:00');
  });

  test('lengths of time in words', () => {
    expect(formatMinutes(17 * MINUTE_MS)).toBe('17 min');
    expect(formatMinutes(65 * MINUTE_MS)).toBe('1 h 05 min');
    expect(formatMinutes(-1)).toBe('0 min');
  });

  test('Earlier… never lands in the future or before the floor', () => {
    const now = at('14:30');
    expect(backTimed(now, 5)).toBe(at('14:25'));
    expect(backTimed(now, 0)).toBe(now);
    expect(backTimed(now, -3)).toBe(now);
    expect(backTimed(now, 60, at('14:00'))).toBe(at('14:00'));
    expect(backTimed(now, 5, null)).toBe(at('14:25'));
  });

  test('an entry typed later than it happened shows both times', () => {
    expect(isLateEntry(iso('14:05'), iso('14:05:30'))).toBe(false);
    expect(isLateEntry(iso('14:05'), iso('14:07'))).toBe(true);
    expect(isLateEntry('junk', iso('14:07'))).toBe(false);
    expect(entryTimeLabel(iso('14:05'), iso('14:05'))).toBe('14:05');
    expect(entryTimeLabel(iso('14:05'), iso('14:31'))).toBe('14:05, typed 14:31');
  });

  test('days ago by calendar day', () => {
    const now = at('14:00');
    expect(daysAgoLabel(at('08:00'), now)).toBe('today');
    expect(daysAgoLabel(now - 20 * 60 * MINUTE_MS, now)).toBe('yesterday');
    expect(daysAgoLabel(now - 2 * 24 * 60 * MINUTE_MS, now)).toBe('2 days ago');
    expect(daysAgoLabel(now + 24 * 60 * MINUTE_MS, now)).toBe('today');
  });
});

describe('anesthesia entries and corrections', () => {
  const kept = event('incision', '14:10');
  const struck = event('incision', '14:05', { status: 'entered_in_error', struckAt: iso('14:06'), struckByName: 'Dr Test' });

  test('a struck entry stays in the list but does not count', () => {
    expect(isStruck(struck)).toBe(true);
    expect(isStruck(kept)).toBe(false);
    expect(active([struck, kept])).toEqual([kept]);
    const r = record({ events: [struck, kept], doses: [dose('Ketamine', 7, 'mg', '14:00', { status: 'entered_in_error' })] });
    expect(activeRecord(r).events).toEqual([kept]);
    expect(activeRecord(r).doses).toEqual([]);
    expect(entryCount(r)).toBe(3);
  });

  test('oldest first by when it happened, then by when it was typed', () => {
    const a = event('note', '14:10', { enteredAt: iso('14:20') });
    const b = event('note', '14:10', { enteredAt: iso('14:11') });
    const c = event('note', '14:00');
    expect(byHappened([a, b, c])).toEqual([c, b, a]);
    expect(latest([a, b, c])).toBe(a);
    expect(latest([struck])).toBeNull();
    expect(latest([])).toBeNull();
  });

  test('a correction marks who and when, once, and never on a signed record', () => {
    expect(strikePatch(kept, 'Dr Test', iso('14:40'), false)).toEqual({
      ok: true,
      patch: { status: 'entered_in_error', struckAt: iso('14:40'), struckByName: 'Dr Test' },
    });
    expect(strikePatch(struck, 'Dr Test', iso('14:40'), false)).toMatchObject({ ok: false });
    expect(strikePatch(kept, 'Dr Test', iso('14:40'), true)).toMatchObject({ ok: false });
  });
});

describe('anesthesia steps', () => {
  const spinal = templateByKey('spinal')!;

  test('NEXT walks the template in order', () => {
    expect(nextStep(spinal, record(), [])).toBe('anesthesia_start');
    const started = record({ events: [event('anesthesia_start', '14:00')] });
    expect(nextStep(spinal, started, [])).toBe('checklist_1');
    expect(isStepDone(started, 'anesthesia_start')).toBe(true);
    expect(isStepDone(started, 'incision')).toBe(false);
  });

  test('a checklist pause is done once its ticks are saved', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], checklists: [checklist('checklist_1', '14:02')] });
    expect(stepTimes(r).checklist_1).toBe(iso('14:02'));
    expect(nextStep(spinal, r, [])).toBe('spinal');
    expect(isPause('checklist_2')).toBe(true);
    expect(isPause('incision')).toBe(false);
  });

  test('skipping moves NEXT on without charting anything', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')] });
    const skipped = withSkipped([], 'checklist_1');
    expect(skipped).toEqual(['checklist_1']);
    expect(withSkipped(skipped, 'checklist_1')).toEqual(['checklist_1']);
    expect(nextStep(spinal, r, skipped)).toBe('spinal');
    expect(skippedAndNotDone(spinal, r, skipped)).toEqual(['checklist_1']);
    expect(r.events).toHaveLength(1);
  });

  test('a later step done out of order moves NEXT past the ones before it', () => {
    const r = record({ events: [event('anesthesia_start', '14:00'), event('incision', '14:10')] });
    expect(nextStep(spinal, r, [])).toBe('tourniquet_up');
    expect(openSteps(spinal, r)).toContain('checklist_1');
    expect(openSteps(spinal, r)).not.toContain('incision');
  });

  test('a skipped step done later is no longer listed as skipped', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], checklists: [checklist('checklist_1', '14:02')] });
    expect(skippedAndNotDone(spinal, r, ['checklist_1'])).toEqual([]);
  });

  test('a struck step is not done; the order ends with null', () => {
    const r = record({ events: [event('anesthesia_start', '14:00', { status: 'entered_in_error' })] });
    expect(nextStep(spinal, r, [])).toBe('anesthesia_start');
    const all = record({ events: [event('anesthesia_end', '15:00')] });
    expect(nextStep(spinal, all, [])).toBeNull();
    expect(stepLabel('airway_in')).toBe('Airway placed');
  });

  test('notes and help calls are not steps', () => {
    const r = record({ events: [event('note', '14:00', { detail: 'x' }), event('help_called', '14:01')] });
    expect(stepTimes(r)).toEqual({});
  });

  test('the tourniquet is up between an up and the next down', () => {
    expect(tourniquetIsUp(record())).toBe(false);
    const up = record({ events: [event('tourniquet_up', '14:10')] });
    expect(tourniquetIsUp(up)).toBe(true);
    const down = record({ events: [event('tourniquet_up', '14:10'), event('tourniquet_down', '14:50')] });
    expect(tourniquetIsUp(down)).toBe(false);
    const again = record({ events: [...down.events, event('tourniquet_up', '15:00')] });
    expect(tourniquetIsUp(again)).toBe(true);
  });
});

describe('anesthesia timers', () => {
  test('nothing runs before anesthesia start', () => {
    const t = caseTimers(record(), at('14:00'));
    expect(t).toEqual({
      startMs: null, endMs: null, sinceStartMs: null, sinceLastRoundMs: null, nextRoundInMs: null,
      sinceSpinalMs: null, tourniquetUpMs: null,
    });
  });

  test('since start, and the first round is due 5 minutes after the start', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')] });
    const t = caseTimers(r, at('14:03'));
    expect(t.sinceStartMs).toBe(3 * MINUTE_MS);
    expect(t.nextRoundInMs).toBe(2 * MINUTE_MS);
    expect(t.sinceLastRoundMs).toBeNull();
  });

  test('the countdown restarts at each round and goes negative when overdue', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:04'), reading('14:09')] });
    expect(lastRoundMs(r)).toBe(at('14:09'));
    expect(caseTimers(r, at('14:11')).nextRoundInMs).toBe(3 * MINUTE_MS);
    expect(caseTimers(r, at('14:11')).sinceLastRoundMs).toBe(2 * MINUTE_MS);
    expect(caseTimers(r, at('14:16')).nextRoundInMs).toBe(-2 * MINUTE_MS);
    expect(ROUND_INTERVAL_MS).toBe(5 * MINUTE_MS);
  });

  test('a round charted before the start does not move the first due time; struck rounds do not count', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00')],
      readings: [reading('13:55'), reading('14:04', { status: 'entered_in_error' })],
    });
    expect(caseTimers(r, at('14:01')).nextRoundInMs).toBe(4 * MINUTE_MS);
    expect(lastRoundMs(r)).toBe(at('13:55'));
  });

  test('the clocks stop at anesthesia end', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('tourniquet_up', '14:10'), event('anesthesia_end', '15:00')],
      readings: [reading('14:55')],
    });
    const t = caseTimers(r, at('16:00'));
    expect(t.sinceStartMs).toBe(60 * MINUTE_MS);
    expect(t.nextRoundInMs).toBeNull();
    expect(t.tourniquetUpMs).toBe(50 * MINUTE_MS);
    expect(t.endMs).toBe(at('15:00'));
  });

  test('since the spinal: from the step or from a dose by the spinal route, whichever is first', () => {
    expect(spinalAtMs(record())).toBeNull();
    const byStep = record({ events: [event('spinal', '14:06')] });
    expect(spinalAtMs(byStep)).toBe(at('14:06'));
    const byDose = record({ doses: [dose('Bupivacaine, heavy', 7, 'mg', '14:04', { route: 'Spinal' })] });
    expect(spinalAtMs(byDose)).toBe(at('14:04'));
    const both = record({ events: byStep.events, doses: byDose.doses });
    expect(caseTimers(both, at('14:34')).sinceSpinalMs).toBe(30 * MINUTE_MS);
    const iv = record({ doses: [dose('Ketamine', 7, 'mg', '14:04')] });
    expect(spinalAtMs(iv)).toBeNull();
    const struck = record({ doses: [dose('Bupivacaine, heavy', 7, 'mg', '14:04', { route: 'Spinal', status: 'entered_in_error' })] });
    expect(spinalAtMs(struck)).toBeNull();
  });

  test('tourniquet time runs only while it is up', () => {
    const up = record({ events: [event('tourniquet_up', '14:10')] });
    expect(tourniquetUpSinceMs(up)).toBe(at('14:10'));
    expect(caseTimers(up, at('14:40')).tourniquetUpMs).toBe(30 * MINUTE_MS);
    const down = record({ events: [event('tourniquet_up', '14:10'), event('tourniquet_down', '14:50')] });
    expect(caseTimers(down, at('15:00')).tourniquetUpMs).toBeNull();
  });
});
