// The People sheet of the phone's Theatre list with a lead's label (PlannerSheets.tsx). Held here:
// - a lead carries the label after the name, in the same wrapping row, and a screen reader
//   hears it after the name;
// - everyone else, and a person without an account, is drawn as before;
// - without the label reader the sheet is as it was;
// - the label changes nothing a tap does: the same person is handed to onPick.
// The words come from the shared labels file. Made-up people only.
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import type { SheetPerson } from '../../../utils/myCases/faces';
import { leadLabelOnMission, markersFromRows } from '../../../utils/myCases/leadMarkers';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../Faces', () => ({ Face: () => null }));
jest.mock('../MedGemmaButton', () => ({ MedGemmaButton: () => null }));
jest.mock('../parts', () => {
  const { Text: T, View: V } = require('react-native');
  return {
    PanelModal: ({ visible, children, testID }: { visible: boolean; children: React.ReactNode; testID?: string }) =>
      visible ? <V testID={testID}>{children}</V> : null,
    BodyText: ({ children }: { children: React.ReactNode }) => <T>{children}</T>,
    SectionTitle: ({ children }: { children: React.ReactNode }) => <T>{children}</T>,
    Chips: () => null,
    SmallButton: () => null,
  };
});

import { PeopleSheet } from '../PlannerSheets';

const ANES = MISSION_ROLE_LABELS.anesthesia_lead.label;
const SURG = MISSION_ROLE_LABELS.surgical_lead.label;
const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

const person = (key: string, name: string, role: SheetPerson['role'], count: number, userId: string | null = key): SheetPerson => ({
  key,
  userId,
  localStaffId: userId ? null : key,
  name,
  image: null,
  role,
  count,
});
const PEOPLE: SheetPerson[] = [
  person('sara', 'Sara Example', 'anesthesia_provider', 2),
  person('omar', 'Omar Sample', 'surgeon', 1),
  person('lina', 'Lina Madeup', 'surgeon', 0),
  person('local:1', 'Nurse Without Account', 'nurse', 1, null),
];
const MARKERS = markersFromRows([
  { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'sara', role: 'anesthesia_lead' },
  { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'omar', role: 'surgical_lead' },
  { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'lina', role: 'planner' },
]);
const leadOf = (userId: string | null) => leadLabelOnMission(MARKERS, 'mission-a', userId);

const sheet = (props: Partial<React.ComponentProps<typeof PeopleSheet>> = {}) => (
  <PeopleSheet visible people={PEOPLE} dayWord="Today" leadOf={leadOf} onPick={jest.fn()} onClose={jest.fn()} {...props} />
);

describe('the People sheet', () => {
  it('shows a lead’s label after the name, in the row the name is in', () => {
    const view = render(sheet());
    const sara = view.getByTestId('people-sheet-sara');
    expect(view.getByTestId('people-sheet-lead-sara').props.children).toBe(ANES);
    expect(view.getByTestId('people-sheet-lead-omar').props.children).toBe(SURG);
    const said = sara.findAllByType(Text).map((t) => String(t.props.children));
    expect(said.slice(0, 2)).toEqual(['Sara Example', ANES]);
    // The nearest box that holds both the name and the label.
    let row = view.getByTestId('people-sheet-lead-sara').parent;
    while (row && !(row.props.style && row.findAll((n) => n.props.children === 'Sara Example').length > 0)) row = row.parent;
    expect(flat(row?.props.style).flexWrap).toBe('wrap');
    expect(flat(row?.props.style).flexDirection).toBe('row');
  });

  it('the name keeps all its lines and may shrink; the label is not cut either', () => {
    const view = render(sheet());
    const name = view.getByText('Sara Example');
    expect(name.props.numberOfLines).toBeUndefined();
    expect(flat(name.props.style).flexShrink).toBe(1);
    expect(view.getByTestId('people-sheet-lead-sara').props.numberOfLines).toBeUndefined();
  });

  it('a planner, an unmarked person and a person without an account carry no label', () => {
    const view = render(sheet());
    expect(view.queryByTestId('people-sheet-lead-lina')).toBeNull();
    expect(view.queryByTestId('people-sheet-lead-local:1')).toBeNull();
    expect(view.getByText('Nurse Without Account')).toBeTruthy();
  });

  it('a screen reader hears the label after the name, and nothing new for the others', () => {
    const view = render(sheet());
    expect(view.getByTestId('people-sheet-sara').props.accessibilityLabel).toBe(`Sara Example, ${ANES}, Anesthesia, 2 cases`);
    expect(view.getByTestId('people-sheet-omar').props.accessibilityLabel).toBe(`Omar Sample, ${SURG}, Surgeon, 1 case`);
    expect(view.getByTestId('people-sheet-lina').props.accessibilityLabel).toBe('Lina Madeup, Surgeon, 0 cases');
  });

  it('without the label reader the sheet is as it was', () => {
    const view = render(sheet({ leadOf: undefined }));
    expect(view.queryByText(ANES)).toBeNull();
    expect(view.queryByText(SURG)).toBeNull();
    expect(view.getByTestId('people-sheet-sara').props.accessibilityLabel).toBe('Sara Example, Anesthesia, 2 cases');
  });

  it('a tap hands over the same person, with or without a label', () => {
    const onPick = jest.fn();
    const view = render(sheet({ onPick }));
    fireEvent.press(view.getByTestId('people-sheet-omar'));
    fireEvent.press(view.getByTestId('people-sheet-lina'));
    expect(onPick.mock.calls.map(([p]) => p)).toEqual([PEOPLE[1], PEOPLE[2]]);
  });
});
