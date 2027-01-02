// The sideways page view and drips (round 2, D7 and D19; the web's page draws the same rows).
//
// What these tests hold:
//   - a record without a drip draws exactly what the page drew before drips were added;
//   - a record with drips has one row per drip: a line from its start to its stop, or to now
//     while it runs;
//   - the line is the same whatever the rate: same place, same weight, same colour. No total
//     is worked out or drawn; the total at the right is the one a person typed.
//   - the page never mirrors: right to left, a drip's line is where it is left to right, like
//     the graph; and in another language only the page's own words change, never a drug, a rate
//     or a total.
// Made-up drugs only; every rate is a test value, not a regimen.
//
// "Exactly what it drew before" is held two ways. The words of the page, in order, are written
// out below. And the whole drawn tree (every view, style and number) is reduced to a short
// check figure that was taken from main's own page, which has no drip row: first on commit
// cf38a38bb, before the drip row was written; again on 430ff85c6, after main marked the page
// for translation (its sheet and its sideways strip got a never-mirror entry in their styles,
// which changed the figure and nothing a person sees); and again on 4a508e935, after main drew
// a row's unit as a part of its own, "Madeupcaine" and "(mg)" (two more words, four more
// nodes). Each time the words and the figure came from a copy of main in a scratch folder,
// with the helpers of this file. If the figure changes, the page
// without a drip is no longer drawn as it was: find out why before taking a new figure.
import React from 'react';
import { I18nManager, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import type { CaseInfusionStep } from '@firstline/shared/anesthesia';
import { setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { at, dose, event, infusionStep, reading, record } from '@firstline/shared/anesthesia/testing';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import { PageView } from '../PageView';

jest.setTimeout(30_000);

type Drawn = ReturnType<ReturnType<typeof render>['toJSON']>;

/** A check figure of a text (CRC-32), to compare two drawn trees without storing one. */
function checkFigure(text: string): string {
  let crc = 0xffffffff;
  const feed = (byte: number) => {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  };
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    feed(code & 0xff);
    feed(code >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/** The whole drawn tree as one text: how many nodes it has, and its check figure. */
function figureOf(tree: Drawn): { nodes: number; figure: string } {
  const text = JSON.stringify(tree);
  return { nodes: (text.match(/"type":/g) ?? []).length, figure: checkFigure(text) };
}

/** Every piece of text on the page, in the order it is drawn. */
function wordsOf(tree: Drawn): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      if (node !== '') out.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    walk((node as { children?: unknown }).children ?? null);
  };
  walk(tree);
  return out;
}

/** A short case with a dose, two rounds and its steps; no drip anywhere. */
const plain = () =>
  record({
    events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:25')],
    doses: [dose('Madeupcaine', 50, 'mg', '14:05')],
    readings: [reading('14:00'), reading('14:20')],
  });

/** The page on a wide screen (a tablet): the sheet is told its width, and the columns fill it. */
function drawnWide(element: React.ReactElement) {
  const view = render(element);
  const sheet = view.UNSAFE_getAllByType(View).find((v) => typeof v.props.onLayout === 'function');
  if (!sheet) throw new Error('the page has no sheet that measures itself');
  fireEvent(sheet, 'layout', { nativeEvent: { layout: { width: 1000, height: 600, x: 0, y: 0 } } });
  return view;
}

/** The words of the plain page, in the order they are drawn. */
const WORDS: string[] = [
  'Time',
  'Drugs',
  'Madeupcaine',
  '(mg)',
  'Pressure and pulse',
  '40',
  '80',
  '120',
  '160',
  '200',
  'SpO2',
  '(%)',
  'Events',
  'Marks',
  '14:00',
  '14:05',
  '14:10',
  '14:15',
  '14:20',
  '14:25',
  '50',
  '98',
  '98',
  'AS',
  'AE',
  'Totals',
  '50 mg',
  '∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes',
  'Events',
  '14:00  AS  Anesthesia start',
  '14:25  AE  Anesthesia end',
];

/** The drawn tree of the plain page, as taken on main, where no drip row exists (see the top of this file). */
const ON_A_PHONE = { nodes: 170, figure: '8969be8b' };
const ON_A_WIDE_SCREEN = { nodes: 170, figure: 'bc650503' };

describe('the page view without a drip', () => {
  it('says what it said before the drip row existed, in the same order', () => {
    const view = render(<PageView record={plain()} nowMs={at('14:25')} />);
    expect(wordsOf(view.toJSON())).toEqual(WORDS);
  });

  it('draws what it drew before the drip row existed', () => {
    const view = render(<PageView record={plain()} nowMs={at('14:25')} />);
    expect(figureOf(view.toJSON())).toEqual(ON_A_PHONE);
  });

  it('draws what it drew before on a wide screen too', () => {
    const view = drawnWide(<PageView record={plain()} nowMs={at('14:25')} />);
    expect(figureOf(view.toJSON())).toEqual(ON_A_WIDE_SCREEN);
  });
});

/** The style of a drawn node as one object. */
const styleOf = (node: { props: { style?: unknown } }): Record<string, unknown> =>
  Object.assign({}, ...[node.props.style].flat(5).filter(Boolean)) as Record<string, unknown>;

/** Two drips on a running case: one stopped at 14:20 with a typed total, one still running. */
const twoDrips = (): CaseInfusionStep[] => [
  infusionStep('start', 'Madeupofol', '14:05', { id: 'a', rate: 7, rateUnit: 'ml/h' }),
  infusionStep('stop', 'Madeupofol', '14:20', { id: 'a2', infusionId: 'a', total: 13, totalUnit: 'ml', totalSource: 'typed' }),
  infusionStep('start', 'Samplamine', '14:10', { id: 'b', rate: 0.0125, rateUnit: 'mcg/kg/min' }),
];

const running = () =>
  record({
    events: [event('anesthesia_start', '14:00')],
    doses: [dose('Madeupcaine', 50, 'mg', '14:05')],
    readings: [reading('14:00'), reading('14:20')],
  });

describe('the page view with drips', () => {
  it('leaves a record without one as it was, also when handed an empty list', () => {
    const view = render(<PageView record={plain()} nowMs={at('14:25')} infusionSteps={[]} />);
    expect(wordsOf(view.toJSON())).toEqual(WORDS);
    expect(figureOf(view.toJSON())).toEqual(ON_A_PHONE);
    expect(view.queryByText('Drips')).toBeNull();
    expect(view.queryAllByTestId(/^anesthesia-page-drip-/)).toEqual([]);
  });

  it('draws one row per drip, under Drugs, with the rate as typed and the total a person entered', () => {
    const view = render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={twoDrips()} />);
    expect(view.getByText('Drips')).toBeTruthy();
    expect(view.getByTestId('anesthesia-page-drip-a')).toBeTruthy();
    expect(view.getByTestId('anesthesia-page-drip-b')).toBeTruthy();
    expect(view.queryAllByTestId(/^anesthesia-page-drip-[ab]$/)).toHaveLength(2);
    const words = wordsOf(view.toJSON());
    expect(words.indexOf('Drips')).toBeGreaterThan(words.indexOf('Madeupcaine'));
    expect(words.indexOf('Drips')).toBeLessThan(words.indexOf('Pressure and pulse'));
    expect(words).toEqual(expect.arrayContaining(['Madeupofol drip', 'Samplamine drip', '7 ml/h', '0.0125 mcg/kg/min', '13 ml']));
    // The running drip has no total, and none is worked out for it: '13 ml' is the only one.
    expect(words.filter((w) => /\d\s*(ml|mg|mcg)$/.test(w) && !w.includes('/'))).toEqual(['50 mg', '13 ml']);
  });

  it('a stopped drip ends with an upright at its stop; a running one ends at now without one', () => {
    const view = render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={twoDrips()} />);
    const stopped = styleOf(view.getByTestId('anesthesia-page-drip-line-a'));
    const runs = styleOf(view.getByTestId('anesthesia-page-drip-line-b'));
    const perMinute = (stopped.width as number) / 15;
    expect(stopped.left).toBeCloseTo(5 * perMinute, 6);
    expect(view.getByTestId('anesthesia-page-drip-stop-a')).toBeTruthy();
    // Started 14:10, read at 14:27: seventeen minutes of line, and no end marked.
    expect(runs.left).toBeCloseTo(10 * perMinute, 6);
    expect(runs.width).toBeCloseTo(17 * perMinute, 6);
    expect(view.queryByTestId('anesthesia-page-drip-stop-b')).toBeNull();
    // A minute later the running drip's line is a minute longer; the stopped one has not moved.
    view.rerender(<PageView record={running()} nowMs={at('14:28')} infusionSteps={twoDrips()} />);
    expect(styleOf(view.getByTestId('anesthesia-page-drip-line-b')).width).toBeCloseTo(18 * perMinute, 6);
    expect(styleOf(view.getByTestId('anesthesia-page-drip-line-a'))).toEqual(stopped);
  });

  it('draws the same line whatever the rate: same place, same weight, same colour', () => {
    const lineAt = (rate: number, rateUnit: string) => {
      const view = render(
        <PageView
          record={running()}
          nowMs={at('14:27')}
          infusionSteps={[
            infusionStep('start', 'Madeupofol', '14:05', { id: 'a', rate, rateUnit }),
            infusionStep('rate', 'Madeupofol', '14:15', { id: 'a2', infusionId: 'a', rate: rate * 40, rateUnit }),
          ]}
        />,
      );
      const drawn = {
        line: styleOf(view.getByTestId('anesthesia-page-drip-line-a')),
        row: styleOf(view.getByTestId('anesthesia-page-drip-a')),
        words: wordsOf(view.toJSON()),
      };
      view.unmount();
      return drawn;
    };
    const slow = lineAt(0.5, 'ml/h');
    const fast = lineAt(900, 'mcg/kg/min');
    expect(fast.line).toEqual(slow.line);
    expect(fast.row).toEqual(slow.row);
    expect(slow.line).toMatchObject({ height: 2, backgroundColor: require('../../../../utils/colors').lightColors.text });
    // Only the words differ: each rate as it was typed, and no total for a drip that runs.
    expect(slow.words).toEqual(expect.arrayContaining(['0.5 ml/h', '20 ml/h']));
    expect(fast.words).toEqual(expect.arrayContaining(['900 mcg/kg/min', '36000 mcg/kg/min']));
    // The totals column, from its title to the key line under the page: the dose row's sum and nothing else.
    const totals = (words: string[]) => words.slice(words.indexOf('Totals') + 1, words.findIndex((w) => w.startsWith('∨ systolic')));
    expect(totals(slow.words)).toEqual(['50 mg']);
    expect(totals(fast.words)).toEqual(['50 mg']);
  });
});

describe('the page view with rates of one drip close together', () => {
  /** One drip whose rate was changed a minute after its start, and again two minutes later. */
  const close = (): CaseInfusionStep[] => [
    infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' }),
    infusionStep('rate', 'Madeupofol', '14:11', { id: 'a2', infusionId: 'a', rate: 11, rateUnit: 'ml/h' }),
    infusionStep('rate', 'Madeupofol', '14:13', { id: 'a3', infusionId: 'a', rate: 0.0125, rateUnit: 'mcg/kg/min' }),
  ];
  const one = (): CaseInfusionStep[] => [infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' })];

  it('writes each rate whole on a line of its own, at its own time: none over another', () => {
    const view = render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={close()} />);
    const rates = ['7 ml/h', '11 ml/h', '0.0125 mcg/kg/min'].map((text) => styleOf(view.getByText(text)));
    // One below the other, first set on top.
    expect(rates[1].top as number).toBeGreaterThanOrEqual((rates[0].top as number) + 13);
    expect(rates[2].top as number).toBeGreaterThanOrEqual((rates[1].top as number) + 13);
    // Each starts at the minute it was set: one minute, then two more, to the right.
    const perMinute = (styleOf(view.getByTestId('anesthesia-page-drip-line-a')).width as number) / 17;
    expect((rates[1].left as number) - (rates[0].left as number)).toBeCloseTo(perMinute, 6);
    expect((rates[2].left as number) - (rates[1].left as number)).toBeCloseTo(2 * perMinute, 6);
    // Never cut short.
    for (const text of ['7 ml/h', '11 ml/h', '0.0125 mcg/kg/min']) expect(view.getByText(text).props.ellipsizeMode).toBeUndefined();
  });

  it('makes the row taller by one line for each further rate, in all three columns alike', () => {
    const heights = (steps: CaseInfusionStep[]) => {
      const view = render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={steps} />);
      const row = styleOf(view.getByTestId('anesthesia-page-drip-a')).height as number;
      // The label's cell and the total's cell of the same row: the two cells that are as tall and are not the row.
      const all = view.UNSAFE_getAllByType(View).filter((v) => styleOf(v).height === row && v.props.testID === undefined);
      const tops = view.getByTestId('anesthesia-page-drip-a').findAll((n) => String(n.type) === 'Text').map((n) => styleOf(n).top as number);
      view.unmount();
      return { row, cells: all.length, tops };
    };
    const single = heights(one());
    const three = heights(close());
    // As much taller as the last rate is written lower than the first (the page's text size is in both).
    expect(three.tops).toHaveLength(3);
    expect(three.row).toBe(single.row + (three.tops[2] - three.tops[0]));
    expect(three.tops[2] - three.tops[0]).toBeGreaterThanOrEqual(2 * 14);
    expect(single.cells).toBeGreaterThanOrEqual(2);
    expect(three.cells).toBeGreaterThanOrEqual(2);
  });

  it('keeps the line where it was: the rates change no place, weight or colour of it', () => {
    const lineOf = (steps: CaseInfusionStep[]) => {
      const view = render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={steps} />);
      const line = styleOf(view.getByTestId('anesthesia-page-drip-line-a'));
      view.unmount();
      return line;
    };
    expect(lineOf(close())).toEqual(lineOf(one()));
  });
});

describe('a row name at the largest text', () => {
  // A drug name and a made-up drip; 50 mg and 7 ml/h are test values.
  const steps = (): CaseInfusionStep[] => [infusionStep('start', 'Madeupofol', '14:10', { id: 'a', rate: 7, rateUnit: 'ml/h' })];
  const draw = () => render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={steps()} />);
  /** What the phone answers once it has laid a text out: the lines as drawn. */
  const laidOut = (node: Parameters<typeof fireEvent>[0], lines: string[]) =>
    fireEvent(node, 'textLayout', { nativeEvent: { lines: lines.map((text) => ({ text })) } });
  type Node = ReturnType<ReturnType<typeof render>['getByText']>;
  /** The nearest view above a node whose style has this key. */
  const above = (node: Node, key: string): Node => {
    let at: Node | null = node.parent;
    while (at && styleOf(at)[key] === undefined) at = at.parent;
    if (!at) throw new Error(`nothing above has ${key}`);
    return at;
  };
  /** The height of the cell a text is drawn in. */
  const cellHeight = (view: ReturnType<typeof render>, text: string) => styleOf(above(view.getByText(text), 'height')).height as number;
  /** The heights of the three cells of the dose's row: the name's, the grid's and the total's. */
  const rowHeights = (view: ReturnType<typeof render>) => [
    cellHeight(view, 'Madeupcaine'),
    styleOf(above(above(view.getByText('50'), 'width'), 'height')).height as number,
    cellHeight(view, '50 mg'),
  ];
  /** How the two parts of a name with a unit are laid: side by side ("row") or the unit under the name ("column"). */
  const partsOf = (view: ReturnType<typeof render>, label: string) => styleOf(view.getByLabelText(label)).flexDirection;

  it('a name laid out between its words is drawn as it always was', () => {
    const view = draw();
    const before = JSON.stringify(view.toJSON());
    laidOut(view.getByText('Madeupcaine'), ['Madeupcaine']);
    laidOut(view.getByText('Madeupofol drip'), ['Madeupofol ', 'drip']);
    expect(JSON.stringify(view.toJSON())).toBe(before);
    expect(view.getByText('Madeupcaine').props.numberOfLines).toBe(2);
  });

  it('a name the phone broke inside the word gets the whole width, its unit under it, and is never cut', () => {
    const view = draw();
    expect(partsOf(view, 'Madeupcaine (mg)')).toBe('row');
    laidOut(view.getByText('Madeupcaine'), ['Madeupca', 'ine']);
    expect(partsOf(view, 'Madeupcaine (mg)')).toBe('column');
    expect(view.getByText('Madeupcaine').props.numberOfLines).toBeUndefined();
    // The unit is still there, whole, on a line of its own; the words and their order are the same.
    const unit = view.getAllByTestId('anesthesia-page-row-unit')[0];
    expect(unit.props.children).toBe('(mg)');
    expect(unit.props.numberOfLines).toBe(1);
    expect(view.getByLabelText('Madeupcaine (mg)')).toBeTruthy();
    // Only that row changed: the other names are as they were.
    expect(partsOf(view, 'SpO2 (%)')).toBe('row');
    expect(view.getByText('Madeupofol drip').props.numberOfLines).toBe(2);
  });

  it('the row grows to hold the name, in all three columns alike, and no other row moves', () => {
    const view = draw();
    const [before] = rowHeights(view);
    expect(rowHeights(view)).toEqual([before, before, before]);
    const spo2 = cellHeight(view, 'SpO2');
    // A height measured before the name was given room changes nothing.
    fireEvent(view.getByLabelText('Madeupcaine (mg)'), 'layout', { nativeEvent: { layout: { width: 92, height: before + 12, x: 0, y: 0 } } });
    expect(rowHeights(view)).toEqual([before, before, before]);
    laidOut(view.getByText('Madeupcaine'), ['Madeupca', 'ine']);
    // Measured by the phone once the unit is under the name: taller than the row was.
    fireEvent(view.getByLabelText('Madeupcaine (mg)'), 'layout', { nativeEvent: { layout: { width: 92, height: before + 12, x: 0, y: 0 } } });
    const after = rowHeights(view);
    expect(after[0]).toBeGreaterThan(before + 12);
    expect(after).toEqual([after[0], after[0], after[0]]);
    expect(cellHeight(view, 'SpO2')).toBe(spo2);
  });

  it('a drip name that was cut short gets as many lines as it takes', () => {
    const view = draw();
    laidOut(view.getByText('Madeupofol drip'), ['Madeupofol ', 'dr']);
    expect(view.getByText('Madeupofol drip').props.numberOfLines).toBeUndefined();
  });
});

describe('what the page says of doses', () => {
  const noDose = () => record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:00')] });
  const SAYS = 'No dose charted yet.';

  it('says it under Drugs when no dose is charted, once', () => {
    const view = render(<PageView record={noDose()} nowMs={at('14:10')} />);
    const words = wordsOf(view.toJSON());
    expect(words.filter((w) => w === SAYS)).toHaveLength(1);
    expect(words.indexOf(SAYS)).toBe(words.indexOf('Drugs') + 1);
  });

  it('on a page with a drip and no dose it stays with Drugs, above Drips: it is not said of the drip', () => {
    const view = render(<PageView record={noDose()} nowMs={at('14:27')} infusionSteps={twoDrips()} />);
    const words = wordsOf(view.toJSON());
    expect(words.filter((w) => w === SAYS)).toHaveLength(1);
    expect(words.indexOf(SAYS)).toBe(words.indexOf('Drugs') + 1);
    expect(words.indexOf('Drips')).toBe(words.indexOf(SAYS) + 1);
    // Nothing under the page speaks of doses any more.
    expect(words.slice(words.findIndex((w) => w.startsWith('∨ systolic')))).not.toContain(SAYS);
  });

  it('is not said once a dose is charted, with or without a drip', () => {
    expect(wordsOf(render(<PageView record={running()} nowMs={at('14:27')} />).toJSON())).not.toContain(SAYS);
    expect(wordsOf(render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={twoDrips()} />).toJSON())).not.toContain(SAYS);
  });
});

describe('the page view with drips in another language', () => {
  const started = I18nManager.isRTL;
  afterEach(() => {
    I18nManager.isRTL = started;
    setActiveI18n(null);
  });

  const drawn = () => render(<PageView record={running()} nowMs={at('14:27')} infusionSteps={twoDrips()} />);
  /** Every style of a drip's row: the row itself and all it holds. */
  const stylesIn = (view: ReturnType<typeof render>, id: string) =>
    view.getByTestId(`anesthesia-page-drip-${id}`).findAll((n) => typeof n.type === 'string').map((n) => styleOf(n));

  it('never mirrors: right to left, each drip line is where it is left to right, inside a sheet that stays left to right', () => {
    const ltr = drawn();
    const before = { a: stylesIn(ltr, 'a'), b: stylesIn(ltr, 'b') };
    ltr.unmount();

    I18nManager.isRTL = true;
    const rtl = drawn();
    // The line, its uprights and its rates: the same places, counted from the left.
    expect(stylesIn(rtl, 'a')).toEqual(before.a);
    expect(stylesIn(rtl, 'b')).toEqual(before.b);
    expect(styleOf(rtl.getByTestId('anesthesia-page-drip-line-a')).left).toBeGreaterThan(0);
    // Nothing in a drip's row turns itself round or counts from the reading side.
    for (const style of [...before.a, ...before.b]) {
      for (const key of ['direction', 'transform', 'start', 'end', 'marginStart', 'marginEnd']) expect(style).not.toHaveProperty(key);
    }
    // The row is inside the sheet and the sideways strip that main keeps left to right.
    const sheet = rtl.UNSAFE_getAllByType(View).find((v) => typeof v.props.onLayout === 'function');
    expect(styleOf(sheet!).direction).toBe('ltr');
    expect(styleOf(rtl.getByTestId('anesthesia-page-scroller')).direction).toBe('ltr');
    expect(sheet!.findAllByProps({ testID: 'anesthesia-page-drip-a' }).length).toBeGreaterThan(0);
  });

  it('draws the page\'s own words in the language, and every drug, rate and total as typed', () => {
    // A stand-in catalog written for this test, not a translation.
    setLanguage('de', { Drips: 'ZZ Tropf', Drugs: 'ZZ Mittel', 'Note: {text}': 'ZZ Notiz: {text}', 'Madeupofol drip': 'ZZ FALSCH', '7 ml/h': 'ZZ FALSCH', '13 ml': 'ZZ FALSCH' });
    const withNote = { ...running(), events: [...running().events, event('note', '14:10', { detail: 'typed words' })] };
    const view = render(<PageView record={withNote} nowMs={at('14:27')} infusionSteps={twoDrips()} />);
    const words = wordsOf(view.toJSON());
    expect(words).toEqual(expect.arrayContaining(['ZZ Mittel', 'ZZ Tropf']));
    expect(words).not.toContain('Drips');
    // The reader reaches the shared page too, with the drips handed over: the note's line is in the language.
    expect(words.some((w) => w.endsWith('ZZ Notiz: typed words'))).toBe(true);
    // What a person typed, and the row's name made of it, stay as they are.
    expect(words).toEqual(expect.arrayContaining(['Madeupofol drip', 'Samplamine drip', '7 ml/h', '0.0125 mcg/kg/min', '13 ml', 'Madeupcaine', '(mg)', '50 mg']));
    expect(words).not.toContain('ZZ FALSCH');
    expect(view.queryAllByTestId(/^anesthesia-page-drip-[ab]$/)).toHaveLength(2);
  });
});
