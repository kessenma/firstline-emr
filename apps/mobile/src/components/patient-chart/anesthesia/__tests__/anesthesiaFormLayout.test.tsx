// The layout of the anesthesia record's forms, as far as a test without a screen can hold it:
//
// - The footer (Save) is a sibling of the scrolling body, never a layer over it. Whatever is
//   scrolled out of the body is clipped by the body, so no control can lie under Save.
// - A form's own number pad (dose, fluid, round) is part of that footer, above the button that
//   saves. It does not scroll, so it cannot come to rest with its lower rows cut off by the
//   footer's edge, and nothing typed can push it. A pad that is half out of sight above Save, or
//   that moves a line after the first digit, puts the next tap on the wrong key or on Save.
// - Android's Back on "Read it back" only steps back to the dose form, and a note typed on the
//   After tab outlives that tab.
//
// All of it at the standard text sizes (the text scale is held at 1 here). From the first
// accessibility size on, a footer without a number pad may give way to the body and scroll by
// itself: formsBigText.test.tsx holds that, and that a footer with a pad still never scrolls.
import React from 'react';
import { Alert, BackHandler, Keyboard, ScrollView, StyleSheet, type KeyboardEvent } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { lightColors } from '../../../../utils/colors';
import { activeTable, DEFAULT_LIMIT_SETTINGS, emptyOwnRow, templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, dose, monitors, record } from '@firstline/shared/anesthesia/testing';
import { resolveLists } from '../../../../utils/anesthesia/lists';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';
import { emptyRecoveryNote, type RecoveryNoteDraft } from '../../../../utils/anesthesia/after';
import { AfterView } from '../AfterView';
import { ChecklistPanel } from '../ChecklistPanel';
import { ControlledDrugPanel } from '../ControlledDrugPanel';
import { DosePanel } from '../DosePanel';
import { FluidPanel, NotePanel } from '../FluidNotePanels';
import { HIDE_KEYBOARD_LABEL } from '../KeyboardForm';
import { LimitsView } from '../LimitsView';
import { BigButton, LEAVE_FORM_TITLE, Panel } from '../parts';
import { RoundPanel } from '../RoundPanel';
import { StartCaseView } from '../StartCaseView';

// Jest's own window has a text scale of 2; these are the forms at a standard size.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 1 }),
}));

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

const now = at('14:20');
const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 62, measuredAt: null }, allergies: 'No known allergies' };
const saved = () => jest.fn(async () => {});

/** Every component and view above a node, nearest first. */
function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const inScrollingBody = (node: ReactTestInstance) => above(node).some((p) => p.type === ScrollView);
const floats = (node: ReactTestInstance) =>
  [node, ...above(node)].some((p) => (StyleSheet.flatten(p.props.style) as { position?: string } | undefined)?.position === 'absolute');

/** A control of a form's fixed footer: in the column under the body, taking its own space. */
function expectInFooter(node: ReactTestInstance) {
  expect(inScrollingBody(node)).toBe(false);
  expect(floats(node)).toBe(false);
}

describe('a form of the record: the footer takes its own space under the scrolling body', () => {
  it('the body scrolls, the footer does not, and the footer is no layer over the body', () => {
    const view = render(
      <Panel title="A form" onClose={jest.fn()} footer={<BigButton label="Save" onPress={jest.fn()} testID="in-footer" />}>
        <BigButton label="A control" onPress={jest.fn()} testID="in-body" />
      </Panel>,
    );
    const body = view.getByTestId('in-body');
    const footer = view.getByTestId('in-footer');
    expect(inScrollingBody(body)).toBe(true);
    expectInFooter(footer);
    // One column holds both: the body first, the footer under it. Neither holds the other.
    const column = above(footer).find((p) => above(body).includes(p))!;
    // (Counts and ids are compared, never the views themselves: printing a view that fails a
    // comparison walks the whole rendered tree.)
    const order = column.findAll((n) => n === body || n === footer);
    expect(order.map((n) => n.props.testID)).toEqual(['in-body', 'in-footer']);
    const scroll = above(body).find((p) => p.type === ScrollView)!;
    expect(scroll.findAll((n) => n === footer).length).toBe(0);
    expect(above(scroll).includes(column)).toBe(true);
  });

  const forms: [string, () => React.ReactElement, string][] = [
    ['dose', () => <DosePanel template={spinal} record={record()} facts={facts} nowMs={now} onClose={jest.fn()} onSave={saved()} />, 'Save dose'],
    [
      'strike and chart the right one',
      () => {
        const wrong = dose('Ketamine', 3, 'mg', '14:05', { id: 'dose-wrong', drugKey: 'ketamine' });
        return (
          <DosePanel template={spinal} record={record({ doses: [wrong] })} facts={facts} nowMs={now} replacesId="dose-wrong" onClose={jest.fn()} onSave={saved()} />
        );
      },
      'Save dose',
    ],
    [
      'dose, surgeon-led (read back)',
      () => (
        <DosePanel template={spinal} record={record()} facts={facts} nowMs={now} readBack onClose={jest.fn()} onSave={saved()} />
      ),
      'Next: read it back',
    ],
    [
      'round',
      () => (
        <RoundPanel anesCase={anesCase({ monitors: monitors('pulse_oximeter', 'bp_cuff') })} record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />
      ),
      'Save round',
    ],
    ['fluid', () => <FluidPanel record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />, 'Save'],
    ['note', () => <NotePanel nowMs={now} onClose={jest.fn()} onSave={saved()} />, 'Save note'],
    [
      'controlled drugs',
      () => <ControlledDrugPanel lists={resolveLists([], [])} lines={[]} directory={[]} onClose={jest.fn()} onSave={saved()} />,
      'Save',
    ],
    ['start a case', () => <StartCaseView facts={facts} nowMs={now} directory={[]} onCancel={jest.fn()} onStart={saved()} />, 'Start the case'],
    [
      'the limit table, with rows of our own',
      () => (
        <LimitsView
          settings={{ tableId: 'own', ownRows: [emptyOwnRow()] }}
          inUse={DEFAULT_LIMIT_SETTINGS}
          onChange={jest.fn()}
          onClose={jest.fn()}
          onSave={jest.fn()}
        />
      ),
      'Save for the organization',
    ],
  ];

  it.each(forms)('%s: the button that saves is in the footer, outside what scrolls', (_name, form, label) => {
    const view = render(form());
    expectInFooter(view.getByLabelText(label));
    // Nothing in the form is laid over anything else.
    expect(view.root.findAll((n) => typeof n.type === 'string' && floats(n)).length).toBe(0);
  });

  it('the pause checklist too', () => {
    const view = render(<ChecklistPanel pauseKey="checklist_1" nowMs={now} onClose={jest.fn()} onSave={saved()} />);
    expectInFooter(view.getByTestId('anesthesia-save-checklist'));
  });

  describe('with the system keyboard up', () => {
    type Handler = (e: KeyboardEvent) => void;
    let handlers: Record<string, Handler[]>;
    let addListener: jest.SpyInstance;

    beforeEach(() => {
      handlers = {};
      addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: Handler) => {
        (handlers[name] ??= []).push(handler);
        return { remove: () => (handlers[name] = handlers[name].filter((h) => h !== handler)) };
      }) as unknown as typeof Keyboard.addListener);
    });
    afterEach(() => addListener.mockRestore());

    it('Save and "Hide keyboard" are still the footer, under the body', () => {
      const view = render(<ControlledDrugPanel lists={resolveLists([], [])} lines={[]} directory={[]} onClose={jest.fn()} onSave={saved()} />);
      const shown = { endCoordinates: { screenX: 0, screenY: 400, width: 400, height: 300 }, duration: 0, easing: 'keyboard' } as unknown as KeyboardEvent;
      // iOS says where the keyboard is going, Android where it is: whichever this run listens for.
      act(() => ['keyboardWillChangeFrame', 'keyboardDidShow'].forEach((name) => (handlers[name] ?? []).forEach((h) => h(shown))));
      expectInFooter(view.getByLabelText(HIDE_KEYBOARD_LABEL));
      expectInFooter(view.getByLabelText('Save'));
      expect(inScrollingBody(view.getByLabelText('Amount drawn up'))).toBe(true);
    });
  });
});

// --- The number pad ---

const KEYS = ['Key 1', 'Key 2', 'Key 3', 'Key 4', 'Key 5', 'Key 6', 'Key 7', 'Key 8', 'Key 9', 'Point', 'Key 0', 'Delete'];
/** The labels of every pressable thing in the footer, top to bottom. */
function footerOrder(view: ReturnType<typeof render>, saveLabel: string): string[] {
  const save = view.getByLabelText(saveLabel);
  const key = view.getByLabelText('Key 1');
  const footer = above(save).find((p) => above(key).includes(p))!;
  const seen: string[] = [];
  for (const n of footer.findAll((x) => typeof x.type === 'string' && typeof x.props.accessibilityLabel === 'string')) {
    if (seen[seen.length - 1] !== n.props.accessibilityLabel) seen.push(n.props.accessibilityLabel);
  }
  return seen;
}

/**
 * What the body was scrolled to while `doing` ran, with the views measured as on a small phone:
 * the body shows 97 to 357 pt and what the pad types into is further down, at 684 pt. (The sum
 * itself is `revealOffset`, tested with the keyboard's sums; here it answers 449.)
 */
function scrollsOf(view: ReturnType<typeof render>, doing: () => void): unknown[] {
  jest.useFakeTimers();
  const keyboard = jest.requireActual('../../../../utils/keyboard') as { revealOffset: () => number | null };
  const reveal = jest.spyOn(keyboard, 'revealOffset').mockImplementation(() => 449);
  const nativeMeasure = jest.requireActual('react-native/jest/MockNativeMethods').default.measureInWindow as jest.Mock;
  try {
    const scrollTo = jest.fn();
    (view.UNSAFE_getByType(ScrollView).instance as unknown as { scrollTo: jest.Mock }).scrollTo = scrollTo;
    const frames = [
      { y: 97, height: 260 },
      { y: 684, height: 110 },
    ];
    nativeMeasure.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => {
      const f = frames.shift() ?? { y: 0, height: 0 };
      cb(0, f.y, 375, f.height);
    });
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

describe('the dose form: the number pad is part of the footer', () => {
  const open = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) =>
    render(<DosePanel template={spinal} record={record()} facts={facts} nowMs={now} onClose={jest.fn()} onSave={saved()} {...props} />);
  const loadCalc = activeTable({ tableId: 'load_calc', ownRows: [] });
  const blockLocal = templateByKey('block_local')!;

  const cases: [string, Partial<React.ComponentProps<typeof DosePanel>>, string][] = [
    ['a dose', {}, 'Save dose'],
    ['a dose read back (surgeon-led)', { readBack: true }, 'Next: read it back'],
    [
      'strike and chart the right one',
      { record: record({ doses: [dose('Ephedrine', 60, 'mg', '14:05', { id: 'dose-wrong', drugKey: 'ephedrine' })] }), replacesId: 'dose-wrong' },
      'Save dose',
    ],
    ['a drug of the limit table', { template: blockLocal, limitTable: loadCalc, initialDrugKey: 'lidocaine' }, 'Save dose'],
  ];

  it.each(cases)('%s: every key is outside what scrolls, whole, above the button that saves', (_name, props, saveLabel) => {
    const view = open(props);
    for (const key of KEYS) expectInFooter(view.getByLabelText(key));
    expectInFooter(view.getByLabelText(saveLabel));
    // The longest form: with a drug of the limit table there is more above the number.
    if (props.limitTable) expect(view.getByLabelText('Enter as: mg')).toBeTruthy();
    // The twelve keys in their order, then the button: nothing between the last row and Save.
    expect(footerOrder(view, saveLabel)).toEqual([...KEYS, saveLabel]);
    // One pad on the form, not a second one left in the body.
    expect(view.getAllByLabelText('Key 0').length).toBe(1);
  });

  it('a drug of the limit table, entered as volume and strength: the same pad, in the same place', () => {
    const view = open({ template: blockLocal, limitTable: loadCalc, initialDrugKey: 'lidocaine' });
    fireEvent.press(view.getByLabelText('Enter as: Volume and strength'));
    for (const key of KEYS) expectInFooter(view.getByLabelText(key));
    expect(footerOrder(view, 'Save dose')).toEqual([...KEYS, 'Save dose']);
    expect(view.getAllByLabelText('Key 0').length).toBe(1);
  });

  it('typing changes nothing in the footer: first digit, a long number, and back to empty', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Ephedrine'));
    const before = footerOrder(view, 'Save dose');
    for (const key of ['Key 3', 'Key 0', 'Key 0', 'Key 0', 'Key 0', 'Key 0']) {
      fireEvent.press(view.getByLabelText(key));
      expect(footerOrder(view, 'Save dose')).toEqual(before);
    }
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('300000');
    // The lines worked out from the number are in the body, which scrolls; the pad is not there.
    expect(inScrollingBody(view.getByText(/^This dose: .* per kg/))).toBe(true);
    expect(inScrollingBody(view.getByTestId('anesthesia-dose-value'))).toBe(true);
    for (let i = 0; i < 6; i += 1) fireEvent.press(view.getByLabelText('Delete'));
    expect(footerOrder(view, 'Save dose')).toEqual(before);
  });

  it('a key press brings the number being typed into sight; the pad is not what moves', () => {
    const view = open();
    const scrolled = scrollsOf(view, () => fireEvent(view.getByTestId('anesthesia-form-pad'), 'touchEnd'));
    expect(scrolled).toEqual([{ y: 449, animated: true }]);
    // The pad itself is outside the view that was scrolled.
    expect(view.UNSAFE_getByType(ScrollView).findAll((n) => n.props.testID === 'anesthesia-form-pad').length).toBe(0);
  });

  it('Save with no dose typed: the reason shows right above the number, and the body scrolls there', () => {
    const onSave = saved();
    const view = open({ onSave });
    fireEvent.press(view.getByLabelText('Drug: Ephedrine'));
    const scrolled = scrollsOf(view, () => fireEvent.press(view.getByLabelText('Save dose')));
    expect(onSave).not.toHaveBeenCalled();
    const all = view.root.findAll((n) => typeof n.type === 'string');
    const reason = all.findIndex((n) => n.props.accessibilityRole === 'alert');
    const number = all.findIndex((n) => n.props.testID === 'anesthesia-dose-value');
    expect(reason).toBeGreaterThan(-1);
    expect(reason).toBeLessThan(number);
    expect(inScrollingBody(all[reason])).toBe(true);
    expect(scrolled).toEqual([{ y: 449, animated: true }]);
  });
});

describe('the other pads', () => {
  it('the round: the pad is part of the footer, so it never scrolls and never moves', () => {
    const view = render(
      <RoundPanel anesCase={anesCase({ monitors: monitors('pulse_oximeter', 'bp_cuff') })} record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />,
    );
    for (const key of ['Key 1', 'Key 0', 'Delete']) expectInFooter(view.getByLabelText(key));
    expectInFooter(view.getByLabelText('Save round'));
    expectInFooter(view.getByLabelText('Next field'));
  });

  it('fluid: the pad is part of the footer, and the volume it types is in the body', () => {
    const view = render(<FluidPanel record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />);
    const before = footerOrder(view, 'Save');
    // No decimal point here: its key is switched off and keeps its place, so the others keep theirs.
    expect(before).toEqual([...KEYS, 'Save']);
    expect(view.getByLabelText('Point').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    for (const key of ['Key 2', 'Key 5', 'Key 0', 'Key 0', 'Key 0']) {
      fireEvent.press(view.getByLabelText(key));
      expect(footerOrder(view, 'Save')).toEqual(before);
    }
    expect(view.getByTestId('anesthesia-fluid-volume').props.children).toBe('25000');
    for (const key of before) expectInFooter(view.getByLabelText(key));
    expect(inScrollingBody(view.getByTestId('anesthesia-fluid-volume'))).toBe(true);
  });

  it('fluid, saved with nothing chosen: the reason shows above the volume, and the body scrolls there', () => {
    const onSave = saved();
    const view = render(<FluidPanel record={record()} nowMs={now} onClose={jest.fn()} onSave={onSave} />);
    const scrolled = scrollsOf(view, () => fireEvent.press(view.getByLabelText('Save')));
    expect(onSave).not.toHaveBeenCalled();
    const all = view.root.findAll((n) => typeof n.type === 'string');
    const reason = all.findIndex((n) => n.props.accessibilityRole === 'alert');
    expect(reason).toBeGreaterThan(-1);
    expect(reason).toBeLessThan(all.findIndex((n) => n.props.testID === 'anesthesia-fluid-volume'));
    expect(scrolled).toEqual([{ y: 449, animated: true }]);
  });
});

describe('with the system keyboard up, a form with a pad', () => {
  type Handler = (e: KeyboardEvent) => void;
  let handlers: Record<string, Handler[]>;
  let addListener: jest.SpyInstance;
  const frame = (screenY: number) =>
    ({ endCoordinates: { screenX: 0, screenY, width: 400, height: 300 }, duration: 0, easing: 'keyboard' }) as unknown as KeyboardEvent;
  const tell = (names: string[], e: KeyboardEvent) => act(() => names.forEach((name) => (handlers[name] ?? []).forEach((h) => h(e))));

  beforeEach(() => {
    handlers = {};
    addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: Handler) => {
      (handlers[name] ??= []).push(handler);
      return { remove: () => (handlers[name] = handlers[name].filter((h) => h !== handler)) };
    }) as unknown as typeof Keyboard.addListener);
  });
  afterEach(() => addListener.mockRestore());

  it('gives the pad’s room to the field being typed in, and has the pad back when the keyboard goes', () => {
    const view = render(<DosePanel template={spinal} record={record()} facts={facts} nowMs={now} onClose={jest.fn()} onSave={saved()} />);
    expect(view.queryByLabelText('Key 1')).not.toBeNull();
    tell(['keyboardWillChangeFrame', 'keyboardDidShow'], frame(400));
    expect(view.queryByLabelText('Key 1')).toBeNull();
    expectInFooter(view.getByLabelText(HIDE_KEYBOARD_LABEL));
    expectInFooter(view.getByLabelText('Save dose'));
    tell(['keyboardWillChangeFrame', 'keyboardDidHide'], frame(5000));
    expectInFooter(view.getByLabelText('Key 1'));
    expect(view.queryByLabelText(HIDE_KEYBOARD_LABEL)).toBeNull();
  });
});

// --- Android's Back on the read-back, and the note of the After tab ---

describe('Android’s Back on "Read it back"', () => {
  type Handler = () => boolean | null | undefined;
  let handlers: Handler[];
  let addListener: jest.SpyInstance;
  let alert: jest.SpyInstance;

  beforeEach(() => {
    handlers = [];
    addListener = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, handler: Handler) => {
      handlers.push(handler);
      return { remove: () => (handlers = handlers.filter((h) => h !== handler)) };
    }) as unknown as typeof BackHandler.addEventListener);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => {
    addListener.mockRestore();
    alert.mockRestore();
  });
  const pressBack = () => {
    let handled: boolean | null | undefined = false;
    act(() => {
      handled = handlers[handlers.length - 1]?.();
    });
    return handled;
  };

  it('only goes back to the dose form, with the dose still typed, and asks nothing', () => {
    const onClose = jest.fn();
    const onSave = saved();
    const view = render(<DosePanel template={spinal} record={record()} facts={facts} nowMs={now} readBack onClose={onClose} onSave={onSave} />);
    fireEvent.press(view.getByLabelText('Drug: Ephedrine'));
    fireEvent.press(view.getByLabelText('Key 6'));
    fireEvent.press(view.getByLabelText('Next: read it back'));
    const readBack = view.getByTestId('anesthesia-read-back');
    // The read-back is touched like any form (a scroll, a tap that missed).
    fireEvent(readBack, 'touchStart');

    expect(pressBack()).toBe(true);
    expect(alert).not.toHaveBeenCalled();
    expect(view.queryByTestId('anesthesia-read-back')).toBeNull();
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('6');
    expect(onClose).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('from the dose form it came back to, Back still asks: a dose is typed there', () => {
    const onClose = jest.fn();
    const view = render(<DosePanel template={spinal} record={record()} facts={facts} nowMs={now} readBack onClose={onClose} onSave={saved()} />);
    fireEvent.press(view.getByLabelText('Drug: Ephedrine'));
    fireEvent.press(view.getByLabelText('Key 6'));
    fireEvent.press(view.getByLabelText('Next: read it back'));
    pressBack();
    // Nothing on the dose form was touched since it was shown again.
    expect(pressBack()).toBe(true);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe(LEAVE_FORM_TITLE);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('the note of the After tab', () => {
  // The case as the phone holds it. The tab shows once anesthesia has ended; the record needs nothing for this.
  const ended: PhoneCase = {
    ...anesCase(),
    status: 'running',
    encounterId: null,
    missionId: null,
    hospital: null,
    chartingUserId: 'user-1',
    chartingUserName: 'Dr Made-up',
    chartingDeviceId: 'device-1',
    chartingSince: null,
    createdById: 'user-1',
    receivedAt: null,
  };
  const after = (noteDraft: RecoveryNoteDraft | undefined, onNoteDraft: ((d: RecoveryNoteDraft) => void) | undefined, onRound = jest.fn()) => (
    <AfterView
      anesCase={ended}
      record={record()}
      afterNotes={[]}
      nowMs={now}
      canChart
      onRound={onRound}
      onSaveNote={saved()}
      onOpenSummary={jest.fn()}
      noteDraft={noteDraft}
      onNoteDraft={onNoteDraft}
    />
  );

  /** What the case screen does: keeps the note itself, and shows the tab only some of the time. */
  const Screen: React.FC = () => {
    const [note, setNote] = React.useState<RecoveryNoteDraft>(emptyRecoveryNote);
    const [elsewhere, setElsewhere] = React.useState(false);
    return elsewhere ? (
      <BigButton label="Back to After" onPress={() => setElsewhere(false)} />
    ) : (
      after(note, setNote, jest.fn(() => setElsewhere(true)))
    );
  };

  it('is still there after the Round form was opened from the tab and closed again', () => {
    const view = render(<Screen />);
    fireEvent.press(view.getByLabelText('Any complication: Yes'));
    fireEvent.changeText(view.getByLabelText('Note after the case'), 'Made-up note: sick once in recovery');
    // "Round" takes the whole screen: the After tab is not drawn while the form is open.
    fireEvent.press(view.getByTestId('anesthesia-after-round'));
    expect(view.queryByLabelText('Note after the case')).toBeNull();
    fireEvent.press(view.getByLabelText('Back to After'));
    expect(view.getByLabelText('Note after the case').props.value).toBe('Made-up note: sick once in recovery');
    expect(view.getByLabelText('Any complication: Yes').props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
  });

  it('is emptied once it is saved', async () => {
    const view = render(<Screen />);
    fireEvent.press(view.getByLabelText('Any complication: No'));
    fireEvent.changeText(view.getByLabelText('Note after the case'), 'Made-up note');
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save note'));
    });
    expect(view.getByLabelText('Note after the case').props.value).toBe('');
  });

  it('on its own (no screen keeping it) the tab still keeps what is typed while it is shown', () => {
    const view = render(after(undefined, undefined));
    fireEvent.changeText(view.getByLabelText('Note after the case'), 'Made-up note');
    expect(view.getByLabelText('Note after the case').props.value).toBe('Made-up note');
  });
});
