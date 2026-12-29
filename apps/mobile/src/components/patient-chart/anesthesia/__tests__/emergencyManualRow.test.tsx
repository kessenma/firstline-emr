// The Emergency manual on an open case (round 2, D15; Kyle, board Q64). What jest can hold: in
// the Now, Watcher, After and Summary views the button the Info tab has is the first child of
// the view's one scroll view's content, it is drawn only while the organization has the
// anesthesia record on, and the sideways page has no such row. How it moves on a phone was
// looked at on a simulator, not here.
// The PDF library is a stand-in; made-up people and numbers only.
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, event, reading, record } from '@firstline/shared/anesthesia/testing';
import { EMERGENCY_MANUAL_LABEL } from '../../../../utils/anesthesia/emergencyManual';
import { BUILT_IN_LISTS } from '../../../../utils/anesthesia/lists';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';
import { spacing } from '../../../../utils/theme';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({
    profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures },
  }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('react-native-pdf', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="manual-pdf" /> };
});
jest.mock('../../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import { AfterView } from '../AfterView';
import { EmergencyManualEntry } from '../EmergencyManualEntry';
import { NowView } from '../NowView';
import { PageView } from '../PageView';
import { SummaryView } from '../SummaryView';
import { WatcherView } from '../WatcherView';

const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
const now = at('14:20');
const running = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:15')] });
const ended = record({
  events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:18')],
  readings: [reading('14:15')],
});
const phoneCase: PhoneCase = {
  ...anesCase(),
  status: 'running',
  encounterId: null,
  missionId: null,
  hospital: null,
  chartingUserId: 'user-1',
  chartingUserName: 'Dr Test',
  chartingDeviceId: 'device-1',
  chartingSince: null,
  createdById: 'user-1',
  receivedAt: null,
};
const done = () => jest.fn(async () => {});

// A busy machine draws these views slowly: more room than jest's five seconds per test.
jest.setTimeout(30_000);

/** The four views of an open case that get the row: the scroll view's testID, the row's, the view. */
const VIEWS: { name: string; scroll: string; row: string; element: React.ReactElement }[] = [
  {
    name: 'Now',
    scroll: 'anesthesia-now-view',
    row: 'anesthesia-now-emergency-manual',
    element: (
      <NowView
        anesCase={anesCase()}
        template={spinal}
        record={running}
        facts={facts}
        nowMs={now}
        readOnly={false}
        drugs={BUILT_IN_LISTS.drugMarks}
        onOpenPanel={jest.fn()}
        onStep={jest.fn()}
        onSkip={jest.fn()}
      />
    ),
  },
  {
    name: 'Watcher',
    scroll: 'anesthesia-watcher-view',
    row: 'anesthesia-watcher-emergency-manual',
    element: (
      <WatcherView
        anesCase={anesCase({ staffingMode: 'surgeon_led' })}
        template={templateByKey('ketamine')!}
        record={running}
        facts={facts}
        nowMs={now}
        readOnly={false}
        onRound={jest.fn()}
        onDose={jest.fn()}
        onCallForHelp={jest.fn()}
      />
    ),
  },
  {
    name: 'After',
    scroll: 'anesthesia-after-view',
    row: 'anesthesia-after-emergency-manual',
    element: (
      <AfterView
        anesCase={phoneCase}
        record={ended}
        afterNotes={[]}
        nowMs={now}
        canChart
        onRound={jest.fn()}
        onSaveNote={done()}
        onOpenSummary={jest.fn()}
      />
    ),
  },
  {
    name: 'Summary',
    scroll: 'anesthesia-summary-view',
    row: 'anesthesia-summary-emergency-manual',
    element: (
      <SummaryView
        anesCase={phoneCase}
        template={spinal}
        templateIsDraft
        staff={[]}
        record={ended}
        drugs={BUILT_IN_LISTS.drugMarks}
        afterNotes={[]}
        lines={[]}
        controlled={[]}
        controlledIsDraft
        unsent={[]}
        facts={facts}
        nowMs={now}
        canChart
        onStrike={done()}
        onReplace={jest.fn()}
        onSign={done()}
        onControlledDrug={jest.fn()}
        onLateNote={jest.fn()}
        onSendAgain={done()}
      />
    ),
  },
];

type Json = ReactTestRendererJSON;
const isNode = (n: Json | string): n is Json => typeof n !== 'string';

/** The drawn tree's node with this testID, or null. */
function find(tree: Json | Json[] | null, testID: string): Json | null {
  if (tree === null) return null;
  for (const node of Array.isArray(tree) ? tree : [tree]) {
    if (node.props.testID === testID) return node;
    const below = find((node.children ?? []).filter(isNode), testID);
    if (below) return below;
  }
  return null;
}

/** What a scroll view draws first inside its content: the first row of what scrolls. */
function firstRowOf(view: ReturnType<typeof render>, scrollID: string): Json {
  const scroll = find(view.toJSON(), scrollID);
  if (!scroll) throw new Error(`no ${scrollID}`);
  // A scroll view draws one content view; the rows are that view's children.
  const content = (scroll.children ?? []).filter(isNode);
  expect(content).toHaveLength(1);
  const rows = (content[0].children ?? []).filter(isNode);
  expect(rows.length).toBeGreaterThan(1);
  return rows[0];
}

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
});

describe('the Emergency manual row on an open case', () => {
  for (const v of VIEWS) {
    it(`${v.name}: the button is the first child of the scroll content`, () => {
      const view = render(v.element);
      const first = firstRowOf(view, v.scroll);
      expect(first.props.testID).toBe(v.row);
      expect(first.props.accessibilityRole).toBe('button');
      expect(first.props.accessibilityLabel).toBe(EMERGENCY_MANUAL_LABEL);
      expect(view.getAllByText(EMERGENCY_MANUAL_LABEL)).toHaveLength(1);
    });

    it(`${v.name}: one scroll view, the row inside it, and no row of it is held in place`, () => {
      const view = render(v.element);
      const scrolls = view.UNSAFE_getAllByType(ScrollView);
      expect(scrolls).toHaveLength(1);
      expect(scrolls[0].props.testID).toBe(v.scroll);
      expect(scrolls[0].props.stickyHeaderIndices).toBeUndefined();
      expect(scrolls[0].findAllByProps({ testID: v.row }).length).toBeGreaterThan(0);
      // The button takes its place in the column like any other row: not lifted out of it.
      const style = StyleSheet.flatten(firstRowOf(view, v.scroll).props.style);
      expect(style.position).toBeUndefined();
    });

    it(`${v.name}: Beta feature off, no row and no button`, () => {
      mockBetaFeatures = [];
      const view = render(v.element);
      expect(view.queryByTestId(v.row)).toBeNull();
      expect(view.queryByLabelText(EMERGENCY_MANUAL_LABEL)).toBeNull();
      expect(view.queryByText(EMERGENCY_MANUAL_LABEL)).toBeNull();
      // The view is otherwise there, with its own first row first.
      expect(firstRowOf(view, v.scroll).props.testID).not.toBe(v.row);
    });

    it(`${v.name}: a server that sends no list of beta features, no row`, () => {
      mockBetaFeatures = undefined;
      const view = render(v.element);
      expect(view.queryByTestId(v.row)).toBeNull();
    });
  }

  it('the sideways page has no Emergency manual row', () => {
    const view = render(<PageView record={running} nowMs={now} />);
    expect(view.queryByLabelText(EMERGENCY_MANUAL_LABEL)).toBeNull();
    expect(view.queryByText(EMERGENCY_MANUAL_LABEL)).toBeNull();
  });

  it('opens the manual over the view and closes back onto it', async () => {
    const now_ = VIEWS[0];
    const view = render(now_.element);
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    // The viewer looks its file up before it shows the pages (a promise; given time on a busy machine).
    await act(async () => {
      fireEvent.press(view.getByTestId(now_.row));
    });
    await waitFor(() => expect(view.queryByTestId('emergency-manual-opening')).toBeNull(), { timeout: 5000 });
    expect(view.getByTestId('emergency-manual-viewer')).toBeTruthy();
    // Whose manual it is stands above the pages, as from every other button.
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    // The view it was opened from is still drawn underneath.
    expect(view.getByTestId('anesthesia-next-step')).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(firstRowOf(view, now_.scroll).props.testID).toBe(now_.row);
  });
});

describe('the button as a row, and as it was', () => {
  const styleOf = (element: React.ReactElement) =>
    StyleSheet.flatten(render(element).getByLabelText(EMERGENCY_MANUAL_LABEL).props.style);

  it('row: 48 pt tall at least, no margins of its own, no width or alignment of its own', () => {
    const style = styleOf(<EmergencyManualEntry row />);
    expect(style.minHeight).toBe(48);
    expect(style.marginVertical).toBeUndefined();
    expect(style.marginRight).toBeUndefined();
    expect(style.alignSelf).toBeUndefined();
    expect(style.width).toBeUndefined();
  });

  it('without `row` (the Info tab, Start here) it keeps the margins it had', () => {
    const style = styleOf(<EmergencyManualEntry />);
    expect(style.minHeight).toBe(48);
    expect(style.marginVertical).toBe(3);
    expect(style.marginRight).toBe(spacing.sm);
  });
});
