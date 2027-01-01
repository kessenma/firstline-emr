// Asking for anesthesia from a chart on the phone, as the chart composes it: the button on the
// Anesthesia record bar, the gate, the hook (useAnesthesiaRequests) and the sheet
// (AnesthesiaRequestSheet.tsx). Held here:
// - anesthesia record off, or the sheet closed: nothing drawn, no query, nothing asked;
// - the bar's button opens the sheet, and the bar alone still runs its one count;
// - without a connection the asking button says so and cannot be pressed, nothing is sent, and
//   the sheet does not claim that nobody asked; a request the phone holds is shown;
// - Ask is offered only when the server said this person may ask;
// - the form picks nothing for the person, says what is missing in the shared words, and sends
//   what the web sends;
// - a refusal is the server's sentence as it came; someone asking meanwhile closes the form;
// - the buttons of the open request are exactly the moves the server listed;
// - every state says the shared words, in the web's order.
// How it looks was seen on a simulator. Made-up people only.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import {
  ASK_BUTTON,
  ASK_DAY_LABEL,
  ASK_LATER_DOES,
  ASK_NOW_DOES,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_PICK_A_REASON,
  ASK_PICK_WHEN,
  ASK_REASON_LABEL,
  ASK_SAY_WHAT_OTHER,
  ASK_SENDING,
  ASK_WHEN_LABEL,
  EARLIER_REQUESTS,
  GIVE_TO_HINT,
  GIVE_TO_TITLE,
  LATER_TELLS_NOBODY,
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_TOOK_IT_YET,
  NO_OPEN_REQUEST,
  NO_REQUEST_YET,
  REQUESTS_LOADING,
  REQUEST_ACTIONS,
  REQUEST_CARD_TITLE,
  REQUEST_HISTORY_HIDE,
  REQUEST_HISTORY_SHOW,
  REQUEST_IS_NOT_AN_ORDER,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS_DRAFT_LINE,
  REQUEST_REASON_LABELS,
  SEND_REQUEST_BUTTON,
  TAKE_REFUSED_MESSAGE,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  earlierRequestLine,
  formatClock,
  formatDay,
  requestEventWords,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
} from '@firstline/shared/anesthesia';
import {
  NOW,
  PATIENT_A,
  REQUEST_CLOSED,
  REQUEST_NOW,
  TAKER,
  aboutOf,
  answerOf,
  minutesAgo,
  sentRow,
  syncedRow,
} from '../../../../testing/anesthesiaRequestRows';
import { BETA_LINE } from '../../../../utils/anesthesia/feature';
import {
  ASK_NEEDS_CONNECTION,
  REQUEST_NEEDS_CONNECTION,
  REQUEST_NEEDS_CONNECTION_LINE,
  REQUEST_NOT_SENT_NO_CONNECTION,
  SHOWN_FROM_THIS_PHONE,
} from '../../../../utils/anesthesia/requests';

jest.setTimeout(30_000);

type Row = Record<string, unknown>;
type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string };

let mockBeta: string[] = ['anesthesia_record'];
let mockConnected = true;
let mockSynced: Row[] = [];
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  if (/FROM anesthesia_requests WHERE patient_id = \?/.test(sql)) return { data: mockSynced, error: null };
  if (/COUNT\(\*\) AS n FROM surgical_cases/.test(sql)) return { data: [{ n: 1 }], error: null };
  return { data: [], error: null };
});
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
const NOBODY_ASKED: AnesthesiaRequestsResponse = { requests: [], about: {}, mayAsk: true, localStaff: false };
const mockOfPatient = jest.fn(async (_patientId: string): Promise<Answer<AnesthesiaRequestsResponse>> => ({ ok: true, data: NOBODY_ASKED }));
const mockAsk = jest.fn(async (_body: unknown): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockMove = jest.fn(async (_id: string, _action: string, _to?: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockOne = jest.fn(async (_id: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockPeople = jest.fn(async (_id: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
jest.mock('../../../../services/anesthesiaRequests', () => ({
  fetchPatientRequests: (patientId: string) => mockOfPatient(patientId),
  fetchMissionRequests: jest.fn(),
  fetchRequest: (id: string) => mockOne(id),
  fetchRequestWithPeople: (id: string) => mockPeople(id),
  askForAnesthesia: (body: unknown) => mockAsk(body),
  moveRequest: (id: string, action: string, to?: string) => mockMove(id, action, to),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The bar's count is a query of its own; the record's write service is not loaded here.
jest.mock('../../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-1', name: 'Made-up Clinician', deviceId: 'device-1' }),
}));
// The app's panel is a native sheet; here it shows its title and, when open, its children.
jest.mock('../../../my-cases/parts', () => {
  const { Text: T, View: V } = require('react-native');
  return {
    PanelModal: ({ visible, title, children, testID }: { visible: boolean; title: string; children: React.ReactNode; testID?: string }) =>
      visible ? (
        <V testID={testID}>
          <T testID="sheet-title">{title}</T>
          {children}
        </V>
      ) : null,
  };
});
// The app's date field opens a native picker; here a press picks one made-up day.
jest.mock('../../../form/DatePickerField', () => {
  const { Text: T } = require('react-native');
  return {
    DatePickerField: ({ label, value, onChange }: { label: string; value: Date | null; onChange: (d: Date) => void }) => (
      <T testID="request-day" onPress={() => onChange(new Date(2026, 5, 4, 9, 0, 0))}>{`${label}${value ? ' set' : ''}`}</T>
    ),
  };
});

import { AnesthesiaChartEntry } from '../AnesthesiaChartEntry';
import { AnesthesiaRequestSheet, RequestSheetView, dateOfDay, dayOfDate } from '../AnesthesiaRequestSheet';

const flatText = (node: ReactTestInstance | string): string => (typeof node === 'string' ? node : node.children.map(flatText).join(''));
const settled = () => act(async () => {});
const enabledQueries = () => mockQuery.mock.calls.filter(([, , o]) => o?.enabled !== false);
const moves = (view: ReturnType<typeof render>) => REQUEST_ACTIONS.filter((action) => view.queryByTestId(`request-move-${action}`));
const sheet = (props: Partial<React.ComponentProps<typeof AnesthesiaRequestSheet>> = {}) => (
  <AnesthesiaRequestSheet visible patientId={PATIENT_A} onClose={jest.fn()} {...props} />
);
const chip = (view: ReturnType<typeof render>, group: string, label: string) => view.getByLabelText(`${group}: ${label}`);
const momentWords = (iso: string) => `${formatDay(iso)} ${formatClock(iso)}`;
const OPEN_ANSWER = (movesListed: Parameters<typeof aboutOf>[0], over: Parameters<typeof sentRow>[0] = {}) =>
  answerOf([{ row: sentRow(over), about: aboutOf(movesListed) }], { mayAsk: false, localStaff: false });

beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockConnected = true;
  mockSynced = [];
  mockQuery.mockClear();
  mockOfPatient.mockReset();
  mockOfPatient.mockImplementation(async () => ({ ok: true, data: NOBODY_ASKED }));
  mockAsk.mockReset();
  mockMove.mockReset();
  mockOne.mockReset();
  mockPeople.mockReset();
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the gate', () => {
  it('anesthesia record off: draws nothing, runs no query, asks the server nothing', async () => {
    mockBeta = [];
    const view = render(sheet());
    await settled();
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockOfPatient).not.toHaveBeenCalled();
  });

  it('closed: no query reads the requests and nothing is asked', async () => {
    const view = render(sheet({ visible: false }));
    await settled();
    expect(view.toJSON()).toBeNull();
    expect(enabledQueries()).toHaveLength(0);
    expect(mockOfPatient).not.toHaveBeenCalled();
  });
});

describe('the Anesthesia record bar', () => {
  const bar = () => <AnesthesiaChartEntry patientId={PATIENT_A} onStartCase={jest.fn()} onOpenCases={jest.fn()} />;

  it('carries "Ask for anesthesia", and until it is pressed runs only its own count', async () => {
    const view = render(bar());
    await settled();
    expect(flatText(view.getByTestId('anesthesia-ask'))).toBe(ASK_BUTTON);
    expect(view.queryByTestId('request-sheet')).toBeNull();
    expect(enabledQueries().map(([sql]) => sql)).toEqual(['SELECT COUNT(*) AS n FROM surgical_cases WHERE patient_id = ?']);
    expect(mockOfPatient).not.toHaveBeenCalled();
  });

  it('opens the sheet for this patient', async () => {
    const view = render(bar());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-ask'));
    });
    expect(flatText(view.getByTestId('sheet-title'))).toBe(REQUEST_CARD_TITLE);
    expect(mockOfPatient).toHaveBeenCalledWith(PATIENT_A);
    expect(enabledQueries().some(([sql, params]) => /FROM anesthesia_requests WHERE patient_id = \?/.test(sql) && params?.[0] === PATIENT_A)).toBe(true);
  });

  it('with the anesthesia record off there is no bar and no button', async () => {
    mockBeta = [];
    const view = render(bar());
    await settled();
    expect(view.toJSON()).toBeNull();
  });
});

describe('without a connection', () => {
  beforeEach(() => {
    mockConnected = false;
  });

  it('the asking button says a connection is needed and cannot be pressed; nothing is sent', async () => {
    const view = render(sheet());
    await settled();
    const button = view.getByTestId('request-ask-needs-connection');
    expect(flatText(button)).toBe(ASK_NEEDS_CONNECTION);
    expect(ASK_NEEDS_CONNECTION).toContain('needs a connection');
    expect(button.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(button);
    await settled();
    expect(view.queryByTestId('request-form')).toBeNull();
    expect(view.queryByTestId('request-ask')).toBeNull();
    expect(mockAsk).not.toHaveBeenCalled();
    expect(mockOfPatient).not.toHaveBeenCalled();
    expect(flatText(view.getByTestId('request-no-connection'))).toBe(REQUEST_NEEDS_CONNECTION_LINE);
  });

  it('does not claim that nobody asked: only the server can say so', async () => {
    const view = render(sheet());
    await settled();
    expect(view.queryByText(NO_REQUEST_YET)).toBeNull();
    expect(view.queryByText(NO_OPEN_REQUEST)).toBeNull();
  });

  it('a request the phone holds is shown, with one button that says a connection is needed', async () => {
    mockSynced = [syncedRow()];
    const view = render(sheet());
    await settled();
    expect(flatText(view.getByTestId('request-reason'))).toBe(`${REQUEST_REASON_LABELS.nerve_block}Now`);
    expect(flatText(view.getByTestId('request-asked'))).toBe('Asked by Made-up Surgeon· 4 min ago');
    expect(flatText(view.getByTestId('request-nobody-took-it'))).toBe(NOBODY_TOOK_IT_YET);
    expect(flatText(view.getByTestId('request-told'))).toBe('2 people were told.');
    expect(flatText(view.getByTestId('request-needs-connection'))).toBe(REQUEST_NEEDS_CONNECTION);
    expect(view.getByTestId('request-needs-connection').props.accessibilityState?.disabled).toBe(true);
    expect(moves(view)).toEqual([]);
    // No asking button beside an open request, and no history: that stays on the server.
    expect(view.queryByTestId('request-ask-needs-connection')).toBeNull();
    expect(view.queryByTestId('request-history-toggle')).toBeNull();
    expect(flatText(view.getByTestId('request-no-connection'))).toBe(`${REQUEST_NEEDS_CONNECTION_LINE} ${SHOWN_FROM_THIS_PHONE}`);
    fireEvent.press(view.getByTestId('request-needs-connection'));
    await settled();
    expect(mockMove).not.toHaveBeenCalled();
  });
});

describe('asking', () => {
  it('nobody asked yet: the shared sentence, the In review sentence, and Ask because the server said so', async () => {
    const view = render(sheet());
    await settled();
    expect(flatText(view.getByTestId('anesthesia-beta-line'))).toBe(BETA_LINE);
    expect(BETA_LINE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(flatText(view.getByTestId('request-none'))).toBe(NO_REQUEST_YET);
    expect(flatText(view.getByTestId('request-ask'))).toBe(ASK_BUTTON);
    expect(view.queryByTestId('request-form')).toBeNull();
  });

  it('Ask is not offered when the server did not say this person may ask', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: { requests: [], about: {}, mayAsk: false } }));
    const view = render(sheet());
    await settled();
    expect(view.queryByTestId('request-ask')).toBeNull();
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: { requests: [], about: {} } }));
    const silent = render(sheet());
    await settled();
    expect(silent.queryByTestId('request-ask')).toBeNull();
  });

  it('before the server has answered there is no Ask button', async () => {
    mockOfPatient.mockImplementation(() => new Promise(() => undefined));
    const view = render(sheet());
    await settled();
    expect(view.queryByTestId('request-ask')).toBeNull();
    expect(view.queryByTestId('request-ask-needs-connection')).toBeNull();
    expect(flatText(view.getByTestId('request-loading'))).toBe(REQUESTS_LOADING);
  });

  it('the form says a request is not an order, picks nothing, and says what is missing in the shared words', async () => {
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    const form = view.getByTestId('request-form');
    expect(view.getByText(REQUEST_IS_NOT_AN_ORDER)).toBeTruthy();
    expect(view.getByText(ASK_REASON_LABEL)).toBeTruthy();
    expect(view.getByText(REQUEST_REASONS_DRAFT_LINE)).toBeTruthy();
    expect(view.getByText(ASK_WHEN_LABEL)).toBeTruthy();
    expect(view.getByText(`${TAKING_OPENS_THE_CHART} ${WHO_CAN_TAKE}`)).toBeTruthy();
    // Nothing is picked for the person: no reason, neither now nor later, no day.
    expect(form.findAll((n) => n.props.accessibilityState?.selected === true)).toHaveLength(0);
    expect(view.queryByTestId('request-when-does')).toBeNull();
    expect(view.queryByTestId('request-day')).toBeNull();
    expect(view.queryByTestId('request-other')).toBeNull();
    fireEvent.press(view.getByTestId('request-send'));
    await settled();
    expect(mockAsk).not.toHaveBeenCalled();
    const missing = flatText(view.getByTestId('request-form-missing'));
    expect(missing).toContain(ASK_PICK_A_REASON);
    expect(missing).toContain(ASK_PICK_WHEN);
  });

  it('now: says what "now" does, sends what the web sends, and shows the request from the answer', async () => {
    const made = sentRow({ askedAt: NOW.toISOString(), createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
    mockAsk.mockImplementation(async () => ({ ok: true, data: { request: made, events: [], about: aboutOf(['withdraw']), told: 2 } }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.nerve_block));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    expect(flatText(view.getByTestId('request-when-does'))).toBe(ASK_NOW_DOES);
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: made, about: aboutOf(['withdraw']) }], { mayAsk: false, localStaff: false }) }));
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(mockAsk).toHaveBeenCalledTimes(1);
    expect(mockAsk).toHaveBeenCalledWith({ patientId: PATIENT_A, reason: 'nerve_block', reasonOther: null, urgency: 'now', wantedOn: null });
    expect(view.queryByTestId('request-form')).toBeNull();
    expect(view.queryByTestId('request-ask')).toBeNull();
    expect(flatText(view.getByTestId('request-reason'))).toBe(`${REQUEST_REASON_LABELS.nerve_block}Now`);
    expect(flatText(view.getByTestId('request-told'))).toBe('2 people were told.');
    expect(moves(view)).toEqual(['withdraw']);
  });

  it('while it is being sent the button says so and cannot be pressed twice', async () => {
    let answerNow: (value: Answer<AnesthesiaRequestResponse>) => void = () => undefined;
    mockAsk.mockImplementation(() => new Promise((resolve) => (answerNow = resolve)));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.line));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Later'));
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(flatText(view.getByTestId('request-send'))).toBe(ASK_SENDING);
    fireEvent.press(view.getByTestId('request-send'));
    expect(mockAsk).toHaveBeenCalledTimes(1);
    await act(async () => answerNow({ ok: false, status: 0, code: null, message: REQUEST_NOT_SENT_NO_CONNECTION }));
    expect(flatText(view.getByTestId('request-send'))).toBe(SEND_REQUEST_BUTTON);
    expect(flatText(view.getByTestId('request-form-problem'))).toBe(REQUEST_NOT_SENT_NO_CONNECTION);
  });

  it('later: says nobody gets a notice, and the optional day goes with the request', async () => {
    mockAsk.mockImplementation(async () => ({ ok: false, status: 403, code: 'not_allowed', message: 'A made-up refusal.' }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.assessment));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Later'));
    expect(flatText(view.getByTestId('request-when-does'))).toBe(ASK_LATER_DOES);
    expect(flatText(view.getByTestId('request-day'))).toBe(ASK_DAY_LABEL);
    fireEvent.press(view.getByTestId('request-day'));
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(mockAsk).toHaveBeenCalledWith({ patientId: PATIENT_A, reason: 'assessment', reasonOther: null, urgency: 'later', wantedOn: '2026-06-04' });
  });

  it('Other: a few words are needed, at most eighty characters, and are sent trimmed', async () => {
    mockAsk.mockImplementation(async () => ({ ok: false, status: 403, code: 'not_allowed', message: 'A made-up refusal.' }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.other));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    expect(view.getByText(ASK_OTHER_LABEL)).toBeTruthy();
    expect(view.getByText(ASK_OTHER_HINT)).toBeTruthy();
    expect(view.getByTestId('request-other').props.maxLength).toBe(80);
    fireEvent.press(view.getByTestId('request-send'));
    expect(flatText(view.getByTestId('request-form-missing'))).toBe(ASK_SAY_WHAT_OTHER);
    expect(mockAsk).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId('request-other'), '  a made-up reason  ');
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(mockAsk).toHaveBeenCalledWith({ patientId: PATIENT_A, reason: 'other', reasonOther: 'a made-up reason', urgency: 'now', wantedOn: null });
  });

  it('on a list whose anesthesia is given by local staff, "now" says no notice is sent', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: { requests: [], about: {}, mayAsk: true, localStaff: true } }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    expect(flatText(view.getByTestId('request-when-does'))).toBe(LOCAL_STAFF_NO_NOTICE);
  });

  it('a refusal is the server’s sentence as it came, and the form stays', async () => {
    const sentence = 'The anesthesia record is switched off for this organization.';
    mockAsk.mockImplementation(async () => ({ ok: false, status: 403, code: 'feature_off', message: sentence }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.line));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(flatText(view.getByTestId('request-form-problem'))).toBe(sentence);
    expect(view.getByTestId('request-form')).toBeTruthy();
  });

  it('someone asked meanwhile: the form closes and the open request is read from the server', async () => {
    mockAsk.mockImplementation(async () => ({ ok: false, status: 409, code: 'request_open', message: 'This patient already has an open request for anesthesia.' }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.line));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER([]) }));
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(view.queryByTestId('request-form')).toBeNull();
    expect(flatText(view.getByTestId('request-reason'))).toBe(`${REQUEST_REASON_LABELS.nerve_block}Now`);
  });

  it('the form is drawn for nobody the server did not say may ask, whatever the sheet holds', () => {
    const noop = () => undefined;
    const open = { open: true, draft: { reason: 'line' as const, reasonOther: '', urgency: 'now' as const, wantedOn: '' }, missing: [], sending: false, problem: null };
    const drawn = (mayAsk: boolean | null) =>
      render(
        <RequestSheetView
          open={null}
          closed={[]}
          server={{ phase: 'ready' }}
          mayAsk={mayAsk}
          localStaff={false}
          now={NOW}
          form={open}
          onOpenForm={noop}
          onCancelForm={noop}
          onDraft={noop}
          onSend={noop}
          onMove={noop}
          onToggleHistory={noop}
        />,
      );
    expect(drawn(true).queryByTestId('request-form')).toBeTruthy();
    expect(drawn(false).queryByTestId('request-form')).toBeNull();
    expect(drawn(null).queryByTestId('request-form')).toBeNull();
    expect(drawn(null).queryByTestId('request-send')).toBeNull();
  });

  it('Cancel closes the form and sends nothing', async () => {
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(view.getByTestId('request-form-cancel'));
    expect(view.queryByTestId('request-form')).toBeNull();
    expect(mockAsk).not.toHaveBeenCalled();
  });
});

describe('an open request', () => {
  it('the buttons are exactly the moves the server listed: a move left out is not drawn', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER(['withdraw']) }));
    const view = render(sheet());
    await settled();
    expect(moves(view)).toEqual(['withdraw']);
    expect(flatText(view.getByTestId('request-move-withdraw'))).toBe(REQUEST_MOVE_LABELS.withdraw);
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER([]) }));
    const none = render(sheet());
    await settled();
    expect(moves(none)).toEqual([]);
    expect(none.queryByTestId('request-needs-connection')).toBeNull();
  });

  it('a later request says that no notice was sent; a taken one says who took it', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER([], { urgency: 'later', wantedOn: '2026-06-04', recipientCount: 0 }) }));
    const later = render(sheet());
    await settled();
    expect(flatText(later.getByTestId('request-reason'))).toBe(`${REQUEST_REASON_LABELS.nerve_block}Later, Thu 4 Jun`);
    expect(flatText(later.getByTestId('request-told'))).toBe(LATER_TELLS_NOBODY);
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER(['close'], { heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(2), updatedAt: minutesAgo(2) }) }));
    const taken = render(sheet());
    await settled();
    expect(flatText(taken.getByTestId('request-taken'))).toBe('Taken by Made-up Anesthetist· 2 min ago');
    expect(taken.queryByTestId('request-nobody-took-it')).toBeNull();
  });

  it('a refused move shows the server’s sentence as it came', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER(['take']) }));
    mockMove.mockImplementation(async () => ({ ok: false, status: 403, code: 'not_allowed', message: TAKE_REFUSED_MESSAGE }));
    const view = render(sheet());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId('request-move-take'));
    });
    expect(mockMove).toHaveBeenCalledWith(REQUEST_NOW, 'take', undefined);
    expect(flatText(view.getByTestId('request-problem'))).toBe(TAKE_REFUSED_MESSAGE);
  });

  it('what happened is read from the server when asked for, one line per event with its time', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER([]) }));
    const events = [
      { id: 'e1', requestId: REQUEST_NOW, what: 'asked' as const, byId: null, byName: 'Made-up Surgeon', toId: null, toName: null, at: minutesAgo(4) },
      { id: 'e2', requestId: REQUEST_NOW, what: 'told' as const, byId: null, byName: null, toId: null, toName: null, at: minutesAgo(4) },
    ];
    mockOne.mockImplementation(async () => ({ ok: true, data: { request: sentRow(), events, about: aboutOf([]) } }));
    const view = render(sheet());
    await settled();
    expect(flatText(view.getByTestId('request-history-toggle'))).toBe(REQUEST_HISTORY_SHOW);
    expect(mockOne).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(view.getByTestId('request-history-toggle'));
    });
    expect(mockOne).toHaveBeenCalledWith(REQUEST_NOW);
    expect(flatText(view.getByTestId('request-history-toggle'))).toBe(REQUEST_HISTORY_HIDE);
    expect(flatText(view.getByTestId('request-event-e1'))).toBe(`${momentWords(events[0].at)}: ${requestEventWords(events[0])}`);
    expect(flatText(view.getByTestId('request-event-e2'))).toBe(`${momentWords(events[1].at)}: A notice was sent`);
  });

  it('"Give it to" takes the sheet’s place and offers the people the server named', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: OPEN_ANSWER(['give_to']) }));
    mockPeople.mockImplementation(async () => ({
      ok: true,
      data: { request: sentRow(), events: [], about: aboutOf(['give_to']), giveTo: [{ userId: TAKER, name: 'Made-up Anesthetist', leads: [] }] },
    }));
    const view = render(sheet());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId('request-move-give_to'));
    });
    expect(flatText(view.getByTestId('sheet-title'))).toBe(GIVE_TO_TITLE);
    expect(view.getByText(GIVE_TO_HINT)).toBeTruthy();
    expect(view.getByTestId(`give-to-person-${TAKER}`)).toBeTruthy();
    expect(view.queryByTestId('request-sheet-content')).toBeNull();
    fireEvent.press(view.getByTestId('give-to-cancel'));
    expect(flatText(view.getByTestId('sheet-title'))).toBe(REQUEST_CARD_TITLE);
    expect(mockMove).not.toHaveBeenCalled();
  });
});

describe('earlier requests', () => {
  it('are listed with how each ended, in the shared words, and Ask is offered again', async () => {
    const closed = sentRow({ id: REQUEST_CLOSED, closedAt: minutesAgo(50), closeReason: 'withdrawn', closedByName: 'Made-up Surgeon', askedAt: minutesAgo(70), updatedAt: minutesAgo(50) });
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: closed, about: aboutOf([]) }], { mayAsk: true }) }));
    const view = render(sheet());
    await settled();
    expect(view.getByText(EARLIER_REQUESTS)).toBeTruthy();
    expect(flatText(view.getByTestId(`request-earlier-${REQUEST_CLOSED}`))).toBe(earlierRequestLine(closed, momentWords(closed.askedAt)));
    expect(flatText(view.getByTestId('request-none'))).toBe(NO_OPEN_REQUEST);
    expect(view.getByTestId('request-ask')).toBeTruthy();
  });
});

describe('when the server refuses to answer about the patient', () => {
  it('its sentence is shown as it came, and nothing can be asked', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: false, status: 404, code: 'not_found', message: 'Not Found' }));
    const view = render(sheet());
    await settled();
    expect(flatText(view.getByTestId('request-load-failed'))).toBe('Not Found');
    expect(view.queryByTestId('request-ask')).toBeNull();
    expect(view.queryByTestId('request-ask-needs-connection')).toBeNull();
  });
});

describe('the day of a later request', () => {
  it('is the day picked on this phone’s calendar, and reads back as the same day', () => {
    expect(dayOfDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(dayOfDate(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31');
    expect(dayOfDate(dateOfDay('2026-06-04')!)).toBe('2026-06-04');
    expect(dateOfDay('')).toBeNull();
    expect(dateOfDay('not a day')).toBeNull();
  });
});
