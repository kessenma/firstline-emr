// The way from My cases to the requests for anesthesia (RequestsLink.tsx), with its hook
// (useOpenRequestCounts). Held here:
// - anesthesia record off: nothing drawn, no query;
// - no open request on any list this phone holds: nothing drawn;
// - a list with open requests: the queue's shared title with the count, and one button that
//   opens that list's Theatre list;
// - it counts the phone's own rows and asks no server, names no patient and no request;
// - with requests on several lists each is named, the organization's own list last.
// Made-up missions only.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { REQUESTS_QUEUE_TITLE } from '@firstline/shared/anesthesia';
import { MISSION } from '../../../testing/anesthesiaRequestRows';
import { OPEN_THE_THEATRE_LIST } from '../../../utils/anesthesia/requests';

type Row = Record<string, unknown>;

let mockBeta: string[] = ['anesthesia_record'];
let mockCounts: Row[] = [];
const mockQuery = jest.fn((_sql: string, _params?: unknown[], options?: { enabled?: boolean }) =>
  options?.enabled === false ? { data: undefined, error: null } : { data: mockCounts, error: null },
);
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: true, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
const mockServer = jest.fn();
jest.mock('../../../services/anesthesiaRequests', () => ({
  fetchMissionRequests: (...args: unknown[]) => mockServer(...args),
  fetchPatientRequests: (...args: unknown[]) => mockServer(...args),
  fetchRequest: (...args: unknown[]) => mockServer(...args),
  fetchRequestWithPeople: (...args: unknown[]) => mockServer(...args),
  askForAnesthesia: (...args: unknown[]) => mockServer(...args),
  moveRequest: (...args: unknown[]) => mockServer(...args),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import { RequestsLink } from '../RequestsLink';

const OTHER_MISSION = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MISSIONS = [
  { id: MISSION, name: 'Made-up Mission' },
  { id: OTHER_MISSION, name: 'Another Made-up Mission' },
];
const flatText = (node: ReactTestInstance | string): string => (typeof node === 'string' ? node : node.children.map(flatText).join(''));
const link = (onOpen = jest.fn()) => <RequestsLink missions={MISSIONS} onOpen={onOpen} />;

beforeEach(() => {
  mockBeta = ['anesthesia_record'];
  mockCounts = [];
  mockQuery.mockClear();
  mockServer.mockClear();
});

describe('the link on My cases', () => {
  it('anesthesia record off: draws nothing and runs no query', () => {
    mockBeta = [];
    mockCounts = [{ scope_key: MISSION, n: 2 }];
    const view = render(link());
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('with no open request on any list: nothing is drawn', () => {
    const view = render(link());
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[0][0]).toBe('SELECT scope_key, COUNT(*) AS n FROM anesthesia_requests WHERE closed_at IS NULL GROUP BY scope_key');
  });

  it('a list with open requests: the queue’s title with the count, and one tap to its Theatre list', () => {
    mockCounts = [{ scope_key: MISSION, n: 2 }];
    const onOpen = jest.fn();
    const view = render(link(onOpen));
    expect(flatText(view.getByTestId(`requests-link-${MISSION}`))).toContain(`${REQUESTS_QUEUE_TITLE} (2)`);
    const button = view.getByTestId(`requests-link-open-${MISSION}`);
    expect(flatText(button)).toBe(OPEN_THE_THEATRE_LIST);
    expect(button.props.accessibilityLabel).toBe(`${REQUESTS_QUEUE_TITLE} (2): ${OPEN_THE_THEATRE_LIST}`);
    fireEvent.press(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(MISSION);
  });

  it('asks no server, and names no patient and no request', () => {
    mockCounts = [{ scope_key: MISSION, n: 1 }];
    const view = render(link());
    expect(mockServer).not.toHaveBeenCalled();
    const words = flatText(view.getByTestId('requests-links'));
    expect(words).toBe(`${REQUESTS_QUEUE_TITLE} (1)In review${OPEN_THE_THEATRE_LIST}`);
  });

  it('with requests on several lists each is named, the organization’s own list last', () => {
    mockCounts = [
      { scope_key: 'org', n: 1 },
      { scope_key: OTHER_MISSION, n: 3 },
      { scope_key: MISSION, n: '2' },
      // A list this phone holds no mission for is not offered: there is no Theatre list to open.
      { scope_key: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', n: 5 },
      { scope_key: null, n: 4 },
    ];
    const onOpen = jest.fn();
    const view = render(link(onOpen));
    const rows = view.getAllByTestId(/^requests-link-(?!open|beta)/);
    expect(rows.map((r) => r.props.testID)).toEqual([`requests-link-${MISSION}`, `requests-link-${OTHER_MISSION}`, 'requests-link-org']);
    expect(flatText(rows[0])).toContain(`${REQUESTS_QUEUE_TITLE} (2) · Made-up Mission`);
    expect(flatText(rows[1])).toContain(`${REQUESTS_QUEUE_TITLE} (3) · Another Made-up Mission`);
    fireEvent.press(view.getByTestId('requests-link-open-org'));
    expect(onOpen).toHaveBeenCalledWith(null);
  });
});
