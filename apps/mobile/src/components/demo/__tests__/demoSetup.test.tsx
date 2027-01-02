// "Surgical missions or telehealth?" on the phone (org-modules D14, docs/features/demo-per-visitor.md):
// - the profile keeps `demo.setups` and, only for a visitor's own session, `demo.setup`;
// - on a demo the profile request carries the visitor's session, nowhere else;
// - the entry wizard asks it first when the server offers it, and sends the answer;
// - the banner says what the visitor's demo shows and switches it (POST /api/demo/setup), then
//   the profile is read again.
// The words are the web's (DEMO_SETUP_TEXT); demoWizard.sameAsWeb.test.ts holds them.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { DEMO_SETUP_TEXT, type DemoEntryInfo } from '@firstline/shared/demo';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ logout: jest.fn(async () => {}) }) }));
jest.mock('../leaveDemoPrompt', () => ({ askToLeaveDemo: jest.fn(), LEAVE_DEMO_TEXT: { action: 'Leave the demo' } }));
jest.mock('lucide-react-native', () => ({ ChevronRight: () => null, Info: () => null, X: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaProvider: View,
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

import { DemoWizard, type DemoEnterOutcome } from '../DemoWizard';
import { DemoBanner } from '../DemoBanner';
import type { DemoEntryRequest } from '../../../utils/demoWizard';
import { orgProfileFetchHeaders, parseDemoInfo } from '../../../utils/orgProfile';
import { DEMO_SETUP_PROBLEM, switchDemoSetup, type DemoSetupDeps } from '../../../services/demoSetup';

jest.setTimeout(30_000);

const ENTRY: DemoEntryInfo = { kinds: [{ role: 'triage', label: 'Triage' }], guides: {} };

describe('the profile', () => {
  it('keeps the answers the entry may send, and the visitor\'s own answer only when sent', () => {
    expect(parseDemoInfo({ roles: ['admin'], setups: ['surgical', 'telehealth', 'pilot', 7] })).toMatchObject({
      setups: ['surgical', 'telehealth'],
    });
    expect(parseDemoInfo({ roles: ['admin'] })).not.toHaveProperty('setup');
    expect(parseDemoInfo({ roles: ['admin'] })).not.toHaveProperty('setups');
    expect(parseDemoInfo({ roles: ['admin'], setup: null })).toMatchObject({ setup: null });
    expect(parseDemoInfo({ roles: ['admin'], setup: 'telehealth' })).toMatchObject({ setup: 'telehealth' });
    // Anything else reads as "not asked yet", still a visitor's session.
    expect(parseDemoInfo({ roles: ['admin'], setup: 'pilot' })).toMatchObject({ setup: null });
  });

  it('is asked with the session on a demo only', () => {
    expect(orgProfileFetchHeaders(true, 'tok')).toMatchObject({ Authorization: 'Bearer tok', 'Cache-Control': 'no-cache' });
    expect(orgProfileFetchHeaders(false, 'tok')).not.toHaveProperty('Authorization');
    expect(orgProfileFetchHeaders(true, null)).not.toHaveProperty('Authorization');
  });
});

describe('the entry asks it first', () => {
  const open = async (setups?: string[]) => {
    const enter = jest.fn<Promise<DemoEnterOutcome>, [DemoEntryRequest]>(async () => ({ ok: true }));
    const view = render(
      <DemoWizard
        demo={{ roles: ['admin'], notice: 'Demo', entry: ENTRY, ...(setups ? { setups: setups as never } : {}) }}
        blocked={false}
        enter={enter}
        askVisitor={async () => ({ known: false, reached: true })}
        startFresh={async () => {}}
        store={null}
      />,
    );
    await act(async () => {});
    return { view, enter };
  };
  const press = async (view: ReturnType<typeof render>, id: string) => {
    await act(async () => {
      fireEvent.press(view.getByTestId(id));
    });
  };

  it('three questions, the setup first, and the answer goes with the entry', async () => {
    const { view, enter } = await open(['surgical', 'telehealth']);
    expect(view.getByText(/Three short questions/)).toBeTruthy();
    await press(view, 'demo-start');
    expect(view.getByTestId('demo-wizard-setup')).toBeTruthy();
    expect(view.getByText('Question 1 of 3')).toBeTruthy();
    expect(view.getByText(DEMO_SETUP_TEXT.title)).toBeTruthy();
    expect(view.getByText(DEMO_SETUP_TEXT.later)).toBeTruthy();
    // Nothing is chosen for the visitor.
    expect(view.getByTestId('demo-next').props.accessibilityState?.disabled).toBe(true);
    await press(view, 'demo-setup-telehealth');
    await press(view, 'demo-next');
    expect(view.getByText('Question 2 of 3')).toBeTruthy();
    await press(view, 'demo-rights-with');
    await press(view, 'demo-next');
    expect(view.getByText('Question 3 of 3')).toBeTruthy();
    await press(view, 'demo-kind-Triage');
    await press(view, 'demo-enter');
    expect(enter).toHaveBeenCalledWith({ role: 'triage', adminRights: true, setup: 'telehealth' });
  });

  it('the fast path has the line too, and Enter waits for it', async () => {
    const { view, enter } = await open(['surgical', 'telehealth']);
    await press(view, 'demo-fast');
    await press(view, 'demo-fast-with');
    await press(view, 'demo-fast-kind-Triage');
    expect(view.getByTestId('demo-enter').props.accessibilityState?.disabled).toBe(true);
    await press(view, 'demo-fast-setup-surgical');
    await press(view, 'demo-enter');
    expect(enter).toHaveBeenCalledWith({ role: 'triage', adminRights: true, setup: 'surgical' });
  });

  it('a server that does not ask it gets the two questions and no setup', async () => {
    const { view, enter } = await open();
    expect(view.getByText(/Two short questions/)).toBeTruthy();
    await press(view, 'demo-start');
    expect(view.getByTestId('demo-wizard-rights')).toBeTruthy();
    expect(view.getByText('Question 1 of 2')).toBeTruthy();
    await press(view, 'demo-rights-without');
    await press(view, 'demo-next');
    await press(view, 'demo-kind-Triage');
    await press(view, 'demo-enter');
    expect(enter).toHaveBeenCalledWith({ role: 'triage', adminRights: false });
  });
});

describe('the banner', () => {
  it('says what this visitor sees and switches to the other', async () => {
    const onSwitch = jest.fn(async () => null);
    const view = render(<DemoBanner notice="Demo" setup="telehealth" onSwitchSetup={onSwitch} />);
    expect(view.getByText(DEMO_SETUP_TEXT.showing('telehealth'))).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-setup-switch'));
    });
    expect(onSwitch).toHaveBeenCalledWith('surgical');
    expect(view.getByLabelText('Switch to surgical missions')).toBeTruthy();
  });

  it('no answer yet reads as surgical missions; no setup key (not a visitor) shows no line', () => {
    const view = render(<DemoBanner notice="Demo" setup={null} onSwitchSetup={async () => null} />);
    expect(view.getByText(DEMO_SETUP_TEXT.showing('surgical'))).toBeTruthy();
    expect(view.getByText('Switch to telehealth')).toBeTruthy();
    const other = render(<DemoBanner notice="Demo" onSwitchSetup={async () => null} />);
    expect(other.queryByTestId('demo-setup-switch')).toBeNull();
  });

  it('a switch that did not work says so', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<DemoBanner notice="Demo" setup="surgical" onSwitchSetup={async () => DEMO_SETUP_PROBLEM} />);
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-setup-switch'));
    });
    expect(alert).toHaveBeenCalledWith(DEMO_SETUP_TEXT.title, DEMO_SETUP_PROBLEM);
    alert.mockRestore();
  });
});

describe('the switch', () => {
  const deps = (answer: { ok: boolean } | Error): DemoSetupDeps & { calls: unknown[][]; changed: jest.Mock } => {
    const calls: unknown[][] = [];
    const changed = jest.fn(async () => {});
    return {
      calls,
      changed,
      url: () => 'https://demo.example.org/api/demo/setup',
      token: () => 'tok',
      fetch: (async (...args: unknown[]) => {
        calls.push(args);
        if (answer instanceof Error) throw answer;
        return { ok: answer.ok, status: answer.ok ? 200 : 403, json: async () => ({}) };
      }) as unknown as typeof fetch,
      profileChanged: changed,
    };
  };

  it('sends only the answer with the session, then reads the profile again', async () => {
    const d = deps({ ok: true });
    expect(await switchDemoSetup('telehealth', d)).toEqual({ ok: true, setup: 'telehealth' });
    const [url, init] = d.calls[0] as [string, RequestInit];
    expect(url).toBe('https://demo.example.org/api/demo/setup');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ setup: 'telehealth' });
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(d.changed).toHaveBeenCalledTimes(1);
  });

  it('a refusal or no connection changes nothing here', async () => {
    for (const answer of [{ ok: false }, new Error('offline')]) {
      const d = deps(answer);
      expect(await switchDemoSetup('surgical', d)).toEqual({ ok: false, error: DEMO_SETUP_PROBLEM });
      expect(d.changed).not.toHaveBeenCalled();
    }
  });
});
