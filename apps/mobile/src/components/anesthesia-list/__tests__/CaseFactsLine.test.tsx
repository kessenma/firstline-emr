// The anesthesia line of the phone's Theatre list and My cases, as the two screens compose it:
// the hook (useAnesthesiaListFacts), the line and the Beta sentence (CaseFactsLine.tsx), inside
// My cases' own card. Held here:
// - Beta feature off: nothing drawn, no query, no request;
// - a list with no running or recovering case: no query, no request;
// - a record this phone holds: its line comes from the phone's rows with no request, also
//   without a connection, in the shared words;
// - a chart this phone does not hold: no query names its case; the server is asked once, only
//   with a connection, for the list the screen shows (a mission's, or the person's own);
// - without a connection, with a refusal or with a failed request such a case has no line, and
//   nothing says "none" or shows an error;
// - the server's answer is drawn as it came: a round it left out is not put back;
// - one style for every line whatever its values, nothing in it can be tapped, and the Beta
//   sentence stands once above the cards only while a line shows;
// - in My cases' card the line stands above the card's own buttons, and a card without facts
//   is drawn exactly as it is without this feature.
// How it looks was seen on a simulator. Made-up people and numbers only.
import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { iso } from '@firstline/shared/anesthesia/testing';
import { leadLabelOf } from '@firstline/shared/my-cases';
import {
  AWAY_CASE,
  AWAY_PATIENT,
  HELD_CASE,
  HELD_PATIENT,
  LEAD_NAME,
  LEAD_USER,
  MISSION_ID,
  NOW_MS,
  awayAnswer,
  heldRows,
  listedCases,
  markerRows,
  otherCases,
  settingsRow,
} from '../../../testing/anesthesiaListRows';
import { BETA_LINE } from '../../../utils/anesthesia/feature';
import { ENTRY_TABLE_NAMES } from '../../../utils/anesthesia/rows';
import { formatClock, type TimePrefs } from '../../../utils/myCases/dayTimes';
import type { CaseItem } from '../../../utils/myCases/list';

type Row = Record<string, unknown>;

let mockBeta: string[] = ['anesthesia_record'];
let mockConnected = true;
let mockHeldCharts: Row[] = [{ id: HELD_PATIENT }];
let mockRows = heldRows();
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  const from = (table: string) => new RegExp(`FROM ${table}\\b`).test(sql);
  const data = /^SELECT id FROM patients WHERE id IN/.test(sql)
    ? mockHeldCharts
    : from('surgical_cases')
      ? mockRows.cases
      : from(ENTRY_TABLE_NAMES.events)
        ? mockRows.events
        : from(ENTRY_TABLE_NAMES.readings)
          ? mockRows.readings
          : from('anesthesia_assessments')
            ? mockRows.assessments
            : from('patients')
              ? mockRows.typedWeights
              : from('mission_anesthesia_settings')
                ? mockRows.missionSettings
                : from('mission_roles')
                  ? markerRows
                  : [];
  return { data, error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
const mockGet = jest.fn(async (_path: string): Promise<{ status: number; data?: unknown }> => ({ status: 200, data: awayAnswer }));
jest.mock('../../../services/api', () => ({
  apiClient: { get: (path: string) => mockGet(path) },
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import { useAnesthesiaListFacts } from '../../../hooks/useAnesthesiaListFacts';
import { CaseCard } from '../../my-cases/parts';
import { CaseFactsNote, caseFactsLine } from '../CaseFactsLine';

const PREFS: TimePrefs = { timeFormat: '24h', timeZoneMode: 'mission', homeTimeZone: null };
const ZONE = 'Asia/Amman';
type Shown = (typeof listedCases)[number] | (typeof otherCases)[number];

/** A screen in small: the hook, the Beta sentence, and each case's line in a plain box. */
const Probe: React.FC<{ shown: readonly Shown[]; mine?: boolean }> = ({ shown, mine = false }) => {
  const facts = useAnesthesiaListFacts({ shown, mine, missionId: MISSION_ID, missionZone: ZONE, prefs: PREFS });
  return (
    <View testID="probe">
      <CaseFactsNote facts={facts} shown={shown} />
      {shown.map((c) => (
        <View key={c.id} testID={`box-${c.id}`}>
          {caseFactsLine(facts, c.id)}
        </View>
      ))}
    </View>
  );
};

const flatText = (node: ReactTestInstance | string): string => (typeof node === 'string' ? node : node.children.map(flatText).join(''));
const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const lineId = (caseId: string) => `anesthesia-facts-${caseId}`;
const settled = () => act(async () => {});
const paramsOf = (pattern: RegExp) => mockQuery.mock.calls.filter(([sql, , o]) => pattern.test(sql) && o?.enabled !== false).flatMap(([, p]) => p ?? []);
const LEAD_LABEL = leadLabelOf([{ userId: LEAD_USER, role: 'anesthesia_lead' }], LEAD_USER);
const ROUND_CLOCK = formatClock(new Date(iso('14:36')), ZONE, '24h');
const held = listedCases.filter((c) => c.id === HELD_CASE);

let nowSpy: jest.SpyInstance;
beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockConnected = true;
  mockHeldCharts = [{ id: HELD_PATIENT }];
  mockRows = heldRows();
  mockQuery.mockClear();
  mockGet.mockReset();
  mockGet.mockImplementation(async () => ({ status: 200, data: awayAnswer }));
  nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW_MS);
});
afterEach(() => nowSpy.mockRestore());

describe('the anesthesia line on the phone’s lists', () => {
  it('Beta feature off: draws nothing, runs no query, sends no request', async () => {
    mockBeta = [];
    const view = render(<Probe shown={listedCases} />);
    await settled();
    expect(view.queryByTestId(lineId(HELD_CASE))).toBeNull();
    expect(view.queryByTestId(lineId(AWAY_CASE))).toBeNull();
    expect(view.queryByTestId('anesthesia-facts-note')).toBeNull();
    expect(mockQuery.mock.calls.filter(([, , o]) => o?.enabled !== false)).toHaveLength(0);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('a list with no running or recovering case: no query, no request, nothing drawn', async () => {
    const view = render(<Probe shown={otherCases} />);
    await settled();
    expect(view.queryAllByText(/charting|missing/)).toHaveLength(0);
    expect(mockQuery.mock.calls.filter(([, , o]) => o?.enabled !== false)).toHaveLength(0);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('a record this phone holds: the line comes from the phone’s rows, with no request', async () => {
    const view = render(<Probe shown={held} />);
    await settled();
    const text = flatText(view.getByTestId(lineId(HELD_CASE)));
    expect(text).toMatch(
      new RegExp(`^42 min since anesthesia start · ${LEAD_NAME} \\(${LEAD_LABEL}\\) charting · \\d+ missing · ASA IV · Airway expected to be difficult · ${ROUND_CLOCK} · 121/77 · pulse 81 · SpO2 97 · 6 min ago$`),
    );
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('the same line without a connection', async () => {
    mockConnected = false;
    const view = render(<Probe shown={held} />);
    await settled();
    expect(flatText(view.getByTestId(lineId(HELD_CASE)))).toContain('121/77 · pulse 81 · SpO2 97 · 6 min ago');
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('the mission’s setting off: the held case’s line has no round', async () => {
    mockRows = heldRows({ missionSettings: [settingsRow(0)] });
    const view = render(<Probe shown={held} />);
    await settled();
    const text = flatText(view.getByTestId(lineId(HELD_CASE)));
    expect(text).toContain('ASA IV');
    expect(text).not.toMatch(/121\/77|pulse|SpO2|ago/);
  });

  it('a chart this phone does not hold: no query names its case, and the server is asked once', async () => {
    const view = render(<Probe shown={listedCases} />);
    await waitFor(() => expect(view.queryByTestId(lineId(AWAY_CASE))).not.toBeNull());
    // Its patient is named only in the question "which of these charts are on this phone".
    expect(paramsOf(/^SELECT id FROM patients WHERE id IN/)).toEqual(expect.arrayContaining([HELD_PATIENT, AWAY_PATIENT]));
    const others = paramsOf(/^(?!SELECT id FROM patients WHERE id IN)/);
    expect(others).not.toContain(AWAY_CASE);
    expect(others).not.toContain(AWAY_PATIENT);
    expect(others).toEqual(expect.arrayContaining([HELD_CASE, HELD_PATIENT]));
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith(`/api/anesthesia/list-facts?missionId=${MISSION_ID}&from=2026-03-03&to=2026-03-03`);
    // Drawn as it came: the server left the round out, and it is not put back.
    expect(flatText(view.getByTestId(lineId(AWAY_CASE)))).toBe('72 min since anesthesia start · Dr Sami Made-up charting · Nothing missing');
    expect(flatText(view.getByTestId(lineId(HELD_CASE)))).toContain('6 min ago');
  });

  it('My cases asks for the person’s own cases', async () => {
    render(<Probe shown={listedCases} mine />);
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(mockGet).toHaveBeenCalledWith('/api/anesthesia/list-facts?mine=1&from=2026-03-03&to=2026-03-03');
    await settled();
  });

  it('without a connection: no request, no line for that case, nothing said about it', async () => {
    mockConnected = false;
    const view = render(<Probe shown={listedCases} />);
    await settled();
    expect(mockGet).not.toHaveBeenCalled();
    expect(view.getByTestId(`box-${AWAY_CASE}`).children).toHaveLength(0);
    expect(view.queryAllByText(/none|no record|error|could not|offline/i)).toHaveLength(0);
    expect(view.queryByTestId(lineId(HELD_CASE))).not.toBeNull();
  });

  it.each([
    ['a refusal', async () => ({ status: 404, data: { error: 'Mission Not Found' } })],
    ['no answer from the server', async () => ({ status: 0 })],
    ['a request that throws', async () => Promise.reject(new Error('made-up failure'))],
    ['an answer of another shape', async () => ({ status: 200, data: { cases: 'nothing' } })],
  ])('%s: no line for that case and no error shown', async (_name, answer) => {
    mockGet.mockImplementation(answer as never);
    const view = render(<Probe shown={listedCases} />);
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    await settled();
    expect(view.getByTestId(`box-${AWAY_CASE}`).children).toHaveLength(0);
    expect(view.queryAllByText(/none|no record|error|could not|not found|failure/i)).toHaveLength(0);
    expect(view.queryByTestId(lineId(HELD_CASE))).not.toBeNull();
  });

  it('a chart that is held but whose record has not arrived is asked of the server, not guessed', async () => {
    mockRows = heldRows({ cases: [] });
    const view = render(<Probe shown={held} />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    await settled();
    expect(view.queryByTestId(lineId(HELD_CASE))).toBeNull();
  });

  it('an answer to another list’s question is not drawn while the new one is awaited', async () => {
    const view = render(<Probe shown={listedCases} />);
    await waitFor(() => expect(view.queryByTestId(lineId(AWAY_CASE))).not.toBeNull());
    mockGet.mockImplementation(() => new Promise(() => {}));
    view.rerender(<Probe shown={listedCases} mine />);
    await settled();
    expect(mockGet).toHaveBeenLastCalledWith('/api/anesthesia/list-facts?mine=1&from=2026-03-03&to=2026-03-03');
    expect(view.queryByTestId(lineId(AWAY_CASE))).toBeNull();
    expect(view.queryByTestId(lineId(HELD_CASE))).not.toBeNull();
  });

  it('one style whatever the values, and nothing in a line can be tapped', async () => {
    const view = render(<Probe shown={listedCases} />);
    await waitFor(() => expect(view.queryByTestId(lineId(AWAY_CASE))).not.toBeNull());
    const a = view.getByTestId(lineId(HELD_CASE));
    const b = view.getByTestId(lineId(AWAY_CASE));
    expect(flat(a.props.style)).toEqual(flat(b.props.style));
    for (const part of a.findAllByType(Text).slice(1)) expect(part.props.style).toBeUndefined();
    const probe = view.getByTestId('probe');
    expect(probe.findAllByType(Pressable)).toHaveLength(0);
    expect(probe.findAllByType(TouchableOpacity)).toHaveLength(0);
    expect(a.props.onPress).toBeUndefined();
  });

  it('the Beta sentence stands once above the cards, only while a line shows', async () => {
    const view = render(<Probe shown={held} />);
    await settled();
    expect(view.getAllByText(BETA_LINE)).toHaveLength(1);
    mockBeta = [];
    view.rerender(<Probe shown={held} />);
    await settled();
    expect(view.queryByText(BETA_LINE)).toBeNull();
  });
});

describe('inside My cases’ own card', () => {
  const item = (id: string, status: CaseItem['status']): CaseItem => ({
    id,
    patientId: HELD_PATIENT,
    missionId: MISSION_ID,
    operation: 'Made-up wound washout',
    hospital: null,
    status,
    plannedOn: '2026-03-03',
    room: 'Room 1',
    listPosition: 1,
    plannedMinutes: 45,
    standby: false,
    confirmedAt: null,
    confirmedByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdById: null,
    createdAt: iso('08:00'),
    startedAt: status === 'planned' ? null : iso('13:55'),
    initials: 'M.U.',
    patientName: 'Made Up',
    patientStatus: null,
    assignments: [],
    openCalls: [],
    gaps: [],
    toConfirm: false,
    inDraft: false,
    newInDraft: false,
  });
  const Cards: React.FC<{ withLine: boolean }> = ({ withLine }) => {
    const items = [item(HELD_CASE, 'running'), item('case-planned', 'planned')];
    const facts = useAnesthesiaListFacts({ shown: items, mine: false, missionId: MISSION_ID, missionZone: ZONE, prefs: PREFS });
    return (
      <View>
        {items.map((i) => (
          <CaseCard key={i.id} item={i} userId="user-1" testID={`card-${i.id}`}>
            {withLine ? caseFactsLine(facts, i.id) : null}
            <Text testID={`actions-${i.id}`}>the card’s own buttons</Text>
          </CaseCard>
        ))}
      </View>
    );
  };

  it('the line stands in the card above the card’s own buttons', async () => {
    const view = render(<Cards withLine />);
    await settled();
    const card = view.getByTestId(`card-${HELD_CASE}`);
    const order = card.findAll((n) => n.props.testID === lineId(HELD_CASE) || n.props.testID === `actions-${HELD_CASE}`).map((n) => n.props.testID);
    expect([...new Set(order)]).toEqual([lineId(HELD_CASE), `actions-${HELD_CASE}`]);
  });

  it('a card without facts is drawn exactly as without this feature', async () => {
    const withLine = render(<Cards withLine />);
    await settled();
    const without = render(<Cards withLine={false} />);
    await settled();
    const planned = (view: ReturnType<typeof render>) => {
      const card = view.getByTestId('card-case-planned');
      const boxes = card.findAll(() => true).map((n) => [typeof n.type === 'string' ? n.type : '', JSON.stringify(flat(n.props.style)), n.props.testID ?? ''].join('|'));
      return `${boxes.join('\n')}\n${flatText(card)}`;
    };
    expect(planned(withLine)).toBe(planned(without));
    expect(withLine.queryByTestId(lineId('case-planned'))).toBeNull();
  });

  it('My cases’ parts file names nothing of the line (it only takes children)', () => {
    const parts = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'my-cases', 'parts.tsx'), 'utf8') as string;
    expect(parts).not.toMatch(/anesthesia-list|CaseFactsLine|useAnesthesiaListFacts|listFacts/);
  });
});
