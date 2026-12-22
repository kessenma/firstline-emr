// "Your demo account" in Profile: shown only on a demo and only for a visitor's own account;
// the switch asks the server, and then the phone reads its rights from the server again.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';

const VISITOR = 'doctor-0123456789abcdef@visitor.demo.firstline.local';

let mockUser: Record<string, unknown> | null;
let mockIsDemo: boolean;
let mockEntry: unknown;
const mockRefreshRights = jest.fn(async () => {});
const mockSetRights = jest.fn();
/** What the phone holds as the signed-in user after a refresh (authService's copy). */
let mockHeldAdmin: boolean;

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser, refreshRights: mockRefreshRights }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ isDemo: mockIsDemo, demo: mockIsDemo ? { roles: ['admin', 'doctor'], notice: 'Demo.', entry: mockEntry } : null }),
}));
jest.mock('../../../config', () => ({ getBaseUrl: () => 'https://demo.example.org' }));
jest.mock('../../../services/demoWizardCalls', () => ({
  setOwnDemoAdminRights: (...args: unknown[]) => mockSetRights(...args),
}));
jest.mock('../../../services/AuthService', () => ({
  authService: { getCurrentUser: () => ({ isAdmin: mockHeldAdmin }) },
}));

import { DemoAccountBox } from '../DemoAccountBox';
import { ACCOUNT_BOX_PROBLEMS } from '../../../utils/demoWizard';

const ENTRY = {
  kinds: [
    { role: 'triage', label: 'Triage' },
    { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: ['Foot & Ankle', 'Spine'] },
  ],
  guides: {},
};

beforeEach(() => {
  mockUser = { id: 'u1', email: VISITOR, accountType: CLINICIAN, doctorSpecialty: ['Spine'], isAdmin: true, authorized: true };
  mockIsDemo = true;
  mockEntry = ENTRY;
  mockHeldAdmin = false;
  mockRefreshRights.mockClear();
  mockSetRights.mockReset();
});

const texts = (view: ReturnType<typeof render>) =>
  view.root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children as string);

describe('who sees the box', () => {
  it("a visitor's own account on a demo: the title, the account in words, the switch and the two notes", () => {
    const view = render(<DemoAccountBox />);
    expect(texts(view)).toEqual([
      'Your demo account',
      'Clinician · Orthopedics',
      'Admin rights',
      'Off shows the app as a staff member sees it. You can switch it back on here.',
      'With admin rights on, you change your account type and specialties below yourself. On a real server an admin does this.',
    ]);
    const toggle = view.getByTestId('demo-admin-rights');
    expect(toggle.props.value).toBe(true);
    expect(toggle.props.accessibilityLabel).toBe('Admin rights. Off shows the app as a staff member sees it. You can switch it back on here.');
  });

  it('a triage visitor reads "Triage"; the switch shows the rights the account has', () => {
    mockUser = { id: 'u2', email: 'triage-0123456789abcdef@visitor.demo.firstline.local', accountType: TRIAGE, isAdmin: false, authorized: true };
    const view = render(<DemoAccountBox />);
    expect(texts(view)[1]).toBe('Triage');
    expect(view.getByTestId('demo-admin-rights').props.value).toBe(false);
  });

  it.each([
    ['a seeded demo account', { email: 'sara@demo.firstline.local' }, true],
    ['an account of an organization', { email: 'someone@example.org' }, true],
    ["a visitor's address on a server that is not a demo", {}, false],
  ])('%s never sees it', (_name, user, isDemo) => {
    mockUser = { ...mockUser, ...user };
    mockIsDemo = isDemo;
    const view = render(<DemoAccountBox />);
    expect(view.toJSON()).toBeNull();
  });

  it('a demo from before the entry asked questions (no demo.entry) keeps Profile as it was', () => {
    mockEntry = undefined;
    expect(render(<DemoAccountBox />).toJSON()).toBeNull();
    mockEntry = { kinds: [], guides: {} };
    expect(render(<DemoAccountBox />).toJSON()).toBeNull();
  });

  it('nobody signed in: nothing', () => {
    mockUser = null;
    expect(render(<DemoAccountBox />).toJSON()).toBeNull();
  });
});

describe('the switch', () => {
  it('asks the server for the change, then reads the rights from the server again', async () => {
    const order: string[] = [];
    mockSetRights.mockImplementation(async () => {
      order.push('POST /api/demo/me');
      return { ok: true, adminRights: false };
    });
    mockRefreshRights.mockImplementation(async () => {
      order.push('read rights');
    });
    const view = render(<DemoAccountBox />);
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', false);
    });
    expect(mockSetRights).toHaveBeenCalledWith('https://demo.example.org', false);
    expect(order).toEqual(['POST /api/demo/me', 'read rights']);
    expect(view.queryByTestId('demo-account-problem')).toBeNull();
  });

  it('follows the account, not its own tap: after the answer it shows what the phone now holds', async () => {
    mockSetRights.mockResolvedValue({ ok: true, adminRights: false });
    const view = render(<DemoAccountBox />);
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', false);
    });
    // The account as the test holds it did not change (AuthContext is mocked): the switch is
    // back at the account's value, not stuck at the tap.
    expect(view.getByTestId('demo-admin-rights').props.value).toBe(true);
    mockUser = { ...mockUser, isAdmin: false };
    view.rerender(<DemoAccountBox />);
    expect(view.getByTestId('demo-admin-rights').props.value).toBe(false);
  });

  it('reads once more when the first reading was from before the switch', async () => {
    mockSetRights.mockResolvedValue({ ok: true, adminRights: true });
    mockHeldAdmin = false;
    const view = render(<DemoAccountBox />);
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', true);
    });
    expect(mockRefreshRights).toHaveBeenCalledTimes(2);
  });

  it('a change that did not work says so, changes nothing on the phone and reads nothing', async () => {
    mockSetRights.mockResolvedValue({ ok: false, error: ACCOUNT_BOX_PROBLEMS.noConnection });
    const view = render(<DemoAccountBox />);
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', false);
    });
    const line = view.getByTestId('demo-account-problem');
    expect(line.props.children).toBe('No connection to the server. Try again.');
    expect(line.props.accessibilityRole).toBe('alert');
    expect(mockRefreshRights).not.toHaveBeenCalled();
    expect(view.getByTestId('demo-admin-rights').props.value).toBe(true);
  });

  it('a second change before the answer sends nothing', async () => {
    let finish: (value: unknown) => void = () => {};
    mockSetRights.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const view = render(<DemoAccountBox />);
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', false);
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', true);
    });
    expect(mockSetRights).toHaveBeenCalledTimes(1);
    // Meanwhile it shows what was asked for.
    expect(view.getByTestId('demo-admin-rights').props.value).toBe(false);
    await act(async () => finish({ ok: true, adminRights: false }));
    await act(async () => {
      fireEvent(view.getByTestId('demo-admin-rights'), 'valueChange', true);
    });
    expect(mockSetRights).toHaveBeenCalledTimes(2);
  });
});
