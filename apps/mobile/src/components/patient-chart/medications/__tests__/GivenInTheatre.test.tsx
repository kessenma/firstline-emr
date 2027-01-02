// "Given in theatre" at the foot of the phone's Medications (GivenInTheatre.tsx). Held here:
// - feature off: nothing is drawn and no query runs;
// - it says, as the web does, that these are read from the anesthesia record and are not
//   prescriptions or medication orders, with the Beta mark beside the title;
// - one line per dose that is not struck, under its case and day, newest case first, the dose
//   and unit as typed; nothing can be tapped and no colour says anything about a dose;
// - a chart this phone does not hold says the phone has nothing to show, never "nothing charted";
// - it reads this phone's own tables only (no request to a server), so it is there offline.
// - from the first accessibility text size on, the time stands above the dose, not beside it;
// How it looks was seen on a simulator. Made-up people and numbers only.
import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { render } from '@testing-library/react-native';
import { formatClock, formatDay } from '@firstline/shared/anesthesia';
import { iso } from '@firstline/shared/anesthesia/testing';
import { CASE_ID, NEWER_CASE_ID, PATIENT_ID, caseRows, doseRows } from '../../../../testing/anesthesiaCaseRows';
import { GIVEN_EMPTY, GIVEN_INTRO, GIVEN_LOADING, GIVEN_NOT_ON_PHONE, GIVEN_TITLE } from '../../../../utils/anesthesia/readOnly';
import { lightColors } from '../../../../utils/colors';

let mockBeta: string[] = ['anesthesia_record'];
let mockOnPhone = 'here';
let mockCases: Record<string, unknown>[] | undefined = [];
let mockDoses: Record<string, unknown>[] | undefined = [];
const mockQuery = jest.fn((sql: string, _params?: unknown[], _options?: { enabled?: boolean }) => ({
  data: /FROM surgical_cases WHERE patient_id = \?/.test(sql) ? mockCases : /FROM case_doses WHERE patient_id = \?/.test(sql) ? mockDoses : [],
  error: null,
}));
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
jest.mock('../../../../hooks/useChartOnPhone', () => ({
  useChartOnPhone: () => mockOnPhone,
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
}));

import { GivenInTheatre } from '../GivenInTheatre';

const mockFetch = jest.fn(() => {
  throw new Error('no request may leave the phone here');
});

const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const texts = (view: ReturnType<typeof render>) =>
  view.getByTestId('given-in-theatre').findAllByType(Text).map((t) => String(t.props.children));

beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockOnPhone = 'here';
  mockFontScale = 1;
  mockCases = caseRows;
  mockDoses = doseRows;
  mockQuery.mockClear();
  mockFetch.mockClear();
  (globalThis as { fetch?: unknown }).fetch = mockFetch;
});

describe('Given in theatre on the phone', () => {
  it('feature off: draws nothing and runs no query', () => {
    mockBeta = [];
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('no patient: draws nothing', () => {
    expect(render(<GivenInTheatre patientId="" />).toJSON()).toBeNull();
  });

  it('says what it is and what it is not, with the Beta mark beside the title', () => {
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.getByText(GIVEN_TITLE).props.accessibilityRole).toBe('header');
    expect(view.getByText('Read from the anesthesia record. These are not prescriptions or medication orders.')).toBeTruthy();
    expect(GIVEN_INTRO).toBe('Read from the anesthesia record. These are not prescriptions or medication orders.');
    expect(view.getByTestId('given-in-theatre-beta').props.children).toBe('In review');
  });

  it('lists each case with a dose left, newest first, and its doses in the order given, as typed', () => {
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    const all = texts(view);
    const newer = `${formatDay('2026-03-09T08:00:00.000Z')} · Made-up wound washout`;
    const older = `${formatDay('2026-03-03T08:00:00.000Z')} · Made-up tibial nail`;
    expect(all.indexOf(newer)).toBeGreaterThan(-1);
    expect(all.indexOf(older)).toBeGreaterThan(all.indexOf(newer));
    const inOlder = view.getByTestId(`given-in-theatre-case-${CASE_ID}`).findAllByType(Text).map((t) => String(t.props.children));
    expect(inOlder).toEqual([
      older,
      formatClock(iso('14:05')), 'Bupivacaine heavy 12.5 mg', 'Spinal',
      formatClock(iso('14:25')), 'Samplecillin 1.5 g', 'IV',
      formatClock(iso('14:50')), 'Noroutine 4 mcg', 'Route not recorded',
    ]);
    expect(view.getByTestId(`given-in-theatre-case-${NEWER_CASE_ID}`)).toBeTruthy();
    expect(view.queryByTestId('given-in-theatre-case-case-3')).toBeNull();
    expect(view.queryByText(GIVEN_EMPTY)).toBeNull();
  });

  it('a struck dose is not shown', () => {
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.queryByTestId('given-in-theatre-dose-d3')).toBeNull();
    expect(texts(view).join(' ')).not.toContain('Struckamine');
  });

  it('it is a read: no line and nothing else in it can be tapped', () => {
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    const block = view.getByTestId('given-in-theatre');
    expect(block.findAllByType(TouchableOpacity)).toHaveLength(0);
    expect(block.findAllByType(Pressable)).toHaveLength(0);
    expect(block.findAll((n) => typeof n.props.onPress === 'function')).toHaveLength(0);
    expect(block.findAll((n) => n.props.accessibilityRole === 'button')).toHaveLength(0);
  });

  it('no colour says anything about a dose: every dose line has the same colours', () => {
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    const colours = (id: string) => view.getByTestId(`given-in-theatre-dose-${id}`).findAllByType(Text).map((t) => flat(t.props.style).color);
    expect(colours('d1')).toEqual([lightColors.text, lightColors.text, lightColors.textSecondary]);
    for (const id of ['d2', 'd4', 'd5']) expect(colours(id)).toEqual(colours('d1'));
    for (const id of ['d1', 'd2', 'd4', 'd5']) expect(flat(view.getByTestId(`given-in-theatre-dose-${id}`).props.style).backgroundColor).toBeUndefined();
  });

  it('the time stands beside the dose at the standard text sizes, and above it from the first accessibility size on', () => {
    const direction = () =>
      flat(render(<GivenInTheatre patientId={PATIENT_ID} />).getByTestId('given-in-theatre-dose-d1').props.style).flexDirection;
    for (const scale of [1, 1.35]) {
      mockFontScale = scale;
      expect(direction()).toBe('row');
    }
    for (const scale of [1.79, 3.1]) {
      mockFontScale = scale;
      expect(direction()).toBe('column');
    }
    // The same three texts, in the same order, either way.
    mockFontScale = 3.1;
    const said = render(<GivenInTheatre patientId={PATIENT_ID} />)
      .getByTestId('given-in-theatre-dose-d1')
      .findAllByType(Text)
      .map((t) => String(t.props.children));
    expect(said).toEqual([formatClock(iso('14:05')), 'Bupivacaine heavy 12.5 mg', 'Spinal']);
  });

  it('a chart on the phone with no dose charted: "Nothing charted in theatre."', () => {
    mockDoses = [];
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.getByTestId('given-in-theatre-empty').props.children).toBe('Nothing charted in theatre.');
    expect(view.queryByText(GIVEN_NOT_ON_PHONE)).toBeNull();
  });

  it.each(['not-here', 'arriving', 'gone'])('a chart this phone does not hold (%s): says the phone has nothing to show, never that nothing was charted', (state) => {
    mockOnPhone = state;
    mockCases = [];
    mockDoses = [];
    const view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.getByTestId('given-in-theatre-not-on-phone').props.children).toBe(GIVEN_NOT_ON_PHONE);
    expect(view.queryByText(GIVEN_EMPTY)).toBeNull();
    expect(view.queryByTestId('given-in-theatre-empty')).toBeNull();
    // Still says what the block is.
    expect(view.getByText(GIVEN_TITLE)).toBeTruthy();
  });

  it('while the phone is still looking, or the rows have not been read: "Loading", not "nothing"', () => {
    mockOnPhone = 'checking';
    let view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.getByTestId('given-in-theatre-loading').props.children).toBe(GIVEN_LOADING);
    expect(view.queryByText(GIVEN_EMPTY)).toBeNull();
    view.unmount();
    mockOnPhone = 'here';
    mockDoses = undefined;
    view = render(<GivenInTheatre patientId={PATIENT_ID} />);
    expect(view.getByTestId('given-in-theatre-loading')).toBeTruthy();
    expect(view.queryByText(GIVEN_EMPTY)).toBeNull();
  });

  it('reads this phone’s own two tables for this patient, and asks no server', () => {
    render(<GivenInTheatre patientId={PATIENT_ID} />);
    const asked = mockQuery.mock.calls.map(([sql, params, options]) => [sql, params, options?.enabled]);
    expect(asked).toEqual(
      expect.arrayContaining([
        ['SELECT * FROM surgical_cases WHERE patient_id = ?', [PATIENT_ID], true],
        ['SELECT * FROM case_doses WHERE patient_id = ?', [PATIENT_ID], true],
      ]),
    );
    expect(new Set(asked.map(([sql]) => sql)).size).toBe(2);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
