// The code list notices reminder on the phone's admin dashboard (admin parity M7), as the
// web's: shown when the server says the organization's own staff terms lack the notices and
// this admin hasn't closed it; "Don't show this again" hides it at once and saves it with the
// account (POST); "Open Legal Documents" opens that section in the app; the section copies.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));
import Clipboard from '@react-native-clipboard/clipboard';

jest.mock('../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { CodeListNoticesCard } from '../CodeListNoticesCard';
import { useCodeListNoticesReminder } from '../../../../viewModels/admin/useCodeListNoticesReminder';
import { reminderOf, reminderVisible } from '../../../../utils/admin/codeListNotices';

const SECTION = '## Code lists\n\nThis product includes LOINC.';

function Harness({ reloadKey = 0, onOpen }: { reloadKey?: number; onOpen: () => void }) {
  const vm = useCodeListNoticesReminder(reloadKey);
  return <CodeListNoticesCard vm={vm} onOpenLegalDocuments={onOpen} />;
}

const answer = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  (Clipboard.setString as jest.Mock).mockClear?.();
});

const draw = (onOpen = jest.fn(), reloadKey = 0) =>
  render(
    <ThemeProvider>
      <Harness onOpen={onOpen} reloadKey={reloadKey} />
    </ThemeProvider>,
  );

describe('the code list notices reminder', () => {
  it('shows when the server says so, and opens Legal Documents in the app', async () => {
    fetchMock.mockImplementation(() => answer({ show: true, section: SECTION, dismissed: false }));
    const onOpen = jest.fn();
    const screen = draw(onOpen);
    await screen.findByTestId('code-list-notices-reminder');
    expect(fetchMock.mock.calls[0][0]).toBe('https://clinic.example.test/api/admin/GET/code-list-notices');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    expect(screen.getByText('Your staff terms may need the code list notices')).toBeTruthy();
    fireEvent.press(screen.getByTestId('code-list-notices-open-legal'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows the section and copies it', async () => {
    fetchMock.mockImplementation(() => answer({ show: true, section: SECTION }));
    const screen = draw();
    await screen.findByTestId('code-list-notices-reminder');
    expect(screen.queryByTestId('code-list-notices-text')).toBeNull();
    fireEvent.press(screen.getByTestId('code-list-notices-toggle'));
    expect(screen.getByTestId('code-list-notices-text').props.children).toBe(SECTION);
    expect(screen.getByText('Hide the text')).toBeTruthy();
    fireEvent.press(screen.getByTestId('code-list-notices-copy'));
    expect(Clipboard.setString).toHaveBeenCalledWith(SECTION);
    expect(screen.getByText('Copied')).toBeTruthy();
  });

  it("hides at once on Don't show this again, and saves it with the account", async () => {
    fetchMock.mockImplementation((_url: string, init?: { method?: string }) =>
      init?.method === 'POST' ? answer({ dismissed: true }) : answer({ show: true, section: SECTION }),
    );
    const screen = draw();
    await screen.findByTestId('code-list-notices-reminder');
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Don't show this again"));
    });
    expect(screen.queryByTestId('code-list-notices-reminder')).toBeNull();
    const post = fetchMock.mock.calls.find(c => c[1]?.method === 'POST');
    expect(post?.[0]).toBe('https://clinic.example.test/api/admin/POST/code-list-notices');
  });

  it('shows nothing when closed before, not needed, or with no answer', async () => {
    for (const body of [
      { show: true, section: SECTION, dismissed: true },
      { show: false, section: null },
    ]) {
      fetchMock.mockImplementation(() => answer(body));
      const screen = draw();
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByTestId('code-list-notices-reminder')).toBeNull();
      screen.unmount();
      fetchMock.mockClear();
    }
    fetchMock.mockImplementation(() => Promise.reject(new Error('offline')));
    const screen = draw();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('code-list-notices-reminder')).toBeNull();
  });

  it('asks again on a pull to refresh (a new reload key)', async () => {
    fetchMock.mockImplementation(() => answer({ show: false, section: null }));
    const screen = draw(jest.fn(), 0);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockImplementation(() => answer({ show: true, section: SECTION }));
    screen.rerender(
      <ThemeProvider>
        <Harness onOpen={jest.fn()} reloadKey={1} />
      </ThemeProvider>,
    );
    await screen.findByTestId('code-list-notices-reminder');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('the reminder rule (the web\'s reminderVisible)', () => {
  it('reads the answer field by field', () => {
    expect(reminderOf({ show: true, section: SECTION, dismissed: false })).toEqual({
      show: true,
      section: SECTION,
      dismissed: false,
    });
    expect(reminderOf({ show: 'yes', section: '  ' })).toEqual({ show: false, section: null });
    expect(reminderOf(null)).toEqual({ show: false, section: null });
  });

  it('shows only when it applies, has a section, and was not closed', () => {
    const data = { show: true, section: SECTION };
    expect(reminderVisible(data, false)).toBe(true);
    expect(reminderVisible(data, true)).toBe(false);
    expect(reminderVisible({ ...data, dismissed: true }, false)).toBe(false);
    expect(reminderVisible({ show: true, section: null }, false)).toBe(false);
    expect(reminderVisible(null, false)).toBe(false);
  });
});
