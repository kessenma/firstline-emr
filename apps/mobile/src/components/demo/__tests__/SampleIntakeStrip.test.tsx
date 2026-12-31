// The demo's "Send sample Arabic intake" on the phone (Gxza Health demo, ORG24): shown only for a
// demo visitor's own session, in the web's words; the send goes to SAMPLE_INTAKE_ROUTE with the
// session and an empty body; after it the list and MedGemma are read again at once and every
// 15 s for four minutes; the server's sentence shows when it refuses.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SAMPLE_INTAKE_ROUTE, SAMPLE_INTAKE_TEXT as T } from '@firstline/shared/demo';

let mockDemo: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ demo: mockDemo }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('lucide-react-native', () => ({ Languages: () => null }));

import { View } from 'react-native';
import { SampleIntakeStrip, useSampleIntake } from '../SampleIntakeStrip';
import { SAMPLE_INTAKE_PROBLEM, readSampleIntakeAnswer, sendSampleIntake, type SampleIntakeDeps } from '../../../services/demoSampleIntake';

jest.setTimeout(30_000);

describe('the strip', () => {
  afterEach(() => {
    mockDemo = null;
    jest.useRealTimers();
  });

  it('only for a visitor\'s own session (the profile says demo.setup, null or an answer)', () => {
    mockDemo = { roles: ['admin'], notice: 'Demo' };
    expect(render(<SampleIntakeStrip />).queryByTestId('demo-sample-intake')).toBeNull();
    mockDemo = null;
    expect(render(<SampleIntakeStrip />).queryByTestId('demo-sample-intake')).toBeNull();
    for (const setup of [null, 'telehealth', 'surgical']) {
      mockDemo = { roles: ['admin'], notice: 'Demo', setup };
      const view = render(<SampleIntakeStrip />);
      expect(view.getByText(T.note)).toBeTruthy();
      expect(view.getByText(T.button)).toBeTruthy();
    }
  });

  it('after a send: the server\'s line, the list read again at once and every 15 s for four minutes', async () => {
    jest.useFakeTimers();
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: 'telehealth' };
    const onSent = jest.fn();
    const send = jest.fn(async () => ({
      ok: true as const,
      answer: { ok: true as const, patientIds: ['a', 'b', 'c', 'd', 'e'], medgemmaAsked: true, message: 'Five arrived.' },
      text: 'Five arrived.',
    }));
    const view = render(<SampleIntakeStrip onSent={onSent} send={send} />);
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-sample-intake-send'));
    });
    expect(view.getByText('Five arrived.')).toBeTruthy();
    expect(onSent).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(onSent).toHaveBeenCalledTimes(2);
    await act(async () => {
      jest.advanceTimersByTime(10 * 60_000);
    });
    const after = onSent.mock.calls.length;
    expect(after).toBeGreaterThanOrEqual(17);
    expect(after).toBeLessThanOrEqual(18);
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(onSent.mock.calls.length).toBe(after);
  });

  it('state held by the screen outlives the strip moving from the empty state into the list', async () => {
    jest.useFakeTimers();
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: 'telehealth' };
    const onSent = jest.fn();
    const send = jest.fn(async () => ({
      ok: true as const,
      answer: { ok: true as const, patientIds: ['a', 'b', 'c', 'd', 'e'], medgemmaAsked: true, message: 'Five arrived.' },
      text: 'Five arrived.',
    }));
    // The dashboard draws the strip above its empty state, then as the card list's header.
    const Screen = ({ inList }: { inList: boolean }) => {
      const intake = useSampleIntake({ onSent, send });
      return inList ? (
        <View testID="list">
          <SampleIntakeStrip intake={intake} />
        </View>
      ) : (
        <SampleIntakeStrip intake={intake} />
      );
    };
    const view = render(<Screen inList={false} />);
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-sample-intake-send'));
    });
    view.rerender(<Screen inList />);
    expect(view.getByTestId('list')).toBeTruthy();
    expect(view.getByText('Five arrived.')).toBeTruthy();
    expect(onSent).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(onSent).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('a refusal shows the server\'s sentence and reads nothing again', async () => {
    mockDemo = { roles: ['admin'], notice: 'Demo', setup: null };
    const onSent = jest.fn();
    const view = render(<SampleIntakeStrip onSent={onSent} send={async () => ({ ok: false, text: T.full })} />);
    await act(async () => {
      fireEvent.press(view.getByTestId('demo-sample-intake-send'));
    });
    expect(view.getByText(T.full)).toBeTruthy();
    expect(onSent).not.toHaveBeenCalled();
  });
});

describe('the send', () => {
  const deps = (status: number, body: unknown, fail = false): SampleIntakeDeps & { calls: unknown[][] } => {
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

  it('POSTs an empty body with the session to the shared route', async () => {
    const d = deps(200, { ok: true, patientIds: ['a', 'b'], medgemmaAsked: false, message: '' });
    const result = await sendSampleIntake(d);
    expect(result).toEqual({ ok: true, answer: { ok: true, patientIds: ['a', 'b'], medgemmaAsked: false, message: '' }, text: T.sent(2, false) });
    const [url, init] = d.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://demo.example.org${SAMPLE_INTAKE_ROUTE}`);
    expect(init).toMatchObject({ method: 'POST', body: '{}', headers: expect.objectContaining({ Authorization: 'Bearer tok' }) });
  });

  it('the server\'s sentence on a refusal, the web\'s own without one or with no connection', async () => {
    expect(await sendSampleIntake(deps(409, { error: T.full }))).toEqual({ ok: false, text: T.full });
    expect(await sendSampleIntake(deps(500, null))).toEqual({ ok: false, text: SAMPLE_INTAKE_PROBLEM });
    expect(await sendSampleIntake(deps(0, null, true))).toEqual({ ok: false, text: SAMPLE_INTAKE_PROBLEM });
    expect(await sendSampleIntake(deps(200, { ok: 'yes' }))).toEqual({ ok: false, text: SAMPLE_INTAKE_PROBLEM });
    expect(readSampleIntakeAnswer({ ok: true, patientIds: ['a', 3], medgemmaAsked: 'yes' })).toEqual({ ok: true, patientIds: ['a'], medgemmaAsked: false, message: '' });
  });
});
