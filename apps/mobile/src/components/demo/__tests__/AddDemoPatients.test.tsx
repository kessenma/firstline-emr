// The demo's "Add demo patients" on the phone (Kyle's DP1-DP5): shown only for a demo visitor's
// own session, in the web's words (shared), with Arabic / English / Mix; the add goes to the
// shared route with the session and the picked language; after it the list and MedGemma are read
// again at once and every 15 s for four minutes; the server's sentence shows when it refuses,
// and a used-up pool turns the button off.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ADD_DEMO_PATIENTS_ROUTE, ADD_DEMO_PATIENTS_TEXT as T, type DemoPatientsState } from '@firstline/shared/demo';

let mockDemo: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ demo: mockDemo }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('lucide-react-native', () => ({ UserPlus: () => null }));

import { View } from 'react-native';
import { AddDemoPatients, useAddDemoPatients } from '../AddDemoPatients';
import { addDemoPatients, readDemoPatients, type AddDemoPatientsResult, type DemoPatientsDeps } from '../../../services/demoPatients';

jest.setTimeout(30_000);

const fresh: DemoPatientsState = { kind: 'telehealth', language: 'ar', remaining: 100, total: 100 };
const added = (over: Partial<DemoPatientsState> = {}, message = 'Five added.'): AddDemoPatientsResult => ({
  ok: true,
  answer: { ok: true, ...fresh, remaining: 95, ...over, patientIds: ['a', 'b', 'c', 'd', 'e'], medgemmaAsked: true, message },
  text: message,
});

describe('the strip', () => {
  afterEach(() => {
    mockDemo = null;
    jest.useRealTimers();
  });

  it("only for a visitor's own session (the profile says demo.setup, null or an answer)", async () => {
    const read = jest.fn(async () => fresh);
    mockDemo = { roles: ['admin'], notice: 'Demo' };
    expect(render(<AddDemoPatients read={read} />).queryByTestId('demo-add-patients')).toBeNull();
    mockDemo = null;
    expect(render(<AddDemoPatients read={read} />).queryByTestId('demo-add-patients')).toBeNull();
    expect(read).not.toHaveBeenCalled();
    for (const setup of [null, 'telehealth', 'surgical']) {
      mockDemo = { roles: ['admin'], notice: 'Demo', setup };
      const view = render(<AddDemoPatients read={read} />);
      expect(view.getByText(T.button)).toBeTruthy();
      expect(view.getByText('Arabic')).toBeTruthy();
      expect(view.getByText('English')).toBeTruthy();
      expect(view.getByText('Mix')).toBeTruthy();
      await waitFor(() => expect(view.getByText(T.note(100))).toBeTruthy());
      // The remembered language is the one picked.
      expect(view.getByTestId('demo-add-patients-ar').props.accessibilityState).toMatchObject({ checked: true });
      view.unmount();
    }
  });

  it("adds in the picked language; the line says adding, then the server's words; the list is read again at once and every 15 s for four minutes", async () => {
    jest.useFakeTimers();
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: 'telehealth' };
    const onAdded = jest.fn();
    let finish: (r: AddDemoPatientsResult) => void = () => {};
    const add = jest.fn((_: string | null) => new Promise<AddDemoPatientsResult>((resolve) => (finish = resolve)));
    const view = render(<AddDemoPatients onAdded={onAdded} read={async () => fresh} add={add} />);
    await act(async () => {});
    fireEvent.press(view.getByTestId('demo-add-patients-mix'));
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-add-patients-send'));
    });
    expect(add).toHaveBeenCalledWith('mix');
    expect(view.getByText(T.adding())).toBeTruthy();
    await act(async () => {
      finish(added({ language: 'mix' }));
    });
    expect(view.getByText('Five added. 95 of 100 left.')).toBeTruthy();
    expect(onAdded).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(onAdded).toHaveBeenCalledTimes(2);
    await act(async () => {
      jest.advanceTimersByTime(10 * 60_000);
    });
    const after = onAdded.mock.calls.length;
    expect(after).toBeGreaterThanOrEqual(17);
    expect(after).toBeLessThanOrEqual(18);
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(onAdded.mock.calls.length).toBe(after);
    view.unmount();
  });

  it('state held by the screen outlives the strip moving from the empty state into the list', async () => {
    jest.useFakeTimers();
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: 'telehealth' };
    const onAdded = jest.fn();
    const add = jest.fn(async () => added());
    // The dashboard draws the strip above its empty state, then as the card list's header.
    const Screen = ({ inList }: { inList: boolean }) => {
      const control = useAddDemoPatients({ onAdded, add, read: async () => fresh });
      return inList ? (
        <View testID="list">
          <AddDemoPatients control={control} />
        </View>
      ) : (
        <AddDemoPatients control={control} />
      );
    };
    const view = render(<Screen inList={false} />);
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-add-patients-send'));
    });
    view.rerender(<Screen inList />);
    expect(view.getByTestId('list')).toBeTruthy();
    expect(view.getByText('Five added. 95 of 100 left.')).toBeTruthy();
    expect(onAdded).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(onAdded).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("a used-up pool: the server's sentence, the button off, nothing read again", async () => {
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: null };
    const onAdded = jest.fn();
    const add = jest.fn(async (): Promise<AddDemoPatientsResult> => ({
      ok: false,
      text: T.usedUp(100),
      status: 409,
      body: { error: T.usedUp(100), kind: 'surgical', remaining: 0, total: 100 },
    }));
    const view = render(<AddDemoPatients onAdded={onAdded} read={async () => ({ ...fresh, kind: 'surgical', remaining: 5 })} add={add} />);
    await waitFor(() => expect(view.getByText(`${T.note(100)} ${T.left(5, 100)}`)).toBeTruthy());
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-add-patients-send'));
    });
    expect(view.getByText(T.usedUp(100))).toBeTruthy();
    expect(onAdded).not.toHaveBeenCalled();
    expect(view.getByTestId('demo-add-patients-send').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('a pool already used up when the screen opens says so, with the button off', async () => {
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: null };
    const view = render(<AddDemoPatients read={async () => ({ ...fresh, remaining: 0 })} add={jest.fn()} />);
    await waitFor(() => expect(view.getByText(T.usedUp(100))).toBeTruthy());
    expect(view.getByTestId('demo-add-patients-send').props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('the requests', () => {
  const deps = (status: number, body: unknown, fail = false): DemoPatientsDeps & { calls: unknown[][] } => {
    const calls: unknown[][] = [];
    return {
      calls,
      baseUrl: () => 'https://demo.example.org/',
      token: () => 'tok',
      fetch: (async (...args: unknown[]) => {
        calls.push(args);
        if (fail) throw new Error('offline');
        return { ok: status < 300, status, json: async () => body };
      }) as unknown as typeof fetch,
    };
  };

  it('POSTs the language and 5 with the session to the shared route', async () => {
    const body = { ...fresh, ok: true, patientIds: ['a', 'b'], medgemmaAsked: false, message: '', remaining: 98 };
    const d = deps(200, body);
    const result = await addDemoPatients('en', d);
    expect(result).toEqual({ ok: true, answer: body, text: T.added(2, false, 'telehealth') });
    const [url, init] = d.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://demo.example.org${ADD_DEMO_PATIENTS_ROUTE}`);
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ language: 'en', count: 5 }), headers: expect.objectContaining({ Authorization: 'Bearer tok' }) });
  });

  it('GETs what a tap would do; anything odd reads as nothing', async () => {
    const d = deps(200, fresh);
    expect(await readDemoPatients(d)).toEqual(fresh);
    expect((d.calls[0] as [string, RequestInit])[1]).toMatchObject({ method: 'GET' });
    expect(await readDemoPatients(deps(403, { error: 'no' }))).toBeNull();
    expect(await readDemoPatients(deps(200, { kind: 'x' }))).toBeNull();
    expect(await readDemoPatients(deps(0, null, true))).toBeNull();
  });

  it("the server's sentence on a refusal, the shared one without it or with no connection", async () => {
    expect(await addDemoPatients('ar', deps(409, { error: T.usedUp(100), remaining: 0 }))).toMatchObject({ ok: false, text: T.usedUp(100), status: 409 });
    expect(await addDemoPatients('ar', deps(500, null))).toMatchObject({ ok: false, text: T.problem });
    expect(await addDemoPatients('ar', deps(0, null, true))).toMatchObject({ ok: false, text: T.problem });
    expect(await addDemoPatients('ar', deps(200, { ok: 'yes' }))).toMatchObject({ ok: false, text: T.problem });
  });
});
