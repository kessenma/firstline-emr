// "Asked for, no case yet" on the phone's Theatre list, as the screen composes it: the gate,
// the hook (useAnesthesiaRequests), the queue and its buttons (RequestsQueue.tsx,
// RequestMoves.tsx). Held here:
// - anesthesia record off: nothing drawn, no query, no request to the server;
// - the lines come from the rows the phone holds, in the shared words, also with no connection;
// - without a connection every line has one button that says a connection is needed; a press
//   sends nothing, and nothing is asked of the server;
// - with a connection the buttons are exactly the moves the server listed for each request: a
//   move left out of the answer is not drawn;
// - a move the server refuses shows the server's sentence as it came, and the list is asked again;
// - Withdraw asks first, in the shared words; Give it to offers the people the server named;
// - a row that sync changed after the answer loses its buttons until the server answers again;
// - "Open the chart" is there only where the server said this person can open it;
// - nothing is styled by urgency, and "now" stands before "later".
// How it looks was seen on a simulator. Made-up people only.
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import {
  GIVE_TO_HINT,
  GIVE_TO_TARGET_MESSAGE,
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_ELSE_COULD_TAKE,
  OPEN_CHART_LINK,
  REQUESTS_QUEUE_TITLE,
  REQUEST_ACTIONS,
  REQUEST_KEEP_IT,
  REQUEST_MOVE_CONFIRMS,
  REQUEST_MOVE_LABELS,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
} from '@firstline/shared/anesthesia';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import {
  MISSION,
  NOW,
  PATIENT_A,
  PATIENT_B,
  REQUEST_LATER,
  REQUEST_NOW,
  TAKER,
  aboutOf,
  answerOf,
  minutesAgo,
  sentRow,
  syncedRow,
} from '../../../testing/anesthesiaRequestRows';
import { BETA_LINE } from '../../../utils/anesthesia/feature';
import { REQUEST_NEEDS_CONNECTION, REQUEST_NEEDS_CONNECTION_LINE, REQUEST_NOT_SENT_NO_CONNECTION } from '../../../utils/anesthesia/requests';

jest.setTimeout(30_000);

type Row = Record<string, unknown>;
type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string };

let mockBeta: string[] = ['anesthesia_record'];
let mockConnected = true;
let mockSynced: Row[] = [];
let mockNames: Row[] = [];
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  if (/FROM anesthesia_requests WHERE scope_key = \?/.test(sql)) return { data: mockSynced, error: null };
  if (/FROM patient_list WHERE id IN/.test(sql)) return { data: mockNames, error: null };
  return { data: [], error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
const mockList = jest.fn(async (_missionId: string | null): Promise<Answer<AnesthesiaRequestsResponse>> => ({ ok: true, data: { requests: [], about: {} } }));
const mockMove = jest.fn(async (_id: string, _action: string, _to?: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockPeople = jest.fn(async (_id: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockAsk = jest.fn();
jest.mock('../../../services/anesthesiaRequests', () => ({
  fetchMissionRequests: (missionId: string | null) => mockList(missionId),
  fetchPatientRequests: jest.fn(),
  fetchRequest: jest.fn(),
  fetchRequestWithPeople: (id: string) => mockPeople(id),
  askForAnesthesia: (...args: unknown[]) => mockAsk(...args),
  moveRequest: (id: string, action: string, to?: string) => mockMove(id, action, to),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The app's panel is a native sheet; here it only needs to show its children when open.
jest.mock('../../my-cases/parts', () => {
  const { View: V } = require('react-native');
  return {
    PanelModal: ({ visible, children, testID }: { visible: boolean; children: React.ReactNode; testID?: string }) => (visible ? <V testID={testID}>{children}</V> : null),
  };
});

import { RequestsQueue } from '../RequestsQueue';

const LATER = { id: REQUEST_LATER, patientId: PATIENT_B, urgency: 'later' as const, reason: 'line' as const, askedAt: minutesAgo(90), updatedAt: minutesAgo(90), recipientCount: 0 };
const flatText = (node: ReactTestInstance | string): string => (typeof node === 'string' ? node : node.children.map(flatText).join(''));
const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const settled = () => act(async () => {});
const id = (request: string, part: string) => `request-${request}-${part}`;
const enabledQueries = () => mockQuery.mock.calls.filter(([, , o]) => o?.enabled !== false);
const moveIds = (view: ReturnType<typeof render>, request: string) => REQUEST_ACTIONS.filter((action) => view.queryByTestId(id(request, `move-${action}`)));
const queue = (props: Partial<React.ComponentProps<typeof RequestsQueue>> = {}) => <RequestsQueue missionId={MISSION} {...props} />;

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockConnected = true;
  mockSynced = [syncedRow(), syncedRow(LATER)];
  mockNames = [
    { id: PATIENT_A, first_name: 'Zed', last_name: 'Madeup' },
    { id: PATIENT_B, first_name: 'Ana', last_name: 'Sample' },
  ];
  mockQuery.mockClear();
  mockList.mockReset();
  mockList.mockImplementation(async () => ({
    ok: true,
    data: answerOf([
      { row: sentRow(), about: aboutOf(['take']) },
      { row: sentRow(LATER), about: aboutOf(['withdraw'], { patientInitials: 'A.S.', recordNumber: null }) },
    ]),
  }));
  mockMove.mockReset();
  mockPeople.mockReset();
  mockAsk.mockReset();
  jest.useFakeTimers({ now: NOW });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

describe('the gate', () => {
  it('anesthesia record off: draws nothing, runs no query, asks the server nothing', async () => {
    mockBeta = [];
    const view = render(queue());
    await settled();
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockList).not.toHaveBeenCalled();
  });

  it('on, with no open request: the rows are read and nothing is drawn', async () => {
    mockSynced = [syncedRow({ closedAt: minutesAgo(1), closeReason: 'withdrawn' })];
    mockList.mockImplementation(async () => ({ ok: true, data: { requests: [], about: {} } }));
    const view = render(queue());
    await settled();
    expect(view.queryByTestId('requests-queue')).toBeNull();
    expect(enabledQueries().some(([sql, params]) => /FROM anesthesia_requests WHERE scope_key = \?/.test(sql) && params?.[0] === MISSION)).toBe(true);
  });

  it('the organization’s own list reads the key "org"', async () => {
    render(queue({ missionId: null }));
    await settled();
    expect(enabledQueries().some(([sql, params]) => /FROM anesthesia_requests/.test(sql) && params?.[0] === 'org')).toBe(true);
    expect(mockList).toHaveBeenCalledWith(null);
  });
});

describe('without a connection', () => {
  beforeEach(() => {
    mockConnected = false;
  });

  it('the queue is drawn from the rows the phone holds, in the shared words', async () => {
    const view = render(queue());
    await settled();
    expect(flatText(view.getByTestId('requests-queue-title'))).toBe(`${REQUESTS_QUEUE_TITLE} (2)`);
    expect(flatText(view.getByTestId('requests-queue-beta-line'))).toBe(BETA_LINE);
    expect(BETA_LINE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(flatText(view.getByTestId('requests-queue-hint'))).toBe(`${TAKING_OPENS_THE_CHART} ${WHO_CAN_TAKE}`);
    const head = flatText(view.getByTestId(id(REQUEST_NOW, 'head')));
    expect(head).toBe('Z.M.Nerve blockNow');
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'asked')))).toBe('Asked by Made-up Surgeon· 4 min ago');
    expect(flatText(view.getByTestId(id(REQUEST_LATER, 'head')))).toBe('A.S.Line placementLater');
  });

  it('every line has one button that says a connection is needed, and the line says it once', async () => {
    const view = render(queue());
    await settled();
    for (const request of [REQUEST_NOW, REQUEST_LATER]) {
      const button = view.getByTestId(id(request, 'needs-connection'));
      expect(flatText(button)).toBe(REQUEST_NEEDS_CONNECTION);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(moveIds(view, request)).toEqual([]);
    }
    expect(view.getAllByText(REQUEST_NEEDS_CONNECTION_LINE)).toHaveLength(1);
  });

  it('a press sends nothing, and the server is asked nothing', async () => {
    const view = render(queue());
    await settled();
    fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'needs-connection')));
    await settled();
    expect(mockMove).not.toHaveBeenCalled();
    expect(mockList).not.toHaveBeenCalled();
    expect(mockAsk).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('moves an earlier answer listed are gone once the connection is: nothing old can be pressed', async () => {
    mockConnected = true;
    const view = render(queue());
    await settled();
    expect(moveIds(view, REQUEST_NOW)).toEqual(['take']);
    mockConnected = false;
    view.rerender(queue());
    await settled();
    expect(moveIds(view, REQUEST_NOW)).toEqual([]);
    expect(view.getByTestId(id(REQUEST_NOW, 'needs-connection'))).toBeTruthy();
  });
});

describe('with a connection', () => {
  it('the buttons are exactly the moves the server listed: a move left out is not drawn', async () => {
    const view = render(queue());
    await settled();
    expect(mockList).toHaveBeenCalledWith(MISSION);
    expect(moveIds(view, REQUEST_NOW)).toEqual(['take']);
    expect(moveIds(view, REQUEST_LATER)).toEqual(['withdraw']);
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'move-take')))).toBe(REQUEST_MOVE_LABELS.take);
    expect(view.queryByTestId(id(REQUEST_NOW, 'needs-connection'))).toBeNull();
    expect(view.queryByText(REQUEST_NEEDS_CONNECTION_LINE)).toBeNull();
  });

  it('a request the server lists no move for has no button at all', async () => {
    mockList.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf([]) }, { row: sentRow(LATER), about: aboutOf([]) }]) }));
    const view = render(queue());
    await settled();
    expect(moveIds(view, REQUEST_NOW)).toEqual([]);
    expect(view.queryByTestId(id(REQUEST_NOW, 'moves'))).toBeNull();
    expect(view.queryByTestId(id(REQUEST_NOW, 'needs-connection'))).toBeNull();
  });

  it('before the server has answered there is no button to press', async () => {
    let answerNow: (value: Answer<AnesthesiaRequestsResponse>) => void = () => undefined;
    mockList.mockImplementation(() => new Promise((resolve) => (answerNow = resolve)));
    const view = render(queue());
    await settled();
    expect(view.getByTestId(id(REQUEST_NOW, 'head'))).toBeTruthy();
    expect(moveIds(view, REQUEST_NOW)).toEqual([]);
    expect(view.queryByTestId(id(REQUEST_NOW, 'needs-connection'))).toBeNull();
    await act(async () => answerNow({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf(['take']) }]) }));
    expect(moveIds(view, REQUEST_NOW)).toEqual(['take']);
  });

  it('the line carries what only the server says: record number, a lead’s label, a planned case', async () => {
    mockList.mockImplementation(async () => ({
      ok: true,
      data: answerOf([{ row: sentRow(), about: aboutOf(['take'], { askedByLeads: ['surgical_lead'], casePlannedOn: '2026-06-04', localStaff: true }) }]),
    }));
    const view = render(queue());
    await settled();
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'head')))).toBe('Z.M.#10023Nerve blockNow');
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'asked')))).toContain(MISSION_ROLE_LABELS.surgical_lead.label);
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'case-planned')))).toBe('A case is planned for Thu 4 Jun.');
    expect(flatText(view.getByTestId('requests-queue-local-staff'))).toBe(LOCAL_STAFF_NO_NOTICE);
  });

  it('"I’ll take it" sends the move once and shows the server’s answer at once', async () => {
    const taken = sentRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: NOW.toISOString(), updatedAt: NOW.toISOString() });
    mockMove.mockImplementation(async () => ({ ok: true, data: { request: taken, events: [], about: aboutOf(['give_back', 'close']) } }));
    const view = render(queue());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-take')));
    });
    expect(mockMove).toHaveBeenCalledTimes(1);
    expect(mockMove).toHaveBeenCalledWith(REQUEST_NOW, 'take', undefined);
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'taken')))).toBe('Taken by Made-up Anesthetist· just now');
    // The list was asked again after the move.
    expect(mockList.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('a refused move shows the server’s sentence as it came, and the list is asked again', async () => {
    const sentence = 'Made-up Anesthetist already took this request.';
    mockMove.mockImplementation(async () => ({ ok: false, status: 409, code: 'already_taken', message: sentence }));
    const view = render(queue());
    await settled();
    const before = mockList.mock.calls.length;
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-take')));
    });
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'problem')))).toBe(sentence);
    expect(view.queryByTestId(id(REQUEST_LATER, 'problem'))).toBeNull();
    expect(mockList.mock.calls.length).toBeGreaterThan(before);
  });

  it('a move that did not reach the server says nothing was sent', async () => {
    mockMove.mockImplementation(async () => ({ ok: false, status: 0, code: null, message: REQUEST_NOT_SENT_NO_CONNECTION }));
    const view = render(queue());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-take')));
    });
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'problem')))).toBe(REQUEST_NOT_SENT_NO_CONNECTION);
  });

  it('Withdraw asks first in the shared words, and sends only after the answer', async () => {
    mockMove.mockImplementation(async () => ({
      ok: true,
      data: { request: sentRow({ ...LATER, closedAt: NOW.toISOString(), closeReason: 'withdrawn', updatedAt: NOW.toISOString() }), events: [], about: aboutOf([]) },
    }));
    const view = render(queue());
    await settled();
    fireEvent.press(view.getByTestId(id(REQUEST_LATER, 'move-withdraw')));
    expect(mockMove).not.toHaveBeenCalled();
    const [title, text, buttons] = alertSpy.mock.calls[0] as [string, string, Array<{ text: string; style?: string; onPress?: () => void }>];
    expect(title).toBe(REQUEST_MOVE_CONFIRMS.withdraw!.title);
    expect(text).toBe(REQUEST_MOVE_CONFIRMS.withdraw!.description);
    expect(buttons.map((b) => b.text)).toEqual([REQUEST_KEEP_IT, REQUEST_MOVE_LABELS.withdraw]);
    expect(buttons[0].onPress).toBeUndefined();
    await act(async () => buttons[1].onPress!());
    expect(mockMove).toHaveBeenCalledWith(REQUEST_LATER, 'withdraw', undefined);
    // Withdrawn: the request leaves the queue.
    expect(view.queryByTestId(id(REQUEST_LATER, 'head'))).toBeNull();
  });

  it('"Give it to" offers the people the server named, and a refusal stays there in its words', async () => {
    mockList.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf(['take', 'give_to']) }]) }));
    mockPeople.mockImplementation(async () => ({
      ok: true,
      data: { request: sentRow(), events: [], about: aboutOf(['take', 'give_to']), giveTo: [{ userId: TAKER, name: 'Made-up Anesthetist', leads: ['anesthesia_lead'] }] },
    }));
    mockMove.mockImplementation(async () => ({ ok: false, status: 400, code: 'invalid', message: GIVE_TO_TARGET_MESSAGE }));
    const view = render(queue());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-give_to')));
    });
    expect(mockPeople).toHaveBeenCalledWith(REQUEST_NOW);
    expect(view.getByText(GIVE_TO_HINT)).toBeTruthy();
    const person = view.getByTestId(`give-to-person-${TAKER}`);
    expect(person.props.accessibilityLabel).toBe(`Made-up Anesthetist, ${MISSION_ROLE_LABELS.anesthesia_lead.label}`);
    // Nobody is picked for the person: Give it waits for a choice.
    expect(view.getByTestId('give-to-send').props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(person);
    await act(async () => {
      fireEvent.press(view.getByTestId('give-to-send'));
    });
    expect(mockMove).toHaveBeenCalledWith(REQUEST_NOW, 'give_to', TAKER);
    expect(flatText(view.getByTestId('give-to-problem'))).toBe(GIVE_TO_TARGET_MESSAGE);
    expect(view.getByTestId('give-to-sheet')).toBeTruthy();
  });

  it('with nobody else to take it, "Give it to" says so', async () => {
    mockList.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf(['give_to']) }]) }));
    mockPeople.mockImplementation(async () => ({ ok: true, data: { request: sentRow(), events: [], about: aboutOf(['give_to']), giveTo: [] } }));
    const view = render(queue());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-give_to')));
    });
    expect(flatText(view.getByTestId('give-to-nobody'))).toBe(NOBODY_ELSE_COULD_TAKE);
  });

  it('a row that sync changed after the answer loses its buttons until the server answers again', async () => {
    const view = render(queue());
    await settled();
    expect(moveIds(view, REQUEST_NOW)).toEqual(['take']);
    // Someone else took it; sync brought the row, and the server's next answer is still on its way.
    mockList.mockImplementation(() => new Promise(() => undefined));
    mockSynced = [syncedRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(0), updatedAt: minutesAgo(0) }), syncedRow(LATER)];
    const asked = mockList.mock.calls.length;
    view.rerender(queue());
    await settled();
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'taken')))).toContain('Taken by Made-up Anesthetist');
    expect(moveIds(view, REQUEST_NOW)).toEqual([]);
    expect(mockList.mock.calls.length).toBeGreaterThan(asked);
  });

  it('"Open the chart" is there only where the server said this person can open it', async () => {
    mockList.mockImplementation(async () => ({
      ok: true,
      data: answerOf([
        { row: sentRow(), about: aboutOf([], { canOpenChart: true }) },
        { row: sentRow(LATER), about: aboutOf([], { canOpenChart: false }) },
      ]),
    }));
    const onOpenChart = jest.fn();
    const view = render(queue({ onOpenChart }));
    await settled();
    expect(view.queryByTestId(id(REQUEST_LATER, 'chart'))).toBeNull();
    const link = view.getByTestId(id(REQUEST_NOW, 'chart'));
    expect(flatText(link)).toBe(OPEN_CHART_LINK);
    fireEvent.press(link);
    expect(onOpenChart).toHaveBeenCalledWith(PATIENT_A);
  });

  it('a server that refuses the list leaves the lines and offers nothing to press', async () => {
    mockList.mockImplementation(async () => ({ ok: false, status: 404, code: 'not_found', message: 'Not Found' }));
    const view = render(queue());
    await settled();
    expect(view.getByTestId(id(REQUEST_NOW, 'head'))).toBeTruthy();
    expect(moveIds(view, REQUEST_NOW)).toEqual([]);
    expect(view.queryByTestId(id(REQUEST_NOW, 'needs-connection'))).toBeNull();
  });
});

describe('what the queue never does', () => {
  it('"now" stands before "later", and no line is styled by its urgency or its age', async () => {
    mockSynced = [syncedRow(LATER), syncedRow({ toldAgainAt: minutesAgo(1), askedAt: minutesAgo(14), updatedAt: minutesAgo(1) })];
    mockConnected = false;
    const view = render(queue());
    await settled();
    const lines = view.getAllByTestId(/^request-[0-9a-f-]+$/);
    expect(lines.map((l) => l.props.testID)).toEqual([`request-${REQUEST_NOW}`, `request-${REQUEST_LATER}`]);
    expect(flatText(view.getByTestId(id(REQUEST_NOW, 'not-taken')))).toBe('Not taken, 14 min');
    expect(flat(lines[0].props.style)).toEqual(flat(lines[1].props.style));
    const texts = (line: ReactTestInstance) => line.findAll((n) => (n.type as unknown) === 'Text').map((n) => flat(n.props.style).color);
    // Every colour a "now" line uses, a "later" line uses too: none is kept for urgency.
    const later = new Set(texts(lines[1]));
    for (const colour of texts(lines[0])) expect(later.has(colour)).toBe(true);
  });

  it('asks the server again once a minute while it is open, and not after it closes', async () => {
    const view = render(queue());
    await settled();
    const first = mockList.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockList.mock.calls.length).toBe(first + 1);
    view.unmount();
    await act(async () => {
      jest.advanceTimersByTime(180_000);
    });
    expect(mockList.mock.calls.length).toBe(first + 1);
  });
});
