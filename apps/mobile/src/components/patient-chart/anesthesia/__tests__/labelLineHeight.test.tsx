// A label must have a line as tall as its letters. The shared Button gives its label a type
// role (17 pt in a 22 pt line at its largest), so a label style that only makes the letters
// bigger leaves them in the role's short line, and an iPhone cuts the top of the word off: the
// watcher's Round button did that. Held here for every text the four views of an open case
// draw, as styles (what jest can see), not as a picture.
// Made-up people and numbers only.
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, event, reading, record } from '@firstline/shared/anesthesia/testing';
import { BUILT_IN_LISTS } from '../../../../utils/anesthesia/lists';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// Not read by these views today. A view that draws something of the Beta feature reads the
// organization's switch through this hook, which cannot load its storage under jest.
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { displayName: 'Clinic', betaFeatures: ['anesthesia_record'] } }),
}));
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

import { AfterView } from '../AfterView';
import { NowView } from '../NowView';
import { SummaryView } from '../SummaryView';
import { WatcherView } from '../WatcherView';

// A busy machine draws these views slowly: more room than jest's five seconds per test.
jest.setTimeout(30_000);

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

const watcher = (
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
);

const VIEWS: { name: string; element: React.ReactElement }[] = [
  { name: 'Watcher', element: watcher },
  {
    name: 'Now',
    element: (
      <NowView
        anesCase={anesCase()}
        template={templateByKey('spinal')!}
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
    name: 'After',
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
    element: (
      <SummaryView
        anesCase={phoneCase}
        template={templateByKey('spinal')!}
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

/** Every drawn text with the size of its letters and of its line, where the style sets both. */
function texts(tree: Json | Json[] | null): { text: string; fontSize: number; lineHeight: number }[] {
  if (tree === null) return [];
  const out: { text: string; fontSize: number; lineHeight: number }[] = [];
  for (const node of Array.isArray(tree) ? tree : [tree]) {
    const children = node.children ?? [];
    if (node.type === 'Text') {
      const style = StyleSheet.flatten(node.props.style) ?? {};
      if (typeof style.fontSize === 'number' && typeof style.lineHeight === 'number') {
        out.push({ text: children.filter((c) => typeof c === 'string').join(''), fontSize: style.fontSize, lineHeight: style.lineHeight });
      }
    }
    out.push(...texts(children.filter((c): c is Json => typeof c !== 'string')));
  }
  return out;
}

describe('a label has a line as tall as its letters', () => {
  it('the watcher’s Round label: larger than the Button’s own, with a line of its own height', () => {
    const view = render(watcher);
    const label = StyleSheet.flatten(view.getByText('Round').props.style);
    // Larger than any label the Button draws by itself (17 pt at most).
    expect(label.fontSize).toBeGreaterThan(17);
    expect(label.lineHeight).toBeGreaterThanOrEqual(Math.ceil((label.fontSize as number) * 1.15));
  });

  for (const v of VIEWS) {
    it(`${v.name}: no text is drawn in a line shorter than its letters`, () => {
      const drawn = texts(render(v.element).toJSON());
      expect(drawn.length).toBeGreaterThan(3);
      expect(drawn.filter((t) => t.lineHeight < t.fontSize).map((t) => `${t.text}: ${t.fontSize} in ${t.lineHeight}`)).toEqual([]);
    });
  }
});
