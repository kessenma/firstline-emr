// The one gate, at the level where queries run: with the organization's beta feature off, no
// query of the anesthesia record is started, on the patient chart or on a screen left open.
// With it on, the screens read the synced tables and nothing named proto_.
import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

let mockBetaFeatures: string[] | undefined;
jest.mock('../useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures ? { betaFeatures: mockBetaFeatures } : {} }),
}));

// Every read of the record goes through usePowerSyncQuery: one mock sees them all.
const mockQuery = jest.fn((..._args: unknown[]) => ({ data: [], error: null }));
jest.mock('../powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-1', name: 'Dr Test', deviceId: 'device-1' }),
}));
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
}));
jest.mock('../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});

import { AnesthesiaChartEntry } from '../../components/patient-chart/anesthesia/AnesthesiaChartEntry';
import { AnesthesiaScreen } from '../../screens/anesthesia/anesthesiaScreen';
import { useAnesthesiaCase, useAnesthesiaCases, useAnesthesiaLists, useChartFacts } from '../useAnesthesiaCase';
import { useLimitSettings } from '../useAnesthesiaLimits';
import { BETA_LINE, FEATURE_OFF_SCREEN } from '../../utils/anesthesia/feature';

/** What a case screen reads: the case, its lists, the limit table, the chart facts. */
const Reads: React.FC = () => {
  useAnesthesiaCase('case-1');
  useAnesthesiaCases('patient-1');
  useAnesthesiaLists();
  useLimitSettings();
  useChartFacts('patient-1');
  return <Text>the record</Text>;
};

const screen = () => render(<AnesthesiaScreen onBack={jest.fn()}>{() => <Reads />}</AnesthesiaScreen>);
const chart = () => render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />);
const tablesRead = () => mockQuery.mock.calls.map(([sql]) => /FROM (\w+)/.exec(String(sql))?.[1]);

beforeEach(() => {
  mockBetaFeatures = undefined;
  mockQuery.mockClear();
});

describe('feature off', () => {
  it('the patient chart starts no anesthesia query', () => {
    expect(chart().toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('a screen of the record draws a sentence and a way back, and starts no query', () => {
    const { getByText, queryByText } = screen();
    expect(getByText(FEATURE_OFF_SCREEN)).toBeTruthy();
    expect(getByText('Back')).toBeTruthy();
    expect(queryByText('the record')).toBeNull();
    expect(queryByText(BETA_LINE)).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('another feature being on does not open it', () => {
    mockBetaFeatures = ['something_else'];
    screen();
    chart();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('the hooks themselves run nothing when told the feature is off', () => {
    const Off: React.FC = () => {
      useAnesthesiaCase('case-1', false);
      useAnesthesiaCases('patient-1', false);
      useAnesthesiaLists(false);
      useLimitSettings(false);
      return null;
    };
    render(<Off />);
    expect(mockQuery).toHaveBeenCalled();
    for (const [, , options] of mockQuery.mock.calls) expect(options).toEqual({ enabled: false });
  });
});

describe('feature on', () => {
  beforeEach(() => {
    mockBetaFeatures = ['anesthesia_record'];
  });

  it('the chart counts this patient’s cases in the synced table', () => {
    expect(chart().getByText('Start a case')).toBeTruthy();
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, params, options] = mockQuery.mock.calls[0];
    expect(sql).toBe('SELECT COUNT(*) AS n FROM surgical_cases WHERE patient_id = ?');
    expect(params).toEqual(['patient-1']);
    expect(options).toEqual({ enabled: true });
  });

  it('a screen carries the Beta line and reads the synced tables, the held refusals, and no prototype table', () => {
    const { getByText } = screen();
    expect(getByText(BETA_LINE)).toBeTruthy();
    expect(getByText('the record')).toBeTruthy();
    const tables = tablesRead();
    for (const table of [
      'surgical_cases', 'case_staff', 'case_events', 'case_doses', 'case_fluids', 'case_readings', 'case_checklist',
      'case_controlled_drugs', 'case_templates', 'drug_list', 'la_limit_tables', 'anesthesia_unsent',
    ]) {
      expect(tables).toContain(table);
    }
    expect(tables.filter((t) => t?.startsWith('proto_'))).toEqual([]);
    // The limit table comes from the synced rows, not from device storage.
    expect(mockQuery.mock.calls.some(([sql]) => sql === 'SELECT * FROM la_limit_tables')).toBe(true);
  });
});
