// Where a drip's line sits on the phone's page (utils/anesthesia/pageDrips.ts), from the rows
// the shared buildPage() makes. Made-up drugs only; every rate is a test value, not a regimen.
import { COLUMN_MIN, buildPage, type PageDripRow } from '@firstline/shared/anesthesia';
import { at, dose, event, infusionStep, reading, record } from '@firstline/shared/anesthesia/testing';
import { RATE_LINE, RATE_TOP, dripBar, dripRowHeight, rateLines, rateTop } from '../anesthesia/pageDrips';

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
    expect(slowMarks).toEqual([{ left: (10 * COLUMN) / COLUMN_MIN, text: '0.5 ml/h', endsAtEdge: false, line: 0 }]);
    expect(fastMarks).toEqual([{ left: (10 * COLUMN) / COLUMN_MIN, text: '900 mcg/kg/min', endsAtEdge: false, line: 0 }]);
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
    expect(bars[0].marks).toEqual([{ left: (55 * COLUMN) / COLUMN_MIN, text: '0.0125 mcg/kg/min', endsAtEdge: true, line: 0 }]);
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

// Two rates of one drip set less than a column apart were printed over each other. Each rate
// now has a line of its own in the drip's row, at the time it was set.
describe('the rates of one drip on the page', () => {
  /** The height of any other row of the page, and of the words of a rate at the page's text size. */
  const ROW = 34;
  const WORDS_HIGH = (scale: number) => 11 * scale * 1.2;
  /** What the line and its uprights take at the row's lower edge. */
  const LINE_ROOM = 13;

  const perMinute = COLUMN / COLUMN_MIN;
  const start = (clock: string, rate: number) => infusionStep('start', 'Madeupofol', clock, { id: 'a', rate, rateUnit: 'ml/h' });
  const change = (id: string, clock: string, rate: number, rateUnit = 'ml/h') => infusionStep('rate', 'Madeupofol', clock, { id, infusionId: 'a', rate, rateUnit });

  /** No two rates of a row share a line, so none can be written over another. */
  const linesAreApart = (marks: { line: number }[]) => expect(new Set(marks.map((m) => m.line)).size).toBe(marks.length);

  it('two rates one minute apart: each is whole, at its own time, on a line of its own', () => {
    const { bars } = pageWith([start('14:10', 7), change('a2', '14:11', 11)], '14:30');
    expect(bars[0].marks).toEqual([
      { left: 10 * perMinute, text: '7 ml/h', endsAtEdge: false, line: 0 },
      { left: 11 * perMinute, text: '11 ml/h', endsAtEdge: false, line: 1 },
    ]);
    linesAreApart(bars[0].marks);
  });

  it('three rates in one column: three lines, nothing dropped, merged, rounded or cut short', () => {
    const { bars } = pageWith([start('14:10', 7), change('a2', '14:12', 11.25), change('a3', '14:14', 0.0125, 'mcg/kg/min')], '14:30');
    expect(bars[0].marks.map((m) => m.text)).toEqual(['7 ml/h', '11.25 ml/h', '0.0125 mcg/kg/min']);
    expect(bars[0].marks.map((m) => m.line)).toEqual([0, 1, 2]);
    expect(bars[0].marks.map((m) => m.left)).toEqual([10 * perMinute, 12 * perMinute, 14 * perMinute]);
    linesAreApart(bars[0].marks);
  });

  it('a rate right after the start is under the first rate, not over it', () => {
    const { bars } = pageWith([start('14:10', 7), change('a2', '14:10', 9)], '14:30');
    expect(bars[0].marks.map((m) => [m.text, m.left, m.line])).toEqual([
      ['7 ml/h', 10 * perMinute, 0],
      ['9 ml/h', 10 * perMinute, 1],
    ]);
    expect(bars[0].startCap).toBe(true);
  });

  it('a stop right after a rate takes no rate away and moves none', () => {
    const running = [start('14:10', 7), change('a2', '14:29', 11)];
    const stopped = [...running, infusionStep('stop', 'Madeupofol', '14:30', { id: 'a3', infusionId: 'a', total: null })];
    const before = pageWith(running, '14:40').bars[0];
    const after = pageWith(stopped, '14:40').bars[0];
    expect(after.marks).toEqual(before.marks);
    expect(after.marks.map((m) => m.line)).toEqual([0, 1]);
    expect(after.stopCap).toBe(true);
    // The line ends at the stop, a minute after the last rate was set.
    expect(after.left + after.width).toBeCloseTo(30 * perMinute, 6);
    expect(after.marks[1].left).toBeCloseTo(29 * perMinute, 6);
  });

  it('a rate near the right edge still ends at the edge, on its own line', () => {
    const { bars } = pageWith([start('14:50', 7), change('a2', '14:56', 0.0125, 'mcg/kg/min')], '15:00', true);
    expect(bars[0].marks.map((m) => [m.text, m.endsAtEdge, m.line])).toEqual([
      ['7 ml/h', false, 0],
      ['0.0125 mcg/kg/min', true, 1],
    ]);
  });

  it('the line of a rate follows from the order in time, never from what was typed', () => {
    const lines = (rates: [number, string][]) =>
      pageWith([infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: rates[0][0], rateUnit: rates[0][1] }), change('a2', '14:20', rates[1][0], rates[1][1])], '14:40').bars[0];
    const short = lines([[1, 'ml/h'], [2, 'ml/h']]);
    const long = lines([[900.125, 'mcg/kg/min'], [36000, 'mcg/kg/min']]);
    expect(long.marks.map((m) => m.line)).toEqual(short.marks.map((m) => m.line));
    // By time, whatever order the entries came in; the same minute keeps the charted order.
    expect(rateLines([25, 10, 10, 12])).toEqual([3, 0, 1, 2]);
    expect(rateLines([])).toEqual([]);
  });

  it('a drip with one rate has a row as tall as any other row; each further rate adds one line', () => {
    expect(dripRowHeight(1, ROW, 1)).toBe(ROW);
    expect(dripRowHeight(0, ROW, 1)).toBe(ROW);
    expect(dripRowHeight(2, ROW, 1)).toBe(ROW + RATE_LINE);
    expect(dripRowHeight(3, ROW, 1)).toBe(ROW + 2 * RATE_LINE);
    expect(rateTop(0, 1)).toBe(RATE_TOP);
    expect(rateTop(2, 1)).toBe(RATE_TOP + 2 * RATE_LINE);
  });

  it.each([1, 1.1, 1.25])('at text size %s the lines do not touch each other or the drip\'s line', (scale) => {
    for (const lines of [1, 2, 3, 6]) {
      for (let line = 0; line + 1 < lines; line++) {
        // The words of one line end before the next line starts.
        expect(rateTop(line + 1, scale) - rateTop(line, scale)).toBeGreaterThanOrEqual(WORDS_HIGH(scale));
      }
      // Under the last rate there is room for its words and for the line with its uprights.
      const under = dripRowHeight(lines, ROW, scale) - rateTop(lines - 1, scale);
      expect(under).toBeGreaterThanOrEqual(WORDS_HIGH(scale) + LINE_ROOM);
    }
  });
});
