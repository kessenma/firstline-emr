// NotificationSheetHost (docs/features/notification-taps, D5): the host stays mounted, a sheet
// is mounted closed before it opens (a BottomSheet mounted already open never appears), the
// last notice stays through the close, the same card opens again, and buttons open target.full.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.setTimeout(30_000);

// Each sheet's visible prop, per render, by kind.
const seen: Record<string, boolean[]> = {};
const mockSheet = (kind: string) => (props: { visible: boolean; onOpenFull?: () => void; onClose: () => void; message?: string | null }) => {
  const { Text, View, TouchableOpacity } = require('react-native');
  (seen[kind] ??= []).push(props.visible);
  return (
    <View testID={`mock-${kind}`}>
      <Text>{`${kind}:${props.visible ? 'open' : 'closed'}:${props.message ?? ''}`}</Text>
      <TouchableOpacity testID={`mock-${kind}-close`} onPress={props.onClose}>
        <Text>close</Text>
      </TouchableOpacity>
      {props.onOpenFull ? (
        <TouchableOpacity testID={`mock-${kind}-full`} onPress={props.onOpenFull}>
          <Text>full</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};
jest.mock('../NewSignupsSheet', () => ({ NewSignupsSheet: mockSheet('newSignups') }));
jest.mock('../UnassignedPatientSheet', () => ({ UnassignedPatientSheet: mockSheet('unassignedPatient') }));
jest.mock('../FeedbackAlertSheet', () => ({ FeedbackAlertSheet: mockSheet('feedback') }));
jest.mock('../OnboardingSheet', () => ({ OnboardingSheet: mockSheet('onboarding') }));
jest.mock('../MissionUpdateSheet', () => ({ MissionUpdateSheet: mockSheet('mission') }));
jest.mock('../AdminNotificationSheet', () => ({ AdminNotificationSheet: mockSheet('announcement') }));
jest.mock('../AccountNoticeSheet', () => ({ AccountNoticeSheet: mockSheet('account') }));
jest.mock('../WebOnlyNoticeSheet', () => ({ WebOnlyNoticeSheet: mockSheet('webOnly') }));
jest.mock('../AdminOnlyNoticeSheet', () => ({ AdminOnlyNoticeSheet: mockSheet('adminOnly') }));

import type { OpenNotice } from '../NotificationSheetHost';
import type { Target } from '../../../utils/notifications/target';

// Required after the mocks above exist (imports are hoisted above them).
const { NotificationSheetHost } = require('../NotificationSheetHost') as typeof import('../NotificationSheetHost');

const ctx = { isAdmin: true };
const signups = (count: number): OpenNotice => ({
  target: { sheet: 'newSignups', full: { screen: 'AdminSection', params: { section: 'newSignups' } } },
  notice: { message: 'Nadia signed up' },
  count,
});
const account = (count: number): OpenNotice => ({
  target: { sheet: 'account', full: { screen: 'Profile', params: {} } },
  notice: { message: 'Telegram connected' },
  count,
});

function setup(initial: OpenNotice | null = null) {
  const onClose = jest.fn();
  const onOpen = jest.fn<void, [Target]>();
  const view = render(<NotificationSheetHost current={initial} onClose={onClose} onOpen={onOpen} context={ctx} />);
  const rerender = (current: OpenNotice | null) =>
    view.rerender(<NotificationSheetHost current={current} onClose={onClose} onOpen={onOpen} context={ctx} />);
  return { view, rerender, onClose, onOpen };
}

beforeEach(() => {
  for (const k of Object.keys(seen)) delete seen[k];
});

describe('NotificationSheetHost', () => {
  it("a closing sheet's late report does not close the kind that opened in its place (a push tap)", async () => {
    const { rerender, view, onClose } = setup();
    await act(async () => rerender(signups(1)));
    await act(async () => rerender(signups(1)));
    await act(async () => rerender(account(2)));
    // The sign-ups sheet finishes sliding away and says so: ignored, the account sheet stays.
    await act(async () => fireEvent.press(view.getByTestId('mock-newSignups-close')));
    expect(onClose).not.toHaveBeenCalled();
    // The account sheet's own close still closes.
    await act(async () => fireEvent.press(view.getByTestId('mock-account-close')));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mounts nothing until a notice opens', () => {
    const { view } = setup();
    expect(view.toJSON()).toBeNull();
  });

  it('mounts a sheet closed first, then opens it', async () => {
    const { rerender, view } = setup();
    await act(async () => rerender(signups(1)));
    expect(seen.newSignups[0]).toBe(false);
    expect(seen.newSignups[seen.newSignups.length - 1]).toBe(true);
    expect(view.getByText('newSignups:open:')).toBeTruthy();
  });

  it('keeps the last notice through the close, and opens the same card again', async () => {
    const { rerender, view } = setup();
    await act(async () => rerender(signups(1)));
    await act(async () => rerender(null));
    expect(view.getByText('newSignups:closed:')).toBeTruthy();
    await act(async () => rerender(signups(2)));
    expect(view.getByText('newSignups:open:')).toBeTruthy();
  });

  it('an account notice keeps its message through the close', async () => {
    const { rerender, view } = setup();
    await act(async () => rerender(account(1)));
    expect(view.getByText('account:open:Telegram connected')).toBeTruthy();
    await act(async () => rerender(null));
    expect(view.getByText('account:closed:Telegram connected')).toBeTruthy();
  });

  it('switching kinds closes one and opens the other, each mounted closed first', async () => {
    const { rerender, view } = setup();
    await act(async () => rerender(signups(1)));
    await act(async () => rerender(account(2)));
    expect(view.getByText('newSignups:closed:')).toBeTruthy();
    expect(seen.account[0]).toBe(false);
    expect(view.getByText('account:open:Telegram connected')).toBeTruthy();
  });

  it("a sheet's button closes it and opens target.full", async () => {
    const { rerender, view, onClose, onOpen } = setup();
    await act(async () => rerender(signups(1)));
    await act(async () => fireEvent.press(view.getByTestId('mock-newSignups-full')));
    expect(onClose).toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledWith({ screen: 'AdminSection', params: { section: 'newSignups' } });
  });
});
