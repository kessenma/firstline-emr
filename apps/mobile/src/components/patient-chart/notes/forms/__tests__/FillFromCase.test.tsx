// "Fill from the case" in the phone's procedure note (FillFromCase.tsx). Held here:
// - feature off, or no case that has started: nothing is drawn;
// - one tap fills Procedure Name only when it is empty, and adds the block to Notes under what
//   is there; nothing else of the note is touched and no dose or drug is written;
// - a second tap adds nothing: it says the lines are there and asks; "Add them again" adds
//   them, "Leave the note as it is" does not;
// - a case that is not on this phone, or cannot be read, fills nothing and says so;
// - with several cases the person picks one;
// - it reads through the phone's own database only.
// How it looks was seen on a simulator. Made-up people and numbers only.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { formatDay } from '@firstline/shared/anesthesia';
import { CASE_ID, NEWER_CASE_ID, PATIENT_ID, caseRows, noteCaseRows } from '../../../../../testing/anesthesiaCaseRows';
import {
  FILL_AGAIN,
  FILL_BUTTON,
  FILL_FAILED,
  FILL_KEEPS_NO_LINK,
  FILL_LEAVE,
  FILL_NOT_ON_PHONE,
  FILL_PICK,
} from '../../../../../utils/anesthesia/readOnly';

let mockBeta: string[] = ['anesthesia_record'];
let mockCases: Record<string, unknown>[] = [];
let mockUnsent: Record<string, unknown>[] = [];
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE patient_id = \?/.test(sql) ? mockCases : /anesthesia_unsent/.test(sql) ? mockUnsent : [],
  error: null,
}));
jest.mock('../../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
}));
jest.mock('../../../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
jest.mock('../../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
const mockRead = jest.fn();
jest.mock('../../../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' }),
  readCaseForNote: (caseId: string, patientId: string) => mockRead(caseId, patientId),
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The note form's own fields, as their labels only (the real ones need the native sheet).
jest.mock('../../../../form/TextInputField', () => {
  const { Text: T } = require('react-native');
  return { TextInputField: ({ label }: { label: string }) => <T>{label}</T> };
});
jest.mock('../../../../form/TextAreaField', () => {
  const { Text: T } = require('react-native');
  return { TextAreaField: ({ label }: { label: string }) => <T>{label}</T> };
});
jest.mock('../../../../ui/Tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
}));

import { Text } from 'react-native';
import { FillFromCase } from '../FillFromCase';
import { ProcedureNoteForm } from '../ProcedureNoteForm';

const mockFetch = jest.fn(() => {
  throw new Error('no request may leave the phone here');
});

jest.setTimeout(30_000);

const DAY = formatDay('2026-03-03T08:00:00.000Z');
const only = (id: string) => caseRows.filter((r) => r.id === id);

/** The form's two fields, kept as the form keeps them, so a second tap sees the first fill. */
function Form({ start, onChange }: { start: { procedureName: string; notes: string }; onChange: jest.Mock }) {
  const [note, setNote] = React.useState(start);
  return (
    <FillFromCase
      patientId={PATIENT_ID}
      note={note}
      onChange={(name, value) => {
        onChange(name, value);
        setNote((prev) => ({ ...prev, [name]: value }));
      }}
    />
  );
}

async function press(view: ReturnType<typeof render>, testID: string) {
  await act(async () => {
    fireEvent.press(view.getByTestId(testID));
  });
}

beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockCases = only(CASE_ID);
  mockUnsent = [];
  mockQuery.mockClear();
  mockRead.mockReset();
  mockRead.mockImplementation(async () => noteCaseRows);
  mockFetch.mockClear();
  (globalThis as { fetch?: unknown }).fetch = mockFetch;
});

describe('Fill from the case on the phone', () => {
  it('feature off: draws nothing, runs no query and reads no case', () => {
    mockBeta = [];
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={jest.fn()} />);
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });

  it('no case that has started (none at all, or only a planned one): no button', () => {
    mockCases = [];
    expect(render(<Form start={{ procedureName: '', notes: '' }} onChange={jest.fn()} />).toJSON()).toBeNull();
    mockCases = only('case-3');
    expect(render(<Form start={{ procedureName: '', notes: '' }} onChange={jest.fn()} />).toJSON()).toBeNull();
  });

  it('shows the button with the Beta mark beside it, and nothing is filled before it is tapped', () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    expect(view.getByText(FILL_BUTTON)).toBeTruthy();
    expect(FILL_BUTTON).toBe('Fill from the case');
    expect(view.getByTestId('fill-from-case-beta').props.children).toBe('In review');
    expect(onChange).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });

  it('one tap: Procedure Name gets the operation, Notes get the block under what was typed, and it says so', async () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: 'Typed before.' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-done')).toBeTruthy(), { timeout: 10_000 });
    expect(mockRead).toHaveBeenCalledWith(CASE_ID, PATIENT_ID);
    expect(onChange.mock.calls.map(([name]) => name)).toEqual(['procedureName', 'notes']);
    expect(onChange.mock.calls[0][1]).toBe('Made-up tibial nail');
    const notes = onChange.mock.calls[1][1] as string;
    expect(notes.startsWith(`Typed before.\n\nFrom the anesthesia record, ${DAY}\n`)).toBe(true);
    expect(notes).toContain('Technique: Spinal');
    expect(notes).toContain('Surgeon: Dr Omar Khalil');
    expect(view.getByTestId('fill-from-case-done').props.children).toBe(
      `Procedure Name and Notes filled from the case of ${DAY}. ${FILL_KEEPS_NO_LINK}`,
    );
  });

  it('writes text into those two fields only, and no dose or drug', async () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2), { timeout: 10_000 });
    for (const [name, value] of onChange.mock.calls) {
      expect(['procedureName', 'notes']).toContain(name);
      expect(typeof value).toBe('string');
      for (const word of ['Bupivacaine', 'Samplecillin', 'Struckamine', 'Noroutine', ' mg', ' mcg']) expect(value).not.toContain(word);
    }
  });

  it('a Procedure Name that is already typed is left as it is, and the sentence says so', async () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: 'Typed name', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-done')).toBeTruthy(), { timeout: 10_000 });
    expect(onChange.mock.calls.map(([name]) => name)).toEqual(['notes']);
    expect(view.getByTestId('fill-from-case-done').props.children).toBe(
      `Notes filled from the case of ${DAY}. Procedure Name was left as it is. ${FILL_KEEPS_NO_LINK}`,
    );
  });

  it('a second tap adds nothing: it says the lines are there and asks; leaving adds nothing', async () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2), { timeout: 10_000 });
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-ask')).toBeTruthy(), { timeout: 10_000 });
    expect(view.getByText(`The Notes already have lines from the case of ${DAY}. Nothing was added.`)).toBeTruthy();
    expect(view.getByText(FILL_AGAIN)).toBeTruthy();
    expect(view.getByText(FILL_LEAVE)).toBeTruthy();
    expect(view.queryByTestId('fill-from-case-done')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(2);
    await press(view, 'fill-from-case-leave');
    expect(view.queryByTestId('fill-from-case-ask')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('"Add them again" adds the block a second time, under what is there, and never the name', async () => {
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2), { timeout: 10_000 });
    const once = onChange.mock.calls[1][1] as string;
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-again')).toBeTruthy(), { timeout: 10_000 });
    await press(view, 'fill-from-case-again');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(3), { timeout: 10_000 });
    expect(onChange.mock.calls[2]).toEqual(['notes', `${once}\n\n${once}`]);
  });

  it('a case that is not on this phone fills nothing and says so plainly', async () => {
    mockRead.mockImplementation(async () => ({ ...noteCaseRows, case: [] }));
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-problem')).toBeTruthy(), { timeout: 10_000 });
    expect(view.getByTestId('fill-from-case-problem').props.children).toBe(FILL_NOT_ON_PHONE);
    expect(onChange).not.toHaveBeenCalled();
    expect(view.queryByTestId('fill-from-case-done')).toBeNull();
  });

  it('a case that cannot be read fills nothing and says so', async () => {
    mockRead.mockImplementation(async () => {
      throw new Error('The local database is not open yet.');
    });
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-problem')).toBeTruthy(), { timeout: 10_000 });
    expect(view.getByTestId('fill-from-case-problem').props.children).toBe(FILL_FAILED);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('several cases: the tap opens the list, newest first, and the one picked is the one read', async () => {
    mockCases = caseRows;
    const onChange = jest.fn();
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={onChange} />);
    await press(view, 'fill-from-case-button');
    expect(view.getByText(FILL_PICK)).toBeTruthy();
    expect(mockRead).not.toHaveBeenCalled();
    // The planned case is not offered.
    expect(view.queryByTestId('fill-from-case-choice-case-3')).toBeNull();
    expect(view.getByTestId(`fill-from-case-choice-${NEWER_CASE_ID}`)).toBeTruthy();
    await press(view, `fill-from-case-choice-${CASE_ID}`);
    await waitFor(() => expect(view.getByTestId('fill-from-case-done')).toBeTruthy(), { timeout: 10_000 });
    expect(mockRead).toHaveBeenCalledWith(CASE_ID, PATIENT_ID);
    expect(view.queryByText(FILL_PICK)).toBeNull();
  });

  it('in the procedure note’s form it sits under Attending Physician and above Procedure Name, and only with a patient', () => {
    const note = { attendingPhysician: 'Dr Omar Khalil', procedureName: '', diagnosis: '', notes: '', plan: '' };
    const form = (patientId?: string) => (
      <ProcedureNoteForm note={note as never} onChange={jest.fn()} patientId={patientId} />
    );
    const view = render(form(PATIENT_ID));
    const said = view.root.findAllByType(Text).map((t) => String(t.props.children));
    expect(said.indexOf('Attending Physician')).toBeGreaterThan(-1);
    expect(said.indexOf(FILL_BUTTON)).toBeGreaterThan(said.indexOf('Attending Physician'));
    expect(said.indexOf('Procedure Name')).toBeGreaterThan(said.indexOf(FILL_BUTTON));
    // The In review mark stands beside this button and nowhere else on the form.
    expect(said.filter((s) => s === 'In review')).toHaveLength(1);
    expect(said.filter((s) => s === 'Beta')).toHaveLength(0);
    view.unmount();
    expect(render(form(undefined)).queryByText(FILL_BUTTON)).toBeNull();
    mockBeta = [];
    expect(render(form(PATIENT_ID)).queryByText(FILL_BUTTON)).toBeNull();
  });

  it('asks no server', async () => {
    const view = render(<Form start={{ procedureName: '', notes: '' }} onChange={jest.fn()} />);
    await press(view, 'fill-from-case-button');
    await waitFor(() => expect(view.getByTestId('fill-from-case-done')).toBeTruthy(), { timeout: 10_000 });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
