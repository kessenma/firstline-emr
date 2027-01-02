// "Start a case" and the mission of the case (the owner's answer: a case started from a chart
// takes the mission the patient is planned on; with none or several, the person picks one).
//
// Held here:
// - one mission: one line says which before the person confirms, nothing is asked, and the
//   case starts on it;
// - a choice: one question, no chip chosen beforehand, and the case does not start until the
//   person has answered; "No mission" is offered only beside the person's own missions;
// - nothing to ask: the form is what it was, and the case starts with no mission.
// Made-up people, missions and numbers only.
import React from 'react';
import { Text, TextInput } from 'react-native';
import { act, fireEvent, render, type RenderAPI } from '@testing-library/react-native';
import { MONITORS, STAFFING_MODES, TECHNIQUES, TEMPLATES, type CaseMissionChoice, type StartCaseValue } from '@firstline/shared/anesthesia';
import { at } from '@firstline/shared/anesthesia/testing';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 1 }),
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

import { StartCaseView } from '../StartCaseView';

jest.setTimeout(30_000);

const now = at('14:20');
const facts = { initials: 'M.Q.', weight: { kg: 62, measuredAt: null }, allergies: 'No known allergies' };
const AMMAN = { id: 'mission-amman', name: 'Made-up Amman' };
const BEIRUT = { id: 'mission-beirut', name: 'Made-up Beirut' };
const ONE: CaseMissionChoice = { kind: 'one', mission: AMMAN };
const SEVERAL: CaseMissionChoice = { kind: 'pick', from: 'planned', missions: [AMMAN, BEIRUT], noMission: false };
const MINE: CaseMissionChoice = { kind: 'pick', from: 'mine', missions: [AMMAN, BEIRUT], noMission: true };
const LINE = 'This case goes on Made-up Amman, the mission this patient is planned on.';
const QUESTION = 'Which mission is this case on?';
const NEEDED = 'Say which mission this case is on.';

const open = (mission?: CaseMissionChoice) => {
  const onStart = jest.fn(async (_value: StartCaseValue, _missionId: string | null) => {});
  const view = render(<StartCaseView facts={facts} nowMs={now} directory={[]} mission={mission} onCancel={jest.fn()} onStart={onStart} />);
  return { view, onStart };
};

/** Everything the form asked before this work, answered. */
function fillTheRest(view: RenderAPI) {
  fireEvent.changeText(view.getByLabelText('Operation'), 'Test operation');
  fireEvent.press(view.getByLabelText(`Staffing: ${STAFFING_MODES.find((m) => m.key === 'provider')!.label}`));
  fireEvent.changeText(view.getByLabelText('Surgeon'), 'Dr Made-up');
  fireEvent.changeText(view.getByLabelText('Anesthesia provider'), 'Dr Also Made-up');
  fireEvent.press(view.getByLabelText(`Technique: ${TECHNIQUES[0]}`));
  fireEvent.press(view.getByLabelText(`Template: ${TEMPLATES[0].name}`));
  for (const m of MONITORS) fireEvent.press(view.getByLabelText(`${m.label}: In use`));
}
const pressStart = async (view: RenderAPI) => {
  await act(async () => {
    fireEvent.press(view.getByTestId('anesthesia-start-button'));
  });
};
const chosen = (view: RenderAPI, label: string) => view.getByLabelText(label).props.accessibilityState?.selected === true;

describe('Start a case: the mission', () => {
  it('one mission: one line says which, nothing is asked, and the case starts on it', async () => {
    const { view, onStart } = open(ONE);
    expect(view.getByTestId('anesthesia-start-mission-line').props.children).toBe(LINE);
    expect(view.queryByText(QUESTION)).toBeNull();
    expect(view.queryByLabelText('Mission: No mission')).toBeNull();
    fillTheRest(view);
    await pressStart(view);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0]).toEqual([expect.objectContaining({ operation: 'Test operation' }), AMMAN.id]);
  });

  it('several: one question, nothing picked beforehand, and no "No mission"', () => {
    const { view } = open(SEVERAL);
    expect(view.getByText(QUESTION)).toBeTruthy();
    expect(view.getByText('This patient is planned on more than one mission.')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-start-mission-line')).toBeNull();
    expect(chosen(view, 'Mission: Made-up Amman')).toBe(false);
    expect(chosen(view, 'Mission: Made-up Beirut')).toBe(false);
    expect(view.queryByLabelText('Mission: No mission')).toBeNull();
  });

  it('a question not answered: the case does not start, and the form says what it needs', async () => {
    const { view, onStart } = open(SEVERAL);
    fillTheRest(view);
    await pressStart(view);
    expect(onStart).not.toHaveBeenCalled();
    expect(view.getByText(NEEDED)).toBeTruthy();
    // Answered: the line goes and the case starts on the pick.
    fireEvent.press(view.getByLabelText('Mission: Made-up Beirut'));
    expect(view.queryByText(NEEDED)).toBeNull();
    expect(chosen(view, 'Mission: Made-up Beirut')).toBe(true);
    expect(chosen(view, 'Mission: Made-up Amman')).toBe(false);
    await pressStart(view);
    expect(onStart.mock.calls[0]?.[1]).toBe(BEIRUT.id);
  });

  it('with an empty form the mission is the first thing listed as needed', async () => {
    const { view, onStart } = open(MINE);
    await pressStart(view);
    expect(onStart).not.toHaveBeenCalled();
    const listed = view.getByTestId('anesthesia-start-errors');
    const lines: unknown[] = listed.findAllByType(Text).map((n) => n.props.children);
    expect(lines.flat().filter((l) => typeof l === 'string')[0]).toBe(NEEDED);
  });

  it('none planned: the person’s own missions and "No mission", nothing picked; "No mission" starts the case with none', async () => {
    const { view, onStart } = open(MINE);
    expect(view.getByText('This patient is not planned on a mission. Pick one of yours, or no mission.')).toBeTruthy();
    for (const label of ['Mission: Made-up Amman', 'Mission: Made-up Beirut', 'Mission: No mission']) expect(chosen(view, label)).toBe(false);
    fillTheRest(view);
    fireEvent.press(view.getByLabelText('Mission: No mission'));
    expect(chosen(view, 'Mission: No mission')).toBe(true);
    await pressStart(view);
    expect(onStart.mock.calls[0]?.[1]).toBeNull();
  });

  it('none planned: a mission of their own starts the case on it', async () => {
    const { view, onStart } = open(MINE);
    fillTheRest(view);
    fireEvent.press(view.getByLabelText('Mission: Made-up Amman'));
    await pressStart(view);
    expect(onStart.mock.calls[0]?.[1]).toBe(AMMAN.id);
  });

  it('nothing to ask: the form says nothing about a mission and the case starts with none, as before', async () => {
    for (const mission of [undefined, { kind: 'none' } as CaseMissionChoice]) {
      const { view, onStart } = open(mission);
      expect(view.queryByTestId('anesthesia-start-mission-line')).toBeNull();
      expect(view.queryByText(QUESTION)).toBeNull();
      expect(view.queryByText(/mission/i)).toBeNull();
      fillTheRest(view);
      await pressStart(view);
      expect(onStart.mock.calls[0]?.[1]).toBeNull();
      view.unmount();
    }
  });

  it('the question adds nothing else to the form: the same fields, in the same order, after it', () => {
    const labels = (view: RenderAPI) =>
      view.UNSAFE_getAllByType(TextInput).map((n) => n.props.accessibilityLabel as string | undefined);
    const plain = labels(open().view);
    expect(plain.length).toBeGreaterThan(1);
    expect(labels(open(ONE).view)).toEqual(plain);
    expect(labels(open(MINE).view)).toEqual(plain);
  });
});
