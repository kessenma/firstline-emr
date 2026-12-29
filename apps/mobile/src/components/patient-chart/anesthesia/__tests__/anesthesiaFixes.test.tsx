// The four fixes of package F1 as the screens show them: an antibiotic the organization marked
// counts (chips and the Missing list, with the honest Missing sentence), a surgeon-led case with
// nobody separate watching is not labelled "with a watcher", a correction's dose form leaves
// out the entry it replaces, and a form's Save stays reachable while the keyboard is up.
// Made-up people, drugs and numbers only: a number stands for "what someone typed".
import React from 'react';
import { Keyboard, type KeyboardEvent } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { lightColors } from '../../../../utils/colors';
import { LOAD_CALC_TABLE, NO_SEPARATE_WATCHER, templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, checklist, dose, event, reading, record } from '@firstline/shared/anesthesia/testing';
import { resolveLists } from '../../../../utils/anesthesia/lists';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';
import { DosePanel } from '../DosePanel';
import { NotePanel } from '../FluidNotePanels';
import { HIDE_KEYBOARD_LABEL } from '../KeyboardForm';
import { NowView } from '../NowView';
import { SummaryView } from '../SummaryView';
import { WatcherView } from '../WatcherView';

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
const facts = { initials: 'M.Q.', weight: { kg: 50, measuredAt: null }, allergies: 'No known allergies' };
const now = at('14:20');

// The organization's own drug list: Samplecillin, marked as an antibiotic by an admin.
const OWN = resolveLists(
  [],
  [
    { id: 'd1', key: 'samplecillin', name: 'Samplecillin', unit: 'g', route: 'IV', antibiotic: 1, active: 1, position: 1 },
    { id: 'd2', key: 'midazolam', name: 'Midazolam', unit: 'mg', route: 'IV', antibiotic: 0, active: 1, position: 2 },
  ],
);
const BUILT_IN = resolveLists([], []);
const marked = (clock: string) => dose('Samplecillin', 2, 'g', clock, { id: `abx-${clock}`, drugKey: 'samplecillin' });
const typedFree = (clock: string) => dose('Samplecillin', 2, 'g', clock, { id: `typed-${clock}` });

const CHIP = 'Antibiotic not charted yet';
const MISSING = 'No dose marked as an antibiotic before incision';

describe('an antibiotic the organization marked counts', () => {
  const started = (doses: ReturnType<typeof dose>[]) =>
    record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:18')], doses });

  const nowView = (doses: ReturnType<typeof dose>[], lists = OWN) =>
    render(
      <NowView
        anesCase={anesCase()}
        template={spinal}
        record={started(doses)}
        facts={facts}
        nowMs={now}
        readOnly={false}
        drugs={lists.drugMarks}
        onOpenPanel={jest.fn()}
        onStep={jest.fn()}
        onSkip={jest.fn()}
      />,
    );

  it('the Now view: the chip goes once the marked drug is charted, and stays for a dose typed free', () => {
    expect(nowView([]).getByText(CHIP)).toBeTruthy();
    expect(nowView([marked('14:05')]).queryByText(CHIP)).toBeNull();
    expect(nowView([typedFree('14:05')]).getByText(CHIP)).toBeTruthy();
    // With the built-in list only, the organization's key is not known.
    expect(nowView([marked('14:05')], BUILT_IN).getByText(CHIP)).toBeTruthy();
    // The built-in "Antibiotic" button still clears it.
    const builtIn = dose('Antibiotic: cefazolin', 1, 'g', '14:05', { drugKey: 'antibiotic' });
    expect(nowView([builtIn]).queryByText(CHIP)).toBeNull();
    expect(nowView([builtIn], BUILT_IN).queryByText(CHIP)).toBeNull();
  });

  it('the watcher’s screen: the same chip, read from the same list', () => {
    const watcher = (doses: ReturnType<typeof dose>[]) =>
      render(
        <WatcherView
          anesCase={anesCase({ staffingMode: 'surgeon_led' })}
          template={spinal}
          record={started(doses)}
          facts={facts}
          nowMs={now}
          readOnly={false}
          lists={OWN}
          onRound={jest.fn()}
          onDose={jest.fn()}
          onCallForHelp={jest.fn()}
        />,
      );
    expect(watcher([]).getByText(CHIP)).toBeTruthy();
    expect(watcher([marked('14:05')]).queryByText(CHIP)).toBeNull();
    expect(watcher([typedFree('14:05')]).getByText(CHIP)).toBeTruthy();
  });
});

function phoneCase(over: Partial<PhoneCase> = {}): PhoneCase {
  return {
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
    ...over,
  };
}

function summary(props: { doses?: ReturnType<typeof dose>[]; lists?: typeof OWN; anesCase?: PhoneCase } = {}) {
  // Incision at 14:12, anesthesia end at 14:30, rounds every 5 minutes, all three pauses done.
  const full = record({
    events: [event('anesthesia_start', '14:00'), event('incision', '14:12'), event('anesthesia_end', '14:30')],
    checklists: [checklist('checklist_1', '14:01'), checklist('checklist_2', '14:10'), checklist('checklist_3', '14:28')],
    doses: props.doses ?? [],
    readings: ['14:05', '14:10', '14:15', '14:20', '14:25', '14:30'].map((c) => reading(c)),
  });
  return render(
    <SummaryView
      anesCase={props.anesCase ?? phoneCase()}
      template={spinal}
      templateIsDraft
      staff={[]}
      record={full}
      drugs={(props.lists ?? OWN).drugMarks}
      afterNotes={[]}
      lines={[]}
      controlled={[]}
      controlledIsDraft
      unsent={[]}
      facts={facts}
      nowMs={at('15:00')}
      canChart
      onStrike={jest.fn(async () => {})}
      onReplace={jest.fn()}
      onSign={jest.fn(async () => {})}
      onControlledDrug={jest.fn()}
      onLateNote={jest.fn()}
      onSendAgain={jest.fn(async () => {})}
    />,
  );
}

describe('the Summary’s Missing list', () => {
  it('says only what the app knows when no marked antibiotic was charted before incision', () => {
    const { getByText, queryByText } = summary({ doses: [typedFree('14:02')] });
    expect(getByText(MISSING)).toBeTruthy();
    expect(queryByText('No antibiotic charted before incision')).toBeNull();
  });

  it('an organization-marked antibiotic before incision clears the line; after incision it does not', () => {
    expect(summary({ doses: [marked('14:02')] }).queryByText(MISSING)).toBeNull();
    expect(summary({ doses: [marked('14:20')] }).getByText(MISSING)).toBeTruthy();
    // Read with the built-in list only, the organization's key is not known.
    expect(summary({ doses: [marked('14:02')], lists: BUILT_IN }).getByText(MISSING)).toBeTruthy();
  });

  it('the built-in Antibiotic button still clears it', () => {
    const builtIn = dose('Antibiotic: cefazolin', 1, 'g', '14:02', { drugKey: 'antibiotic' });
    expect(summary({ doses: [builtIn] }).queryByText(MISSING)).toBeNull();
    expect(summary({ doses: [builtIn], lists: BUILT_IN }).queryByText(MISSING)).toBeNull();
  });
});

describe('a surgeon-led case with nobody separate watching', () => {
  it('the Summary says "Surgeon-led" and the plan’s sentence, never "with a watcher"', () => {
    const alone = summary({ anesCase: phoneCase({ staffingMode: 'surgeon_led', noSeparateWatcher: true }) });
    expect(alone.getByTestId('anesthesia-summary-staffing').props.children).toMatch(/ · Surgeon-led$/);
    expect(alone.getByText(NO_SEPARATE_WATCHER)).toBeTruthy();
    expect(alone.queryByText(/with a watcher/)).toBeNull();
  });

  it('with a separate watcher the label keeps its full wording', () => {
    const watched = summary({ anesCase: phoneCase({ staffingMode: 'surgeon_led', noSeparateWatcher: false }) });
    expect(watched.getByTestId('anesthesia-summary-staffing').props.children).toMatch(/ · Surgeon-led, with a watcher$/);
    expect(watched.queryByText(NO_SEPARATE_WATCHER)).toBeNull();
  });
});

describe('strike and chart the right one: the dose form', () => {
  const wrong = dose('Antibiotic: Cefazolin', 11, 'g', '14:05', { id: 'dose-wrong', drugKey: 'antibiotic' });
  const setup = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = jest.fn(async () => {});
    const view = render(
      <DosePanel
        template={spinal}
        record={record({ doses: [wrong] })}
        facts={facts}
        nowMs={now}
        replacesId="dose-wrong"
        onClose={jest.fn()}
        onSave={onSave}
        {...props}
      />,
    );
    return { ...view, onSave };
  };

  it('the total leaves out the entry being replaced (it read 11 g for a 1 g correction)', () => {
    const { getByLabelText, getByText, getByTestId, queryByText } = setup();
    fireEvent.press(getByLabelText('Drug: Antibiotic'));
    expect(getByText('Total so far: none charted')).toBeTruthy();
    expect(queryByText('Total so far: 11 g')).toBeNull();
    expect(getByTestId('anesthesia-dose-replaces').props.children).toBe(
      'Replaces Antibiotic: Cefazolin 11 g IV, which is left out of the sums here.',
    );
  });

  it('another dose of the same drug that stays on the record still counts', () => {
    const kept = dose('Antibiotic: Cefazolin', 1, 'g', '13:40', { id: 'dose-kept', drugKey: 'antibiotic' });
    const { getByLabelText, getByText } = setup({ record: record({ doses: [kept, wrong] }) });
    fireEvent.press(getByLabelText('Drug: Antibiotic'));
    expect(getByText('Total so far: 1 g')).toBeTruthy();
  });

  it('opened as a new dose, not a correction, everything counts as before', () => {
    const { getByLabelText, getByText, queryByTestId } = setup({ replacesId: null });
    fireEvent.press(getByLabelText('Drug: Antibiotic'));
    expect(getByText('Total so far: 11 g')).toBeTruthy();
    expect(queryByTestId('anesthesia-dose-replaces')).toBeNull();
  });

  it('per kg is the typed dose over the chart weight, with nothing of the replaced entry in it', () => {
    const { getByLabelText, getByText } = setup();
    fireEvent.press(getByLabelText('Drug: Antibiotic'));
    fireEvent.press(getByLabelText('Key 1'));
    expect(getByText('This dose: 0.02 g per kg (chart weight 50 kg)')).toBeTruthy();
  });

  it('the limit check adds the typed dose to what stays on the record, not to the entry being replaced', async () => {
    const block = templateByKey('block_local')!;
    const slip = dose('Lidocaine', 200, 'mg', '14:05', { id: 'la-wrong', drugKey: 'lidocaine', route: 'Local' });
    const light = { ...facts, weight: { kg: 60, measuredAt: null } };
    const { getByLabelText, getByText, queryByText, queryByTestId, onSave } = setup({
      template: block,
      record: record({ doses: [slip] }),
      facts: light,
      limitTable: LOAD_CALC_TABLE,
      replacesId: 'la-wrong',
    });
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    expect(getByText('Total so far: none charted')).toBeTruthy();
    for (const key of ['2', '0']) fireEvent.press(getByLabelText(`Key ${key}`));
    // 60 kg, 3 mg per kg: the limit is 180 mg. 20 mg is 11% of it; with the slip it read 123%.
    expect(getByText('Lidocaine: 20 mg with this dose (0.33 mg per kg)')).toBeTruthy();
    expect(getByText('11% of the limit')).toBeTruthy();
    expect(queryByText('Over the limit in your table')).toBeNull();
    // So saving does not ask "Save anyway?" for a slip that is being struck.
    fireEvent.press(getByText('Save dose'));
    await Promise.resolve();
    expect(queryByTestId('anesthesia-over-limit-question')).toBeNull();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ drug: 'Lidocaine', dose: 20, unit: 'mg' }), now);
  });

  it('the same slip counted, as a new dose: the check is unchanged', () => {
    const block = templateByKey('block_local')!;
    const slip = dose('Lidocaine', 200, 'mg', '14:05', { id: 'la-wrong', drugKey: 'lidocaine', route: 'Local' });
    const { getByLabelText, getByText } = setup({
      template: block,
      record: record({ doses: [slip] }),
      facts: { ...facts, weight: { kg: 60, measuredAt: null } },
      limitTable: LOAD_CALC_TABLE,
      replacesId: null,
    });
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    for (const key of ['2', '0']) fireEvent.press(getByLabelText(`Key ${key}`));
    expect(getByText('123% of the limit')).toBeTruthy();
    expect(getByText('Over the limit in your table')).toBeTruthy();
  });
});

describe('a form while the keyboard is up', () => {
  type Handler = (e: KeyboardEvent) => void;
  let handlers: Record<string, Handler[]>;
  let addListener: jest.SpyInstance;
  let dismiss: jest.SpyInstance;

  beforeEach(() => {
    handlers = {};
    addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: Handler) => {
      (handlers[name] ??= []).push(handler);
      return { remove: () => (handlers[name] = handlers[name].filter((h) => h !== handler)) };
    }) as unknown as typeof Keyboard.addListener);
    dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  });

  afterEach(() => {
    addListener.mockRestore();
    dismiss.mockRestore();
  });

  const keyboardAt = (screenY: number) =>
    ({ endCoordinates: { screenX: 0, screenY, width: 400, height: 300 }, duration: 0, easing: 'keyboard' }) as unknown as KeyboardEvent;
  const emit = (name: string, e: KeyboardEvent) => act(() => (handlers[name] ?? []).forEach((h) => h(e)));

  it('keeps Save in the form and offers "Hide keyboard", which puts the keyboard away', () => {
    const { getByText, queryByText, getByLabelText } = render(<NotePanel nowMs={now} onClose={jest.fn()} onSave={jest.fn(async () => {})} />);
    expect(getByText('Save note')).toBeTruthy();
    expect(queryByText(HIDE_KEYBOARD_LABEL)).toBeNull();

    emit('keyboardWillChangeFrame', keyboardAt(500));
    expect(getByText(HIDE_KEYBOARD_LABEL)).toBeTruthy();
    expect(getByText('Save note')).toBeTruthy();

    fireEvent.press(getByLabelText(HIDE_KEYBOARD_LABEL));
    expect(dismiss).toHaveBeenCalledTimes(1);

    // The keyboard gone (its frame is at the bottom of the screen): the button goes too.
    emit('keyboardWillChangeFrame', keyboardAt(100000));
    expect(queryByText(HIDE_KEYBOARD_LABEL)).toBeNull();
    expect(getByText('Save note')).toBeTruthy();
  });

  it('stops listening when the form closes', () => {
    const view = render(<NotePanel nowMs={now} onClose={jest.fn()} onSave={jest.fn(async () => {})} />);
    emit('keyboardWillChangeFrame', keyboardAt(500));
    view.unmount();
    expect(Object.values(handlers).flat()).toHaveLength(0);
  });
});
