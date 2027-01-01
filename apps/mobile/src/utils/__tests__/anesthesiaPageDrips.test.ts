// Where a drip's line sits on the phone's page (utils/anesthesia/pageDrips.ts), from the rows
// the shared buildPage() makes. Made-up drugs only; every rate is a test value, not a regimen.
import { COLUMN_MIN, buildPage, type PageDripRow } from '@firstline/shared/anesthesia';
import { at, dose, event, infusionStep, reading, record } from '@firstline/shared/anesthesia/testing';
import { dripBar } from '../anesthesia/pageDrips';

// A width that divides by the five minutes of a column, so the sums below are whole numbers.
const COLUMN = 50;

const rec = (ended = false) =>
  record({
    events: [event('anesthesia_start', '14:00'), ...(ended ? [event('anesthesia_end', '15:00')] : [])],
    doses: [dose('Madeupcaine', 50, 'mg', '14:05')],
    readings: [reading('14:00'), reading('14:55')],
  });

/** Minutes from the page's left edge (14:00) to a clock time. */
const minutesTo = (clock: string) => (at(clock) - at('14:00')) / 60_000;

function pageWith(steps: Parameters<typeof buildPage>[2], now: string, ended = false) {
  const page = buildPage(rec(ended), at(now), steps);
  const grid = { columnWidth: COLUMN, columns: page.columns.length, nowMinute: minutesTo(now) };
  return { page, grid, bars: (page.dripRows ?? []).map((row) => dripBar(row, grid)) };
}

describe('a drip on the page', () => {
  it('is a line from its start to its stop, with an upright at each end', () => {
    const { bars } = pageWith(
      [
        infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' }),
        infusionStep('stop', 'Madeupofol', '14:40', { id: 'a2', infusionId: 'a', total: 13, totalUnit: 'ml', totalSource: 'typed' }),
      ],
      '15:00',
    );
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ left: (10 * COLUMN) / COLUMN_MIN, width: (30 * COLUMN) / COLUMN_MIN, startCap: true, stopCap: true });
  });

  it('runs to now while it runs, with no upright at the end', () => {
    const steps = [infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' })];
    const early = pageWith(steps, '14:42').bars[0];
    expect(early).toMatchObject({ left: (10 * COLUMN) / COLUMN_MIN, startCap: true, stopCap: false });
    expect(early.width).toBeCloseTo((32 * COLUMN) / COLUMN_MIN, 6);
    // Eleven minutes later the same drip's line is eleven minutes longer.
    const later = pageWith(steps, '14:53').bars[0];
    expect(later.width - early.width).toBeCloseTo((11 * COLUMN) / COLUMN_MIN, 6);
  });

  it('never runs past the page: a drip nobody stopped ends at the edge of an ended case', () => {
    const steps = [infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' })];
    // Read the day after: now is far to the right of the last column.
    const page = buildPage(rec(true), at('15:00') + 24 * 3_600_000, steps);
    const grid = { columnWidth: COLUMN, columns: page.columns.length, nowMinute: 24 * 60 + 60 };
    const bar = dripBar(page.dripRows![0], grid);
    expect(bar.left + bar.width).toBe(page.columns.length * COLUMN);
    expect(bar.stopCap).toBe(false);
  });

  it('is the same line whatever the rate', () => {
    const drip = (rate: number, rateUnit: string) =>
      pageWith(
        [
          infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate, rateUnit }),
          infusionStep('stop', 'Madeupofol', '14:40', { id: 'a2', infusionId: 'a', total: null }),
        ],
        '15:00',
      ).bars[0];
    const slow = drip(0.5, 'ml/h');
    const fast = drip(900, 'mcg/kg/min');
    const { marks: slowMarks, ...slowLine } = slow;
    const { marks: fastMarks, ...fastLine } = fast;
    expect(fastLine).toEqual(slowLine);
    // Only the words differ, and they are the rate as it was typed.
    expect(slowMarks).toEqual([{ left: (10 * COLUMN) / COLUMN_MIN, text: '0.5 ml/h', endsAtEdge: false }]);
    expect(fastMarks).toEqual([{ left: (10 * COLUMN) / COLUMN_MIN, text: '900 mcg/kg/min', endsAtEdge: false }]);
  });

  it('a change of rate moves nothing: it adds its words where it was set', () => {
    const base = [
      infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' }),
      infusionStep('stop', 'Madeupofol', '14:40', { id: 'a3', infusionId: 'a', total: 13, totalUnit: 'ml', totalSource: 'typed' }),
    ];
    const plain = pageWith(base, '15:00').bars[0];
    const changed = pageWith([...base, infusionStep('rate', 'Madeupofol', '14:25', { id: 'a2', infusionId: 'a', rate: 11, rateUnit: 'ml/h' })], '15:00').bars[0];
    expect({ ...changed, marks: [] }).toEqual({ ...plain, marks: [] });
    expect(changed.marks.map((m) => m.text)).toEqual(['7 ml/h', '11 ml/h']);
    expect(changed.marks[1].left).toBeCloseTo((25 * COLUMN) / COLUMN_MIN, 6);
  });

  it('a rate set too near the right edge to fit is written to end at the edge, whole', () => {
    // An ended case of an hour (13 columns); the drip starts five minutes before its end.
    const { bars, grid } = pageWith([infusionStep('start', 'Madeupofol', '14:55', { id: 'a', rate: 0.0125, rateUnit: 'mcg/kg/min' })], '15:00', true);
    const edge = grid.columns * COLUMN;
    expect(bars[0].marks).toEqual([{ left: (55 * COLUMN) / COLUMN_MIN, text: '0.0125 mcg/kg/min', endsAtEdge: true }]);
    expect(bars[0].marks[0].left).toBeLessThan(edge);
    // The same rate set early in the case has room and stays where it was set.
    const early = pageWith([infusionStep('start', 'Madeupofol', '14:05', { id: 'a', rate: 0.0125, rateUnit: 'mcg/kg/min' })], '15:00', true);
    expect(early.bars[0].marks[0].endsAtEdge).toBe(false);
  });

  it('a drip whose start is not on the record has a line up to its stop and no upright at the start', () => {
    const orphan: PageDripRow = { id: 'x', label: 'Madeupofol drip', fromMinute: null, toMinute: 20, marks: [], total: 'no total' };
    expect(dripBar(orphan, { columnWidth: COLUMN, columns: 12, nowMinute: 60 })).toEqual({
      left: (20 * COLUMN) / COLUMN_MIN,
      width: 0,
      startCap: false,
      stopCap: true,
      marks: [],
    });
  });

  it('a page without a drip has no drip rows to place', () => {
    expect(pageWith([], '15:00').bars).toEqual([]);
    expect('dripRows' in buildPage(rec(), at('15:00'))).toBe(false);
  });
});
