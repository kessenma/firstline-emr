// Drips on the phone (utils/anesthesia/drips.ts): the one figure the Stop form may show, when it
// does not exist, and the lines the charting screens read.
//
// Every drug here is made up and every rate is a test value: no number stands for a real regimen.
import { infusionsOf, numberAsTyped, type CaseInfusionStep, type Infusion } from '@firstline/shared/anesthesia';
import { readTypedNumber } from '@firstline/shared/visits';
import { at, infusionStep } from '@firstline/shared/anesthesia/testing';
import {
  DRIP_AMOUNT_UNITS,
  FIGURE_MIXED,
  FIGURE_NOT_PLAIN,
  FIGURE_NO_TIMES,
  PER_KG_RATE_UNITS,
  PLAIN_RATE_UNITS,
  RATE_UNITS,
  currentRate,
  dripFigure,
  dripSummaries,
  dripsStillRunningLine,
  exactDuration,
  figureAtStop,
  plainRateUnit,
  ratePeriods,
  ratePeriodsLines,
  roundFigure,
  runningDripLine,
  runningDrips,
} from '../anesthesia/drips';
import { caseMissionSettings, caseSettingsScope } from '../anesthesia/caseSettings';
import { readDripStop, takeFigure } from '../anesthesia/dripForm';

const DRUG = 'Test drug';
const start = (id: string, clock: string, rate: number, rateUnit: string, over: Partial<CaseInfusionStep> = {}) =>
  infusionStep('start', DRUG, clock, { id, rate, rateUnit, ...over });
const change = (infusionId: string, clock: string, rate: number, rateUnit: string, over: Partial<CaseInfusionStep> = {}) =>
  infusionStep('rate', DRUG, clock, { infusionId, rate, rateUnit, ...over });
const stop = (infusionId: string, clock: string, over: Partial<CaseInfusionStep> = {}) => infusionStep('stop', DRUG, clock, { infusionId, ...over });
const one = (steps: CaseInfusionStep[]): Infusion => infusionsOf(steps)[0]!;

describe('the units a person can choose', () => {
  test('they are units, never rates: no unit carries a number', () => {
    expect(RATE_UNITS.every((u) => !/\d/.test(u))).toBe(true);
    expect(DRIP_AMOUNT_UNITS.every((u) => !/\d/.test(u))).toBe(true);
  });

  test('a plain rate is an amount of the form per hour or per minute; a percent is not an amount', () => {
    expect(DRIP_AMOUNT_UNITS).not.toContain('%');
    expect(PLAIN_RATE_UNITS).toEqual(DRIP_AMOUNT_UNITS.flatMap((a) => [`${a}/h`, `${a}/min`]));
    expect(plainRateUnit('ml/h')).toEqual({ amount: 'ml', per: 'h' });
    expect(plainRateUnit(' mg/min ')).toEqual({ amount: 'mg', per: 'min' });
  });

  test('a rate per kg, a typed unit and a unit in other letters are not plain', () => {
    for (const unit of [...PER_KG_RATE_UNITS, 'drops/min', 'ML/H', 'ml / h', 'ml/hour', 'ml', '%/h', '', null, undefined]) {
      expect(plainRateUnit(unit)).toBeNull();
    }
  });
});

describe('the worked-out figure', () => {
  test('rates and times in, a number out: each rate times how long it ran, added up', () => {
    // By hand: 12 ml/h for 30 min is 6 ml; 6 ml/h for 1 h is 6 ml; 12 ml in all.
    const drip = one([start('d1', '14:00', 12, 'ml/h'), change('d1', '14:30', 6, 'ml/h')]);
    expect(dripFigure(drip, at('15:30'))).toEqual({
      kind: 'figure',
      amount: 12,
      unit: 'ml',
      text: '12 ml',
      working: '12 ml/h × 30 min + 6 ml/h × 1 h',
    });
  });

  test('a rate per minute, with seconds', () => {
    // By hand: 2 mg/min for 10 min 30 s is 2 × 10.5 = 21 mg.
    const drip = one([start('d1', '14:00:00', 2, 'mg/min')]);
    expect(dripFigure(drip, at('14:10:30'))).toMatchObject({ kind: 'figure', amount: 21, unit: 'mg', text: '21 mg', working: '2 mg/min × 10 min 30 s' });
  });

  test('per hour and per minute of one amount add up; the working names each', () => {
    // By hand: 6 ml/h for 20 min is 2 ml; 0.5 ml/min for 4 min is 2 ml; 4 ml in all.
    const drip = one([start('d1', '14:00', 6, 'ml/h'), change('d1', '14:20', 0.5, 'ml/min')]);
    expect(dripFigure(drip, at('14:24'))).toMatchObject({ amount: 4, unit: 'ml', working: '6 ml/h × 20 min + 0.5 ml/min × 4 min' });
  });

  test('a rate per kg gives no figure, and says so', () => {
    const drip = one([start('d1', '14:00', 3, 'mcg/kg/min')]);
    expect(dripFigure(drip, at('15:00'))).toEqual({ kind: 'none', why: FIGURE_NOT_PLAIN });
    // One rate per kg among plain ones is enough.
    const mixed = one([start('d2', '14:00', 3, 'ml/h'), change('d2', '14:30', 3, 'ml/kg/h')]);
    expect(dripFigure(mixed, at('15:00'))).toEqual({ kind: 'none', why: FIGURE_NOT_PLAIN });
  });

  test('a typed unit gives no figure, even one that reads like a listed unit', () => {
    for (const unit of ['drops/min', 'ML/H', 'ml/hour', 'ml per h', 'units / h']) {
      expect(dripFigure(one([start('d1', '14:00', 3, unit)]), at('15:00'))).toEqual({ kind: 'none', why: FIGURE_NOT_PLAIN });
    }
  });

  test('rates in different amounts give no figure: nothing is converted', () => {
    const drip = one([start('d1', '14:00', 3, 'mg/h'), change('d1', '14:30', 3, 'mcg/h')]);
    expect(dripFigure(drip, at('15:00'))).toEqual({ kind: 'none', why: FIGURE_MIXED });
  });

  test('no start on this phone, or a stop before an entry: no figure, nothing guessed', () => {
    const noStart = one([change('gone', '14:30', 3, 'ml/h')]);
    expect(ratePeriods(noStart, at('15:00'))).toBeNull();
    expect(dripFigure(noStart, at('15:00'))).toEqual({ kind: 'none', why: FIGURE_NO_TIMES });
    const drip = one([start('d1', '14:00', 3, 'ml/h'), change('d1', '14:30', 4, 'ml/h')]);
    expect(dripFigure(drip, at('14:20'))).toEqual({ kind: 'none', why: FIGURE_NO_TIMES });
  });

  test('a struck change of rate is not counted', () => {
    const drip = one([start('d1', '14:00', 12, 'ml/h'), change('d1', '14:30', 600, 'ml/h', { status: 'entered_in_error' })]);
    // By hand: 12 ml/h for 1 h is 12 ml.
    expect(dripFigure(drip, at('15:00'))).toMatchObject({ amount: 12, working: '12 ml/h × 1 h' });
  });

  test('with the setting off there is no figure at all', () => {
    const drip = one([start('d1', '14:00', 12, 'ml/h')]);
    expect(figureAtStop({ settingOn: false, drip, stopAtMs: at('15:00') })).toBeNull();
    expect(figureAtStop({ settingOn: true, drip, stopAtMs: at('15:00') })).toMatchObject({ kind: 'figure', amount: 12 });
    // On, for a rate per kg: still no number, and the sentence that says why.
    const perKg = one([start('d2', '14:00', 3, 'mcg/kg/min')]);
    expect(figureAtStop({ settingOn: true, drip: perKg, stopAtMs: at('15:00') })).toEqual({ kind: 'none', why: FIGURE_NOT_PLAIN });
  });

  test('only the worked-out number is rounded: two decimals from 1 up, or three figures below 1', () => {
    expect(roundFigure(31.4449)).toBe(31.44);
    expect(roundFigure(31.446)).toBe(31.45);
    expect(roundFigure(1.8541667)).toBe(1.85);
    expect(roundFigure(0.99949)).toBe(0.999);
    expect(roundFigure(0.0123456)).toBe(0.0123);
    expect(roundFigure(0.000456789)).toBe(0.000457);
    expect(roundFigure(0)).toBe(0);
    // By hand: 1 ml/h for 100 s is 100 / 3600 = 0.02777… ml.
    expect(dripFigure(one([start('d1', '14:00:00', 1, 'ml/h')]), at('14:01:40'))).toMatchObject({ amount: 0.0278, text: '0.0278 ml', working: '1 ml/h × 1 min 40 s' });
  });

  test('a length of time to the second, with no part rounded away', () => {
    expect(exactDuration(0)).toBe('0 s');
    expect(exactDuration(40)).toBe('40 s');
    expect(exactDuration(2520)).toBe('42 min');
    expect(exactDuration(4205)).toBe('1 h 10 min 5 s');
    expect(exactDuration(3600)).toBe('1 h');
  });
});

describe('the figure, for random lists of steps', () => {
  // A small fixed generator, so a failure can be run again.
  let seed = 20261229;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  const DAY_START = at('08:00');

  test('it equals the sum of rate times duration', () => {
    for (let run = 0; run < 300; run += 1) {
      const amount = pick(DRIP_AMOUNT_UNITS);
      const count = 1 + Math.floor(next() * 5);
      let ms = DAY_START + Math.floor(next() * 3600) * 1000;
      const steps: CaseInfusionStep[] = [];
      const parts: { rate: number; per: 'h' | 'min'; fromMs: number }[] = [];
      for (let i = 0; i < count; i += 1) {
        const rate = Math.round((0.01 + next() * 500) * 100) / 100;
        const per = pick(['h', 'min'] as const);
        const base = { happenedAt: new Date(ms).toISOString(), enteredAt: new Date(ms).toISOString() };
        steps.push(i === 0 ? start(`p${run}`, '08:00', rate, `${amount}/${per}`, base) : change(`p${run}`, '08:00', rate, `${amount}/${per}`, base));
        parts.push({ rate, per, fromMs: ms });
        ms += (1 + Math.floor(next() * 7200)) * 1000;
      }
      const untilMs = ms;
      let expected = 0;
      parts.forEach((p, i) => {
        const seconds = ((i + 1 < parts.length ? parts[i + 1]!.fromMs : untilMs) - p.fromMs) / 1000;
        expected += (p.rate * seconds) / (p.per === 'h' ? 3600 : 60);
      });
      const figure = dripFigure(one(steps), untilMs);
      expect(figure.kind).toBe('figure');
      if (figure.kind !== 'figure') continue;
      expect(figure.unit).toBe(amount);
      expect(figure.amount).toBe(roundFigure(expected));
      // The number shown is one this app reads when it is typed: never the shape of 1.854.
      expect(readTypedNumber(numberAsTyped(figure.amount))).toEqual({ ok: true, value: figure.amount });
      // Taking it always saves it, as the number shown.
      const taken = takeFigure(figure, untilMs)!;
      expect(readDripStop(one(steps), taken)).toMatchObject({ ok: true, value: { total: { amount: figure.amount, unit: amount, source: 'taken' } } });
      expect(Math.abs(figure.amount - expected)).toBeLessThanOrEqual(Math.max(0.0005, expected * 0.005));
    }
  });

  test('it is never produced for an unknown unit', () => {
    const letters = 'abcdefghijklmnopqrstuvwxyzMGLH/ %µ.0123456789';
    for (let run = 0; run < 300; run += 1) {
      let unit = '';
      const length = 1 + Math.floor(next() * 10);
      for (let i = 0; i < length; i += 1) unit += letters[Math.floor(next() * letters.length)];
      if (PLAIN_RATE_UNITS.includes(unit.trim())) continue;
      const known = pick(PLAIN_RATE_UNITS);
      // The unknown unit alone, and as one change among known ones.
      expect(dripFigure(one([start(`u${run}`, '14:00', 5, unit)]), at('15:00')).kind).toBe('none');
      expect(dripFigure(one([start(`v${run}`, '14:00', 5, known), change(`v${run}`, '14:10', 5, unit)]), at('15:00')).kind).toBe('none');
    }
    for (const unit of PER_KG_RATE_UNITS) {
      expect(dripFigure(one([start(`k${unit}`, '14:00', 5, unit)]), at('15:00')).kind).toBe('none');
    }
  });
});

describe('the lines the charting screens read', () => {
  test('a running drip is one line of text: the drug, the rate in force as typed, how long it has run', () => {
    const drip = one([start('d1', '14:00', 0.0125, 'mg/h'), change('d1', '14:30', 7, 'mg/h')]);
    expect(currentRate(drip)?.rate).toBe(7);
    expect(runningDripLine(drip, at('14:42'))).toBe('Test drug · 7 mg/h · running 42 min');
    // As typed: never rounded, never in exponent form.
    expect(runningDripLine(one([start('d2', '14:00', 0.0125, 'mg/h')]), at('15:10'))).toBe('Test drug · 0.0125 mg/h · running 1 h 10 min');
  });

  test('each rate and how long it ran, for the stop form', () => {
    const drip = one([start('d1', '14:00', 12, 'ml/h'), change('d1', '14:42', 6, 'ml/h')]);
    expect(ratePeriodsLines(ratePeriods(drip, at('15:52'))!)).toEqual(['12 ml/h for 42 min', '6 ml/h for 1 h 10 min']);
    // To the second, the way the figure's working says it (seen on a simulator: "for 2 min" beside "× 1 min 37 s").
    const short = one([start('s1', '14:00:00', 7, 'mg/min')]);
    expect(ratePeriodsLines(ratePeriods(short, at('14:01:37'))!)).toEqual(['7 mg/min for 1 min 37 s']);
    expect(dripFigure(short, at('14:01:37'))).toMatchObject({ working: '7 mg/min × 1 min 37 s', text: '11.32 mg' });
  });

  test('"1 drip still running": a stop that counts ends it, a struck stop does not', () => {
    const a = [start('a', '14:00', 1, 'ml/h')];
    const b = [start('b', '14:05', 1, 'ml/h')];
    expect(dripsStillRunningLine([])).toBeNull();
    expect(dripsStillRunningLine(a)).toBe('1 drip still running');
    expect(dripsStillRunningLine([...a, ...b])).toBe('2 drips still running');
    expect(dripsStillRunningLine([...a, stop('a', '14:30')])).toBeNull();
    expect(dripsStillRunningLine([...a, stop('a', '14:30', { status: 'entered_in_error' })])).toBe('1 drip still running');
    expect(runningDrips([...a, ...b, stop('b', '14:30')]).map((d) => d.infusionId)).toEqual(['a']);
  });

  test('the Summary: what was charted, the total a person entered and whether it was typed or taken', () => {
    const steps = [
      start('d1', '14:00', 12, 'ml/h', { strength: '1 mg/mL', route: 'IV' }),
      change('d1', '14:30', 6, 'ml/h'),
      stop('d1', '15:30', { total: 12, totalUnit: 'ml', totalSource: 'taken' }),
    ];
    expect(dripSummaries(steps)).toEqual([
      {
        id: 'd1',
        title: 'Test drug · strength 1 mg/mL · IV',
        lines: ['14:00  Started at 12 ml/h · ran 30 min', '14:30  Rate changed to 6 ml/h · ran 1 h 00 min', 'Stopped 15:30', 'Total: 12 ml (taken)'],
      },
    ]);
  });

  test('the Summary: no stop, a stop with no total, a total in another unit, two stops', () => {
    expect(dripSummaries([start('a', '14:00', 1, 'ml/h')])[0]!.lines).toEqual(['14:00  Started at 1 ml/h', 'Not stopped in this record']);
    expect(dripSummaries([start('b', '14:00', 1, 'ml/h'), stop('b', '14:30')])[0]!.lines).toEqual([
      '14:00  Started at 1 ml/h · ran 30 min',
      'Stopped 14:30',
      'Total: No total entered',
    ]);
    // A total typed in a unit other than the rate's amount is kept as typed; nothing is compared.
    expect(dripSummaries([start('c', '14:00', 1, 'ml/h'), stop('c', '14:30', { total: 40, totalUnit: 'mg', totalSource: 'typed' })])[0]!.lines).toContain('Total: 40 mg (typed)');
    // Stopped on two phones: both stops are kept and the drip says so.
    const twice = dripSummaries([
      start('e', '14:00', 1, 'ml/h'),
      stop('e', '14:30', { total: 1, totalUnit: 'ml', totalSource: 'typed' }),
      stop('e', '14:34', { total: 2, totalUnit: 'ml', totalSource: 'typed' }),
    ])[0]!.lines;
    expect(twice).toEqual(['14:00  Started at 1 ml/h · ran 30 min', 'Stopped twice: 14:30 and 14:34', '14:30  Total: 1 ml (typed)', '14:34  Total: 2 ml (typed)']);
  });
});

describe("the mission's settings for a case", () => {
  test('no row: no figure, the built-in minutes and places', () => {
    const none = caseMissionSettings(null);
    expect(none.dripFigure).toBe(false);
    expect(none.recoveryRoundMinutes).toBe(15);
    expect(none.fromMission).toBe(false);
    expect(none.ownDestinations).toBe(false);
    expect(none.destinations.map((d) => d.key)).toEqual(['recovery_area', 'ward', 'intensive_care', 'home', 'another_hospital', 'other']);
  });

  test("the phone's synced row: the figure only when it is switched on, the mission's minutes and places", () => {
    const row = { scope_key: 'mission-1', drip_figure: 1, recovery_round_minutes: 30, destinations: JSON.stringify([{ key: 'tent_b', label: 'Tent B' }]) };
    expect(caseMissionSettings(row)).toEqual({
      dripFigure: true,
      recoveryRoundMinutes: 30,
      destinations: [{ key: 'tent_b', label: 'Tent B' }],
      ownDestinations: true,
      fromMission: true,
    });
    expect(caseMissionSettings({ scope_key: 'mission-1', drip_figure: 0 }).dripFigure).toBe(false);
    // A value that does not read is the default, never "on".
    expect(caseMissionSettings({ scope_key: 'mission-1', drip_figure: 'yes please' }).dripFigure).toBe(false);
  });

  test('the row asked for is the one of the case own mission; a case with no mission asks the organization', () => {
    expect(caseSettingsScope('mission-1')).toBe('mission-1');
    expect(caseSettingsScope(null)).toBe('org');
    expect(caseSettingsScope(undefined)).toBe('org');
  });
});
