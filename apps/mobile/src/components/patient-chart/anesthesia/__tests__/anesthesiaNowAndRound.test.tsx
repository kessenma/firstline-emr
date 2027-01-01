// Two known problems fixed in package P5, as the screens show them: Now says only what is true
// about the steps once NEXT has run out, and the round form shows why it did not save beside
// its fields. Made-up people and numbers only: a number stands for "what someone typed".
import React from 'react';
import { ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { lightColors } from '../../../../utils/colors';
import { templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, checklist, event, monitors, record } from '@firstline/shared/anesthesia/testing';
import { BUILT_IN_LISTS } from '../../../../utils/anesthesia/lists';
import { NowView } from '../NowView';
import { RoundPanel } from '../RoundPanel';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));
const mockColors: Record<string, string> = lightColors;
// The views of an open case draw the Emergency manual button, which reads the organization's
// Beta switch (on here, as on every screen that draws these views).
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

const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
const now = at('15:10');
const saved = () => jest.fn(async () => {});

const OLD_SENTENCE = 'All steps of this template are charted or skipped.';

function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const inScrollingBody = (node: ReactTestInstance) => above(node).some((p) => p.type === ScrollView);

describe('Now, after "Anesthesia end" was charted out of order', () => {
  // Start, pause 1 and the spinal were charted, then "Anesthesia end" from "Other step…".
  const outOfOrder = record({
    events: [event('anesthesia_start', '14:00'), event('spinal', '14:05'), event('anesthesia_end', '15:00')],
    checklists: [checklist('checklist_1', '14:02')],
  });
  const nowView = (props: Partial<React.ComponentProps<typeof NowView>> = {}) => {
    const onStep = jest.fn();
    const view = render(
      <NowView
        anesCase={anesCase({ skippedSteps: ['tourniquet_up', 'tourniquet_down'] })}
        template={spinal}
        record={outOfOrder}
        facts={facts}
        nowMs={now}
        readOnly={false}
        drugs={BUILT_IN_LISTS.drugMarks}
        onOpenPanel={jest.fn()}
        onStep={onStep}
        onSkip={jest.fn()}
        {...props}
      />,
    );
    return { ...view, onStep };
  };

  it('does not say every step is charted or skipped: it counts the ones left and names them', () => {
    const { getByText, queryByText, getByTestId, queryByTestId } = nowView();
    expect(queryByText(OLD_SENTENCE)).toBeNull();
    expect(queryByTestId('anesthesia-next-step')).toBeNull();
    expect(getByText('5 steps of this template are neither charted nor skipped:')).toBeTruthy();
    const names = getByTestId('anesthesia-steps-left')
      .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
      .map((n) => n.props.children as string);
    for (const step of ['Checklist pause 2', 'Incision', 'Surgery end', 'Checklist pause 3', 'Handover']) expect(names).toContain(step);
    // The two skipped steps are not among them.
    expect(names).not.toContain('Tourniquet up');
  });

  it('each of them can still be charted, at the time it happened', () => {
    const { getByLabelText, onStep } = nowView();
    fireEvent.press(getByLabelText('Earlier…'));
    fireEvent.press(getByLabelText('5 min earlier'));
    fireEvent.press(getByLabelText('Other step…'));
    // The button says when, as NEXT does.
    fireEvent.press(getByLabelText(/^Incision at \d\d:\d\d$/));
    expect(onStep).toHaveBeenCalledWith('incision', now - 5 * 60_000);
  });

  it('chart nothing by itself: the list is text, and only a tap on a step charts it', () => {
    const { onStep, getByLabelText } = nowView();
    expect(onStep).not.toHaveBeenCalled();
    fireEvent.press(getByLabelText('Other step…'));
    expect(onStep).not.toHaveBeenCalled();
  });

  it('says they are all charted or skipped only when they are', () => {
    const done = record({
      events: ['anesthesia_start', 'spinal', 'incision', 'surgery_end', 'handover', 'anesthesia_end'].map((kind, i) =>
        event(kind as 'incision', `14:${10 + i}`),
      ),
      checklists: [checklist('checklist_1', '14:02'), checklist('checklist_2', '14:11'), checklist('checklist_3', '14:40')],
    });
    const { getByText, queryByText } = nowView({ record: done });
    expect(getByText(OLD_SENTENCE)).toBeTruthy();
    expect(queryByText(/neither charted nor skipped/)).toBeNull();
  });

  it('in order, NEXT is offered as before and nothing of this shows', () => {
    const { getByTestId, queryByTestId, queryByText } = nowView({
      record: record({ events: [event('anesthesia_start', '14:00')] }),
    });
    expect(getByTestId('anesthesia-next-step')).toBeTruthy();
    expect(queryByTestId('anesthesia-steps-left')).toBeNull();
    expect(queryByText(OLD_SENTENCE)).toBeNull();
  });
});

/**
 * What the body was scrolled to while `doing` ran, with the views measured as on a small phone:
 * the body shows 97 to 357 pt and the reason is elsewhere. (The sum itself is `revealOffset`,
 * tested with the keyboard's sums; here it answers 0, the top of the body.)
 */
function scrollsOf(view: ReturnType<typeof render>, doing: () => void, answer: number): unknown[] {
  jest.useFakeTimers();
  const keyboard = jest.requireActual('../../../../utils/keyboard') as { revealOffset: () => number | null };
  const reveal = jest.spyOn(keyboard, 'revealOffset').mockImplementation(() => answer);
  const nativeMeasure = jest.requireActual('react-native/jest/MockNativeMethods').default.measureInWindow as jest.Mock;
  try {
    const scrollTo = jest.fn();
    (view.UNSAFE_getByType(ScrollView).instance as unknown as { scrollTo: jest.Mock }).scrollTo = scrollTo;
    nativeMeasure.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 97, 375, 260));
    doing();
    act(() => {
      jest.runOnlyPendingTimers();
    });
    return scrollTo.mock.calls.map((c) => c[0]);
  } finally {
    nativeMeasure.mockReset();
    reveal.mockRestore();
    jest.useRealTimers();
  }
}

describe('the round form: why it did not save', () => {
  // Every monitor in use: the longest form, where the end of the body is furthest from sight.
  const full = anesCase({ monitors: monitors('pulse_oximeter', 'bp_cuff', 'ecg', 'capnography', 'temperature'), staffingMode: 'surgeon_led' });
  const open = (onSave = saved()) => ({
    ...render(<RoundPanel anesCase={full} record={record()} nowMs={now} onClose={jest.fn()} onSave={onSave} />),
    onSave,
  });

  it('shows above the fields, not after everything else, and the body scrolls there', () => {
    const view = open();
    const scrolled = scrollsOf(view, () => fireEvent.press(view.getByLabelText('Save round')), 12);
    expect(view.onSave).not.toHaveBeenCalled();

    const all = view.root.findAll((n) => typeof n.type === 'string');
    const reason = all.findIndex((n) => n.props.accessibilityRole === 'alert');
    const firstField = all.findIndex((n) => n.props.accessibilityLabel === 'Pulse field');
    const lastThing = all.findIndex((n) => n.props.testID === 'anesthesia-time-text');
    expect(reason).toBeGreaterThan(-1);
    expect(reason).toBeLessThan(firstField);
    expect(firstField).toBeLessThan(lastThing);
    expect(view.getByText('Enter at least one reading.')).toBeTruthy();
    // In the body (it scrolls), and the body was brought to it.
    expect(inScrollingBody(all[reason])).toBe(true);
    expect(scrolled).toEqual([{ y: 12, animated: true }]);
    // Said once, in one place.
    expect(view.getAllByText('Enter at least one reading.')).toHaveLength(1);
  });

  it('goes as soon as a number is typed, and the round then saves', async () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Save round'));
    expect(view.getByTestId('anesthesia-round-refused')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Key 7'));
    expect(view.queryByTestId('anesthesia-round-refused')).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save round'));
    });
    expect(view.onSave).toHaveBeenCalledWith(expect.objectContaining({ pulse: 7 }), now);
  });

  it('a server refusal shows in the same place', async () => {
    const onSave = jest.fn(async () => {
      throw new Error('Made-up reason from the server.');
    });
    const view = open(onSave);
    fireEvent.press(view.getByLabelText('Key 7'));
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save round'));
    });
    const all = view.root.findAll((n) => typeof n.type === 'string');
    const reason = all.findIndex((n) => n.props.testID === 'anesthesia-round-refused');
    expect(reason).toBeGreaterThan(-1);
    expect(reason).toBeLessThan(all.findIndex((n) => n.props.accessibilityLabel === 'Pulse field'));
    expect(view.getByText('Made-up reason from the server.')).toBeTruthy();
  });
});
