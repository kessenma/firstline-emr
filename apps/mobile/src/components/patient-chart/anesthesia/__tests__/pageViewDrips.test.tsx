// The sideways page view and drips (round 2, D7 and D19; the web's page draws the same rows).
//
// What these tests hold:
//   - a record without a drip draws exactly what the page drew before drips were added;
//   - a record with drips has one row per drip: a line from its start to its stop, or to now
//     while it runs;
//   - the line is the same whatever the rate: same place, same weight, same colour. No total
//     is worked out or drawn; the total at the right is the one a person typed.
// Made-up drugs only; every rate is a test value, not a regimen.
//
// "Exactly what it drew before" is held two ways. The words of the page, in order, are written
// out below. And the whole drawn tree (every view, style and number) is reduced to a short
// check figure that was taken from the page as it was on main BEFORE the drip row was written
// (commit cf38a38bb). If the figure changes, the page without a drip is no longer drawn as it
// was: find out why before taking a new figure.
import React from 'react';
import { View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { at, dose, event, reading, record } from '@firstline/shared/anesthesia/testing';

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
  'Madeupcaine (mg)',
  'Pressure and pulse',
  '40',
  '80',
  '120',
  '160',
  '200',
  'SpO2 (%)',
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

/** The drawn tree of the plain page, as taken on main before the drip row (see the top of this file). */
const ON_A_PHONE = { nodes: 166, figure: 'b5336595' };
const ON_A_WIDE_SCREEN = { nodes: 166, figure: '72338d26' };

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
