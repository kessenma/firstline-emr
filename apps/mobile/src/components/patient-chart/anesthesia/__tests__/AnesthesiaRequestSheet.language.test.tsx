// Asking for anesthesia from a chart, read in another language (AnesthesiaRequestSheet.tsx and
// the button on the Anesthesia record bar). Held here:
// - every fixed text of the sheet, the form, an open request, its history and the earlier
//   requests goes through the reader, so none of them stays English on a translated screen;
// - what is never looked up comes out as it came: what a person typed under Other (while it is
//   typed and after it was sent), a person's name, and a sentence the server sent, also when
//   the reader would have a text for it;
// - what is sent to the server is the same whatever the language: the reason's and the
//   urgency's own values, never a label.
// A lead's label and a date are drawn as main draws them today.
// The reader answers for every text with the English between « and » (testing/everyTextReader.ts).
// English itself is held by AnesthesiaRequestSheet.test.tsx, unchanged.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  ASK_BUTTON,
  ASK_CANCEL,
  ASK_DAY_LABEL,
  ASK_LATER_DOES,
  ASK_NOW_DOES,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_PICK_A_REASON,
  ASK_PICK_WHEN,
  ASK_REASON_LABEL,
  ASK_WHEN_LABEL,
  EARLIER_REQUESTS,
  NOBODY_TOOK_IT_YET,
  NO_OPEN_REQUEST,
  NO_REQUEST_YET,
  REQUEST_CARD_TITLE,
  REQUEST_HISTORY_HIDE,
  REQUEST_HISTORY_SHOW,
  REQUEST_IS_NOT_AN_ORDER,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS_DRAFT_LINE,
  REQUEST_REASON_LABELS,
  SEND_REQUEST_BUTTON,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  formatClock,
  formatDay,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
} from '@firstline/shared/anesthesia';
import { PATIENT_A, NOW, REQUEST_CLOSED, REQUEST_NOW, aboutOf, answerOf, minutesAgo, sentRow, syncedRow } from '../../../../testing/anesthesiaRequestRows';
import { drawnTexts, hasBareWords, read, readEveryText, stopReading } from '../../../../testing/everyTextReader';
import { BETA_LINE } from '../../../../utils/anesthesia/feature';
import { REQUEST_NEEDS_CONNECTION_LINE, SHOWN_FROM_THIS_PHONE } from '../../../../utils/anesthesia/requests';

jest.setTimeout(30_000);

type Row = Record<string, unknown>;
type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string };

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
  useOrgProfile: () => ({ profile: { betaFeatures: ['anesthesia_record'] } }),
}));
const NOBODY_ASKED: AnesthesiaRequestsResponse = { requests: [], about: {}, mayAsk: true, localStaff: false };
const mockOfPatient = jest.fn(async (_patientId: string): Promise<Answer<AnesthesiaRequestsResponse>> => ({ ok: true, data: NOBODY_ASKED }));
const mockAsk = jest.fn(async (_body: unknown): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockMove = jest.fn(async (_id: string, _action: string, _to?: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockOne = jest.fn(async (_id: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
jest.mock('../../../../services/anesthesiaRequests', () => ({
  fetchPatientRequests: (patientId: string) => mockOfPatient(patientId),
  fetchMissionRequests: jest.fn(),
  fetchRequest: (id: string) => mockOne(id),
  fetchRequestWithPeople: jest.fn(),
  askForAnesthesia: (body: unknown) => mockAsk(body),
  moveRequest: (id: string, action: string, to?: string) => mockMove(id, action, to),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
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
// The app's date field opens a native picker; here it shows the label it was given.
jest.mock('../../../form/DatePickerField', () => {
  const { Text: T } = require('react-native');
  return { DatePickerField: ({ label }: { label: string }) => <T testID="request-day">{label}</T> };
});

import { AnesthesiaChartEntry } from '../AnesthesiaChartEntry';
import { AnesthesiaRequestSheet } from '../AnesthesiaRequestSheet';

const SERVERS_SENTENCE = 'This patient already has an open request for anesthesia.';
const settled = () => act(async () => {});
const sheet = () => <AnesthesiaRequestSheet visible patientId={PATIENT_A} onClose={jest.fn()} />;
const texts = (view: ReturnType<typeof render>) => drawnTexts(view.toJSON() as never);
/** The drawn and spoken texts that hold letters outside the reader, each once. */
const bare = (view: ReturnType<typeof render>) => [...new Set(texts(view).filter(hasBareWords))].sort();
const momentWords = (iso: string) => `${formatDay(iso)} ${formatClock(iso)}`;
/** A chip of the form, by what a screen reader says for it in the reader's words. */
const chip = (view: ReturnType<typeof render>, group: string, label: string) => view.getByLabelText(new RegExp(`${read(group)}.*${read(label)}`.replace(/[?()]/g, '\\$&')));

beforeEach(() => {
  mockConnected = true;
  mockSynced = [];
  mockQuery.mockClear();
  mockOfPatient.mockReset();
  mockOfPatient.mockImplementation(async () => ({ ok: true, data: NOBODY_ASKED }));
  mockAsk.mockReset();
  mockMove.mockReset();
  mockOne.mockReset();
  jest.useFakeTimers({ now: NOW });
  readEveryText();
});
afterEach(() => {
  stopReading();
  jest.useRealTimers();
});

describe('the bar and the empty sheet in another language', () => {
  it('the bar’s button is the reader’s', async () => {
    const view = render(<AnesthesiaChartEntry patientId={PATIENT_A} onStartCase={jest.fn()} onOpenCases={jest.fn()} />);
    await settled();
    expect(texts(view)).toContain(read(ASK_BUTTON));
    // The bar's other two buttons are written in the screen file: the build marks those, and
    // jest runs without the build's marker, so here they read as written.
    expect(bare(view)).toEqual(['Cases (1)', 'Start a case']);
  });

  it('nobody asked yet: the title, the record’s sentence, the button and the sentence are the reader’s', async () => {
    const view = render(sheet());
    await settled();
    expect(texts(view)).toEqual(expect.arrayContaining([read(REQUEST_CARD_TITLE), read(BETA_LINE), read(ASK_BUTTON), read(NO_REQUEST_YET)]));
    expect(bare(view)).toEqual([]);
  });

  it('without a connection: the asking button and the line about the phone’s own rows are the reader’s', async () => {
    mockConnected = false;
    mockSynced = [syncedRow({ id: REQUEST_CLOSED, closedAt: minutesAgo(5), closeReason: 'withdrawn', closedByName: 'Made-up Surgeon', updatedAt: minutesAgo(5) })];
    const view = render(sheet());
    await settled();
    const drawn = texts(view);
    expect(drawn).toContain(read(`${read(ASK_BUTTON)}: needs a connection`));
    expect(drawn).toContain(`${read(REQUEST_NEEDS_CONNECTION_LINE)} ${read(SHOWN_FROM_THIS_PHONE)}`);
    expect(drawn).toContain(read(EARLIER_REQUESTS));
    expect(mockOfPatient).not.toHaveBeenCalled();
    expect(bare(view)).toEqual([]);
  });
});

describe('the form in another language', () => {
  it('its sentences, the chips and what is missing are the reader’s', async () => {
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(view.getByTestId('request-send'));
    await settled();
    const drawn = texts(view);
    expect(drawn).toEqual(
      expect.arrayContaining([
        read(REQUEST_IS_NOT_AN_ORDER),
        read(ASK_REASON_LABEL),
        read(REQUEST_REASON_LABELS.nerve_block),
        read(REQUEST_REASON_LABELS.other),
        read(REQUEST_REASONS_DRAFT_LINE),
        read(ASK_WHEN_LABEL),
        read('Now'),
        read('Later'),
        `${read(TAKING_OPENS_THE_CHART)} ${read(WHO_CAN_TAKE)}`,
        read(SEND_REQUEST_BUTTON),
        read(ASK_CANCEL),
      ]),
    );
    expect(drawn.some((t) => t.includes(read(ASK_PICK_A_REASON)) || t === read(ASK_PICK_A_REASON))).toBe(true);
    expect(drawn.some((t) => t.includes(read(ASK_PICK_WHEN)) || t === read(ASK_PICK_WHEN))).toBe(true);
    expect(mockAsk).not.toHaveBeenCalled();
    expect(bare(view)).toEqual([]);
  });

  it('what each choice does, the day’s label and the field for a few words are the reader’s', async () => {
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.other));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    expect(texts(view)).toEqual(expect.arrayContaining([read(ASK_OTHER_LABEL), read(ASK_OTHER_HINT), read(ASK_NOW_DOES)]));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Later'));
    expect(texts(view)).toEqual(expect.arrayContaining([read(ASK_LATER_DOES), read(ASK_DAY_LABEL)]));
    expect(bare(view)).toEqual([]);
  });

  it('what is sent is the list’s own values, and a refusal is the server’s sentence as it came', async () => {
    mockAsk.mockImplementation(async () => ({ ok: false, status: 409, code: 'open_request', message: SERVERS_SENTENCE }));
    const view = render(sheet());
    await settled();
    fireEvent.press(view.getByTestId('request-ask'));
    fireEvent.press(chip(view, ASK_REASON_LABEL, REQUEST_REASON_LABELS.other));
    fireEvent.press(chip(view, ASK_WHEN_LABEL, 'Now'));
    // What is typed is a word of the request's lists: it is sent and drawn as typed.
    fireEvent.changeText(view.getByTestId('request-other'), 'Airway help');
    await act(async () => {
      fireEvent.press(view.getByTestId('request-send'));
    });
    expect(mockAsk).toHaveBeenCalledWith({ patientId: PATIENT_A, reason: 'other', reasonOther: 'Airway help', urgency: 'now', wantedOn: null });
    expect(view.getByTestId('request-other').props.value).toBe('Airway help');
    expect(texts(view)).toContain(SERVERS_SENTENCE);
    expect(bare(view)).toEqual([SERVERS_SENTENCE]);
  });
});

describe('an open request in another language', () => {
  it('the line, who was told, the buttons and the history are the reader’s; names and what was typed are inside as they came', async () => {
    const row = sentRow({ reason: 'other', reasonOther: 'Later' });
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: answerOf([{ row, about: aboutOf(['take', 'withdraw']) }], { mayAsk: false, localStaff: false }) }));
    const events = [
      { id: 'e1', requestId: REQUEST_NOW, what: 'asked' as const, byId: null, byName: 'Made-up Surgeon', toId: null, toName: null, at: minutesAgo(4) },
      { id: 'e2', requestId: REQUEST_NOW, what: 'told' as const, byId: null, byName: null, toId: null, toName: null, at: minutesAgo(4) },
    ];
    mockOne.mockImplementation(async () => ({ ok: true, data: { request: row, events, about: aboutOf(['take', 'withdraw']) } }));
    const view = render(sheet());
    await settled();
    expect(texts(view)).toEqual(
      expect.arrayContaining([
        'Later',
        read('Now'),
        read('Asked by Made-up Surgeon'),
        read(NOBODY_TOOK_IT_YET),
        read('2 people were told.'),
        read(REQUEST_MOVE_LABELS.take),
        read(REQUEST_MOVE_LABELS.withdraw),
        read(REQUEST_HISTORY_SHOW),
      ]),
    );
    await act(async () => {
      fireEvent.press(view.getByTestId('request-history-toggle'));
    });
    const drawn = texts(view);
    expect(drawn).toContain(read(REQUEST_HISTORY_HIDE));
    expect(drawn).toContain(read(`${momentWords(events[0].at)}: ${read('Asked by Made-up Surgeon')}`));
    expect(drawn).toContain(read(`${momentWords(events[1].at)}: ${read('A notice was sent')}`));
    // Bare: only what was typed as the reason.
    expect(bare(view)).toEqual(['Later']);
  });

  it('a refused move is the server’s sentence as it came', async () => {
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf(['take']) }], { mayAsk: false, localStaff: false }) }));
    mockMove.mockImplementation(async () => ({ ok: false, status: 409, code: 'already_taken', message: SERVERS_SENTENCE }));
    const view = render(sheet());
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId('request-move-take'));
    });
    expect(mockMove).toHaveBeenCalledWith(REQUEST_NOW, 'take', undefined);
    expect(bare(view)).toEqual([SERVERS_SENTENCE]);
  });
});

describe('earlier requests in another language', () => {
  it('each line and how it ended are the reader’s, with the names inside', async () => {
    const closed = sentRow({ id: REQUEST_CLOSED, closedAt: minutesAgo(5), closeReason: 'withdrawn', closedByName: 'Made-up Surgeon', updatedAt: minutesAgo(5) });
    mockOfPatient.mockImplementation(async () => ({ ok: true, data: answerOf([{ row: closed, about: aboutOf([]) }], { mayAsk: true, localStaff: false }) }));
    const view = render(sheet());
    await settled();
    const asked = read(`${read('Nerve block')} · ${read('Now')} · asked by Made-up Surgeon, ${momentWords(closed.askedAt)}.`);
    expect(texts(view)).toEqual(expect.arrayContaining([read(NO_OPEN_REQUEST), read(EARLIER_REQUESTS), `${asked} ${read('Withdrawn by Made-up Surgeon.')}`]));
    expect(bare(view)).toEqual([]);
  });
});
