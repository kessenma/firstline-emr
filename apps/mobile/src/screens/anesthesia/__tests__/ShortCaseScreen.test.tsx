// The short case on the phone (round 2, plan D9) with the real screens around it: the screen
// that starts one, the open case as the case screen draws it, the cases list and the chart's
// bar. The phone's tables are stand-ins. Made-up people and drugs only; every number is a test
// value and names no regimen.
import React from 'react';
import { Keyboard, ScrollView, TextInput, type KeyboardEvent } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { LimitTable } from '@firstline/shared/anesthesia';

let mockCaseRows: Record<string, unknown>[] = [];
let mockEventRows: Record<string, unknown>[] = [];
let mockDoseRows: Record<string, unknown>[] = [];
let mockInfusionRows: Record<string, unknown>[] = [];
// What the mission rule reads: the missions, who is on them, and the case lists' slim rows.
let mockMissionRows: Record<string, unknown>[] = [];
let mockMemberRows: Record<string, unknown>[] = [];
let mockListedRows: Record<string, unknown>[] = [];
// The organization's own drug list; empty, the built-in one (a draft) is used.
let mockDrugRows: Record<string, unknown>[] = [];
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases/.test(sql)
    ? /COUNT\(\*\)/.test(sql)
      ? [{ n: mockCaseRows.length }]
      : mockCaseRows
    : /FROM case_events /.test(sql)
      ? mockEventRows
      : /FROM case_doses /.test(sql)
        ? mockDoseRows
        : /FROM case_infusion_steps /.test(sql)
          ? mockInfusionRows
        : /FROM missions /.test(sql)
          ? mockMissionRows
          : /FROM team_members /.test(sql)
            ? mockMemberRows
            : /FROM case_list /.test(sql)
              ? mockListedRows
              : sql === require('../../../utils/anesthesia/rows').DRUG_ROWS_SQL
                ? mockDrugRows
                : [],
  error: null,
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
  usePowerSync: () => ({ service: { query: async () => [], execute: async () => undefined }, isInitialized: true }),
  useSyncConnection: () => ({ isConnected: true }),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
let mockBetaFeatures: string[];
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBetaFeatures } }),
}));
// The organization's chosen table of limits: none, unless a test sets one.
let mockLimitTable: LimitTable | null = null;
jest.mock('../../../hooks/useAnesthesiaLimits', () => ({
  useLimitSettings: () => ({ table: mockLimitTable, settings: {}, choice: {}, loading: false }),
}));
const mockMe = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };
const mockWrites = {
  addEvent: jest.fn(async (..._args: unknown[]) => {}),
  addDose: jest.fn(async (..._args: unknown[]) => {}),
  addInfusionStep: jest.fn(async (..._args: unknown[]) => {}),
  signCase: jest.fn(async (..._args: unknown[]) => {}),
  startShortCase: jest.fn(async (..._args: unknown[]) => 'case-new'),
  startCase: jest.fn(async (..._args: unknown[]) => 'case-full'),
};
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => mockMe,
  currentUserId: () => mockMe.id,
  takeCharting: jest.fn(async () => {}),
  addEvent: (...args: unknown[]) => mockWrites.addEvent(...args),
  addDose: (...args: unknown[]) => mockWrites.addDose(...args),
  addInfusionStep: (...args: unknown[]) => mockWrites.addInfusionStep(...args),
  signCase: (...args: unknown[]) => mockWrites.signCase(...args),
  startShortCase: (...args: unknown[]) => mockWrites.startShortCase(...args),
  startCase: (...args: unknown[]) => mockWrites.startCase(...args),
}));
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: require('@firstline/shared/user').CLINICIAN } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
const mockNavigation = { goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
let mockParams: Record<string, unknown> = { caseId: 'case-1' };
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../../components/ui/Tabs', () => {
  const { View } = require('react-native');
  return {
    Tabs: ({ children }: { children: React.ReactNode }) => <View testID="case-tabs">{children}</View>,
    TabsList: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    TabsTrigger: ({ children, value }: { children: React.ReactNode; value: string }) => <View testID={`case-tab-${value}`}>{children}</View>,
  };
});
jest.mock('../../../components/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../components/PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-pdf', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="manual-pdf" /> };
});
jest.mock('../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));
jest.mock('../../../services/paperPages', () => ({ paperPageAddresses: jest.fn(async () => null) }));
// The request sheet behind "Ask for anesthesia" is not opened here.
jest.mock('../../../components/patient-chart/anesthesia/AnesthesiaRequestSheet', () => ({ AnesthesiaRequestSheet: () => null }));

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';
import AnesthesiaCasesScreen from '../AnesthesiaCasesScreen';
import ShortCaseScreen from '../ShortCaseScreen';
import { AnesthesiaChartEntry } from '../../../components/patient-chart/anesthesia/AnesthesiaChartEntry';
import { SHORT_LIMIT_NOTE } from '../../../utils/anesthesia/shortCase';

jest.setTimeout(30_000);

const shortRow = {
  id: 'case-1',
  patient_id: 'patient-1',
  kind: 'short',
  short_kind: 'nerve_block',
  operation: 'Nerve block',
  hospital: 'Ward 3',
  technique: '',
  template_key: '',
  status: 'running',
  charting_user_id: 'user-1',
  charting_user_name: 'Dr Amira Haddad',
  charting_device_id: 'device-1',
  charting_since: '2026-03-03T14:00:00.000Z',
  created_at: '2026-03-03T14:00:00.000Z',
  created_by_name: 'Dr Amira Haddad',
  received_at: '2026-03-03T14:00:01.000Z',
};
const fullRow = {
  id: 'case-2',
  patient_id: 'patient-1',
  operation: 'Tibial nail',
  staffing_mode: 'provider',
  technique: 'Spinal',
  template_key: 'spinal',
  status: 'running',
  charting_user_id: 'user-1',
  charting_user_name: 'Dr Amira Haddad',
  charting_device_id: 'device-1',
  charting_since: '2026-03-03T13:00:00.000Z',
  created_at: '2026-03-03T13:00:00.000Z',
  received_at: '2026-03-03T13:00:01.000Z',
};
const entry = (id: string, at: string, over: Record<string, unknown>) => ({
  id,
  case_id: 'case-1',
  happened_at: at,
  entered_at: at,
  author_id: 'user-1',
  author_name: 'Dr Amira Haddad',
  device_id: 'device-1',
  status: 'final',
  ...over,
});
const started = entry('ev-start', '2026-03-03T14:05:00.000Z', { kind: 'anesthesia_start' });

/** A made-up table with one made-up drug: its ceiling is a test value. */
const TEST_TABLE: LimitTable = {
  id: 'own',
  name: 'Test table',
  source: 'A made-up table for this test.',
  sourceUrl: null,
  notes: [],
  rows: [{ key: 'testocaine', name: 'Testocaine', plain: { mgPerKg: null, maxMg: 10 }, withEpinephrine: null }],
};

async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy());
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
  mockCaseRows = [shortRow];
  mockEventRows = [started];
  mockDoseRows = [];
  mockInfusionRows = [];
  mockMissionRows = [];
  mockMemberRows = [];
  mockListedRows = [];
  mockDrugRows = [];
  mockLimitTable = null;
  mockParams = { caseId: 'case-1' };
  mockQuery.mockClear();
  Object.values(mockWrites).forEach((w) => w.mockClear());
  Object.values(mockNavigation).forEach((n) => n.mockClear());
});

describe('an open short case: one screen', () => {
  it('has no tabs, and the Emergency manual row is the first thing of the part that scrolls', async () => {
    const view = await openCase();
    expect(view.queryByTestId('case-tabs')).toBeNull();
    const scroll = view.getByTestId('anesthesia-summary-view');
    // Inside the scrolling part, so it leaves the screen when the record is scrolled...
    expect(within(scroll).getByTestId('anesthesia-summary-emergency-manual')).toBeTruthy();
    // ...never in the fixed frame, and nothing of the scrolling part is pinned.
    expect(within(view.getByTestId('anesthesia-case-frame-header')).queryByText('Emergency manual')).toBeNull();
    expect(scroll.props.stickyHeaderIndices).toBeUndefined();
    const drawn = JSON.stringify(view.toJSON());
    const order = ['anesthesia-summary-emergency-manual', 'anesthesia-short-facts', 'anesthesia-short-actions', 'anesthesia-missing', 'anesthesia-short-finish', 'anesthesia-sign-record'].map((id) =>
      drawn.indexOf(`"testID":"${id}"`),
    );
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(view.getAllByText('Emergency manual')).toHaveLength(1);
  });

  it('shows kind and place with the record\'s badge and line, and nothing of an operation\'s setup', async () => {
    const view = await openCase();
    expect(view.getByTestId('anesthesia-beta-line')).toBeTruthy();
    expect(view.getByText('Built from research. Not yet reviewed by an anesthesiologist.')).toBeTruthy();
    const facts = within(view.getByTestId('anesthesia-short-facts'));
    expect(facts.getByText('Short case: Nerve block')).toBeTruthy();
    expect(facts.getByText('In review')).toBeTruthy();
    expect(facts.getByText('Where: Ward 3')).toBeTruthy();
    expect(facts.getByText(/^Started: \d\d:\d\d$/)).toBeTruthy();
    expect(facts.getByText('Ended: not charted')).toBeTruthy();
    for (const gone of ['Monitors', /^Technique:/, /^Template:/, 'Hand over', 'Next step']) expect(view.queryByText(gone)).toBeNull();
    expect(view.queryByTestId('anesthesia-summary-staffing')).toBeNull();
  });

  it('lists the short Missing list only, marked as a draft', async () => {
    const view = await openCase();
    const missing = within(view.getByTestId('anesthesia-missing'));
    expect(missing.getByText('Missing (3)')).toBeTruthy();
    for (const line of ['No end time', 'No dose charted', 'No note']) expect(missing.getByText(line)).toBeTruthy();
    // What a full case would also be asked is not asked here.
    for (const line of ['No weight on the chart', /no reason given for not using it/, /not done$/]) expect(missing.queryByText(line)).toBeNull();
    expect(view.getByTestId('anesthesia-short-missing-note').props.children).toBe("The short case's list: draft, not yet checked by a clinician.");
  });

  it('a place that was not typed reads as not recorded', async () => {
    mockCaseRows = [{ ...shortRow, hospital: null }];
    const view = await openCase();
    expect(view.getByText('Where: not recorded')).toBeTruthy();
  });

  it('Finish charts the end time, once, at the time shown; nothing is charted before the tap', async () => {
    const view = await openCase();
    expect(mockWrites.addEvent).not.toHaveBeenCalled();
    const before = Date.now();
    fireEvent.press(view.getByTestId('anesthesia-short-finish'));
    expect(mockWrites.addEvent).toHaveBeenCalledTimes(1);
    const [c, kind, at] = mockWrites.addEvent.mock.calls[0] as [{ id: string }, string, number];
    expect(c.id).toBe('case-1');
    expect(kind).toBe('anesthesia_end');
    expect(at).toBeGreaterThanOrEqual(before - 2000);
    expect(at).toBeLessThanOrEqual(Date.now());
  });

  it('once the end is charted Finish is gone and the end shows; the buttons stay until the record is signed', async () => {
    mockCaseRows = [{ ...shortRow, status: 'recovery' }];
    mockEventRows = [started, entry('ev-end', '2026-03-03T14:30:00.000Z', { kind: 'anesthesia_end' })];
    const view = await openCase();
    expect(view.queryByTestId('anesthesia-short-finish')).toBeNull();
    expect(view.getByText(/^Ended: \d\d:\d\d$/)).toBeTruthy();
    expect(view.getByTestId('anesthesia-short-dose')).toBeTruthy();
    expect(view.getByText('Missing (2)')).toBeTruthy();
  });

  it('Sign record says what is missing and signs the case', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-sign-record'));
    expect(view.getByText('3 things are missing. The record can still be signed.')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-confirm-sign'));
    });
    expect(mockWrites.signCase).toHaveBeenCalledWith('case-1');
  });

  it('a signed short case takes a late note only', async () => {
    mockCaseRows = [{ ...shortRow, status: 'signed', signed_at: '2026-03-03T15:00:00.000Z', signed_by_name: 'Dr Amira Haddad' }];
    const view = await openCase();
    expect(view.queryByTestId('anesthesia-short-actions')).toBeNull();
    expect(view.queryByTestId('anesthesia-short-finish')).toBeNull();
    expect(view.getByTestId('anesthesia-add-late-note')).toBeTruthy();
    expect(view.getByText('Short case: Nerve block')).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('while someone else charts it, it is read only', async () => {
    mockCaseRows = [{ ...shortRow, charting_user_id: 'user-2', charting_user_name: 'Dr Sami Nasser', charting_device_id: 'device-2' }];
    const view = await openCase();
    expect(view.queryByTestId('anesthesia-short-actions')).toBeNull();
    expect(view.queryByTestId('anesthesia-short-finish')).toBeNull();
    expect(view.queryByTestId('anesthesia-sign-record')).toBeNull();
    expect(view.getByText('Short case: Nerve block')).toBeTruthy();
  });

  it('the round form offers every field, though the case stores no answer about equipment', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-short-round'));
    for (const field of ['Pulse', 'Systolic', 'Diastolic', 'SpO2', 'Temperature']) expect(view.getAllByText(new RegExp(`^${field}`)).length).toBeGreaterThan(0);
  });

  it('the dose form opens on the drug list, with no words about a template', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-short-dose'));
    expect(view.getByTestId('anesthesia-dose-panel')).toBeTruthy();
    expect(view.queryByText(/From the template/)).toBeNull();
    expect(view.queryByText('Drug list…')).toBeNull();
    expect(view.getAllByLabelText(/^Drug list: /).length).toBeGreaterThan(3);
    // Nothing is filled in for the person.
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
  });
});

describe('a short case with a drip that was never stopped', () => {
  // A made-up drug; 7 ml/h is a test value.
  const drip = entry('drip-1', '2026-03-03T14:10:00.000Z', { infusion_id: 'drip-1', step: 'start', drug: 'Test drug A', rate: 7, rate_unit: 'ml/h' });
  const ended = entry('ev-end', '2026-03-03T14:30:00.000Z', { kind: 'anesthesia_end' });
  const note = entry('ev-note', '2026-03-03T14:20:00.000Z', { kind: 'note', detail: 'Made-up note' });
  const noStop = /^Test drug A drip: no stop charted, started \d\d:\d\d$/;

  it('while the case runs the drip reads as running and is no gap', async () => {
    mockEventRows = [started, note];
    mockInfusionRows = [drip];
    const view = await openCase();
    expect(view.getByTestId('anesthesia-running-drips-title').props.children).toBe('Drips running');
    expect(view.getByTestId('anesthesia-drip-line-drip-1').props.children).toMatch(/^Test drug A · 7 ml\/h · running /);
    expect(within(view.getByTestId('anesthesia-missing')).queryByText(noStop)).toBeNull();
  });

  it('finished: the Missing list names it, Sign says so, and the drip no longer reads "running"', async () => {
    mockCaseRows = [{ ...shortRow, status: 'recovery' }];
    mockEventRows = [started, note, ended];
    mockInfusionRows = [drip];
    const view = await openCase();
    const missing = within(view.getByTestId('anesthesia-missing'));
    expect(missing.getByText('Missing (1)')).toBeTruthy();
    expect(missing.getByText(noStop)).toBeTruthy();
    // Still the draft it is.
    expect(view.getByTestId('anesthesia-short-missing-note')).toBeTruthy();
    expect(view.getByTestId('anesthesia-running-drips-title').props.children).toBe('Drips');
    expect(view.getByTestId('anesthesia-drip-line-drip-1').props.children).toMatch(noStop);
    expect(view.queryByText(/running \d/)).toBeNull();
    // A gap does not hold the signature back, and the stop stays a person's to chart.
    expect(view.getByTestId('anesthesia-drip-stop-drip-1')).toBeTruthy();
    fireEvent.press(view.getByTestId('anesthesia-sign-record'));
    expect(view.getByText('1 thing is missing. The record can still be signed.')).toBeTruthy();
    expect(view.queryByText('Nothing is missing.')).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-confirm-sign'));
    });
    expect(mockWrites.signCase).toHaveBeenCalledWith('case-1');
    // Nothing was charted for the person: no stop entry, no end, no total.
    expect(mockWrites.addInfusionStep).not.toHaveBeenCalled();
    expect(mockWrites.addEvent).not.toHaveBeenCalled();
  });

  it('signed: it reads that no stop was charted, with no minutes, whatever the time is now', async () => {
    mockCaseRows = [{ ...shortRow, status: 'signed', signed_at: '2026-03-03T15:00:00.000Z', signed_by_name: 'Dr Amira Haddad' }];
    mockEventRows = [started, note, ended];
    mockInfusionRows = [drip];
    const view = await openCase();
    expect(view.getByTestId('anesthesia-running-drips-title').props.children).toBe('Drips');
    expect(view.getByTestId('anesthesia-drip-line-drip-1').props.children).toMatch(noStop);
    expect(view.queryByText(/running \d/)).toBeNull();
    expect(within(view.getByTestId('anesthesia-missing')).getByText(noStop)).toBeTruthy();
    expect(view.queryByTestId('anesthesia-drip-stop-drip-1')).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
  });
});

describe('the drug list of a short case\'s forms', () => {
  const DRAFT_MARK = 'Draft, not yet checked by a clinician.';
  // One made-up drug of an organization's own list.
  const OWN_DRUG = { id: 'drug-1', key: 'testocaine', name: 'Testocaine', unit: 'mg', route: 'Local', active: 1, antibiotic: 0, controlled: 0, position: 1 };

  it('the dose form marks the built-in list a draft, and an organization\'s own list not', async () => {
    const builtIn = await openCase();
    fireEvent.press(builtIn.getByTestId('anesthesia-short-dose'));
    expect(builtIn.getByLabelText('Drug list: Lidocaine')).toBeTruthy();
    expect(builtIn.getByText(DRAFT_MARK)).toBeTruthy();
    // No template on a short case, so nothing says "From the template".
    expect(builtIn.queryByText(/From the template/)).toBeNull();
    builtIn.unmount();

    mockDrugRows = [OWN_DRUG];
    const own = await openCase();
    fireEvent.press(own.getByTestId('anesthesia-short-dose'));
    expect(own.getByLabelText('Drug list: Testocaine')).toBeTruthy();
    expect(own.queryByText(DRAFT_MARK)).toBeNull();
  });

  it('the drip form marks the built-in list a draft, and an organization\'s own list not', async () => {
    const builtIn = await openCase();
    fireEvent.press(builtIn.getByTestId('anesthesia-short-drip'));
    expect(builtIn.getByLabelText('Drug list: Propofol')).toBeTruthy();
    expect(builtIn.getByText(DRAFT_MARK)).toBeTruthy();
    expect(builtIn.queryByText(/From the template/)).toBeNull();
    builtIn.unmount();

    mockDrugRows = [OWN_DRUG];
    const own = await openCase();
    fireEvent.press(own.getByTestId('anesthesia-short-drip'));
    expect(own.getByLabelText('Drug list: Testocaine')).toBeTruthy();
    expect(own.queryByText(DRAFT_MARK)).toBeNull();
  });
});

describe('the limit check on a short case', () => {
  it('without a chosen table there is no check and no sentence about one', async () => {
    const view = await openCase();
    expect(view.queryByTestId('anesthesia-short-limit-note')).toBeNull();
  });

  it('with a table the screen says the check counts this short case only', async () => {
    mockLimitTable = TEST_TABLE;
    const view = await openCase();
    expect(view.getByTestId('anesthesia-short-limit-note').props.children).toBe(SHORT_LIMIT_NOTE);
    expect(SHORT_LIMIT_NOTE).toBe('The limit check counts the doses of this short case only.');
  });

  it('a block that passes the limit asks "Save anyway?" once, with that sentence, and then saves', async () => {
    mockLimitTable = TEST_TABLE;
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-short-dose'));
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'Testocaine');
    for (const key of ['1', '1']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    fireEvent.press(view.getByLabelText('Unit: mg'));
    fireEvent.press(view.getByLabelText('Route: Local'));
    expect(view.getByTestId('anesthesia-dose-limit-note').props.children).toBe(SHORT_LIMIT_NOTE);
    fireEvent.press(view.getByTestId('anesthesia-save-dose'));
    expect(mockWrites.addDose).not.toHaveBeenCalled();
    expect(view.getByTestId('anesthesia-over-limit-question').props.children).toBe('This takes testocaine to 110% of the limit in your table. Save anyway?');
    expect(view.getByTestId('anesthesia-over-limit-note').props.children).toBe(SHORT_LIMIT_NOTE);
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-save-anyway'));
    });
    expect(mockWrites.addDose).toHaveBeenCalledTimes(1);
    expect(mockWrites.addDose.mock.calls[0][1]).toMatchObject({ drug: 'Testocaine', dose: 11, unit: 'mg', route: 'Local' });
  });

  it('a dose under the limit saves with one tap on Save, and is never asked about', async () => {
    mockLimitTable = TEST_TABLE;
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-short-dose'));
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'Testocaine');
    fireEvent.press(view.getByLabelText('Key 4'));
    fireEvent.press(view.getByLabelText('Unit: mg'));
    fireEvent.press(view.getByLabelText('Route: Local'));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-save-dose'));
    });
    expect(view.queryByTestId('anesthesia-over-limit-question')).toBeNull();
    expect(mockWrites.addDose).toHaveBeenCalledTimes(1);
  });
});

describe('a full case after this work', () => {
  it('keeps its tabs and its summary, and draws nothing of a short case', async () => {
    mockCaseRows = [{ ...fullRow, id: 'case-1' }];
    mockEventRows = [];
    mockLimitTable = TEST_TABLE;
    const view = await openCase();
    expect(view.getByTestId('case-tabs')).toBeTruthy();
    expect(view.getByTestId('case-tab-now')).toBeTruthy();
    expect(view.getByTestId('anesthesia-now-view')).toBeTruthy();
    expect(view.getByText('Hand over')).toBeTruthy();
    for (const id of ['anesthesia-short-facts', 'anesthesia-short-actions', 'anesthesia-short-finish', 'anesthesia-short-limit-note', 'anesthesia-short-missing-note']) {
      expect(view.queryByTestId(id)).toBeNull();
    }
  });
});

describe('the screen that starts a short case', () => {
  const openStart = async () => {
    mockParams = { patientId: 'patient-1' };
    const view = render(<ShortCaseScreen />);
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  };

  describe('typing where it is done, with the keyboard up', () => {
    type Handler = (e: KeyboardEvent) => void;
    type Measure = (cb: (x: number, y: number, w: number, h: number) => void) => void;
    let handlers: Record<string, Handler[]>;
    const nativeMeasure = jest.requireActual('react-native/jest/MockNativeMethods').default.measureInWindow as jest.Mock;

    beforeEach(() => {
      handlers = {};
      jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: Handler) => {
        (handlers[name] ??= []).push(handler);
        return { remove: () => (handlers[name] = handlers[name].filter((h) => h !== handler)) };
      }) as unknown as typeof Keyboard.addListener);
    });
    afterEach(() => {
      nativeMeasure.mockReset();
      jest.restoreAllMocks();
    });

    it('the Where field and the Start button after it are scrolled above the keyboard', async () => {
      const view = await openStart();
      // The view that is kept in sight holds the field, the start time and the button that starts.
      const kept = within(view.getByTestId('anesthesia-short-where-to-start'));
      expect(kept.getByTestId('anesthesia-short-where')).toBeTruthy();
      expect(kept.getByTestId('anesthesia-short-start-button')).toBeTruthy();
      // It is part of what scrolls: nothing is fixed in place but "Hide keyboard", while the keyboard is up.
      expect(within(view.getByTestId('anesthesia-form-body')).getByTestId('anesthesia-short-start-button')).toBeTruthy();
      expect(view.queryByTestId('anesthesia-form-footer')).toBeNull();

      // As on a phone: the form shows 100 to 400 pt above the keyboard; the field sits at 500 pt,
      // under the keyboard, and the Start button ends at 750 pt.
      const frames: Record<string, { y: number; height: number }> = {
        'anesthesia-form-body': { y: 100, height: 300 },
        'anesthesia-short-where-to-start': { y: 500, height: 250 },
      };
      nativeMeasure.mockImplementation(function (this: { props?: { testID?: string } }, cb: Parameters<Measure>[0]) {
        const f = frames[this?.props?.testID ?? ''] ?? { y: 0, height: 800 };
        cb(0, f.y, 375, f.height);
      });
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureInWindow: ((cb) => cb(0, 500, 340, 48)) as Measure } as never);
      const scrollTo = jest.fn();
      const body = view.UNSAFE_getAllByType(ScrollView).find((s) => s.props.testID === 'anesthesia-short-start')!;
      (body.instance as unknown as { scrollTo: jest.Mock }).scrollTo = scrollTo;

      const shown = { endCoordinates: { screenX: 0, screenY: 400, width: 400, height: 300 }, duration: 0, easing: 'keyboard' } as unknown as KeyboardEvent;
      // iOS says where the keyboard is going, Android where it is: whichever this run listens for.
      act(() => ['keyboardWillChangeFrame', 'keyboardDidShow'].forEach((name) => (handlers[name] ?? []).forEach((h) => h(shown))));
      expect(view.getByTestId('anesthesia-hide-keyboard')).toBeTruthy();
      // 750 - (400 - 12): the button's lower edge comes to the form's; the field (top 500) is then at 138, in sight.
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 362, animated: true }));
      // What was typed is kept as typed.
      fireEvent.changeText(view.getByTestId('anesthesia-short-where'), 'Ward 3');
      expect(view.getByTestId('anesthesia-short-where').props.value).toBe('Ward 3');
    });
  });

  it('offers the shared kinds, marked as a draft, with nothing chosen', async () => {
    const view = await openStart();
    expect(view.getByTestId('anesthesia-beta-line')).toBeTruthy();
    expect(view.getByTestId('anesthesia-short-start-badge')).toBeTruthy();
    expect(view.getByText('Draft, not yet checked by a clinician.')).toBeTruthy();
    const labels = ['Airway help', 'Nerve block', 'Line placement', 'Sedation outside the operating room', 'Epidural or pain procedure', 'Other'];
    for (const label of labels) expect(view.getByLabelText(label).props.accessibilityState).toEqual({ selected: false });
    expect(view.getByTestId('anesthesia-short-where').props.value).toBe('');
    // The manual's row is the first thing of the part that scrolls.
    const scroll = view.getByTestId('anesthesia-short-start');
    expect(within(scroll).getByTestId('anesthesia-short-start-emergency-manual')).toBeTruthy();
    expect(scroll.props.stickyHeaderIndices).toBeUndefined();
  });

  it('without a kind it says so and starts nothing', async () => {
    const view = await openStart();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    expect(within(view.getByTestId('anesthesia-short-start-error')).getByText('Choose what the short case is for.')).toBeTruthy();
    expect(mockWrites.startShortCase).not.toHaveBeenCalled();
    expect(mockNavigation.replace).not.toHaveBeenCalled();
  });

  it('starts with the kind, the place and the confirmed time, then opens the case', async () => {
    const view = await openStart();
    fireEvent.press(view.getByLabelText('Nerve block'));
    fireEvent.changeText(view.getByTestId('anesthesia-short-where'), 'Ward 3');
    fireEvent.press(view.getByTestId('anesthesia-earlier'));
    fireEvent.press(view.getByText('5 min earlier'));
    const before = Date.now();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    expect(mockWrites.startShortCase).toHaveBeenCalledTimes(1);
    const [patientId, value, at] = mockWrites.startShortCase.mock.calls[0] as [string, unknown, number];
    expect(patientId).toBe('patient-1');
    expect(value).toEqual({ shortKind: 'nerve_block', where: 'Ward 3' });
    // On no mission that is still open: nothing was asked, and the case names none.
    expect(view.queryByText('Which mission is this case on?')).toBeNull();
    expect(mockWrites.startShortCase.mock.calls[0][3]).toBeNull();
    // Five minutes before the moment the form read the clock.
    expect(before - at).toBeGreaterThanOrEqual(5 * 60_000 - 1000);
    expect(before - at).toBeLessThan(6 * 60_000 + 1000);
    expect(mockNavigation.replace).toHaveBeenCalledWith('AnesthesiaCase', { caseId: 'case-new' });
    // Never a full case, and no other write.
    expect(mockWrites.startCase).not.toHaveBeenCalled();
    expect(mockWrites.addEvent).not.toHaveBeenCalled();
    expect(mockWrites.addDose).not.toHaveBeenCalled();
  });

  it('the header above the form stops growing at the largest standard text size', async () => {
    const view = await openStart();
    expect(view.getByTestId('anesthesia-short-start-title').props.maxFontSizeMultiplier).toBe(1.35);
    expect(view.getByTestId('anesthesia-short-start-badge').props.maxFontSizeMultiplier).toBe(1.35);
  });

  it('a patient planned on one mission: one line names it, and the case goes on it', async () => {
    mockMissionRows = [{ id: 'mission-1', name: 'Test Mission North', status: 'active' }];
    mockListedRows = [{ mission_id: 'mission-1', status: 'planned', cancelled_at: null }];
    const view = await openStart();
    expect(view.getByTestId('anesthesia-short-mission-line').props.children).toMatch(/^This case goes on .*Test Mission North.*, the mission this patient is planned on\.$/);
    expect(view.queryByText('Which mission is this case on?')).toBeNull();
    fireEvent.press(view.getByLabelText('Line placement'));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    expect(mockWrites.startShortCase.mock.calls[0][3]).toBe('mission-1');
  });

  it('a patient planned on none: the person picks a mission of theirs or none, and nothing is picked for them', async () => {
    mockMissionRows = [
      { id: 'mission-1', name: 'Test Mission North', status: 'active' },
      { id: 'mission-2', name: 'Test Mission South', status: 'active' },
      { id: 'mission-3', name: 'Test Mission Done', status: 'completed' },
    ];
    mockMemberRows = [
      { mission_id: 'mission-1', user_id: 'user-1', kind: 'mission', left_at: null },
      { mission_id: 'mission-3', user_id: 'user-1', kind: 'mission', left_at: null },
      { mission_id: 'mission-2', user_id: 'user-9', kind: 'mission', left_at: null },
    ];
    const view = await openStart();
    expect(view.getByText('Which mission is this case on?')).toBeTruthy();
    expect(view.getByLabelText('Mission: Test Mission North').props.accessibilityState).toEqual({ selected: false });
    expect(view.getByLabelText('Mission: No mission').props.accessibilityState).toEqual({ selected: false });
    // Not the person's own mission, and not a completed one.
    expect(view.queryByLabelText('Mission: Test Mission South')).toBeNull();
    expect(view.queryByLabelText('Mission: Test Mission Done')).toBeNull();

    // Unanswered, with no kind either: both are asked for, the mission first, and nothing starts.
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    const drawn = JSON.stringify(view.toJSON());
    expect(drawn.indexOf('Say which mission this case is on.')).toBeGreaterThan(0);
    expect(drawn.indexOf('Choose what the short case is for.')).toBeGreaterThan(drawn.indexOf('Say which mission this case is on.'));
    expect(mockWrites.startShortCase).not.toHaveBeenCalled();

    fireEvent.press(view.getByLabelText('Sedation outside the operating room'));
    fireEvent.press(view.getByLabelText('Mission: Test Mission North'));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    expect(mockWrites.startShortCase).toHaveBeenCalledTimes(1);
    expect(mockWrites.startShortCase.mock.calls[0][1]).toEqual({ shortKind: 'sedation_elsewhere', where: null });
    expect(mockWrites.startShortCase.mock.calls[0][3]).toBe('mission-1');
  });

  it('"No mission" is an answer: the case starts and names none', async () => {
    mockMissionRows = [{ id: 'mission-1', name: 'Test Mission North', status: 'active' }];
    mockMemberRows = [{ mission_id: 'mission-1', user_id: 'user-1', kind: 'mission', left_at: null }];
    const view = await openStart();
    fireEvent.press(view.getByLabelText('Other'));
    fireEvent.press(view.getByLabelText('Mission: No mission'));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-short-start-button'));
    });
    expect(mockWrites.startShortCase).toHaveBeenCalledTimes(1);
    expect(mockWrites.startShortCase.mock.calls[0][3]).toBeNull();
  });

  it('with the record switched off it draws no form and runs no query', async () => {
    mockBetaFeatures = [];
    const view = await openStart();
    expect(view.getByTestId('anesthesia-feature-off')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-short-start')).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('where a short case is listed and started from', () => {
  it('the cases list names a short case\'s kind, and lists an operation as before', async () => {
    mockParams = { patientId: 'patient-1' };
    mockCaseRows = [shortRow, fullRow];
    const view = render(<AnesthesiaCasesScreen />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.getByTestId('anesthesia-case-short-kind').props.children).toBe('Short case · Nerve block');
    // The operation's lines: its staffing, its technique and its template.
    expect(view.getByText(/· Anesthesia provider present$/)).toBeTruthy();
    expect(view.getByText(/^Spinal · /)).toBeTruthy();
    expect(view.queryByText(/Staffing not chosen yet/)).toBeNull();
    fireEvent.press(view.getByLabelText(/^Open case: .*Nerve block$/));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('AnesthesiaCase', { caseId: 'case-1' });
  });

  it('the chart\'s bar has Short case right after Start a case, only where the chart offers it', () => {
    const onShort = jest.fn();
    const withShort = render(
      <AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onStartShortCase={onShort} onOpenCases={jest.fn()} />,
    );
    const drawn = JSON.stringify(withShort.toJSON());
    const start = drawn.indexOf('"testID":"anesthesia-start-a-case"');
    const short = drawn.indexOf('"testID":"anesthesia-start-a-short-case"');
    const cases = drawn.indexOf('"testID":"anesthesia-open-cases"');
    expect(start).toBeGreaterThan(0);
    expect(short).toBeGreaterThan(start);
    expect(cases).toBeGreaterThan(short);
    fireEvent.press(withShort.getByTestId('anesthesia-start-a-short-case'));
    expect(onShort).toHaveBeenCalledTimes(1);
    withShort.unmount();

    const without = render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />);
    expect(without.queryByTestId('anesthesia-start-a-short-case')).toBeNull();
    without.unmount();

    mockBetaFeatures = [];
    const off = render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onStartShortCase={onShort} onOpenCases={jest.fn()} />);
    expect(off.toJSON()).toBeNull();
  });
});
