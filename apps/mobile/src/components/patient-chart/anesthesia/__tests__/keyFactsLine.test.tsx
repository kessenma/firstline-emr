// The assessment's key facts on an open case (KeyFactsLine.tsx, drawn inside CaseHeader.tsx).
// Held here, as jest can see it:
// - the line is the shared rule's words, under the web's label, and it is drawn only when the
//   screen hands one over;
// - it sits inside the header box of the Now and Watcher tabs, which is part of what scrolls:
//   nothing fixed, absolute or above the tab names carries it;
// - it keeps the person's text size, has no line limit and no colour of its own meaning;
// - the open case reads it from this phone's own rows, for the case shown.
// How it looks was seen on a simulator. Made-up people only.
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { caseTimers, templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, record } from '@firstline/shared/anesthesia/testing';
import { assessmentRows, caseRows, CASE_ID } from '../../../../testing/anesthesiaCaseRows';
import { KEY_FACTS_LABEL } from '../../../../utils/anesthesia/readOnly';
import { lightColors } from '../../../../utils/colors';

let mockAssessments: Record<string, unknown>[] | undefined = [];
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql)
    ? // The fixture's first case, still running (a signed case opens on its Summary).
      caseRows.filter((r) => r.id === 'case-1').map((r) => ({ ...r, status: 'running' }))
    : /FROM anesthesia_assessments WHERE patient_id = \?/.test(sql)
      ? mockAssessments
      : [],
  error: null,
}));
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
}));
jest.mock('../../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: ['anesthesia_record'] } }),
}));
jest.mock('../../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' }),
  takeCharting: jest.fn(async () => {}),
}));
jest.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: require('@firstline/shared/user').CLINICIAN } }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: jest.fn() }),
  useRoute: () => ({ params: { caseId: 'case-1' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../../ui/Tabs', () => {
  const { View } = require('react-native');
  const Pass = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  return { Tabs: Pass, TabsList: Pass, TabsTrigger: Pass };
});
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

import AnesthesiaCaseScreen from '../../../../screens/anesthesia/AnesthesiaCaseScreen';
import { CaseHeader } from '../CaseHeader';
import { KeyFactsLine } from '../KeyFactsLine';
import { NowView } from '../NowView';
import { WatcherView } from '../WatcherView';

// A busy machine draws the whole case screen slowly: more room than jest's five seconds per test.
jest.setTimeout(30_000);

const LONG =
  'ASA III · Mallampati III · Mouth opening limited · Loose teeth · Airway expected to be difficult · Diabetes · Reflux';
const now = at('14:20');
const facts = { initials: 'R.O.', weight: null, allergies: 'No known allergies' };
const spinal = templateByKey('spinal')!;

function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const flat = (node: ReactTestInstance) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;

beforeEach(() => {
  mockAssessments = [];
  mockQuery.mockClear();
});

describe('the key facts line', () => {
  it('says the line it is handed, under the web’s label, and reads as one sentence to a screen reader', () => {
    const view = render(<KeyFactsLine line={LONG} />);
    expect(KEY_FACTS_LABEL).toBe('Key facts from the assessment');
    expect(view.getByText(KEY_FACTS_LABEL)).toBeTruthy();
    expect(view.getByTestId('anesthesia-key-facts-line').props.children).toBe(LONG);
    expect(view.getByLabelText(`${KEY_FACTS_LABEL}: ${LONG}`)).toBeTruthy();
  });

  it('keeps the person’s text size, wraps as long as it needs and is not something to tap', () => {
    const view = render(<KeyFactsLine line={LONG} />);
    for (const text of view.getByTestId('anesthesia-key-facts').findAllByType(Text)) {
      expect(text.props.maxFontSizeMultiplier).toBeUndefined();
      expect(text.props.allowFontScaling).toBeUndefined();
      expect(text.props.numberOfLines).toBeUndefined();
      expect(text.props.onPress).toBeUndefined();
    }
    const box = flat(view.getByTestId('anesthesia-key-facts'));
    expect(box.height).toBeUndefined();
    expect(box.maxHeight).toBeUndefined();
    expect(box.position).toBeUndefined();
  });

  it('no colour says anything about a value: the same two text colours whatever the line says', () => {
    const colours = (line: string) =>
      render(<KeyFactsLine line={line} />)
        .getByTestId('anesthesia-key-facts')
        .findAllByType(Text)
        .map((t) => flat(t).color);
    expect(colours(LONG)).toEqual([lightColors.textSecondary, lightColors.text]);
    expect(colours('ASA I')).toEqual(colours('ASA V E · Mallampati IV · Airway expected to be difficult'));
    expect(colours('No assessment')).toEqual(colours(LONG));
    expect(flat(render(<KeyFactsLine line={LONG} />).getByTestId('anesthesia-key-facts')).backgroundColor).toBeUndefined();
  });
});

describe('the case header', () => {
  const header = (keyFacts?: string | null) => (
    <CaseHeader anesCase={anesCase()} facts={facts} timers={caseTimers(record(), now)} nowMs={now} keyFacts={keyFacts} />
  );

  it('draws the line inside its own box, after its other lines', () => {
    const view = render(header(LONG));
    const box = view.getByTestId('anesthesia-case-header');
    expect(box.findAllByProps({ testID: 'anesthesia-key-facts' }).length).toBeGreaterThan(0);
    const texts = box.findAllByType(Text).map((t) => String(t.props.children));
    expect(texts.indexOf(LONG)).toBe(texts.length - 1);
  });

  it('draws no line when it is handed none (a screen that does not read assessments, or the read not answered yet)', () => {
    for (const none of [undefined, null, '']) {
      const view = render(header(none));
      expect(view.queryByTestId('anesthesia-key-facts')).toBeNull();
      expect(view.queryByText(KEY_FACTS_LABEL)).toBeNull();
      view.unmount();
    }
  });
});

describe('where the line sits on the Now and Watcher tabs', () => {
  const views: [string, (keyFacts: string | null) => React.ReactElement][] = [
    [
      'Now',
      (keyFacts) => (
        <NowView anesCase={anesCase()} template={spinal} record={record()} facts={facts} keyFacts={keyFacts} nowMs={now} readOnly={false} drugs={[]} onOpenPanel={jest.fn()} onStep={jest.fn()} onSkip={jest.fn()} />
      ),
    ],
    [
      'Watcher',
      (keyFacts) => (
        <WatcherView anesCase={anesCase({ staffingMode: 'surgeon_led' })} template={spinal} record={record()} facts={facts} keyFacts={keyFacts} nowMs={now} readOnly={false} onRound={jest.fn()} onDose={jest.fn()} onCallForHelp={jest.fn()} />
      ),
    ],
  ];

  it.each(views)('%s: in the tab’s one scrolling area, in the header box; nothing above it is fixed in place', (_name, make) => {
    const view = render(make(LONG));
    const line = view.getByTestId('anesthesia-key-facts');
    const parents = above(line);
    expect(parents.filter((p) => p.type === ScrollView)).toHaveLength(1);
    expect(parents.some((p) => p.props.testID === 'anesthesia-case-header')).toBe(true);
    for (const p of [line, ...parents]) expect(flat(p).position).not.toBe('absolute');
    // Not a sticky header of that scrolling area either.
    const scroll = parents.find((p) => p.type === ScrollView)!;
    expect(scroll.props.stickyHeaderIndices ?? []).toEqual([]);
  });

  it.each(views)('%s: handed no line, draws none', (_name, make) => {
    expect(render(make(null)).queryByTestId('anesthesia-key-facts')).toBeNull();
  });
});

describe('the open case', () => {
  const open = async () => {
    const view = render(<AnesthesiaCaseScreen />);
    await waitFor(() => expect(view.getByTestId('anesthesia-case-header')).toBeTruthy(), { timeout: 10_000 });
    return view;
  };

  it('reads the facts of the case shown from this phone’s assessments, and shows them in the tab’s content, under the tab names', async () => {
    mockAssessments = assessmentRows;
    const view = await open();
    expect(view.getByTestId('anesthesia-key-facts-line').props.children).toBe(LONG);
    const line = view.getByTestId('anesthesia-key-facts');
    // Inside the tab's body, not in the frame above it (the header with the title, the tab names).
    expect(above(line).some((p) => p.props.testID === 'anesthesia-case-body')).toBe(true);
    expect(above(line).some((p) => p.props.testID === 'anesthesia-case-strips')).toBe(false);
    // One read of the assessments, by patient; nothing else was asked for them.
    const asked = mockQuery.mock.calls.map(([sql]) => sql).filter((sql) => /anesthesia_assessments/.test(sql));
    expect(new Set(asked)).toEqual(new Set(['SELECT * FROM anesthesia_assessments WHERE patient_id = ?']));
    expect(CASE_ID).toBe('case-1');
  });

  it('no assessment on the phone: says "No assessment"', async () => {
    mockAssessments = [];
    const view = await open();
    expect(view.getByTestId('anesthesia-key-facts-line').props.children).toBe('No assessment');
  });

  it('the read has not answered yet: no line, rather than "No assessment" for a moment', async () => {
    mockAssessments = undefined;
    const view = await open();
    expect(view.queryByTestId('anesthesia-key-facts')).toBeNull();
  });
});
