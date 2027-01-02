// Admin → Existing Users → a person: the sheet's pages. Each part that loads shows loading,
// error, empty and loaded; edit sends the form to the view model and shows the route's
// refusal; end sessions, missions and the licence call the view model for this person.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';

let mockDetails: Record<string, any>;
jest.mock('../../../../../viewModels/admin/useExistingUserDetailsViewModel', () => ({
  useExistingUserDetailsViewModel: () => mockDetails,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('../../../../form/keyboard', () => ({
  useKeyboardOverlap: () => ({ shown: false, overlap: 0, place: () => {} }),
}));
jest.mock('../../../../../utils/storage', () => ({ storageUtils: { getToken: jest.fn(() => 't') } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (e: string) => `https://org.example.org/api${e}` }));
jest.mock('../../../../form/DatePickerField', () => ({ DatePickerField: () => null }));
let mockViewerProps: any = null;
jest.mock('../../../../ui/FullScreenMediaViewer', () => ({
  FullScreenMediaViewer: (props: any) => {
    mockViewerProps = props;
    return null;
  },
}));

import { UserDetailsModal } from '../UserDetailsModal';

const user = {
  id: 'u-1',
  firstName: 'Sara',
  lastName: 'Haddad',
  email: 'sara@example.org',
  accountType: CLINICIAN,
  doctorSpecialty: ['Orthopedic Trauma'],
  countries: ['Jordan'],
  authorized: true,
};

const loadedProfile = {
  id: 'u-1',
  email: 'sara@example.org',
  firstName: 'Sara',
  lastName: 'Haddad',
  accountType: CLINICIAN,
  doctorSpecialty: ['Orthopedic Trauma'],
  languages: ['English'],
  countries: ['Jordan'],
  gender: 'Female',
  dob: '1990-05-01',
};

const emptyLog = { entries: [], nextCursor: null, loaded: false, loading: false, error: null };
const emptyCalls = { calls: [], nextCursor: null, loaded: false, loading: false, error: null };

function details(overrides: Record<string, unknown> = {}) {
  return {
    profile: { status: 'ready', value: loadedProfile },
    loadProfile: jest.fn(),
    save: jest.fn(async () => ({ ok: true, changed: true })),
    endSessions: jest.fn(async () => {}),
    missions: { status: 'idle' },
    loadMissions: jest.fn(),
    assignMission: jest.fn(async () => {}),
    licenses: { status: 'idle' },
    loadLicenses: jest.fn(),
    calls: emptyCalls,
    loadCalls: jest.fn(),
    log: emptyLog,
    loadLog: jest.fn(),
    viewerId: 'admin-1',
    ...overrides,
  };
}

const open = () => render(<UserDetailsModal visible user={user} onClose={jest.fn()} />);

describe('UserDetailsModal', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockViewerProps = null;
  });

  it('shows the profile loading, and waits with Edit', () => {
    mockDetails = details({ profile: { status: 'loading' } });
    const { getByTestId, queryByTestId } = open();
    expect(getByTestId('user-profile-loading')).toBeTruthy();
    fireEvent.press(getByTestId('user-action-edit'));
    expect(queryByTestId('user-edit-page')).toBeNull();
  });

  it("shows the profile's error with a retry, and what the phone has", () => {
    mockDetails = details({ profile: { status: 'error', message: "Couldn't reach the server." } });
    const { getByText } = open();
    expect(getByText("Couldn't reach the server.")).toBeTruthy();
    expect(getByText('Orthopedic Trauma')).toBeTruthy();
    fireEvent.press(getByText('Try again'));
    expect(mockDetails.loadProfile).toHaveBeenCalled();
  });

  it("shows the server's profile when loaded", () => {
    mockDetails = details();
    const { getByText } = open();
    expect(getByText('English')).toBeTruthy();
    expect(getByText('Female')).toBeTruthy();
    expect(getByText('1 May 1990')).toBeTruthy(); // the clinical date (Q12)
  });

  it('edits account type and specialties and saves the form', async () => {
    mockDetails = details();
    const { getByTestId, getByLabelText, getByPlaceholderText, queryByTestId } = open();
    fireEvent.press(getByTestId('user-action-edit'));
    fireEvent.press(getByTestId('account-type-triage'));
    fireEvent.press(getByTestId('edit-specialties'));
    fireEvent.changeText(getByPlaceholderText('Search specialties'), 'spine');
    fireEvent.press(getByLabelText('Spine'));
    fireEvent.press(getByTestId('picker-done'));
    await act(async () => {
      fireEvent.press(getByTestId('user-edit-save'));
    });
    expect(mockDetails.save).toHaveBeenCalledWith(
      expect.objectContaining({ accountType: TRIAGE, doctorSpecialty: ['Orthopedic Trauma', 'Spine'] }),
    );
    expect(queryByTestId('user-summary-page')).toBeTruthy();
    expect(Alert.alert).toHaveBeenCalledWith('Saved', 'The change shows in the list once it has synced.');
  });

  it("shows the route's refusal under the form and stays on it", async () => {
    mockDetails = details({ save: jest.fn(async () => ({ ok: false, message: 'A clinician keeps at least one specialty.' })) });
    const { getByTestId } = open();
    fireEvent.press(getByTestId('user-action-edit'));
    await act(async () => {
      fireEvent.press(getByTestId('user-edit-save'));
    });
    expect(getByTestId('user-edit-error').props.children).toBe('A clinician keeps at least one specialty.');
    expect(getByTestId('user-edit-page')).toBeTruthy();
  });

  it('ends sessions where the admin chooses, after asking', async () => {
    mockDetails = details();
    const { getByTestId, getByText } = open();
    fireEvent.press(getByTestId('user-action-sessions'));
    expect(getByText("End this person's sessions?")).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByTestId('end-sessions-both'));
    });
    expect(mockDetails.endSessions).toHaveBeenCalledWith('both');
    expect(Alert.alert).toHaveBeenCalledWith(
      'Signed out everywhere',
      'Their phones and browsers will ask them to sign in again.',
    );
  });

  it("says the route's refusal when ending sessions fails", async () => {
    mockDetails = details({ endSessions: jest.fn(async () => { throw new Error('User not found'); }) });
    const { getByTestId } = open();
    fireEvent.press(getByTestId('user-action-sessions'));
    await act(async () => {
      fireEvent.press(getByTestId('end-sessions-phone'));
    });
    expect(Alert.alert).toHaveBeenCalledWith('Error', 'User not found');
    expect(getByTestId('end-sessions-page')).toBeTruthy();
  });

  it('missions: loading, error, empty, then adds to the chosen one', async () => {
    mockDetails = details({ missions: { status: 'loading' } });
    const view = open();
    fireEvent.press(view.getByTestId('user-action-mission'));
    expect(mockDetails.loadMissions).toHaveBeenCalled();
    expect(view.getByTestId('missions-loading')).toBeTruthy();

    mockDetails = details({ missions: { status: 'error', message: 'No connection' } });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    expect(view.getByTestId('missions-error')).toBeTruthy();

    mockDetails = details({ missions: { status: 'ready', value: [] } });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    expect(view.getByTestId('missions-empty')).toBeTruthy();

    mockDetails = details({ missions: { status: 'ready', value: [{ id: 'm-1', name: 'Gaza 2026', country: 'Palestine' }] } });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    fireEvent.press(view.getByLabelText('Gaza 2026 (Palestine)'));
    await act(async () => {
      fireEvent.press(view.getByTestId('assign-mission-submit'));
    });
    expect(mockDetails.assignMission).toHaveBeenCalledWith('m-1');
  });

  it('licence: loading, error, empty, then opens it full screen', () => {
    mockDetails = details({ licenses: { status: 'loading' } });
    const view = open();
    fireEvent.press(view.getByTestId('user-action-license'));
    expect(mockDetails.loadLicenses).toHaveBeenCalled();
    expect(view.getByTestId('licenses-loading')).toBeTruthy();

    mockDetails = details({ licenses: { status: 'error', message: 'Failed to generate signed URL' } });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    expect(view.getByTestId('licenses-error')).toBeTruthy();

    mockDetails = details({ licenses: { status: 'ready', value: [] } });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    expect(view.getByTestId('licenses-empty')).toBeTruthy();

    mockDetails = details({
      licenses: {
        status: 'ready',
        value: [{ specialty: 'Cardiology', signedUrl: 'https://s.example/a.pdf', uploadedAt: null, mimeType: 'application/pdf' }],
      },
    });
    view.rerender(<UserDetailsModal visible user={user} onClose={jest.fn()} />);
    expect(mockViewerProps.visible).toBe(false);
    fireEvent.press(view.getByLabelText('Open the Cardiology license'));
    expect(mockViewerProps.visible).toBe(true);
    expect(mockViewerProps.items[0]).toEqual(expect.objectContaining({ uri: 'https://s.example/a.pdf', type: 'pdf' }));
  });

  it('offers the licence only for clinicians', () => {
    mockDetails = details({ profile: { status: 'ready', value: { ...loadedProfile, accountType: TRIAGE } } });
    expect(open().queryByTestId('user-action-license')).toBeNull();
  });

  it('runs the sheet to the bottom edge and keeps its content above the home bar', () => {
    mockDetails = details();
    const sheet = open().getByTestId('user-details-sheet');
    const style = Object.assign({}, ...[sheet.props.style].flat(3).filter(Boolean));
    expect(style.paddingBottom).toBe(34);
  });
});
