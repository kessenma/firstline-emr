// Server Setup on the phone (admin parity M6c): the same routes as the web's section, settings
// by level with the filters, "Check again", the encryption job's buttons (ported: they only
// steer the server's job), the diagnostic report copied whole, and no connection said as such.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'admin-token' },
}));
jest.mock('../../../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example.test/api${endpoint}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../../../services/sessionEvents', () => ({
  sessionEvents: { emitUnauthorized: jest.fn() },
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));
jest.mock('../../../../../utils/serverLinks', () => ({ openServerLink: jest.fn(() => Promise.resolve(true)) }));

import Clipboard from '@react-native-clipboard/clipboard';
import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { openServerLink } from '../../../../../utils/serverLinks';
import ServerSetupView from '../ServerSetupView';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const SETUP = {
  features: [
    {
      id: 'core',
      label: 'Core',
      level: 'required',
      summary: 'Database and address',
      whenOff: '',
      state: 'ready',
      missing: [],
      vars: [
        { name: 'NEXTAUTH_SECRET', need: 'required', source: 'generated', secret: true, buildTime: false, set: true, display: 'ab…yz', description: 'Signs sessions.' },
      ],
    },
    {
      id: 'email',
      label: 'Email',
      level: 'recommended',
      summary: 'Sends mail',
      whenOff: 'No emails',
      state: 'partial',
      missing: ['SMTP_HOST'],
      vars: [
        { name: 'SMTP_HOST', need: 'required', source: 'you', secret: false, buildTime: false, set: false, display: null, description: 'Mail server.' },
      ],
    },
    { id: 'telegram', label: 'Telegram', level: 'optional', summary: 'Bots', whenOff: 'No bots', state: 'off', missing: [], vars: [] },
  ],
  checks: [{ id: 'database', label: 'Database', ok: true, detail: 'answers in 3 ms' }],
  version: { version: '1.2.0', commit: 'abc1234def', shortCommit: 'abc1234', branch: 'main', repo: 'kessenma/firstline-emr', status: 'current' },
};

const encryption = (state: string, paused = false) => ({
  current: { state: 'set', fingerprint: 'ab12 cd34 ef56 7890', source: 'setting' },
  previous: { state: 'missing' },
  job: { state, paused, mbPerSecond: 20, pass: null, lastComplete: null, previousKeyCanGo: false },
});

const LINKS = {
  coolify: { dashboard: 'https://coolify.example.org', resource: null, environmentVariables: 'https://coolify.example.org/env', https: true },
  analytics: null,
};

function serve(over: Record<string, () => ReturnType<typeof answer>> = {}) {
  fetchMock.mockImplementation(async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace(BASE, '');
    const key = `${init.method} ${path}`;
    if (over[key]) return over[key]();
    if (key === 'GET /admin/GET/server-setup') return answer(200, SETUP);
    if (key === 'GET /admin/GET/storage-encryption') return answer(200, encryption('done'));
    if (key === 'GET /admin/GET/server-links') return answer(200, LINKS);
    if (key === 'GET /admin/GET/server-report') return answer(200, { text: 'Firstline diagnostic report\nversion 1.2.0' });
    throw new Error(`unexpected ${key}`);
  });
}

const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url.replace(BASE, '')}`);

const show = () =>
  render(
    <ThemeProvider>
      <ServerSetupView />
    </ThemeProvider>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  (Clipboard.setString as jest.Mock).mockClear();
  (openServerLink as jest.Mock).mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('ServerSetupView', () => {
  it('reads the setup, the encryption status and the links with the admin token', async () => {
    serve();
    const view = show();
    await view.findByTestId('admin-server-setup');
    await waitFor(() => expect(view.getByTestId('server-encryption')).toBeTruthy());
    expect(calls()).toEqual(
      expect.arrayContaining([
        'GET /admin/GET/server-setup',
        'GET /admin/GET/server-links',
        'GET /admin/GET/storage-encryption',
      ]),
    );
    for (const [, init] of fetchMock.mock.calls) expect(init.headers.Authorization).toBe('Bearer admin-token');
    expect(view.getByTestId('server-version').props.children).toBe('1.2.0');
    expect(view.getByText('Up to date')).toBeTruthy();
    expect(view.getByTestId('server-check-database')).toBeTruthy();
    // The summary counts ready of total per level.
    expect(view.getByTestId('server-summary-required')).toHaveTextContent('Required1 / 1ready');
  });

  it('shows a secret only as the hint, and opens Coolify through the server-link check', async () => {
    serve();
    const view = show();
    fireEvent.press(await view.findByLabelText('Core: Ready'));
    expect(view.getByTestId('setting-NEXTAUTH_SECRET')).toHaveTextContent(/ab…yz/);
    fireEvent.press(view.getByText('Open environment variables'));
    expect(openServerLink).toHaveBeenCalledWith('https://coolify.example.org/env');
  });

  it('filters the settings as the web', async () => {
    serve();
    const view = show();
    await view.findByTestId('admin-server-setup');
    expect(view.getByTestId('feature-telegram')).toBeTruthy();
    fireEvent.press(view.getByTestId('server-filter-missing'));
    expect(view.queryByTestId('feature-core')).toBeNull();
    expect(view.queryByTestId('feature-telegram')).toBeNull();
    expect(view.getByTestId('feature-email')).toBeTruthy();
    // A half-set-up feature opens by itself and names what is missing.
    expect(view.getByTestId('setting-SMTP_HOST')).toBeTruthy();
    expect(view.getByText('Missing: SMTP_HOST')).toBeTruthy();
  });

  it('runs the checks again on Check again', async () => {
    serve();
    const view = show();
    await view.findByTestId('admin-server-setup');
    fireEvent.press(view.getByTestId('server-check-again'));
    await waitFor(() => expect(calls().filter(c => c === 'GET /admin/GET/server-setup')).toHaveLength(2));
  });

  it('steers the encryption job with the web body and shows the new state', async () => {
    serve({ 'POST /admin/POST/storage-encryption': () => answer(200, encryption('paused', true)) });
    const view = show();
    fireEvent.press(await view.findByTestId('encryption-pause'));
    await waitFor(() => expect(view.getByTestId('encryption-resume')).toBeTruthy());
    const post = fetchMock.mock.calls.find(([, init]) => init.method === 'POST');
    expect(post![0]).toBe(`${BASE}/admin/POST/storage-encryption`);
    expect(JSON.parse(post![1].body)).toEqual({ action: 'pause' });
    expect(view.getByTestId('encryption-badge')).toHaveTextContent('Paused');
  });

  it("shows the server's refusal of a job action", async () => {
    serve({
      'POST /admin/POST/storage-encryption': () =>
        answer(503, { error: 'Could not save that: check the storage key and file storage under Checks.' }),
    });
    const view = show();
    fireEvent.press(await view.findByTestId('encryption-run'));
    expect((await view.findByTestId('encryption-error')).props.children).toBe(
      'Could not save that: check the storage key and file storage under Checks.',
    );
  });

  it('builds the diagnostic report and copies it whole', async () => {
    serve();
    const view = show();
    fireEvent.press(await view.findByTestId('server-report-build'));
    expect((await view.findByTestId('server-report-text')).props.children).toBe(
      'Firstline diagnostic report\nversion 1.2.0',
    );
    fireEvent.press(view.getByTestId('server-report-copy'));
    expect(Clipboard.setString).toHaveBeenCalledWith('Firstline diagnostic report\nversion 1.2.0');
    expect(view.getByText('Copied')).toBeTruthy();
  });

  it('says there is no connection instead of an empty page', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const view = show();
    expect(await view.findByText("Couldn't reach the server. Check the connection and try again.")).toBeTruthy();
    expect(view.queryByTestId('admin-server-setup')).toBeNull();
  });
});
