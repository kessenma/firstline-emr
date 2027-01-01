// Organization Profile on the phone (admin parity M6c): the same routes and bodies as the web's
// section, the route's field errors under each field, one save at a time, the phone's own copy
// of the profile fetched again after a save, locked on a demo, and no connection said as such.
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { TWO_FACTOR_RESET_POLICY_LABELS } from '@firstline/shared/2fa';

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
jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { refresh: jest.fn(() => Promise.resolve()) },
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
// The switch animates with reanimated, which this jest setup can't load.
jest.mock('../../../../ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));
// The shared form layout pulls in the bottom sheet and reanimated; a plain stand-in.
jest.mock('../../../../form/FormLayout', () => {
  const { View, Text, Pressable } = require('react-native');
  return {
    FormLayout: (p: { children: React.ReactNode; footer?: React.ReactNode; error?: string | null }) => (
      <View>
        {p.children}
        {p.error ? <Text testID="form-error">{p.error}</Text> : null}
        {p.footer}
      </View>
    ),
    FormFooter: (p: { onSubmit: () => void; onCancel: () => void; submitLabel?: string; submitTestID?: string }) => (
      <View>
        <Pressable testID={p.submitTestID} onPress={p.onSubmit}>
          <Text>{p.submitLabel}</Text>
        </Pressable>
        <Pressable testID="form-cancel" onPress={p.onCancel}>
          <Text>Cancel</Text>
        </Pressable>
      </View>
    ),
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import OrganizationProfileView from '../OrganizationProfileView';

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

const PROFILE = {
  name: 'Hope Clinic',
  displayName: 'Hope Clinic',
  shortName: 'Hope Clinic',
  legalName: null,
  address: null,
  contactEmail: 'team@hope.example',
  contactPhone: null,
  website: null,
  showPoweredBy: true,
  phoneCodeList: 'common',
  missionFileAccess: 'open_missions',
  twoFactorResetPolicy: 'any_admin',
  updatedAt: null,
  updatedByName: null,
};
const MONTHS = { settings: {} };

/** Answers by address: the profile and month names reads, plus whatever a test queues for POSTs. */
function serve(profile: object = PROFILE, posts: unknown[] = [], oldDocs = 0) {
  let current = { ...profile };
  fetchMock.mockImplementation(async (url: string, init: { method: string; body?: string }) => {
    if (url.endsWith('/admin/GET/org-profile')) return answer(200, { profile: current, documentsWithOldDetails: oldDocs });
    if (url.endsWith('/admin/GET/month-names')) return answer(200, MONTHS);
    const next = posts.shift() as { status: number; body: unknown; then?: object } | undefined;
    if (!next) throw new Error(`unexpected ${init.method} ${url}`);
    if (next.then) current = { ...current, ...next.then };
    return answer(next.status, next.body);
  });
}

const posts = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init.method === 'POST')
    .map(([url, init]) => [url.replace(BASE, ''), JSON.parse(init.body)]);

const openAppearance = jest.fn();
const show = (demo = false) =>
  render(
    <ThemeProvider>
      <OrganizationProfileView demo={demo} onOpenAppearance={openAppearance} />
    </ThemeProvider>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  (orgProfileStore.refresh as jest.Mock).mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('OrganizationProfileView', () => {
  it('reads the profile from the admin route with the admin token', async () => {
    serve();
    const view = show();
    await view.findByTestId('admin-organization-profile');
    const [url, init] = fetchMock.mock.calls.find(([u]) => u.endsWith('/org-profile'))!;
    expect(url).toBe(`${BASE}/admin/GET/org-profile`);
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer admin-token');
    expect(view.getByTestId('org-detail-name').props.children).toBe('Hope Clinic');
    expect(view.getByTestId('org-detail-legalName').props.children).toBe('Not set');
  });

  it('saves the details from the sheet, reads the profile again and refreshes the phone copy', async () => {
    serve(PROFILE, [{ status: 200, body: { ok: true, documentsWithOldDetails: 0 }, then: { name: 'Hope Clinic North', displayName: 'Hope Clinic North', shortName: 'Hope Clinic North' } }]);
    const view = show();
    fireEvent.press(await view.findByTestId('org-edit-details'));
    fireEvent.changeText(view.getByTestId('org-field-name'), 'Hope Clinic North');
    fireEvent.press(view.getByTestId('org-details-save'));
    await waitFor(() => expect(view.getByTestId('org-detail-name').props.children).toBe('Hope Clinic North'));
    expect(posts()).toEqual([
      [
        '/admin/POST/org-profile',
        {
          name: 'Hope Clinic North',
          shortName: null,
          legalName: null,
          address: null,
          contactEmail: 'team@hope.example',
          contactPhone: null,
          website: null,
        },
      ],
    ]);
    expect(orgProfileStore.refresh).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('org-details-note').props.children).toBe('Organization details saved.');
    expect(view.queryByTestId('org-details-sheet')).toBeNull();
  });

  it("keeps the sheet open with the route's field errors under each field", async () => {
    serve(PROFILE, [
      {
        status: 400,
        body: { message: 'Check the highlighted fields.', errors: { contactEmail: 'Enter an email address like team@clinic.org.' } },
      },
    ]);
    const view = show();
    fireEvent.press(await view.findByTestId('org-edit-details'));
    fireEvent.changeText(view.getByTestId('org-field-contactEmail'), 'not-an-email');
    fireEvent.press(view.getByTestId('org-details-save'));
    const sheet = await view.findByTestId('org-details-sheet');
    await waitFor(() => expect(within(sheet).getByText('Enter an email address like team@clinic.org.')).toBeTruthy());
    expect(within(sheet).getByTestId('form-error').props.children).toBe('Not saved: Check the highlighted fields.');
    expect(orgProfileStore.refresh).not.toHaveBeenCalled();
    // Cancel puts the form back to what is stored.
    fireEvent.press(within(sheet).getByTestId('form-cancel'));
    expect(view.getByTestId('org-detail-contactEmail').props.children).toBe('team@hope.example');
  });

  it('saves the code list as soon as it is picked, and the other cards with their buttons', async () => {
    serve(PROFILE, [
      { status: 200, body: { ok: true }, then: { phoneCodeList: 'extended' } },
      { status: 200, body: { ok: true }, then: { twoFactorResetPolicy: 'two_admins' } },
    ]);
    const view = show();
    fireEvent.press(await view.findByTestId('org-code-list-extended'));
    await view.findByText('Phones pick up the code list the next time they reach the server.');
    expect(view.getByTestId('org-code-list-extended').props.accessibilityState.checked).toBe(true);
    // Nothing changed yet: the save button stays grey.
    expect(view.getByTestId('org-save-two-factor').props.accessibilityState.disabled).toBe(true);
    fireEvent.press(view.getByLabelText(TWO_FACTOR_RESET_POLICY_LABELS.two_admins));
    await waitFor(() => expect(view.getByTestId('org-save-two-factor').props.accessibilityState.disabled).toBe(false));
    fireEvent.press(view.getByTestId('org-save-two-factor'));
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()).toEqual([
      ['/admin/POST/org-profile', { phoneCodeList: 'extended' }],
      ['/admin/POST/org-profile', { twoFactorResetPolicy: 'two_admins' }],
    ]);
    await waitFor(() => expect(view.getByText('Two-factor reset setting saved.')).toBeTruthy());
  });

  it('publishes the legal documents again from the banner', async () => {
    serve(PROFILE, [{ status: 200, body: { ok: true, count: 2 } }], 2);
    const view = show();
    expect(await view.findByTestId('org-republish-banner')).toBeTruthy();
    fireEvent.press(view.getByTestId('org-republish'));
    await waitFor(() => expect(view.getByTestId('org-republish-note').props.children).toBe(
      'Published again: 2 documents now use the new details.',
    ));
    expect(posts()).toEqual([['/admin/POST/legal-documents', { action: 'republish' }]]);
  });

  it('shows the profile locked on a demo', async () => {
    serve();
    const view = show(true);
    await view.findByTestId('admin-organization-profile');
    expect(view.getByText(`${DEMO_BLOCKED_MESSAGE}: the profile is shown, not changed.`)).toBeTruthy();
    expect(view.getByTestId('org-edit-details').props.accessibilityState.disabled).toBe(true);
    expect(view.getByTestId('org-code-list-extended').props.accessibilityState.disabled).toBe(true);
    fireEvent.press(view.getByTestId('org-code-list-extended'));
    expect(posts()).toEqual([]);
  });

  it('opens Appearance in the app, not on the web (it is on the phone since M6d)', async () => {
    serve();
    const view = show();
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    openURL.mockClear();
    openAppearance.mockClear();
    fireEvent.press(await view.findByTestId('org-open-appearance'));
    expect(openAppearance).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('says there is no connection instead of showing defaults', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const view = show();
    expect(await view.findByText("Couldn't reach the server. Check the connection and try again.")).toBeTruthy();
    expect(view.queryByTestId('admin-organization-profile')).toBeNull();
  });
});
