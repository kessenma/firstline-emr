// A mission's drugs sheet as the phone draws it (MissionDrugSheetView.tsx; drugs-on-a-mission,
// phase DR3): the rows in the order given, who gets the Change button, the one "short by"
// line in plain type, what the server did not store, and nothing at all with the record off.
// Made-up drugs and people; every number is a test value.
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SHEET_KEEPERS_WORDS, SHEET_NUMBER_MESSAGE, SHEET_READ_ONLY, type DrugSheetChange } from '@firstline/shared/anesthesia';

let mockRecordOn = true;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({
    profile: { betaFeatures: mockRecordOn ? [require('@firstline/shared/beta-features').ANESTHESIA_RECORD_FEATURE] : [] },
    displayName: 'Made-up clinic',
  }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import type { MissionDrugSheetOnPhone } from '../../../hooks/useMissionDrugSheet';
import { draftOf } from '../../../utils/drugSheet/form';
import type { SheetRowOnPhone } from '../../../utils/drugSheet/rows';
import { MissionDrugSheetView } from '../MissionDrugSheetView';

const NOW = new Date('2027-01-02T12:00:00.000Z');

const row = (id: string, name: string, more: Partial<SheetRowOnPhone> = {}): SheetRowOnPhone => ({
  id,
  missionId: 'm1',
  scopeKey: 'm1',
  drugKey: 'test_key',
  name,
  strength: null,
  amountUnit: null,
  onSite: 'not_known',
  amount: null,
  amountNote: null,
  onSiteByName: null,
  onSiteAt: null,
  needed: false,
  neededAmount: null,
  neededNote: null,
  neededByName: null,
  neededAt: null,
  note: null,
  source: 'team',
  reportedByName: null,
  updatedById: null,
  updatedByName: 'Test Sara',
  updatedAt: '2027-01-01T12:00:00.000Z',
  createdAt: '2027-01-01T12:00:00.000Z',
  listState: 'listed',
  clashes: [],
  waiting: [],
  said: [],
  ...more,
});

/** Short: 20 on site, 40 needed, in ampoules. */
const SHORT = row('r-short', 'Testdrug A', { amountUnit: 'ampoules', onSite: 'yes', amount: 20, onSiteByName: 'Test Omar', onSiteAt: '2026-12-27T12:00:00.000Z', needed: true, neededAmount: 40, neededByName: 'Test Sara', neededAt: '2026-12-31T12:00:00.000Z' });
/** Not short: more on site than needed, typed three months ago. */
const PLENTY = row('r-plenty', 'Testdrug B', { amountUnit: 'ampoules', onSite: 'yes', amount: 60, onSiteByName: 'Test Omar', onSiteAt: '2026-10-02T12:00:00.000Z', needed: true, neededAmount: 40, neededByName: 'Test Sara', neededAt: '2026-10-02T12:00:00.000Z' });
const PLAIN = row('r-plain', 'Typed name', { listState: 'typed', note: 'a made-up note' });

function sheet(more: Partial<MissionDrugSheetOnPhone> = {}): MissionDrugSheetOnPhone {
  const rows = more.rows ?? [SHORT, PLENTY, PLAIN];
  return {
    mission: { id: 'm1', name: 'Made-up mission', completed: false },
    keepers: 'lead',
    doors: { read: true, keep: true },
    rows,
    shown: rows,
    filter: 'all',
    draft: null,
    unsaved: false,
    problems: [],
    now: NOW,
    on: { filter: jest.fn(), edit: jest.fn(), change: jest.fn(() => null), cancel: jest.fn(), save: jest.fn(), dismiss: jest.fn() },
    ...more,
  };
}

/** Every text drawn, in order. */
function texts(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else if (node && typeof node === 'object') texts((node as { children?: unknown }).children, out);
  return out;
}

beforeEach(() => {
  mockRecordOn = true;
});

describe('the list', () => {
  it('draws the rows in the order it was given, whatever their numbers', () => {
    const drawn = texts(render(<MissionDrugSheetView sheet={sheet()} />).toJSON());
    const at = (name: string) => drawn.indexOf(name);
    expect(at('Testdrug A')).toBeGreaterThan(-1);
    expect(at('Testdrug A')).toBeLessThan(at('Testdrug B'));
    expect(at('Testdrug B')).toBeLessThan(at('Typed name'));
    const turned = texts(render(<MissionDrugSheetView sheet={sheet({ rows: [PLAIN, PLENTY, SHORT] })} />).toJSON());
    expect(turned.indexOf('Typed name')).toBeLessThan(turned.indexOf('Testdrug B'));
    expect(turned.indexOf('Testdrug B')).toBeLessThan(turned.indexOf('Testdrug A'));
  });

  it('shows each value with who typed it and how long ago, and the note', () => {
    const view = render(<MissionDrugSheetView sheet={sheet()} />);
    expect(view.getByText('Made-up mission')).toBeTruthy();
    expect(view.getByText('Yes · 20 ampoules')).toBeTruthy();
    expect(view.getByText('Test Omar · 6 days ago')).toBeTruthy();
    expect(view.getAllByText('Needed · 40 ampoules')).toHaveLength(2);
    expect(view.getByText('Test Sara · 2 days ago')).toBeTruthy();
    expect(view.getByText('a made-up note')).toBeTruthy();
    expect(view.getByText('A typed name, not from the drug list')).toBeTruthy();
  });

  it('the "short by" line is on the row where needed is the larger and on no other, and no count of such rows is drawn', () => {
    const view = render(<MissionDrugSheetView sheet={sheet()} />);
    expect(view.getByTestId('drug-sheet-short-r-short').props.children).toBe('short by 20 ampoules · needed typed 2 days ago, on site typed 6 days ago');
    expect(view.queryByTestId('drug-sheet-short-r-plenty')).toBeNull();
    expect(view.queryByTestId('drug-sheet-short-r-plain')).toBeNull();
    // The header and the filters carry no number.
    const drawn = texts(view.toJSON());
    expect(drawn.slice(0, drawn.indexOf('Testdrug A')).join(' ')).not.toMatch(/\d/);
  });

  it('no colour, weight or mark comes from a number or from its age: every row is drawn in the same styles', () => {
    const view = render(<MissionDrugSheetView sheet={sheet()} />);
    const styleOf = (testID: string) => JSON.stringify(view.getByTestId(testID).props.style);
    // A value typed three months ago and one typed six days ago; a row that is short and one that is not.
    expect(styleOf('drug-sheet-on-site-r-short-stamp')).toBe(styleOf('drug-sheet-on-site-r-plenty-stamp'));
    expect(styleOf('drug-sheet-row-r-short')).toBe(styleOf('drug-sheet-row-r-plenty'));
    const valueStyle = (id: string) => JSON.stringify(view.getByText(id).props.style);
    expect(valueStyle('Yes · 20 ampoules')).toBe(valueStyle('Yes · 60 ampoules'));
    // The line the app works out is in the type of a value a person typed.
    expect(JSON.stringify(view.getByTestId('drug-sheet-short-r-short').props.style)).toBe(valueStyle('Yes · 20 ampoules'));
  });

  it('says so when the sheet is empty, and when the filter lists no row', () => {
    expect(render(<MissionDrugSheetView sheet={sheet({ rows: [], shown: [] })} />).getByText('Nothing is on this sheet yet.')).toBeTruthy();
    expect(render(<MissionDrugSheetView sheet={sheet({ shown: [], filter: 'short' })} />).getByText('No row of the sheet answers this.')).toBeTruthy();
  });

  it('offers the four filters, and tells the hook which was chosen', () => {
    const s = sheet();
    const view = render(<MissionDrugSheetView sheet={s} />);
    for (const label of ['Show: All', 'Show: Needed', 'Show: Needed, not on site', 'Show: Short']) expect(view.getByLabelText(label)).toBeTruthy();
    fireEvent.press(view.getByLabelText('Show: Short'));
    expect(s.on.filter).toHaveBeenCalledWith('short');
  });
});

describe('who gets the Change button', () => {
  it('a keeper has one on every row', () => {
    const s = sheet();
    const view = render(<MissionDrugSheetView sheet={s} />);
    expect(view.getAllByText('Change')).toHaveLength(3);
    expect(view.queryByTestId('drug-sheet-read-only')).toBeNull();
    fireEvent.press(view.getByLabelText('Change Testdrug B'));
    expect(s.on.edit).toHaveBeenCalledWith('r-plenty');
  });

  it('a member who is not a keeper has no edit control, and is told who keeps the sheet', () => {
    const view = render(<MissionDrugSheetView sheet={sheet({ doors: { read: true, keep: false } })} />);
    expect(view.queryAllByText('Change')).toHaveLength(0);
    expect(view.queryByTestId('drug-sheet-save')).toBeNull();
    expect(view.getByText(SHEET_READ_ONLY)).toBeTruthy();
    expect(view.getByText(SHEET_KEEPERS_WORDS.lead)).toBeTruthy();
    expect(view.getByText('Everyone on the mission can read the sheet.')).toBeTruthy();
  });

  it('a form left open when the door closes is not drawn either', () => {
    const view = render(<MissionDrugSheetView sheet={sheet({ doors: { read: true, keep: false }, draft: draftOf(SHORT) })} />);
    expect(view.queryByTestId('drug-sheet-form-r-short')).toBeNull();
  });
});

describe('the form of a row', () => {
  it('opens under its row with what is stored, and hands every change to the hook', () => {
    const s = sheet({ draft: draftOf(SHORT) });
    const view = render(<MissionDrugSheetView sheet={s} />);
    expect(view.getByTestId('drug-sheet-form-r-short')).toBeTruthy();
    expect(view.getByTestId('drug-sheet-number-on-site').props.value).toBe('20');
    expect(view.getByTestId('drug-sheet-unit').props.value).toBe('ampoules');
    // The row being changed has no second Change button; the others keep theirs.
    expect(view.getAllByText('Change')).toHaveLength(2);
    fireEvent.changeText(view.getByTestId('drug-sheet-number-on-site'), '12');
    expect(s.on.change).toHaveBeenLastCalledWith({ amount: '12' });
    fireEvent.changeText(view.getByTestId('drug-sheet-note-on-site'), 'in the test cupboard');
    expect(s.on.change).toHaveBeenLastCalledWith({ amountNote: 'in the test cupboard' });
    fireEvent.press(view.getByTestId('drug-sheet-save'));
    expect(s.on.save).toHaveBeenCalledTimes(1);
  });

  it('digits typed on an Arabic pad are read as the same digits; nothing else is changed', () => {
    const s = sheet({ draft: draftOf(SHORT) });
    const view = render(<MissionDrugSheetView sheet={s} />);
    fireEvent.changeText(view.getByTestId('drug-sheet-number-needed'), '٤٠');
    expect(s.on.change).toHaveBeenLastCalledWith({ neededAmount: '40' });
    fireEvent.changeText(view.getByTestId('drug-sheet-number-needed'), '40.5');
    expect(s.on.change).toHaveBeenLastCalledWith({ neededAmount: '40.5' });
  });

  it('asks before a change takes a typed number away, and makes it only on OK', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const change = jest.fn((_patch: unknown, confirmed?: boolean) => (confirmed ? null : ('unit' as const)));
    const s = sheet({ draft: draftOf(SHORT) });
    s.on.change = change;
    const view = render(<MissionDrugSheetView sheet={s} />);
    fireEvent.press(view.getByLabelText('boxes'));
    expect(change).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('Changing the unit clears both numbers of this row. The history keeps them. Change the unit?', undefined, expect.any(Array));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'OK']);
    buttons[1].onPress?.();
    expect(change).toHaveBeenLastCalledWith({ amountUnit: 'boxes' }, true);
    alert.mockRestore();
  });

  it('shows why it cannot be saved, in the shared sentence', () => {
    const view = render(<MissionDrugSheetView sheet={sheet({ draft: { ...draftOf(SHORT), amount: '20.5' }, problems: [SHEET_NUMBER_MESSAGE] })} />);
    expect(view.getByText(SHEET_NUMBER_MESSAGE)).toBeTruthy();
  });
});

describe('what came back from the server', () => {
  it('a refused change stays beside its row with the server\'s sentence and what was typed, until it is put away', () => {
    const said = [{ id: 'r-short:on_site', rowId: 'r-short', part: 'on_site' as const, kind: 'refused' as const, typed: { values: { onSite: 'yes', amount: 12, amountNote: null }, unit: 'ampoules', typedAt: null }, message: 'A made-up sentence from the server.', unit: null, at: '2027-01-02T11:30:00.000Z' }];
    const s = sheet({ rows: [{ ...SHORT, said }] });
    const view = render(<MissionDrugSheetView sheet={s} />);
    expect(view.getByText('Not saved on the server')).toBeTruthy();
    expect(view.getByText('A made-up sentence from the server.')).toBeTruthy();
    expect(view.getByText('You typed: Yes · 12 ampoules')).toBeTruthy();
    fireEvent.press(view.getByTestId('drug-sheet-dismiss-r-short:on_site'));
    expect(s.on.dismiss).toHaveBeenCalledWith('r-short:on_site');
  });

  it('a clash shows both values with who and when, and no third number', () => {
    const clash: DrugSheetChange = {
      id: 'c1',
      rowId: 'r-short',
      part: 'on_site',
      before: { onSite: 'yes', amount: 15, amountNote: null, unit: 'ampoules', byName: 'Test Sara', at: '2027-01-02T11:10:00.000Z' },
      after: { onSite: 'yes', amount: 12, amountNote: null, unit: 'ampoules' },
      byName: 'Test Omar',
      typedAt: '2027-01-02T11:02:00.000Z',
      at: '2027-01-02T11:30:00.000Z',
      via: 'web',
      kept: false,
    };
    const view = render(<MissionDrugSheetView sheet={sheet({ rows: [{ ...PLAIN, clashes: [clash] }] })} />);
    expect(view.getByText('Changed by two people in the last day')).toBeTruthy();
    expect(view.getByText('On site: Yes · 12 ampoules (not kept: an entry typed later stands)')).toBeTruthy();
    expect(view.getByText('Stands: Yes · 15 ampoules · Test Sara')).toBeTruthy();
    expect(view.getByText('Test Omar · 58 min ago')).toBeTruthy();
    expect(texts(view.toJSON()).join(' ')).not.toMatch(/\b27\b/);
  });

  it('a row with a change that is not sent yet says it waits', () => {
    const view = render(<MissionDrugSheetView sheet={sheet({ rows: [{ ...SHORT, waiting: ['on_site'] }, PLENTY] })} />);
    expect(view.getByTestId('drug-sheet-waiting-r-short').props.children).toBe('Waiting to sync');
    expect(view.queryByTestId('drug-sheet-waiting-r-plenty')).toBeNull();
  });
});

describe('with the record switched off', () => {
  it('draws nothing', () => {
    mockRecordOn = false;
    expect(render(<MissionDrugSheetView sheet={sheet()} />).toJSON()).toBeNull();
  });
});
