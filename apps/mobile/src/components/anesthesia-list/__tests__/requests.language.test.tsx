// The requests for anesthesia on the Theatre list and on My cases, read in another language
// (RequestsQueue.tsx, RequestLine.tsx, RequestMoves.tsx, RequestsLink.tsx). Held here:
// - every fixed text the queue, its buttons, the "Give it to" sheet and the link draw or speak
//   goes through the reader, so none of them stays English on a translated screen;
// - what is never looked up comes out as it came: a patient's initials, a record number, what
//   a person typed under Other (here the very word "Now"), a person's name, and a sentence the
//   server sent, also when the reader would have a text for it;
// - the question before Withdraw is asked in the reader's words;
// - what is sent to the server is the same whatever the language.
// A lead's label is drawn as the shared list has it: that list is not marked on main.
// The reader answers for every text with the English between « and » (testing/everyTextReader.ts).
// English itself is held by RequestsQueue.test.tsx and RequestsLink.test.tsx, unchanged.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  GIVE_BUTTON,
  GIVE_TO_HINT,
  GIVE_TO_TITLE,
  OPEN_CHART_LINK,
  REQUESTS_QUEUE_TITLE,
  REQUEST_KEEP_IT,
  REQUEST_MOVE_CONFIRMS,
  REQUEST_MOVE_LABELS,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
} from '@firstline/shared/anesthesia';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import { MISSION, NOW, PATIENT_A, PATIENT_B, REQUEST_LATER, REQUEST_NOW, TAKER, aboutOf, answerOf, minutesAgo, sentRow, syncedRow } from '../../../testing/anesthesiaRequestRows';
import { drawnTexts, hasBareWords, read, readEveryText, stopReading } from '../../../testing/everyTextReader';
import { BETA_LINE } from '../../../utils/anesthesia/feature';
import { OPEN_THE_THEATRE_LIST, REQUEST_NEEDS_CONNECTION, REQUEST_NEEDS_CONNECTION_LINE } from '../../../utils/anesthesia/requests';

jest.setTimeout(30_000);

type Row = Record<string, unknown>;
type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string };

let mockConnected = true;
let mockSynced: Row[] = [];
let mockCounts: Row[] = [];
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  if (/FROM anesthesia_requests WHERE scope_key = \?/.test(sql)) return { data: mockSynced, error: null };
  if (/FROM patient_list WHERE id IN/.test(sql)) {
    return {
      data: [
        { id: PATIENT_A, first_name: 'Zed', last_name: 'Madeup' },
        { id: PATIENT_B, first_name: 'Ana', last_name: 'Sample' },
      ],
      error: null,
    };
  }
  if (/GROUP BY/i.test(sql)) return { data: mockCounts, error: null };
  return { data: [], error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: ['anesthesia_record'] } }),
}));
const mockList = jest.fn(async (_missionId: string | null): Promise<Answer<AnesthesiaRequestsResponse>> => ({ ok: true, data: { requests: [], about: {} } }));
const mockMove = jest.fn(async (_id: string, _action: string, _to?: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
const mockPeople = jest.fn(async (_id: string): Promise<Answer<AnesthesiaRequestResponse>> => ({ ok: false, status: 500, code: null, message: 'unset' }));
jest.mock('../../../services/anesthesiaRequests', () => ({
  fetchMissionRequests: (missionId: string | null) => mockList(missionId),
  fetchPatientRequests: jest.fn(),
  fetchRequest: jest.fn(),
  fetchRequestWithPeople: (id: string) => mockPeople(id),
  askForAnesthesia: jest.fn(),
  moveRequest: (id: string, action: string, to?: string) => mockMove(id, action, to),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The app's panel is a native sheet; here it shows its title and, when open, its children.
jest.mock('../../my-cases/parts', () => {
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

import { RequestsLink } from '../RequestsLink';
import { RequestsQueue } from '../RequestsQueue';

// The later request was typed under Other, and what was typed is a word of the request's lists.
const TYPED = 'Now';
const LATER = {
  id: REQUEST_LATER,
  patientId: PATIENT_B,
  urgency: 'later' as const,
  reason: 'other' as const,
  reasonOther: TYPED,
  askedAt: minutesAgo(90),
  updatedAt: minutesAgo(90),
  recipientCount: 0,
};
const SERVERS_SENTENCE = 'Made-up Anesthetist already took this request.';
const SURGICAL_LEAD = MISSION_ROLE_LABELS.surgical_lead.label;
const ANESTHESIA_LEAD = MISSION_ROLE_LABELS.anesthesia_lead.label;
const settled = () => act(async () => {});
const id = (request: string, part: string) => `request-${request}-${part}`;
type Json = null | string | Json[] | { props?: { testID?: string }; children?: Json[] | null };
/** The part of a rendered tree with a test id. */
function partOf(tree: unknown, testID: string): Json {
  const node = tree as Json;
  if (node === null || typeof node === 'string') return null;
  if (Array.isArray(node)) return node.map((n) => partOf(n, testID)).find((n) => n !== null) ?? null;
  if (node.props?.testID === testID) return node;
  return partOf(node.children ?? [], testID);
}
/** The drawn and spoken texts that hold letters outside the reader, each once. */
const bare = (view: ReturnType<typeof render>) => [...new Set(drawnTexts(view.toJSON() as never).filter(hasBareWords))].sort();

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  mockConnected = true;
  mockSynced = [syncedRow(), syncedRow(LATER)];
  mockCounts = [];
  mockQuery.mockClear();
  mockList.mockReset();
  mockList.mockImplementation(async () => ({
    ok: true,
    data: answerOf([
      { row: sentRow(), about: aboutOf(['take', 'give_to'], { askedByLeads: ['surgical_lead'], canOpenChart: true, casePlannedOn: '2026-06-04' }) },
      { row: sentRow(LATER), about: aboutOf(['withdraw'], { patientInitials: 'A.S.', recordNumber: null }) },
    ]),
  }));
  mockMove.mockReset();
  mockPeople.mockReset();
  jest.useFakeTimers({ now: NOW });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  readEveryText();
});
afterEach(() => {
  stopReading();
  alertSpy.mockRestore();
  jest.useRealTimers();
});

describe('the queue in another language', () => {
  it('draws its fixed texts through the reader, and a line’s own data as it came', async () => {
    const view = render(<RequestsQueue missionId={MISSION} onOpenChart={jest.fn()} />);
    await settled();
    const texts = drawnTexts(view.toJSON() as never);
    // The title with its count, the record's sentence, the hint: all the reader's.
    expect(texts).toContain(read(`${read(REQUESTS_QUEUE_TITLE)} (2)`));
    expect(texts).toContain(read(BETA_LINE));
    expect(texts).toContain(`${read(TAKING_OPENS_THE_CHART)} ${read(WHO_CAN_TAKE)}`);
    // A line: the reason of the list and "now" are the reader's; who asked keeps the name inside.
    expect(texts).toContain(read('Nerve block'));
    expect(texts).toContain(read('Now'));
    expect(texts).toContain(read('Asked by Made-up Surgeon'));
    expect(texts).toContain(read('Later'));
    expect(texts).toContain(read('A case is planned for Thu 4 Jun.'));
    // The buttons, drawn and spoken.
    expect(texts).toContain(read(REQUEST_MOVE_LABELS.take));
    expect(texts).toContain(read(`${read(REQUEST_MOVE_LABELS.take)}: request for Z.M.`));
    expect(texts).toContain(read(`${read(REQUEST_MOVE_LABELS.withdraw)}: request for A.S.`));
    expect(texts).toContain(read(OPEN_CHART_LINK));
    expect(texts).toContain(read(`${read(OPEN_CHART_LINK)}: Z.M.`));
    // As they came: the record number, and every text with letters outside the reader, which are
    // the initials, what was typed, and the lead's label of the shared list.
    expect(texts).toContain('#10023');
    expect(bare(view)).toEqual(['A.S.', TYPED, SURGICAL_LEAD, 'Z.M.'].sort());
  });

  it('a sentence the server sent is drawn as it came', async () => {
    mockMove.mockImplementation(async () => ({ ok: false, status: 409, code: 'already_taken', message: SERVERS_SENTENCE }));
    const view = render(<RequestsQueue missionId={MISSION} />);
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-take')));
    });
    expect(mockMove).toHaveBeenCalledWith(REQUEST_NOW, 'take', undefined);
    expect(drawnTexts(view.toJSON() as never)).toContain(SERVERS_SENTENCE);
    expect(bare(view)).toContain(SERVERS_SENTENCE);
  });

  it('without a connection the one button and the line about it are the reader’s', async () => {
    mockConnected = false;
    const view = render(<RequestsQueue missionId={MISSION} />);
    await settled();
    const texts = drawnTexts(view.toJSON() as never);
    expect(texts).toContain(read(REQUEST_NEEDS_CONNECTION_LINE));
    expect(texts.filter((t) => t === read(REQUEST_NEEDS_CONNECTION)).length).toBeGreaterThanOrEqual(2);
    // The initials are the phone's own here: bare, as the server's are.
    expect(bare(view)).toEqual(['A.S.', TYPED, 'Z.M.'].sort());
    expect(mockList).not.toHaveBeenCalled();
  });

  it('Withdraw asks first in the reader’s words, and sends the same move', async () => {
    mockMove.mockImplementation(async () => ({ ok: false, status: 409, code: 'closed', message: SERVERS_SENTENCE }));
    const view = render(<RequestsQueue missionId={MISSION} />);
    await settled();
    fireEvent.press(view.getByTestId(id(REQUEST_LATER, 'move-withdraw')));
    const [title, text, buttons] = alertSpy.mock.calls[0] as [string, string, Array<{ text: string; onPress?: () => void }>];
    expect(title).toBe(read(REQUEST_MOVE_CONFIRMS.withdraw!.title));
    expect(text).toBe(read(REQUEST_MOVE_CONFIRMS.withdraw!.description));
    expect(buttons.map((b) => b.text)).toEqual([read(REQUEST_KEEP_IT), read(REQUEST_MOVE_LABELS.withdraw)]);
    await act(async () => buttons[1].onPress!());
    expect(mockMove).toHaveBeenCalledWith(REQUEST_LATER, 'withdraw', undefined);
  });

  it('"Give it to": the title, the hint and the buttons are the reader’s; a person’s name is not', async () => {
    mockPeople.mockImplementation(async () => ({
      ok: true,
      data: { request: sentRow(), events: [], about: aboutOf(['take', 'give_to']), giveTo: [{ userId: TAKER, name: 'Made-up Anesthetist', leads: ['anesthesia_lead'] }] },
    }));
    const view = render(<RequestsQueue missionId={MISSION} />);
    await settled();
    await act(async () => {
      fireEvent.press(view.getByTestId(id(REQUEST_NOW, 'move-give_to')));
    });
    const json = drawnTexts(partOf(view.toJSON(), 'give-to-sheet') as never);
    expect(json).toContain(read(GIVE_TO_TITLE));
    expect(json).toContain(read(GIVE_TO_HINT));
    expect(json).toContain(read(GIVE_BUTTON));
    expect(json).toContain(read('Cancel'));
    expect(json).toContain('Made-up Anesthetist');
    expect([...new Set(json.filter(hasBareWords))].sort()).toEqual(['Made-up Anesthetist', `Made-up Anesthetist, ${ANESTHESIA_LEAD}`, ANESTHESIA_LEAD].sort());
  });
});

describe('the link on My cases in another language', () => {
  it('the title, the button and what is spoken are the reader’s; a list’s name is not', () => {
    mockCounts = [
      { scope_key: MISSION, n: 2 },
      { scope_key: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', n: 1 },
    ];
    const view = render(
      <RequestsLink
        missions={[
          { id: MISSION, name: 'Made-up Mission' },
          { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Another Made-up Mission' },
        ]}
        onOpen={jest.fn()}
      />,
    );
    const texts = drawnTexts(view.toJSON() as never);
    const title = read(`${read(REQUESTS_QUEUE_TITLE)} (2)`);
    expect(texts).toContain(read(`${title} · Made-up Mission`));
    expect(texts).toContain(read(OPEN_THE_THEATRE_LIST));
    expect(texts).toContain(read(`${title}, Made-up Mission: ${read(OPEN_THE_THEATRE_LIST)}`));
    expect(bare(view)).toEqual([]);
  });
});
