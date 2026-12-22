// The sign-out sheet: the question from utils/signOutData.ts with the suggested answer first,
// the phone's storage picture once measured, and the answer handed back to askSignOut.
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { signOutQuestion } from '../../utils/signOutData';

jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () =>
    new Proxy({}, { get: (_t, key) => (key === 'primary' ? '#0a7' : '#888') }),
}));

jest.mock('../ui/Button', () => {
  const { Text: T, Pressable } = require('react-native');
  return {
    Button: ({ children, onPress, testID, variant }: any) => (
      <Pressable onPress={onPress} testID={testID} accessibilityHint={variant}>
        <T>{children}</T>
      </Pressable>
    ),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaView: ({ children, style }: any) => <View style={style}>{children}</View>,
  };
});

jest.mock('../../services/appStorage', () => {
  const MB = 1024 * 1024;
  return {
    measurePhoneStorage: jest.fn(async () => ({
      databaseBytes: 180 * MB,
      filesBytes: 60 * MB,
      freeBytes: 31 * 1024 * MB,
      totalBytes: 128 * 1024 * MB,
    })),
  };
});

import { SignOutSheet, sheetButtons, useSignOutSheet } from '../SignOutSheet';

describe('sign-out sheet', () => {
  it('shared phone: removing data is suggested first and filled; Cancel last', () => {
    const buttons = sheetButtons(signOutQuestion(2));
    expect(buttons.map(b => [b.text, b.variant])).toEqual([
      ['Sign out and remove data', 'destructive'],
      ['Sign out, keep data', 'outline'],
      ['Cancel', 'ghost'],
    ]);
  });

  it('one account: plain sign-out is suggested first', () => {
    expect(sheetButtons(signOutQuestion(1)).map(b => [b.text, b.variant])).toEqual([
      ['Sign out', 'default'],
      ['Sign out and remove data', 'outline'],
      ['Cancel', 'ghost'],
    ]);
  });

  it('shows the storage picture with what the app uses and the phone has left', () => {
    const screen = render(
      <SignOutSheet
        question={signOutQuestion(2)}
        storage={{ databaseBytes: 180 * 1048576, filesBytes: 60 * 1048576, freeBytes: 31 * 1073741824, totalBytes: 128 * 1073741824 }}
        onChoose={jest.fn()}
      />,
    );
    expect(screen.getByText('This app uses 240 MB')).toBeTruthy();
    expect(screen.getByText('31 GB free of 128 GB')).toBeTruthy();
    expect(screen.getByTestId('storage-bar-app')).toBeTruthy();
  });

  it('no storage numbers: the question still works, without the picture', () => {
    const onChoose = jest.fn();
    const screen = render(<SignOutSheet question={signOutQuestion(1)} storage={null} onChoose={onChoose} />);
    expect(screen.queryByTestId('sign-out-storage')).toBeNull();
    fireEvent.press(screen.getByTestId('sign-out-keep'));
    expect(onChoose).toHaveBeenCalledWith('keep');
  });

  it('useSignOutSheet hands the answer back and measures when it opens', async () => {
    const { result } = renderHook(() => useSignOutSheet());
    let answer: Promise<string> | null = null;
    await act(async () => {
      answer = result.current.choose(signOutQuestion(2));
    });
    const screen = render(result.current.sheet);
    expect(screen.getByText('This app uses 240 MB')).toBeTruthy();
    fireEvent.press(screen.getByTestId('sign-out-remove'));
    await expect(answer).resolves.toBe('remove');
    expect(jest.requireMock('../../services/appStorage').measurePhoneStorage).toHaveBeenCalledTimes(1);
  });
});
